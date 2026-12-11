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
  if (!userId || !hostelId || !["manager", "secretary"].includes(role)) {
    return apiError("Choose a student, hostel, and valid staff role.", 400);
  }

  const [{ data: student, error: studentError }, { data: hostel, error: hostelError }] = await Promise.all([
    context.admin.from("student_profiles").select("id").eq("id", userId).maybeSingle(),
    context.admin.from("hostels").select("id").eq("id", hostelId).maybeSingle(),
  ]);
  if (studentError || hostelError) {
    console.error("BU Nest staff assignment validation failed:", studentError?.message || hostelError?.message);
    return apiError("Couldn't verify the student or hostel.", 503);
  }
  if (!student || !hostel) return apiError("Choose an existing student and hostel.", 400);

  const { error } = await context.admin.from("hostel_staff")
    .upsert({ user_id: userId, hostel_id: hostelId, role }, { onConflict: "user_id,hostel_id" });
  if (error) {
    console.error("BU Nest staff role assignment failed:", error.message);
    return apiError("Couldn't assign this staff role.", 503);
  }

  return NextResponse.json({ assigned: true }, { headers: { "Cache-Control": "no-store" } });
}
