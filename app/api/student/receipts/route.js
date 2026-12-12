import { NextResponse } from "next/server";
import { apiError, getRequestContext } from "../../../../lib/server-auth";

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const { data: receipts, error } = await context.admin
    .from("payment_receipts")
    .select("id, receipt_number, barcode_value, student_name, student_number, student_email, hostel_name, room_number, semester_code, amount_ugx, payment_method, issued_at, email_sent_at, approved_by, approved_at")
    .eq("student_id", context.user.id)
    .order("issued_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("BU Nest student receipt load failed:", error.message);
    return apiError("Couldn't load your receipts.", 503);
  }

  return NextResponse.json({ receipts: receipts || [] }, { headers: { "Cache-Control": "no-store" } });
}
