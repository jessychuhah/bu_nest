import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import {
  createChatR2Client,
  getChatFileType,
  maximumChatFileSize,
  maximumChatFilesPerMessage,
  maximumChatMessageUploadSize,
  sanitizeChatFileName,
  validateChatFile,
} from "../../../../lib/chat-media";
import { apiError, getRequestContext } from "../../../../lib/server-auth";

const messageTypes = new Set(["text", "attachment", "contact", "poll", "question", "sticker"]);

async function removeUploadedObjects(client, bucketName, objectKeys) {
  const results = await Promise.all(objectKeys.map(async (key) => {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
      return null;
    } catch (error) {
      return { key, message: error.message };
    }
  }));
  results.filter(Boolean).forEach((failure) => {
    console.error("BU Nest chat upload cleanup failed:", failure.key, failure.message);
  });
}

function isValidEmail(email) {
  return !email || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  let form;
  try {
    form = await request.formData();
  } catch {
    return apiError("Send a valid chat message.", 400);
  }

  const roomId = typeof form.get("roomId") === "string" ? form.get("roomId") : "";
  const rawContent = typeof form.get("content") === "string" ? form.get("content").trim() : "";
  let messageType = typeof form.get("messageType") === "string" ? form.get("messageType") : "text";
  const metadataValue = form.get("metadata");
  let metadata = {};
  if (typeof metadataValue === "string" && metadataValue) {
    try {
      metadata = JSON.parse(metadataValue);
    } catch {
      return apiError("Chat message details are invalid.", 400);
    }
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)
    || !messageTypes.has(messageType) || !metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return apiError("Choose a valid chat room and message type.", 400);
  }

  const { data: canAccess, error: accessError } = await context.admin.rpc("can_access_chat_room_for_user", {
    p_room_id: roomId,
    p_user_id: context.user.id,
  });
  if (accessError) {
    console.error("BU Nest chat room permission check failed:", accessError.message);
    return apiError("Couldn't verify access to this chat.", 503);
  }
  if (!canAccess) return apiError("You don't have access to this chat room.", 403);

  const files = form.getAll("files").filter((file) => file instanceof File);
  if (form.getAll("files").some((file) => !(file instanceof File))) {
    return apiError("Choose valid files to share.", 400);
  }
  if (files.length > maximumChatFilesPerMessage) {
    return apiError(`Share no more than ${maximumChatFilesPerMessage} files in one message.`, 400);
  }
  if (messageType === "text" && files.length) messageType = "attachment";
  if (messageType === "attachment" && !files.length) {
    return apiError("Choose at least one file to attach.", 400);
  }

  let content = rawContent;
  if (messageType === "attachment" && !content) content = "Shared attachments";
  if (messageType === "contact") {
    const name = typeof metadata.name === "string" ? metadata.name.trim() : "";
    const phone = typeof metadata.phone === "string" ? metadata.phone.trim() : "";
    const email = typeof metadata.email === "string" ? metadata.email.trim().toLowerCase() : "";
    if (name.length < 2 || name.length > 120 || phone.length < 5 || phone.length > 32 || !isValidEmail(email)) {
      return apiError("Enter a contact name and valid phone number. Email is optional.", 400);
    }
    metadata = { name, phone, email };
    content = `Contact shared: ${name}`;
  } else if (messageType === "poll") {
    const options = Array.isArray(metadata.options)
      ? metadata.options.map((option) => typeof option === "string" ? option.trim() : "")
      : [];
    const uniqueOptions = new Set(options.map((option) => option.toLowerCase()));
    if (!content || content.length > 4000 || options.length < 2 || options.length > 6
      || options.some((option) => !option || option.length > 100) || uniqueOptions.size !== options.length) {
      return apiError("A poll needs a question and 2–6 unique options, each no longer than 100 characters.", 400);
    }
    metadata = { options };
  } else if (messageType === "question") {
    if (!content || content.length > 4000) return apiError("Write a question before sending it.", 400);
    metadata = {};
  } else if (messageType === "sticker") {
    if (!content || content.length > 40 || files.length) return apiError("Choose a valid sticker.", 400);
    metadata = {};
  } else if (messageType === "text" || messageType === "attachment") {
    if (!content || content.length > 4000) return apiError("Write a message up to 4,000 characters.", 400);
    metadata = {};
  }

  const validatedFiles = [];
  let totalSize = 0;
  for (const file of files) {
    const name = sanitizeChatFileName(file.name);
    if (!file.size || file.size > maximumChatFileSize || name.length > 255) {
      return apiError("Each shared file must be smaller than 25 MB.", 400);
    }
    totalSize += file.size;
    if (totalSize > maximumChatMessageUploadSize) {
      return apiError("The combined file size must be 50 MB or less.", 400);
    }
    const type = getChatFileType(file.type);
    if (!type) return apiError("This file type isn’t supported. Share an image, video, audio file, PDF, text, or Office document.", 400);
    let bytes;
    try {
      bytes = Buffer.from(await file.arrayBuffer());
    } catch (error) {
      console.error("BU Nest chat file read failed:", error.message);
      return apiError("Couldn't read one of the selected chat files.", 400);
    }
    const validationError = validateChatFile(file, bytes);
    if (validationError) return apiError(validationError, 400);
    validatedFiles.push({ file, name, type, bytes });
  }

  let r2 = null;
  const uploadedKeys = [];
  const storedAttachments = [];
  if (validatedFiles.length) {
    r2 = createChatR2Client();
    if (!r2) return apiError("R2 chat storage is not configured.", 503);

    try {
      for (const item of validatedFiles) {
        const key = `chat/${context.user.id}/${randomUUID()}.${item.type.extension}`;
        const safeAsciiName = item.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
        await r2.client.send(new PutObjectCommand({
          Bucket: r2.bucketName,
          Key: key,
          Body: item.bytes,
          ContentType: item.file.type,
          ContentDisposition: `attachment; filename="${safeAsciiName}"`,
          CacheControl: "private, no-store",
        }));
        uploadedKeys.push(key);
        storedAttachments.push({
          room_id: roomId,
          uploader_id: context.user.id,
          storage_key: key,
          original_name: item.name,
          mime_type: item.file.type,
          size_bytes: item.file.size,
        });
      }
    } catch (error) {
      await removeUploadedObjects(r2.client, r2.bucketName, uploadedKeys);
      console.error("BU Nest chat file upload failed:", error.message);
      return apiError("Couldn't upload the selected chat files.", 503);
    }
  }

  let attachmentReferences = [];
  if (storedAttachments.length) {
    const { data: attachmentRows, error: attachmentError } = await context.admin
      .from("chat_attachments").insert(storedAttachments)
      .select("id, original_name, mime_type, size_bytes");
    if (attachmentError) {
      await removeUploadedObjects(r2.client, r2.bucketName, uploadedKeys);
      console.error("BU Nest chat attachment records failed:", attachmentError.message);
      return apiError("Files were uploaded but couldn't be attached to the chat.", 503);
    }
    attachmentReferences = (attachmentRows || []).map((attachment) => ({
      id: attachment.id,
      name: attachment.original_name,
      mimeType: attachment.mime_type,
      sizeBytes: Number(attachment.size_bytes),
    }));
  }

  const { data: message, error: messageError } = await context.admin
    .from("chat_messages")
    .insert({
      room_id: roomId,
      sender_id: context.user.id,
      content,
      message_type: messageType,
      metadata,
      attachments: attachmentReferences,
    })
    .select("id, room_id, sender_id, content, message_type, metadata, attachments, created_at")
    .single();
  if (messageError) {
    if (r2 && uploadedKeys.length) {
      const { error: attachmentCleanupError } = await context.admin.from("chat_attachments")
        .delete().in("storage_key", uploadedKeys);
      if (attachmentCleanupError) {
        console.error("BU Nest chat attachment record cleanup failed:", attachmentCleanupError.message);
      }
      await removeUploadedObjects(r2.client, r2.bucketName, uploadedKeys);
    }
    console.error("BU Nest chat message creation failed:", messageError.message);
    return apiError("Couldn't send this chat message.", 503);
  }

  return NextResponse.json({ message }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
