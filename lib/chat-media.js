import { S3Client } from "@aws-sdk/client-s3";

const fileTypes = new Map([
  ["image/jpeg", { extension: "jpg", validate: (bytes) => bytes.length >= 3 && bytes.subarray(0, 3).toString("hex") === "ffd8ff" }],
  ["image/png", { extension: "png", validate: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" }],
  ["image/webp", { extension: "webp", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" }],
  ["image/gif", { extension: "gif", validate: (bytes) => ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6)) }],
  ["video/mp4", { extension: "mp4", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp" }],
  ["video/quicktime", { extension: "mov", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp" }],
  ["video/webm", { extension: "webm", validate: (bytes) => bytes.length >= 4 && bytes.subarray(0, 4).toString("hex") === "1a45dfa3" }],
  ["audio/mpeg", { extension: "mp3", validate: (bytes) => bytes.length >= 3 && (bytes.toString("ascii", 0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) }],
  ["audio/wav", { extension: "wav", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE" }],
  ["audio/x-wav", { extension: "wav", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE" }],
  ["audio/ogg", { extension: "ogg", validate: (bytes) => bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "OggS" }],
  ["audio/aac", { extension: "aac", validate: (bytes) => bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0 }],
  ["audio/mp4", { extension: "m4a", validate: (bytes) => bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp" }],
  ["application/pdf", { extension: "pdf", validate: (bytes) => bytes.length >= 5 && bytes.toString("ascii", 0, 5) === "%PDF-" }],
  ["text/plain", { extension: "txt", validate: (bytes) => !bytes.includes(0) }],
  ["text/csv", { extension: "csv", validate: (bytes) => !bytes.includes(0) }],
  ["application/msword", { extension: "doc", validate: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" }],
  ["application/vnd.ms-excel", { extension: "xls", validate: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" }],
  ["application/vnd.ms-powerpoint", { extension: "ppt", validate: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" }],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", { extension: "docx", validate: (bytes) => bytes.length >= 4 && bytes.subarray(0, 4).toString("hex") === "504b0304" }],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", { extension: "xlsx", validate: (bytes) => bytes.length >= 4 && bytes.subarray(0, 4).toString("hex") === "504b0304" }],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", { extension: "pptx", validate: (bytes) => bytes.length >= 4 && bytes.subarray(0, 4).toString("hex") === "504b0304" }],
]);

export const maximumChatFileSize = 25 * 1024 * 1024;
export const maximumChatFilesPerMessage = 8;
export const maximumChatMessageUploadSize = 50 * 1024 * 1024;

export function getChatFileType(mimeType) {
  return fileTypes.get(mimeType);
}

export function validateChatFile(file, bytes) {
  const type = getChatFileType(file.type);
  if (!type) return "This file type isn’t supported. Share an image, video, audio file, PDF, text, or Office document.";
  if (!type.validate(bytes)) return "The selected file doesn’t match its file type.";
  return "";
}

export function sanitizeChatFileName(name) {
  return String(name || "")
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 255) || "shared-file";
}

export function createChatR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) return null;

  return {
    bucketName,
    client: new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}
