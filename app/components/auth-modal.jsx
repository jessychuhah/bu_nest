"use client";

import { useState } from "react";

export default function AuthModal({ mode, hostels, onClose, onModeChange, onSubmit }) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hostelId, setHostelId] = useState(hostels[0]?.id || "");
  const [admissionYear, setAdmissionYear] = useState(String(new Date().getFullYear()));
  const [gender, setGender] = useState("prefer_not_to_say");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [studentId, setStudentId] = useState("");
  const signingUp = mode === "signup";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (signingUp && !bio.trim()) {
      setError("Add a short bio to complete your student profile.");
      return;
    }
    setBusy(true);

    try {
      const result = await onSubmit({ mode, name, username, bio, roomNumber, email, password, hostelId, admissionYear, gender });
      if (result?.confirmationRequired) {
        setConfirmationRequired(true);
        setStudentId(result.studentId || "");
        setNotice("Check your inbox and spam folder for BU Nest’s verification email. Verify your email before signing in.");
      } else {
        onClose();
      }
    } catch (submitError) {
      setError(submitError.message || "We couldn't complete that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061329]/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="auth-heading" className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 text-slate-800 shadow-2xl">
        <button type="button" aria-label="Close" onClick={onClose} className="absolute right-4 top-3 text-2xl text-slate-500 hover:text-navy">×</button>
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-amber-100 text-xl">♟</span>
          <div>
            <h2 id="auth-heading" className="text-xl font-bold">{signingUp ? "Create your BU Nest account" : "Welcome back!"}</h2>
            <p className="text-xs text-slate-500">{signingUp ? "Register your student profile to use BU Nest features." : "Sign in with your email or BU Nest number."}</p>
          </div>
        </div>

        {confirmationRequired ? (
          <div className="space-y-4">
            <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>
            {studentId && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-center"><span className="block text-xs text-slate-600">Your BU Nest number</span><strong className="mt-1 block text-xl tracking-wider text-navy">{studentId}</strong></div>}
            <button type="button" onClick={onClose} className="w-full rounded-lg bg-gold py-2.5 text-sm font-bold text-navy">Done</button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            {signingUp ? (
              <>
                <label className="block text-xs font-semibold">Full name
                  <input required value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500" placeholder="Your name" />
                </label>
                <label className="block text-xs font-semibold">Chat username
                  <input required minLength="3" maxLength="24" pattern="[A-Za-z0-9_]+" value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} autoComplete="username" className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500" placeholder="e.g. jessychuhah" />
                  <span className="mt-1 block font-normal text-slate-500">3–24 letters, numbers, or underscores. This is shown in chats.</span>
                </label>
                <label className="block text-xs font-semibold">About you
                  <textarea required maxLength="500" value={bio} onChange={(event) => setBio(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-blue-500" rows="2" placeholder="A short introduction" />
                </label>
                <label className="block text-xs font-semibold">Gender
                  <select required value={gender} onChange={(event) => setGender(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal">
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold">Hostel for your BU Nest number
                  <select required value={hostelId} onChange={(event) => setHostelId(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal">
                    {hostels.map((hostel) => <option key={hostel.id} value={hostel.id}>{hostel.name} · {hostel.code}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-semibold">Room number <span className="font-normal text-slate-500">(if already assigned)</span>
                  <input maxLength="40" value={roomNumber} onChange={(event) => setRoomNumber(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500" placeholder="Optional" />
                </label>
                <label className="block text-xs font-semibold">Admission year
                  <select required value={admissionYear} onChange={(event) => setAdmissionYear(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal">
                    {Array.from({ length: 8 }, (_, index) => new Date().getFullYear() - index + 2).map((year) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </label>
              </>
            ) : null}
            <label className="block text-xs font-semibold">{signingUp ? "Email address" : "Email or BU Nest number"}
              <input required type={signingUp ? "email" : "text"} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500" placeholder={signingUp ? "you@example.com" : "you@example.com or BU260000000"} />
            </label>
            <label className="block text-xs font-semibold">Password
              <input required type="password" minLength="8" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={signingUp ? "new-password" : "current-password"} className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500" placeholder="At least 8 characters" />
            </label>
            {!signingUp && (
              <label className="flex items-center gap-2 text-xs text-slate-500">
                <input type="checkbox" /> Remember me on this device
              </label>
            )}
            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
            {notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{notice}</p>}
            <button type="submit" disabled={busy} className="h-11 w-full rounded-lg bg-gold font-bold text-navy hover:bg-amber-300 disabled:cursor-wait disabled:opacity-60">
              {busy ? "Please wait…" : signingUp ? "Create account" : "Sign in"}
            </button>
          </form>
        )}

        {!confirmationRequired && (
          <p className="mt-4 text-center text-xs text-slate-600">
            {signingUp ? "Already have an account?" : "Don't have an account?"}{" "}
            <button type="button" onClick={() => onModeChange(signingUp ? "login" : "signup")} className="font-semibold text-blue-700 hover:underline">
              {signingUp ? "Sign in" : "Sign up"}
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
