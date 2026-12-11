import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  const secretaryAssignments = access.assignments.filter((assignment) => assignment.role === "secretary");
  if (!access.isAdmin && secretaryAssignments.length === 0) {
    return apiError("Only admins or hostel secretaries can register students.", 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter valid student registration details.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter valid student registration details.", 400);
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const hostelId = typeof body.hostelId === "string" ? body.hostelId : "";
  const admissionYear = Number(body.admissionYear);
  const roomNumber = typeof body.roomNumber === "string" ? body.roomNumber.trim() : "";
  const gender = body.gender;

  if (!fullName || fullName.length > 120 || !/^[a-z0-9_]{3,24}$/.test(username)
    || !bio || bio.length > 500 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !Number.isInteger(admissionYear) || admissionYear < 2000 || admissionYear > 2099
    || roomNumber.length > 40 || !["male", "female", "prefer_not_to_say"].includes(gender)) {
    return apiError("Check the student name, username, bio, email, admission year, room number, and gender.", 400);
  }

  if (!access.isAdmin && !secretaryAssignments.some((assignment) => assignment.hostel_id === hostelId)) {
    return apiError("Secretaries can only register students for their assigned hostels.", 403);
  }

  const { data: hostel, error: hostelError } = await context.admin
    .from("hostels").select("id, is_verified").eq("id", hostelId).maybeSingle();
  if (hostelError) {
    console.error("BU Nest student hostel lookup failed:", hostelError.message);
    return apiError("Couldn't verify the chosen hostel.", 503);
  }
  if (!hostel || !hostel.is_verified) return apiError("Choose an existing, approved hostel.", 400);

  const { data, error } = await context.admin.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: fullName,
      username,
      bio,
      room_number: roomNumber,
      hostel_id: hostelId,
      admission_year: admissionYear,
      gender,
    },
  });
  if (error || !data.user) {
    console.error("BU Nest student invitation failed:", error?.message || "Supabase returned no invited user.");
    return apiError(error?.message || "Couldn't register and invite this student.", 400);
  }

  const { data: student, error: studentError } = await context.admin
    .from("student_profiles")
    .select("id, student_id, full_name, username, hostel_id")
    .eq("id", data.user.id)
    .maybeSingle();
  if (studentError || !student) {
    console.error("BU Nest invited student profile lookup failed:", studentError?.message || "Profile not created.");
    return apiError("The invitation was sent, but the student number could not be loaded. Check Supabase Auth and retry after verifying the account.", 503);
  }

  return NextResponse.json({ student, inviteSent: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
