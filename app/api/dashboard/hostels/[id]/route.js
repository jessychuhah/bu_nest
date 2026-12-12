import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../lib/server-auth";

export async function PATCH(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can edit public hostel listings.", 403);

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter valid hostel details.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter valid hostel details.", 400);
  }

  const updates = {};
  if (typeof body.imageUrl === "string") updates.image_url = body.imageUrl.trim();
  if (typeof body.name === "string") updates.name = body.name.trim();
  if (typeof body.landmark === "string") updates.landmark = body.landmark.trim();
  if (typeof body.description === "string") updates.description = body.description.trim();
  if (typeof body.contactPhone === "string") updates.contact_phone = body.contactPhone.trim();
  if (Array.isArray(body.facilities)) updates.facilities = body.facilities.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 20);
  if (typeof body.isVerified === "boolean") updates.is_verified = body.isVerified;
  if (typeof body.isArchived === "boolean") updates.is_archived = body.isArchived;

  if (!Object.keys(updates).length || (updates.name !== undefined && (!updates.name || updates.name.length > 120))
    || Object.values(updates).some((value) => typeof value === "string" && value.length > 500)
    || (updates.image_url && (!updates.image_url.startsWith("https://") || updates.image_url.length > 2048))) {
    return apiError("Provide valid hostel fields to update.", 400);
  }

  const { data, error } = await context.admin.from("hostels").update(updates).eq("id", id)
    .select("id, name, code, landmark, image_url, description, contact_phone, facilities, is_verified").maybeSingle();
  if (error) {
    console.error("BU Nest hostel update failed:", error.message);
    return apiError("Couldn't update this hostel.", 503);
  }
  if (!data) return apiError("Hostel not found.", 404);
  if (body.isVerified === true) {
    const { error: staffApprovalError } = await context.admin.from("hostel_staff")
      .update({ is_approved: true })
      .eq("hostel_id", id)
      .eq("role", "manager");
    if (staffApprovalError) {
      console.error("BU Nest hostel manager approval update failed:", staffApprovalError.message);
      return apiError("Hostel listing changed, but landlord approval status could not be updated.", 503);
    }
  }
  return NextResponse.json({ hostel: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can archive hostel listings.", 403);

  const { id } = await params;
  const { data: hostel, error: hostelError } = await context.admin
    .from("hostels").select("id, name, is_archived").eq("id", id).maybeSingle();
  if (hostelError) {
    console.error("BU Nest hostel archive lookup failed:", hostelError.message);
    return apiError("Couldn't load this hostel.", 503);
  }
  if (!hostel) return apiError("Hostel not found.", 404);

  const { error: archiveError } = await context.admin.from("hostels")
    .update({ is_archived: true, is_verified: false })
    .eq("id", id);
  if (archiveError) {
    console.error("BU Nest hostel archive failed:", archiveError.message);
    return apiError("Couldn't archive this hostel.", 503);
  }
  const { error: roomsError } = await context.admin.from("rooms")
    .update({ is_active: false }).eq("hostel_id", id);
  if (roomsError) {
    console.error("BU Nest archived hostel room deactivation failed:", roomsError.message);
    return apiError("The hostel was archived, but its rooms could not be deactivated.", 503);
  }

  return NextResponse.json({ archived: true }, { headers: { "Cache-Control": "no-store" } });
}
