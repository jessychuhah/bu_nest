import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../lib/server-auth";

export async function PATCH(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can edit public hostel listings.", 403);

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter valid hostel details.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter valid hostel details.", 400);
  }

  const updates = {};
  if (typeof body.imageUrl === "string") updates.image_url = body.imageUrl.trim();
  if (typeof body.name === "string") updates.name = body.name.trim();
  if (typeof body.landmark === "string") updates.landmark = body.landmark.trim();
  if (typeof body.description === "string") updates.description = body.description.trim();
  if (typeof body.contactPhone === "string") updates.contact_phone = body.contactPhone.trim();
  if (Array.isArray(body.facilities)) updates.facilities = body.facilities.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 20);
  if (typeof body.isVerified === "boolean") updates.is_verified = body.isVerified;

  if (!Object.keys(updates).length || Object.values(updates).some((value) => typeof value === "string" && value.length > 500)
    || (updates.image_url && (!updates.image_url.startsWith("https://") || updates.image_url.length > 2048))) {
    return apiError("Provide valid hostel fields to update.", 400);
  }

  const { data, error } = await context.admin.from("hostels").update(updates).eq("id", id)
    .select("id, name, code, landmark, image_url, description, contact_phone, facilities, is_verified").maybeSingle();
  if (error) {
    console.error("BU Nest hostel update failed:", error.message);
    return apiError("Couldn't update this hostel.", 503);
  }
  if (!data) return apiError("Hostel not found.", 404);
  return NextResponse.json({ hostel: data }, { headers: { "Cache-Control": "no-store" } });
}
