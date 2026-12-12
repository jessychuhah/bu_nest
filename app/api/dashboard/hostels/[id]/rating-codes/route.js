import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../../lib/server-auth";

export async function POST(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  const { id: hostelId } = await params;
  const isAssignedStaff = access.assignments.some((assignment) =>
    assignment.hostel_id === hostelId && assignment.is_approved);
  if (!access.isAdmin && !isAssignedStaff) {
    return apiError("Only approved administrators or staff assigned to this hostel can issue check-in codes.", 403);
  }

  const code = `BN-${randomBytes(16).toString("hex").toUpperCase()}`;
  const codeHash = createHash("sha256").update(code).digest("hex");
  const { error } = await context.admin.from("hostel_rating_codes").insert({
    code_hash: codeHash,
    hostel_id: hostelId,
    issued_by: context.user.id,
  });
  if (error) {
    console.error("BU Nest check-in code creation failed:", error.message);
    return apiError("Couldn't issue a check-in rating code.", 503);
  }

  return NextResponse.json({ code, hostelId }, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
