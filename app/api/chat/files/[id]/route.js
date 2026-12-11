import { GetObjectCommand } from "@aws-sdk/client-s3";
import { apiError, getRequestContext } from "../../../../../lib/server-auth";
import { createChatR2Client, sanitizeChatFileName } from "../../../../../lib/chat-media";

export async function GET(request, { params }) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const { id } = await params;
  const { data: attachment, error: attachmentError } = await context.admin
    .from("chat_attachments")
    .select("id, room_id, storage_key, original_name, mime_type, size_bytes")
    .eq("id", id)
    .maybeSingle();
  if (attachmentError) {
    console.error("BU Nest chat attachment lookup failed:", attachmentError.message);
    return apiError("Couldn't load this chat file.", 503);
  }
  if (!attachment) return apiError("Chat file not found.", 404);

  const { data: canAccess, error: accessError } = await context.admin.rpc("can_access_chat_room_for_user", {
    p_room_id: attachment.room_id,
    p_user_id: context.user.id,
  });
  if (accessError) {
    console.error("BU Nest chat file access check failed:", accessError.message);
    return apiError("Couldn't verify access to this chat file.", 503);
  }
  if (!canAccess) return apiError("You don't have access to this chat file.", 403);

  const r2 = createChatR2Client();
  if (!r2) return apiError("R2 chat storage is not configured.", 503);

  try {
    const object = await r2.client.send(new GetObjectCommand({
      Bucket: r2.bucketName,
      Key: attachment.storage_key,
    }));
    if (!object.Body) return apiError("This chat file is unavailable.", 404);

    const safeName = sanitizeChatFileName(attachment.original_name);
    const asciiName = safeName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
    const isMedia = attachment.mime_type.startsWith("image/")
      || attachment.mime_type.startsWith("video/")
      || attachment.mime_type.startsWith("audio/");
    const headers = new Headers({
      "Content-Type": attachment.mime_type,
      "Content-Disposition": `${isMedia ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      "Content-Length": String(object.ContentLength || attachment.size_bytes),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    });
    return new Response(object.Body.transformToWebStream(), { status: 200, headers });
  } catch (error) {
    if (error.name === "NoSuchKey" || error.name === "NotFound") return apiError("This chat file is unavailable.", 404);
    console.error("BU Nest chat file retrieval failed:", error.message);
    return apiError("Couldn't download this chat file.", 503);
  }
}
