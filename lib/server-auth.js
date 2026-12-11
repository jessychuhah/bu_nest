import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const noStore = { "Cache-Control": "no-store" };

export function apiError(message, status) {
  return NextResponse.json({ error: message }, { status, headers: noStore });
}

export async function getRequestContext(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    return { error: apiError("BU Nest server services are not configured.", 503) };
  }

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return { error: apiError("Sign in to continue.", 401) };

  const verifier = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await verifier.auth.getUser(token);
  if (error || !data.user) return { error: apiError("Your session is invalid. Sign in again.", 401) };

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return { admin, user: data.user };
}

export async function getStaffAccess(admin, userId) {
  const [{ data: adminAssignment, error: adminError }, { data: assignments, error: staffError }] = await Promise.all([
    admin.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
    admin.from("hostel_staff").select("hostel_id, role").eq("user_id", userId),
  ]);

  if (adminError || staffError) {
    console.error("BU Nest staff access lookup failed:", adminError?.message || staffError?.message);
    return { error: apiError("Couldn't verify staff access.", 503) };
  }

  return {
    isAdmin: Boolean(adminAssignment),
    assignments: assignments || [],
  };
}
