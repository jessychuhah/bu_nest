import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const noStore = { "Cache-Control": "no-store" };

function apiError(message, status, extra = {}) {
  return NextResponse.json({ error: message, ...extra }, { status, headers: noStore });
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return apiError("Support is not configured yet.", 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter your name, email, phone number, and message.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter your name, email, phone number, and message.", 400);
  }
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (fullName.length < 2 || fullName.length > 120
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
    || phone.length < 5 || phone.length > 32
    || message.length < 1 || message.length > 2000) {
    return apiError("Check your name, email, phone number, and message.", 400);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: supportRequest, error: insertError } = await admin.from("support_requests")
    .insert({ full_name: fullName, email, phone, message })
    .select("id, created_at")
    .single();
  if (insertError) {
    console.error("BU Nest support request could not be saved:", insertError.message);
    return apiError("We couldn't save your support message. Please try again.", 503);
  }

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const supportEmail = process.env.SUPPORT_EMAIL;
  if (!resendKey || !from || !supportEmail) {
    return apiError("Your support request was saved, but admin email notification is not configured.", 503, {
      requestId: supportRequest.id,
    });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [supportEmail],
        reply_to: email,
        subject: `BU Nest support request from ${fullName}`,
        html: `<div style="font-family:Arial,sans-serif">
          <h2>BU Nest support request</h2>
          <p><strong>Name:</strong> ${escapeHtml(fullName)}</p>
          <p><strong>Email:</strong> ${escapeHtml(email)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(phone)}</p>
          <p><strong>Reference:</strong> ${escapeHtml(supportRequest.id)}</p>
          <p><strong>Message:</strong></p><p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>
        </div>`,
      }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      console.error("BU Nest support email failed:", result.message || response.status);
      return apiError("Your support request was saved, but admin notification failed. Please try again later.", 503, {
        requestId: supportRequest.id,
      });
    }
  } catch (error) {
    console.error("BU Nest support email request failed:", error.message);
    return apiError("Your support request was saved, but admin notification failed. Please try again later.", 503, {
      requestId: supportRequest.id,
    });
  }

  return NextResponse.json({ requestId: supportRequest.id, sent: true }, { status: 201, headers: noStore });
}
