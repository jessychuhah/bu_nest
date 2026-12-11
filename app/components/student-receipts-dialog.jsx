"use client";

import { useEffect, useState } from "react";

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function downloadReceipt(receipt) {
  const details = [
    ["Receipt number", receipt.receipt_number],
    ["Student", `${receipt.student_name} (${receipt.student_number})`],
    ["Hostel", receipt.hostel_name],
    ["Room", receipt.room_number || "Not assigned"],
    ["Semester", receipt.semester_code || "Not linked to a booking"],
    ["Amount received", `UGX ${Number(receipt.amount_ugx).toLocaleString("en-UG")}`],
    ["Payment method", receipt.payment_method],
    ["Received", new Date(receipt.issued_at).toLocaleString()],
  ];
  const rows = details.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(receipt.receipt_number)}</title><style>body{font:16px Arial,sans-serif;color:#162a49;max-width:680px;margin:48px auto;padding:24px}h1{border-bottom:3px solid #e8b94f;padding-bottom:12px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}th{width:35%;color:#526079}.print{margin-top:24px;padding:10px 18px;background:#162a49;color:white;border:0;border-radius:6px;cursor:pointer}@media print{.print{display:none}body{margin:0}}</style></head><body><h1>BU Nest payment receipt</h1><table>${rows}</table><button class="print" onclick="window.print()">Print receipt</button></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${receipt.receipt_number}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function StudentReceiptsDialog({ supabase, onClose }) {
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadReceipts() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(`Couldn't verify your sign-in: ${sessionError.message}`);
        const token = data.session?.access_token;
        if (!token) throw new Error("Your session expired. Sign in again.");
        const response = await fetch("/api/student/receipts", { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Couldn't load your receipts.");
        if (active) setReceipts(result.receipts || []);
      } catch (loadError) {
        if (active) setError(loadError.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadReceipts();
    return () => { active = false; };
  }, [supabase]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#061329]/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="student-receipts-title" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-amber-700">Student account</p><h2 id="student-receipts-title" className="mt-1 text-xl font-bold text-navy">My payment receipts</h2></div>
          <button type="button" aria-label="Close receipts" onClick={onClose} className="text-2xl leading-none text-slate-500 hover:text-navy">×</button>
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {loading ? <p className="mt-5 text-sm text-slate-500">Loading receipts…</p> : !error && !receipts.length ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No payment receipts have been issued to your account yet.</p> : (
          <div className="mt-4 divide-y divide-slate-100">
            {receipts.map((receipt) => (
              <article key={receipt.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <strong className="text-sm text-slate-900">{receipt.receipt_number}</strong>
                  <p className="mt-1 text-xs text-slate-600">{receipt.hostel_name} · Room {receipt.room_number || "—"} · {receipt.semester_code || "No booking linked"}</p>
                  <p className="mt-1 text-xs text-slate-500">UGX {Number(receipt.amount_ugx).toLocaleString("en-UG")} · {new Date(receipt.issued_at).toLocaleDateString()} · {receipt.email_sent_at ? "Emailed" : "Email not sent"}</p>
                </div>
                <button type="button" onClick={() => downloadReceipt(receipt)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Download receipt</button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
