import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../lib/server-auth";

export async function DELETE(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can remove student accounts.", 403);

  const { id } = await params;
  if (id === context.user.id) return apiError("You cannot delete your own admin account.", 400);
  const { data: targetAdmin, error: adminLookupError } = await context.admin
    .from("admin_users").select("user_id").eq("user_id", id).maybeSingle();
  if (adminLookupError) {
    console.error("BU Nest admin account protection check failed:", adminLookupError.message);
    return apiError("Couldn't verify this account's role.", 503);
  }
  if (targetAdmin) return apiError("Admin accounts cannot be deleted from the student account panel.", 403);
  const { error } = await context.admin.auth.admin.deleteUser(id);
  if (error) {
    console.error("BU Nest student account deletion failed:", error.message);
    return apiError("Couldn't delete this student account.", 503);
  }

  return NextResponse.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}
