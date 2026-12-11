"use client";

import ProfileAvatar from "./profile-avatar";

export default function StudentProfileDialog({ profile, onClose }) {
  if (!profile) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#061329]/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="student-profile-heading" className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl">
        <div className="h-24 bg-gradient-to-r from-navy to-blue-900" />
        <button type="button" aria-label="Close profile" onClick={onClose} className="absolute right-4 top-3 rounded-full bg-white/15 px-2 text-2xl text-white hover:bg-white/25">×</button>
        <div className="-mt-12 px-6 pb-6">
          <ProfileAvatar name={profile.full_name} src={profile.avatar_url} size="h-20 w-20" className="border-4 border-white" />
          <h2 id="student-profile-heading" className="mt-3 text-xl font-bold">{profile.full_name || "BU Nest student"}</h2>
          <p className="text-sm font-semibold text-blue-800">@{profile.username || "student"}</p>
          <p className="mt-4 whitespace-pre-line break-words text-sm leading-relaxed text-slate-600">{profile.bio || "This student hasn’t added a bio yet."}</p>
          <dl className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <div><dt className="text-xs text-slate-500">Hostel</dt><dd className="mt-0.5 font-semibold">{profile.hostel_name || "Not listed"}</dd></div>
            <div><dt className="text-xs text-slate-500">Room</dt><dd className="mt-0.5 font-semibold">{profile.room_number || "Not assigned"}</dd></div>
            {profile.admission_year && <div><dt className="text-xs text-slate-500">Admission year</dt><dd className="mt-0.5 font-semibold">{profile.admission_year}</dd></div>}
          </dl>
        </div>
      </section>
    </div>
  );
}
