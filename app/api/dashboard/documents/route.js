import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;
  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && !access.assignments.length) return apiError("Staff dashboard access is required.", 403);

  let query = context.admin.from("staff_documents")
    .select("id, document_type, title, content, requested_by, approved_by, approved_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (!access.isAdmin) query = query.eq("requested_by", context.user.id);
  const { data, error } = await query;
  if (error) {
    console.error("BU Nest staff documents lookup failed:", error.message);
    return apiError("Couldn't load staff documents.", 503);
  }
  const documents = (data || []).map((document) => {
    if (access.isAdmin || document.approved_at) return document;
    const pendingDocument = { ...document };
    delete pendingDocument.content;
    return pendingDocument;
  });
  return NextResponse.json({ documents }, { headers: noStore });
}

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;
  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && !access.assignments.length) return apiError("Staff dashboard access is required.", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter valid document details.", 400);
  }
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const content = typeof body?.content === "string" ? body.content : "";
  if (body?.documentType !== "report" || !title || title.length > 160 || !content || content.length > 2000000) {
    return apiError("Provide a report title and content up to 2 MB.", 400);
  }
  const approvedAt = access.isAdmin ? new Date().toISOString() : null;
  const { data: document, error } = await context.admin.from("staff_documents")
    .insert({
      document_type: "report",
      title,
      content,
      requested_by: context.user.id,
      approved_by: access.isAdmin ? context.user.id : null,
      approved_at: approvedAt,
    })
    .select("id, document_type, title, content, requested_by, approved_by, approved_at, created_at")
    .single();
  if (error) {
    console.error("BU Nest staff report creation failed:", error.message);
    return apiError("Couldn't save this report for approval.", 503);
  }
  if (!access.isAdmin) {
    const pendingDocument = { ...document };
    delete pendingDocument.content;
    return NextResponse.json({ document: pendingDocument }, { status: 201, headers: noStore });
  }
  return NextResponse.json({ document }, { status: 201, headers: noStore });
}

export async function PATCH(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;
  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can approve official documents.", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Choose a document to approve.", 400);
  }
  const documentId = typeof body?.documentId === "string" ? body.documentId : "";
  if (body?.action !== "approve" || !/^[0-9a-f-]{36}$/i.test(documentId)) {
    return apiError("Choose a valid document to approve.", 400);
  }
  const { data: document, error } = await context.admin.from("staff_documents")
    .update({ approved_by: context.user.id, approved_at: new Date().toISOString() })
    .eq("id", documentId)
    .select("id, document_type, title, content, requested_by, approved_by, approved_at, created_at")
    .maybeSingle();
  if (error) {
    console.error("BU Nest staff document approval failed:", error.message);
    return apiError("Couldn't approve this document.", 503);
  }
  if (!document) return apiError("Document not found.", 404);
  return NextResponse.json({ document }, { headers: noStore });
}
