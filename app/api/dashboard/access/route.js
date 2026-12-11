import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && access.assignments.length === 0) {
    return apiError("This account does not have a staff dashboard.", 403);
  }

  const roles = access.assignments.map((assignment) => assignment.role);
  const role = access.isAdmin ? "admin" : roles.includes("manager") ? "landlord" : "secretary";
  return NextResponse.json({
    role,
    roles: access.isAdmin ? ["admin"] : roles,
  }, { headers: { "Cache-Control": "no-store" } });
}
