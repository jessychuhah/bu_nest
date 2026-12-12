import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";
import { formatStaffIdentityCode } from "../../../../lib/staff-identity";

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && access.assignments.length === 0) {
    return apiError("This account does not have a staff dashboard.", 403);
  }

  const assignments = access.assignments.filter((assignment) => assignment.is_approved);
  const roles = assignments.map((assignment) => assignment.role);
  const role = access.isAdmin ? "admin" : roles.includes("manager") ? "landlord" : "secretary";
  const hostelIds = [...new Set(assignments.map((assignment) => assignment.hostel_id))];
  const { data: hostels, error: hostelError } = hostelIds.length
    ? await context.admin.from("hostels").select("id, code").in("id", hostelIds)
    : { data: [], error: null };
  if (hostelError) {
    console.error("BU Nest staff identity hostel lookup failed:", hostelError.message);
    return apiError("Couldn't load the staff identity code.", 503);
  }
  const hostelById = Object.fromEntries((hostels || []).map((hostel) => [hostel.id, hostel]));
  const identities = [];
  for (const assignment of assignments) {
    let suffix = hostelById[assignment.hostel_id]?.code;
    if (assignment.role === "secretary" && assignment.supervisor_user_id) {
      const { data: supervisorAdmin, error: supervisorAdminError } = await context.admin
        .from("admin_users").select("rank_number").eq("user_id", assignment.supervisor_user_id).maybeSingle();
      if (supervisorAdminError) {
        console.error("BU Nest staff supervisor lookup failed:", supervisorAdminError.message);
        return apiError("Couldn't load the staff identity code.", 503);
      }
      if (supervisorAdmin) {
        suffix = supervisorAdmin.rank_number;
      } else {
        const { data: supervisorAssignment, error: supervisorError } = await context.admin
          .from("hostel_staff").select("role, hostel_id")
          .eq("user_id", assignment.supervisor_user_id)
          .eq("hostel_id", assignment.hostel_id)
          .maybeSingle();
        if (supervisorError) {
          console.error("BU Nest staff supervisor lookup failed:", supervisorError.message);
          return apiError("Couldn't load the staff identity code.", 503);
        }
        if (supervisorAssignment?.role === "manager") {
          suffix = hostelById[supervisorAssignment.hostel_id]?.code;
        }
      }
    }
    identities.push({
      role: assignment.role,
      hostelId: assignment.hostel_id,
      code: formatStaffIdentityCode({
        personNumber: access.identity?.person_number,
        role: assignment.role,
        startedAt: access.identity?.service_started_at,
        status: assignment.is_approved ? "approved" : "pending",
        suffix,
      }),
      expiresAt: access.identity?.code_expires_at || null,
    });
  }
  if (access.isAdmin) identities.unshift({
    role: "admin",
    hostelId: null,
    code: formatStaffIdentityCode({
      personNumber: access.identity?.person_number,
      role: "admin",
      startedAt: access.identity?.service_started_at,
      status: "approved",
      suffix: access.adminAssignment.rank_number,
    }),
    expiresAt: access.identity?.code_expires_at || null,
    rankNumber: access.adminAssignment.rank_number,
  });
  return NextResponse.json({
    role,
    roles: access.isAdmin ? ["admin"] : roles,
    identities,
  }, { headers: { "Cache-Control": "no-store" } });
}
