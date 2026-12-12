import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

const noStore = { "Cache-Control": "no-store" };

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;
  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can search all payment receipts.", 403);

  const search = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (search.length < 2 || search.length > 64 || !/^[a-z0-9-]+$/i.test(search)) {
    return apiError("Enter a barcode, receipt number, or BU Nest student number.", 400);
  }
  const { data: receipts, error } = await context.admin.from("payment_receipts")
    .select("id, receipt_number, barcode_value, student_name, student_number, student_email, hostel_name, room_number, semester_code, amount_ugx, payment_method, issued_at, email_sent_at, approved_by, approved_at")
    .or(`barcode_value.ilike.%${search}%,receipt_number.ilike.%${search}%,student_number.ilike.%${search}%`)
    .order("issued_at", { ascending: false })
    .limit(30);
  if (error) {
    console.error("BU Nest admin receipt search failed:", error.message);
    return apiError("Couldn't search payment receipts.", 503);
  }
  return NextResponse.json({ receipts: receipts || [] }, { headers: noStore });
}

export async function PATCH(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;
  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can approve official receipts.", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Choose a receipt to approve.", 400);
  }
  const receiptId = typeof body?.receiptId === "string" ? body.receiptId : "";
  if (body?.action !== "approve" || !/^[0-9a-f-]{36}$/i.test(receiptId)) {
    return apiError("Choose a valid receipt to approve.", 400);
  }
  const { data: receipt, error } = await context.admin.from("payment_receipts")
    .update({ approved_by: context.user.id, approved_at: new Date().toISOString() })
    .eq("id", receiptId)
    .select("id, receipt_number, barcode_value, approved_by, approved_at")
    .maybeSingle();
  if (error) {
    console.error("BU Nest receipt approval failed:", error.message);
    return apiError("Couldn't approve this receipt.", 503);
  }
  if (!receipt) return apiError("Receipt not found.", 404);
  return NextResponse.json({ receipt }, { headers: noStore });
}

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  const secretaryAssignments = access.assignments.filter((assignment) => assignment.role === "secretary");
  if (!access.isAdmin && secretaryAssignments.length === 0) {
    return apiError("Only admins or hostel secretaries can issue payment receipts.", 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter the student's name, BU Nest number, and amount.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter the student's name, BU Nest number, and amount.", 400);
  }

  const studentName = typeof body.studentName === "string" ? body.studentName.trim() : "";
  const studentNumber = typeof body.studentNumber === "string" ? body.studentNumber.trim().toUpperCase() : "";
  const amountUgx = Number(body.amountUgx);
  if (!studentName || studentName.length > 120 || !/^BU\d{9}$/.test(studentNumber)
    || !Number.isSafeInteger(amountUgx) || amountUgx < 1 || amountUgx > 1000000000) {
    return apiError("Enter a valid student name, BU Nest number, and whole-number UGX amount.", 400);
  }

  const { data: student, error: studentError } = await context.admin
    .from("student_profiles")
    .select("id, student_id, full_name, hostel_id")
    .eq("student_id", studentNumber)
    .maybeSingle();
  if (studentError) {
    console.error("BU Nest receipt student lookup failed:", studentError.message);
    return apiError("Couldn't verify the student.", 503);
  }
  if (!student || student.full_name.trim().toLowerCase() !== studentName.toLowerCase()) {
    return apiError("The student name and BU Nest number do not match an account.", 400);
  }

  const { data: authUser, error: authError } = await context.admin.auth.admin.getUserById(student.id);
  if (authError || !authUser.user?.email) {
    console.error("BU Nest receipt email lookup failed:", authError?.message || "No email address is associated with the account.");
    return apiError("Couldn't find a delivery email for this student.", 503);
  }

  const assignments = access.isAdmin ? [] : secretaryAssignments.map((assignment) => assignment.hostel_id);
  const { data: candidates, error: bookingsError } = await context.admin
    .from("semester_bookings")
    .select("id, semester_code, status, payment_status, created_at, room:rooms!inner(hostel_id, room_number)")
    .eq("student_id", student.id)
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false });
  if (bookingsError) {
    console.error("BU Nest receipt booking lookup failed:", bookingsError.message);
    return apiError("Couldn't load the student's booking details.", 503);
  }

  const eligibleBookings = (candidates || []).filter((booking) =>
    booking.payment_status !== "paid"
      && (access.isAdmin || assignments.includes(booking.room.hostel_id)));
  const booking = eligibleBookings[0] || null;
  const hostelId = booking?.room.hostel_id || student.hostel_id;
  if (!access.isAdmin && !assignments.includes(hostelId)) {
    return apiError("This student is not assigned to a hostel you manage.", 403);
  }

  const { data: hostel, error: hostelError } = await context.admin
    .from("hostels").select("id, name").eq("id", hostelId).maybeSingle();
  if (hostelError || !hostel) {
    console.error("BU Nest receipt hostel lookup failed:", hostelError?.message || "Hostel not found.");
    return apiError("Couldn't load the student's hostel.", 503);
  }

  const { data: receiptId, error: receiptError } = await context.admin.rpc("issue_payment_receipt", {
    p_student_id: student.id,
    p_booking_id: booking?.id || null,
    p_student_name: student.full_name,
    p_student_number: student.student_id,
    p_student_email: authUser.user.email,
    p_hostel_id: hostel.id,
    p_hostel_name: hostel.name,
    p_room_number: booking?.room.room_number || null,
    p_semester_code: booking?.semester_code || null,
    p_amount_ugx: amountUgx,
    p_issued_by: context.user.id,
  });
  if (receiptError || !receiptId) {
    console.error("BU Nest payment receipt creation failed:", receiptError?.message || "No receipt ID was returned.");
    return apiError("Couldn't issue this receipt. No receipt was recorded.", 503);
  }

  const { data: receipt, error: receiptLookupError } = await context.admin
    .from("payment_receipts").select("*").eq("id", receiptId).single();
  if (receiptLookupError || !receipt) {
    console.error("BU Nest receipt lookup after creation failed:", receiptLookupError?.message || "Receipt not found.");
    return apiError("Receipt was recorded, but its details could not be loaded for email or download.", 503);
  }

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  let emailSent = false;
  let emailError = "";
  if (!resendKey || !from) {
    emailError = "Receipt saved, but email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.";
  } else {
    const receiptHtml = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#162a49">
          <img src="${escapeHtml(new URL("/images/bu-nest-seal.jpg", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").toString())}" alt="BU Nest official seal" width="120">
        <h1>BU Nest payment receipt</h1>
        <p><strong>Receipt:</strong> ${escapeHtml(receipt.receipt_number)}</p>
          <p><strong>Barcode:</strong> ${escapeHtml(receipt.barcode_value)}</p>
        <p><strong>Student:</strong> ${escapeHtml(receipt.student_name)} (${escapeHtml(receipt.student_number)})</p>
        <p><strong>Hostel:</strong> ${escapeHtml(receipt.hostel_name)}</p>
        <p><strong>Room:</strong> ${escapeHtml(receipt.room_number || "Not assigned")}</p>
        <p><strong>Semester:</strong> ${escapeHtml(receipt.semester_code || "Not linked to a booking")}</p>
        <p><strong>Amount received:</strong> UGX ${Number(receipt.amount_ugx).toLocaleString("en-UG")}</p>
        <p><strong>Received:</strong> ${escapeHtml(new Date(receipt.issued_at).toLocaleString())}</p>
        <p>Keep this email as proof of payment.</p>
      </div>`;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [receipt.student_email],
          subject: `BU Nest payment receipt ${receipt.receipt_number}`,
          html: receiptHtml,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        emailError = typeof result.message === "string" ? result.message : "Resend could not deliver the receipt email.";
      } else {
        emailSent = true;
      }
    } catch (error) {
      emailError = "Resend could not be reached to deliver the receipt email.";
    }
  }

  if (emailSent) {
    const { error: emailUpdateError } = await context.admin
      .from("payment_receipts").update({ email_sent_at: new Date().toISOString() }).eq("id", receipt.id);
    if (emailUpdateError) {
      console.error("BU Nest receipt email status update failed:", emailUpdateError.message);
      emailError = "Email was sent, but its delivery status could not be saved.";
    }
  } else {
    console.error("BU Nest receipt email failed:", emailError);
  }

  let bookingPaymentStatus = "";
  let bookingPaymentError = "";
  if (booking) {
    const { data: updatedBooking, error: updatedBookingError } = await context.admin
      .from("semester_bookings").select("payment_status").eq("id", booking.id).single();
    if (updatedBookingError) {
      console.error("BU Nest receipt booking status lookup failed:", updatedBookingError.message);
      bookingPaymentError = "The receipt was recorded, but the booking payment status could not be refreshed.";
    } else {
      bookingPaymentStatus = updatedBooking.payment_status;
    }
  }

  return NextResponse.json({
    receipt,
    emailSent,
    emailError,
    bookingPaymentStatus,
    bookingPaymentError,
  }, { status: 201, headers: noStore });
}
