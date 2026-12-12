import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

const maximumImageSize = 8 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", { extension: "jpg", signature: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }],
  ["image/png", { extension: "png", signature: (bytes) => bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" }],
  ["image/webp", { extension: "webp", signature: (bytes) => bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" }],
]);

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;

  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicBaseUrl) {
    return apiError("Cloudflare R2 image storage is not configured.", 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return apiError("Choose an image to upload.", 400);
  }
  const file = form.get("file");
  const category = form.get("category");
  const profileId = form.get("profileId");
  if (!(file instanceof File) || !["hostels", "rooms", "profiles"].includes(category)) {
    return apiError("Choose a valid hostel or room image.", 400);
  }
  if (category === "profiles" ? profileId !== context.user.id : !access.isAdmin) {
    return apiError(category === "profiles" ? "You can only upload images for your own profile." : "Only admins can upload public listing images.", 403);
  }
  if (file.size < 1 || file.size > maximumImageSize) {
    return apiError("Images must be smaller than 8 MB.", 400);
  }
  const type = allowedTypes.get(file.type);
  if (!type) return apiError("Use a JPEG, PNG, or WebP image.", 400);

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!type.signature(bytes)) return apiError("The uploaded file is not a valid image.", 400);

  let publicUrl;
  try {
    const baseUrl = new URL(publicBaseUrl);
    if (baseUrl.protocol !== "https:") return apiError("R2 public image URL must use HTTPS.", 503);
    const key = category === "profiles"
      ? `profiles/${context.user.id}/${randomUUID()}.${type.extension}`
      : `${category}/${randomUUID()}.${type.extension}`;
    const client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
    await client.send(new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: bytes,
      ContentType: file.type,
      CacheControl: "public, max-age=31536000, immutable",
    }));
    publicUrl = new URL(key, baseUrl.href.endsWith("/") ? baseUrl : `${baseUrl.href}/`).toString();
  } catch (error) {
    console.error("BU Nest R2 image upload failed:", error.message);
    return apiError("Couldn't upload this image to R2.", 503);
  }

  return NextResponse.json({ url: publicUrl }, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
