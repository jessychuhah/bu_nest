"use client";

import { useState } from "react";
import ChatBubbleIcon from "./chat-bubble-icon";

export default function SupportWidget({ open, onOpen, onClose }) {
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submitRequest(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) {
        const reference = result.requestId ? ` Reference: ${result.requestId}.` : "";
        throw new Error(`${result.error || "Couldn't send your support request."}${reference}`);
      }
      setNotice(`Message sent to BU Nest support. Reference: ${result.requestId}`);
      setForm({ fullName: "", email: "", phone: "", message: "" });
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && (
        <section aria-labelledby="support-widget-title" className="fixed bottom-24 right-4 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.16em] text-amber-700">BU Nest help</p>
              <h2 id="support-widget-title" className="mt-1 text-lg font-bold text-navy">Contact an admin</h2>
              <p className="mt-1 text-xs text-slate-600">No account needed. Leave your contact details and message.</p>
            </div>
            <button type="button" aria-label="Close support" onClick={onClose} className="text-2xl leading-none text-slate-500 hover:text-navy">×</button>
          </div>
          {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-2.5 text-xs text-rose-800">{error}</p>}
          {notice && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">{notice}</p>}
          <form onSubmit={submitRequest} className="grid gap-3">
            <label className="text-xs font-semibold text-slate-700">Full name
              <input required minLength={2} maxLength={120} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-700">Email
              <input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-700">Phone number
              <input required type="tel" minLength={5} maxLength={32} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-700">How can we help?
              <textarea required maxLength={2000} rows="3" value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-3 text-sm font-normal" />
            </label>
            <button type="submit" disabled={busy} className="rounded-lg bg-gold px-4 py-3 text-sm font-bold text-navy disabled:opacity-50">{busy ? "Sending…" : "Send to support"}</button>
          </form>
        </section>
      )}
      <button type="button" aria-label={open ? "Close support chat" : "Open BU Nest support"} onClick={open ? onClose : onOpen} className="fixed bottom-5 right-5 z-50 grid h-14 w-14 place-items-center rounded-full border-2 border-gold bg-navy text-white shadow-xl transition hover:scale-105">
        <ChatBubbleIcon className="h-7 w-7" />
      </button>
    </>
  );
}
