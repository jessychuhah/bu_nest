import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../../lib/server-auth";

export async function PATCH(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin) return apiError("Only admins can update room photos.", 403);

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter a valid image URL.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return apiError("Enter a valid image URL.", 400);
  const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const imageUrlSecondary = typeof body.imageUrlSecondary === "string" ? body.imageUrlSecondary.trim() : "";
  const value = imageUrl || imageUrlSecondary;
  if (!value.startsWith("https://") || value.length > 2048 || (imageUrl && imageUrlSecondary)) {
    return apiError("Provide one valid HTTPS room image at a time.", 400);
  }

  const updates = imageUrl ? { image_url: imageUrl } : { image_url_secondary: imageUrlSecondary };
  const { data, error } = await context.admin.from("rooms").update(updates)
    .eq("id", id).select("id, image_url, image_url_secondary").maybeSingle();
  if (error) {
    console.error("BU Nest room image update failed:", error.message);
    return apiError("Couldn't update this room photo.", 503);
  }
  if (!data) return apiError("Room not found.", 404);
  return NextResponse.json({ room: data }, { headers: { "Cache-Control": "no-store" } });
}
