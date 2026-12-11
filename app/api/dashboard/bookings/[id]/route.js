import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../lib/server-auth";

export async function PATCH(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && access.assignments.length === 0) return apiError("Staff access is required.", 403);

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter a valid booking update.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return apiError("Enter a valid booking update.", 400);
  const updates = {};
  if (["approved", "rejected"].includes(body.status)) {
    updates.status = body.status;
    updates.reviewed_at = new Date().toISOString();
  }
  if (["pending", "paid"].includes(body.paymentStatus)) {
    updates.payment_status = body.paymentStatus;
    updates.paid_at = body.paymentStatus === "paid" ? new Date().toISOString() : null;
    updates.paid_by = body.paymentStatus === "paid" ? context.user.id : null;
  }
  if (!Object.keys(updates).length) return apiError("Choose a valid booking or payment status.", 400);

  const { data: booking, error: bookingError } = await context.admin.from("semester_bookings")
    .select("id, room:rooms!inner(hostel_id)")
    .eq("id", id).maybeSingle();
  if (bookingError) {
    console.error("BU Nest booking permission lookup failed:", bookingError.message);
    return apiError("Couldn't verify this booking.", 503);
  }
  if (!booking) return apiError("Booking not found.", 404);
  const canManage = access.isAdmin || access.assignments.some((assignment) =>
    assignment.hostel_id === booking.room.hostel_id && ["manager", "secretary"].includes(assignment.role));
  if (!canManage) return apiError("You cannot update bookings for this hostel.", 403);

  const { data, error } = await context.admin.from("semester_bookings").update(updates)
    .eq("id", id)
    .select("id, status, payment_status, paid_at, reviewed_at")
    .single();
  if (error) {
    console.error("BU Nest booking update failed:", error.message);
    return apiError("Couldn't update this booking.", 503);
  }
  return NextResponse.json({ booking: data }, { headers: { "Cache-Control": "no-store" } });
}
