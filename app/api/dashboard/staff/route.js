import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can assign hostel staff.", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Choose a student, hostel, and staff role.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Choose a student, hostel, and staff role.", 400);
  }
  const userId = typeof body.userId === "string" ? body.userId : "";
  const hostelId = typeof body.hostelId === "string" ? body.hostelId : "";
  const role = body.role;
  const rankNumber = Number(body.rankNumber);
  if (!userId || !["admin", "manager", "secretary"].includes(role)
    || (role === "admin" && (!Number.isInteger(rankNumber) || rankNumber < 1 || rankNumber > 10))
    || (role !== "admin" && !hostelId)) {
    return apiError("Choose an existing student and provide a valid role, rank, or hostel.", 400);
  }

  const { data: student, error: studentError } = await context.admin.from("student_profiles")
    .select("id").eq("id", userId).maybeSingle();
  if (studentError) {
    console.error("BU Nest staff assignment validation failed:", studentError.message);
    return apiError("Couldn't verify the student or hostel.", 503);
  }
  if (!student) return apiError("Choose an existing student account.", 400);

  if (role === "admin") {
    const { error } = await context.admin.from("admin_users")
      .upsert({ user_id: userId, rank_number: rankNumber, assigned_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) {
      console.error("BU Nest administrator assignment failed:", error.message);
      return apiError("Couldn't assign this administrator role.", 503);
    }
    return NextResponse.json({ assigned: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const { data: hostel, error: hostelError } = await context.admin.from("hostels")
    .select("id, is_verified, is_archived").eq("id", hostelId).maybeSingle();
  if (hostelError) {
    console.error("BU Nest staff hostel validation failed:", hostelError.message);
    return apiError("Couldn't verify the student or hostel.", 503);
  }
  if (!hostel || hostel.is_archived) return apiError("Choose an active hostel.", 400);

  const { error } = await context.admin.from("hostel_staff")
    .upsert({
      user_id: userId,
      hostel_id: hostelId,
      role,
      supervisor_user_id: context.user.id,
      is_approved: true,
      assigned_at: new Date().toISOString(),
    }, { onConflict: "user_id,hostel_id" });
  if (error) {
    console.error("BU Nest staff role assignment failed:", error.message);
    return apiError("Couldn't assign this staff role.", 503);
  }

  return NextResponse.json({ assigned: true }, { headers: { "Cache-Control": "no-store" } });
}
