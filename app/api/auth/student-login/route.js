import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const noStore = { "Cache-Control": "no-store" };

function errorResponse(message, status) {
  return NextResponse.json({ error: message }, { status, headers: noStore });
}

export async function POST(request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return errorResponse("BU Nest account-number sign-in is not configured on the server.", 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Enter a valid BU Nest number and password.", 400);
  }

  const studentId = typeof body.studentId === "string" ? body.studentId.trim().toUpperCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!/^BU\d{9}$/.test(studentId) || !password) {
    return errorResponse("Enter a valid BU Nest number and password.", 400);
  }

  const forwardedIp = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for") || "unknown";
  const ip = forwardedIp.split(",")[0].trim();
  const bucket = createHash("sha256").update(ip).digest("hex");
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const publicClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: allowed, error: limitError } = await admin.rpc("consume_student_login_attempt", { p_bucket: bucket });
  if (limitError) {
    console.error("BU Nest sign-in rate limit failed:", limitError.message);
    return errorResponse("Sign-in is temporarily unavailable. Please try again.", 503);
  }
  if (!allowed) return errorResponse("Too many sign-in attempts. Please wait a few minutes.", 429);

  const { data: profile, error: profileError } = await admin
    .from("student_profiles")
    .select("id")
    .eq("student_id", studentId)
    .maybeSingle();

  if (profileError) {
    console.error("BU Nest account lookup failed:", profileError.message);
    return errorResponse("Sign-in is temporarily unavailable. Please try again.", 503);
  }
  if (!profile) return errorResponse("Invalid BU Nest number or password.", 401);

  const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
  if (authUserError) {
    console.error("BU Nest account email lookup failed:", authUserError.message);
    return errorResponse("Sign-in is temporarily unavailable. Please try again.", 503);
  }
  if (!authUser.user?.email) return errorResponse("Invalid BU Nest number or password.", 401);

  const { data, error } = await publicClient.auth.signInWithPassword({
    email: authUser.user.email,
    password,
  });

  if (error || !data.session) return errorResponse("Invalid BU Nest number or password.", 401);

  return NextResponse.json(
    {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    },
    { headers: noStore },
  );
}
