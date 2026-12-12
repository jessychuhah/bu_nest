import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { apiError, getRequestContext } from "../../../../lib/server-auth";

const ratingFields = [
  ["safety", "p_safety"],
  ["cleanliness", "p_cleanliness"],
  ["waterPower", "p_water_power"],
  ["internet", "p_internet"],
  ["campusAccess", "p_campus_access"],
  ["valueForMoney", "p_value_for_money"],
];

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter a check-in code and all six ratings.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter a check-in code and all six ratings.", 400);
  }

  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const hostelId = typeof body.hostelId === "string" ? body.hostelId.trim() : "";
  if (!/^BN-[0-9A-F]{32}$/.test(code) || !hostelId || hostelId.length > 100) {
    return apiError("Enter a valid one-time hostel check-in code.", 400);
  }

  const ratings = {};
  for (const [field, argument] of ratingFields) {
    const value = Number(body[field]);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      return apiError("Each campus-priority rating must be a whole number from 1 to 5.", 400);
    }
    ratings[argument] = value;
  }

  const { data: booking, error: bookingError } = await context.admin
    .from("semester_bookings")
    .select("id, room:rooms!inner(hostel_id)")
    .eq("student_id", context.user.id)
    .eq("status", "approved")
    .eq("room.hostel_id", hostelId)
    .limit(1)
    .maybeSingle();
  if (bookingError) {
    console.error("BU Nest check-in booking validation failed:", bookingError.message);
    return apiError("Couldn't verify that you are a resident of this hostel.", 503);
  }
  if (!booking) return apiError("Only students with an approved booking at this hostel can rate it.", 403);

  const codeHash = createHash("sha256").update(code).digest("hex");
  const { data: ratingId, error: ratingError } = await context.admin.rpc("submit_hostel_rating", {
    p_code_hash: codeHash,
    p_hostel_id: hostelId,
    p_student_id: context.user.id,
    ...ratings,
  });
  if (ratingError) {
    if (ratingError.message.includes("already been used") || ratingError.message.includes("invalid")) {
      return apiError("This check-in code is invalid or has already been used.", 409);
    }
    console.error("BU Nest live rating submission failed:", ratingError.message);
    return apiError("Couldn't save your rating.", 503);
  }

  return NextResponse.json({ ratingId }, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
