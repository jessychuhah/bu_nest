"use client";

import { useEffect, useState } from "react";
import ProfileAvatar from "./profile-avatar";

export default function StudentProfileDialog({ profile, onClose, isOwnProfile = false, supabase, onProfileChange }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [coverPreview, setCoverPreview] = useState("");
  const [form, setForm] = useState({
    fullName: "",
    username: "",
    bio: "",
    roomNumber: "",
    gender: "prefer_not_to_say",
  });

  useEffect(() => {
    setForm({
      fullName: profile?.full_name || "",
      username: profile?.username || "",
      bio: profile?.bio || "",
      roomNumber: profile?.room_number || "",
      gender: profile?.gender || "prefer_not_to_say",
    });
    setEditing(false);
    setError("");
    setAvatarFile(null);
    setCoverFile(null);
  }, [profile]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  if (!profile) return null;

  async function saveProfile(event) {
    event.preventDefault();
    if (!supabase || !isOwnProfile) return;
    setSaving(true);
    setError("");
    const updates = {
      full_name: form.fullName.trim(),
      username: form.username.trim().toLowerCase(),
      bio: form.bio.trim(),
      room_number: form.roomNumber.trim() || null,
      gender: form.gender,
    };
    try {
      if (avatarFile || coverFile) {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(`Couldn't verify your sign-in: ${sessionError.message}`);
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("Your session expired. Sign in again.");

        for (const [file, field] of [[avatarFile, "avatar_url"], [coverFile, "cover_image_url"]]) {
          if (!file) continue;
          const form = new FormData();
          form.append("file", file);
          form.append("category", "profiles");
          form.append("profileId", profile.id);
          const response = await fetch("/api/media/upload", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: form,
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Couldn't upload your profile image.");
          updates[field] = result.url;
        }
      }

      const { data, error: saveError } = await supabase.from("student_profiles")
        .update(updates)
        .eq("id", profile.id)
        .select("full_name, username, bio, room_number, gender, avatar_url, cover_image_url")
        .single();
      if (saveError) {
        throw new Error(saveError.code === "23505" ? "That username is already in use." : `Couldn't save your profile: ${saveError.message}`);
      }
      onProfileChange?.({ ...profile, ...data });
      setEditing(false);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#061329]/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="student-profile-heading" className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl">
        <div className="h-24 bg-cover bg-center" style={{ backgroundImage: coverPreview ? `url('${coverPreview}')` : profile.cover_image_url ? `url('${profile.cover_image_url}')` : "linear-gradient(90deg, #071a33, #1e3a8a)" }} />
        <button type="button" aria-label="Close profile" onClick={onClose} className="absolute right-4 top-3 rounded-full bg-white/15 px-2 text-2xl text-white hover:bg-white/25">×</button>
        <div className="-mt-12 px-6 pb-6">
          <ProfileAvatar name={profile.full_name} src={avatarPreview || profile.avatar_url} size="h-20 w-20" className="border-4 border-white" />
          <h2 id="student-profile-heading" className="mt-3 text-xl font-bold">{profile.full_name || "BU Nest student"}</h2>
          <p className="text-sm font-semibold text-blue-800">@{profile.username || "student"}</p>
          {editing ? (
            <form onSubmit={saveProfile} className="mt-4 grid gap-3">
              <label className="text-xs font-semibold">Profile photo
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setAvatarFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
              </label>
              <label className="text-xs font-semibold">Profile background photo
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCoverFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
              </label>
              <label className="text-xs font-semibold">Full name
                <input required maxLength={120} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold">Chat username
                <input required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold">About you
                <textarea maxLength={500} rows="3" value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-3 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold">Room number
                <input maxLength={40} value={form.roomNumber} onChange={(event) => setForm({ ...form, roomNumber: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold">Gender
                <select value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal">
                  <option value="male">Male</option><option value="female">Female</option><option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </label>
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-gold px-4 py-2.5 text-sm font-bold text-navy disabled:opacity-50">{saving ? "Saving…" : "Save profile"}</button>
                <button type="button" disabled={saving} onClick={() => { setEditing(false); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
              </div>
            </form>
          ) : (
            <>
              <p className="mt-4 whitespace-pre-line break-words text-sm leading-relaxed text-slate-600">{profile.bio || "This student hasn’t added a bio yet."}</p>
          <dl className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <div><dt className="text-xs text-slate-500">Hostel</dt><dd className="mt-0.5 font-semibold">{profile.hostel_name || "Not listed"}</dd></div>
            <div><dt className="text-xs text-slate-500">Room</dt><dd className="mt-0.5 font-semibold">{profile.room_number || "Not assigned"}</dd></div>
            {profile.admission_year && <div><dt className="text-xs text-slate-500">Admission year</dt><dd className="mt-0.5 font-semibold">{profile.admission_year}</dd></div>}
            {isOwnProfile && <div><dt className="text-xs text-slate-500">Gender</dt><dd className="mt-0.5 font-semibold">{profile.gender === "male" ? "Male" : profile.gender === "female" ? "Female" : "Prefer not to say"}</dd></div>}
          </dl>
              {isOwnProfile && <button type="button" onClick={() => setEditing(true)} className="mt-4 w-full rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-950">Edit profile</button>}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
