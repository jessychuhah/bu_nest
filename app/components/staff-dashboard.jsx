"use client";

import { useCallback, useEffect, useState } from "react";
import { renderBarcodeSvg } from "../../lib/receipt-barcode";
import { staffRankTitles as rankTitles } from "../../lib/staff-identity";

async function requestApi(supabase, path, options = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(`Couldn't verify your sign-in: ${error.message}`);
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Sign in again.");

  const isForm = options.body instanceof FormData;
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

function Metric({ label, value }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-card"><p className="text-xs text-slate-500">{label}</p><strong className="mt-1 block text-2xl text-navy">{value}</strong></article>;
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export default function StaffDashboard({ supabase, user, expectedRole, onHome }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [lastReceipt, setLastReceipt] = useState(null);
  const [activePanel, setActivePanel] = useState("overview");
  const [hostelPage, setHostelPage] = useState(0);
  const [roomPages, setRoomPages] = useState({});
  const [hostelNameDrafts, setHostelNameDrafts] = useState({});
  const [issuedRatingCode, setIssuedRatingCode] = useState(null);
  const [receiptSearch, setReceiptSearch] = useState("");
  const [receiptResults, setReceiptResults] = useState([]);
  const [receiptSearchBusy, setReceiptSearchBusy] = useState(false);
  const [receiptSearchError, setReceiptSearchError] = useState("");
  const [documents, setDocuments] = useState([]);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [studentForm, setStudentForm] = useState({
    fullName: "",
    username: "",
    bio: "",
    email: "",
    hostelId: "",
    admissionYear: String(new Date().getFullYear()),
    gender: "prefer_not_to_say",
    roomNumber: "",
  });
  const [receiptForm, setReceiptForm] = useState({ studentName: "", studentNumber: "", amountUgx: "" });
  const [staffForm, setStaffForm] = useState({ userId: "", hostelId: "", role: "manager", rankNumber: 2 });
  const [hostelForm, setHostelForm] = useState({
    name: "",
    landmark: "",
    contactPhone: "",
    description: "",
    facilities: "",
    roomCategories: [{ roomType: "Single Room", roomCount: "10", roomPrice: "", genderPolicy: "mixed" }],
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await requestApi(supabase, "/api/dashboard");
      setData(result);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, user.id]);

  async function updateBooking(id, updates) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      const result = await requestApi(supabase, `/api/dashboard/bookings/${id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setData((current) => ({
        ...current,
        bookings: current.bookings.map((booking) => booking.id === id
          ? { ...booking, ...result.booking }
          : booking),
      }));
      setNotice("Booking record updated.");
    } catch (updateError) {
      setError(updateError.message);
    } finally {
      setBusy("");
    }
  }

  async function registerHostel(event) {
    event.preventDefault();
    setBusy("register-hostel");
    setError("");
    setNotice("");
    try {
      const result = await requestApi(supabase, "/api/dashboard/hostels", {
        method: "POST",
        body: JSON.stringify({
          ...hostelForm,
          facilities: hostelForm.facilities.split(",").map((item) => item.trim()).filter(Boolean),
        }),
      });
      setNotice(`${result.hostel.name} was registered with hostel code ${result.hostel.code}. You now have landlord access to that hostel.`);
      setHostelForm((current) => ({ ...current, name: "", landmark: "", contactPhone: "", description: "", facilities: "" }));
      await loadDashboard();
    } catch (registerError) {
      setError(registerError.message);
    } finally {
      setBusy("");
    }
  }

  async function uploadImage(file, category, recordId, imageSlot = "primary") {
    if (!file) return;
    const operationId = `${category}-${recordId}-${imageSlot}`;
    setBusy(operationId);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      const upload = await requestApi(supabase, "/api/media/upload", { method: "POST", body: form });
      const endpoint = category === "hostels"
        ? `/api/dashboard/hostels/${recordId}`
        : `/api/dashboard/rooms/${recordId}`;
      const field = imageSlot === "secondary" ? { imageUrlSecondary: upload.url } : { imageUrl: upload.url };
      await requestApi(supabase, endpoint, { method: "PATCH", body: JSON.stringify(field) });
      setNotice("Image updated.");
      await loadDashboard();
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusy("");
    }
  }

  async function verifyHostel(hostel) {
    setBusy(hostel.id);
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, `/api/dashboard/hostels/${hostel.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isVerified: !hostel.is_verified }),
      });
      setNotice(hostel.is_verified ? "Hostel listing unpublished." : "Hostel listing approved and published.");
      await loadDashboard();
    } catch (verifyError) {
      setError(verifyError.message);
    } finally {
      setBusy("");
    }
  }

  async function saveHostelName(hostel) {
    const name = (hostelNameDrafts[hostel.id] ?? hostel.name).trim();
    if (!name || name === hostel.name) return;
    setBusy(hostel.id);
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, `/api/dashboard/hostels/${hostel.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      setHostelNameDrafts((current) => ({ ...current, [hostel.id]: name }));
      setNotice("Hostel name updated.");
      await loadDashboard();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy("");
    }
  }

  async function archiveHostel(hostel) {
    if (!window.confirm(`Archive ${hostel.name}? It will be removed from public listings, while historical bookings and receipts remain.`)) return;
    setBusy(hostel.id);
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, `/api/dashboard/hostels/${hostel.id}`, { method: "DELETE" });
      setNotice(`${hostel.name} was archived.`);
      await loadDashboard();
    } catch (archiveError) {
      setError(archiveError.message);
    } finally {
      setBusy("");
    }
  }

  async function issueRatingCode(hostel) {
    setBusy(`rating-code-${hostel.id}`);
    setError("");
    setIssuedRatingCode(null);
    try {
      const result = await requestApi(supabase, `/api/dashboard/hostels/${hostel.id}/rating-codes`, { method: "POST" });
      setIssuedRatingCode({ ...result, hostelName: hostel.name });
    } catch (codeError) {
      setError(codeError.message);
    } finally {
      setBusy("");
    }
  }

  async function searchReceipts(event) {
    event.preventDefault();
    setReceiptSearchBusy(true);
    setReceiptSearchError("");
    try {
      const result = await requestApi(supabase, `/api/dashboard/receipts?q=${encodeURIComponent(receiptSearch.trim())}`);
      setReceiptResults(result.receipts || []);
    } catch (searchError) {
      setReceiptSearchError(searchError.message);
      setReceiptResults([]);
    } finally {
      setReceiptSearchBusy(false);
    }
  }

  async function approveReceipt(receipt) {
    setBusy(receipt.id);
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, "/api/dashboard/receipts", {
        method: "PATCH",
        body: JSON.stringify({ receiptId: receipt.id, action: "approve" }),
      });
      setNotice(`${receipt.receipt_number} was approved for official download and printing.`);
      setReceiptResults((current) => current.map((item) => item.id === receipt.id
        ? { ...item, approved_at: new Date().toISOString() }
        : item));
      setLastReceipt((current) => current?.id === receipt.id ? { ...current, approved_at: new Date().toISOString() } : current);
    } catch (approveError) {
      setError(approveError.message);
    } finally {
      setBusy("");
    }
  }

  async function deleteStudent(student) {
    if (!window.confirm(`Permanently delete the account for ${student.full_name} (${student.student_id})? This cannot be undone.`)) return;
    setBusy(student.id);
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, `/api/dashboard/students/${student.id}`, { method: "DELETE" });
      setData((current) => ({ ...current, students: current.students.filter((item) => item.id !== student.id) }));
      setNotice(`${student.student_id} account deleted.`);
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy("");
    }
  }

  async function assignStaff(event) {
    event.preventDefault();
    setBusy("assign-staff");
    setError("");
    setNotice("");
    try {
      await requestApi(supabase, "/api/dashboard/staff", {
        method: "POST",
        body: JSON.stringify({ ...staffForm, rankNumber: Number(staffForm.rankNumber) }),
      });
      setNotice(staffForm.role === "admin" ? "Administrator role assigned." : "Hostel staff access updated.");
      await loadDashboard();
    } catch (assignError) {
      setError(assignError.message);
    } finally {
      setBusy("");
    }
  }

  async function registerStudent(event) {
    event.preventDefault();
    setBusy("register-student");
    setError("");
    setNotice("");
    try {
      const result = await requestApi(supabase, "/api/dashboard/students", {
        method: "POST",
        body: JSON.stringify(studentForm),
      });
      setNotice(`Student ${result.student.student_id} was registered. An invitation was sent to ${studentForm.email}.`);
      setStudentForm((current) => ({ ...current, fullName: "", username: "", bio: "", email: "", roomNumber: "" }));
      await loadDashboard();
    } catch (registerError) {
      setError(registerError.message);
    } finally {
      setBusy("");
    }
  }

  async function issueReceipt(event) {
    event.preventDefault();
    setBusy("issue-receipt");
    setError("");
    setNotice("");
    setLastReceipt(null);
    try {
      const result = await requestApi(supabase, "/api/dashboard/receipts", {
        method: "POST",
        body: JSON.stringify({
          ...receiptForm,
          amountUgx: Number(receiptForm.amountUgx),
        }),
      });
      setLastReceipt({ ...result.receipt, emailSent: result.emailSent, emailError: result.emailError });
      const bookingPaymentMessage = result.bookingPaymentStatus === "paid"
        ? " The linked booking is fully paid."
        : result.bookingPaymentStatus
          ? " The linked booking still has an outstanding balance."
          : "";
      if (result.emailSent) {
        setNotice(`Receipt ${result.receipt.receipt_number} was issued and emailed to the student.${bookingPaymentMessage}`);
        if (result.emailError || result.bookingPaymentError) {
          setError([result.emailError, result.bookingPaymentError].filter(Boolean).join(" "));
        }
      } else {
        setError(`Receipt ${result.receipt.receipt_number} was recorded, but email delivery failed: ${result.emailError}${bookingPaymentMessage}${result.bookingPaymentError ? ` ${result.bookingPaymentError}` : ""}`);
      }
      setReceiptForm({ studentName: "", studentNumber: "", amountUgx: "" });
      await loadDashboard();
    } catch (receiptError) {
      setError(receiptError.message);
    } finally {
      setBusy("");
    }
  }

  async function downloadReceipt(receipt) {
    if (!receipt.approved_at) {
      setError("An admin must approve this receipt before it can be downloaded or printed.");
      return;
    }
    let barcode;
    try {
      barcode = await renderBarcodeSvg(receipt.barcode_value);
    } catch {
      setError("Couldn't generate the receipt barcode.");
      return;
    }
    const details = [
      ["Receipt number", receipt.receipt_number],
      ["Barcode reference", receipt.barcode_value],
      ["Student", `${receipt.student_name} (${receipt.student_number})`],
      ["Student email", receipt.student_email],
      ["Hostel", receipt.hostel_name],
      ["Room", receipt.room_number || "Not assigned"],
      ["Semester", receipt.semester_code || "Not linked to a booking"],
      ["Amount received", `UGX ${Number(receipt.amount_ugx).toLocaleString("en-UG")}`],
      ["Payment method", receipt.payment_method],
      ["Received", new Date(receipt.issued_at).toLocaleString()],
    ];
    const rows = details.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(receipt.receipt_number)}</title><style>body{font:16px Arial,sans-serif;color:#162a49;max-width:680px;margin:48px auto;padding:24px}header{display:flex;align-items:center;gap:18px}header img{width:90px;height:90px;object-fit:contain}h1{border-bottom:3px solid #e8b94f;padding-bottom:12px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}th{width:35%;color:#526079}.barcode{margin-top:20px;text-align:center}.barcode svg{max-width:100%;height:48px}.print{margin-top:24px;padding:10px 18px;background:#162a49;color:white;border:0;border-radius:6px;cursor:pointer}@media print{.print{display:none}body{margin:0}}</style></head><body><header><img src="${window.location.origin}/images/bu-nest-seal.jpg" alt="BU Nest official seal"><div><p>BU NEST · OFFICIAL RECEIPT</p><h1>Payment receipt</h1></div></header><table>${rows}</table><div class="barcode">${barcode}<p>${escapeHtml(receipt.barcode_value)}</p></div><p>Admin approved on ${escapeHtml(new Date(receipt.approved_at).toLocaleString())}</p><button class="print" onclick="window.print()">Print receipt</button></body></html>`;
    downloadFile(`${receipt.receipt_number}.html`, html, "text/html;charset=utf-8");
  }

  async function downloadReport() {
    const columns = ["Record type", "Student number", "Student name", "Username", "Hostel", "Room", "Semester", "Booking status", "Payment status", "Created"];
    const studentRows = (data.students || []).map((student) => [
      "Student",
      student.student_id,
      student.full_name,
      student.username || "",
      hostels.find((hostel) => hostel.id === student.hostel_id)?.name || "",
      student.room_number || "",
      "",
      "",
      "",
      student.created_at,
    ]);
    const bookingRows = bookings.map((booking) => [
      "Booking",
      booking.student?.student_id || "",
      booking.student?.full_name || "",
      booking.student?.username || "",
      booking.room?.hostel?.name || "",
      booking.room?.room_number || "",
      booking.semester_code,
      booking.status,
      booking.payment_status || "pending",
      booking.created_at,
    ]);
    const content = `\uFEFF${[columns, ...studentRows, ...bookingRows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    setDocumentBusy(true);
    setError("");
    setNotice("");
    try {
      const { document } = await requestApi(supabase, "/api/dashboard/documents", {
        method: "POST",
        body: JSON.stringify({
          documentType: "report",
          title: `BU Nest report ${new Date().toLocaleDateString()}`,
          content,
        }),
      });
      setDocuments((current) => [document, ...current.filter((item) => item.id !== document.id)]);
      if (document.approved_at) {
        downloadFile(`bu-nest-report-${new Date().toISOString().slice(0, 10)}.csv`, document.content, "text/csv;charset=utf-8");
        setNotice("Admin-approved report created and downloaded.");
      } else {
        setNotice("Report request submitted. An administrator must approve it before it can be downloaded.");
      }
    } catch (reportError) {
      setError(reportError.message);
    } finally {
      setDocumentBusy(false);
    }
  }

  const loadDocuments = useCallback(async () => {
    try {
      const result = await requestApi(supabase, "/api/dashboard/documents");
      setDocuments(result.documents || []);
    } catch (documentError) {
      setError(documentError.message);
    }
  }, [supabase]);

  async function approveDocument(document) {
    setBusy(document.id);
    setError("");
    try {
      const result = await requestApi(supabase, "/api/dashboard/documents", {
        method: "PATCH",
        body: JSON.stringify({ documentId: document.id, action: "approve" }),
      });
      setDocuments((current) => current.map((item) => item.id === document.id ? result.document : item));
      setNotice(`${document.title} approved for official download.`);
    } catch (approvalError) {
      setError(approvalError.message);
    } finally {
      setBusy("");
    }
  }

  function downloadDocument(document) {
    if (!document.approved_at) {
      setError("An admin must approve this document before downloading or printing it.");
      return;
    }
    downloadFile(`${document.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`, document.content, "text/csv;charset=utf-8");
  }

  const bookings = data?.bookings || [];
  const hostels = data?.hostels || [];
  const isAdmin = data?.role === "admin";
  const canRegister = Boolean(data?.canRegisterHostel);
  const canRegisterStudents = isAdmin || Boolean(data?.roles?.includes("secretary"));
  const rooms = data?.rooms || [];
  const roleAllowed = isAdmin || data?.roles?.includes(expectedRole);
  const dashboardPanels = [
    { id: "overview", label: "Overview" },
    { id: "hostels", label: isAdmin ? "Hostels" : "My hostels" },
    { id: "bookings", label: "Bookings" },
    ...(canRegisterStudents ? [{ id: "students", label: "Students" }] : []),
    ...((isAdmin || canRegisterStudents) ? [{ id: "receipts", label: "Receipts" }] : []),
    { id: "reports", label: "Reports" },
    ...(isAdmin ? [{ id: "staff", label: "Staff access" }] : []),
  ];
  const visibleHostels = hostels.slice(hostelPage * 4, hostelPage * 4 + 4);

  function visibleRooms(hostelId) {
    const hostelRooms = rooms.filter((room) => room.hostel_id === hostelId);
    const page = roomPages[hostelId] || 0;
    return {
      rooms: hostelRooms.slice(page * 4, page * 4 + 4),
      page,
      count: hostelRooms.length,
    };
  }

  useEffect(() => {
    if (!studentForm.hostelId) {
      const availableHostel = (data?.hostels || []).find((hostel) => hostel.is_verified);
      if (availableHostel) setStudentForm((current) => ({ ...current, hostelId: availableHostel.id }));
    }
  }, [data?.hostels, studentForm.hostelId]);

  useEffect(() => {
    if (activePanel === "reports" && data) void loadDocuments();
  }, [activePanel, data, loadDocuments]);

  return (
    <main className="mx-auto min-h-[calc(100vh-68px)] max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">BU Nest staff portal</p>
          <h1 className="mt-1 text-2xl font-extrabold text-navy">{isAdmin ? "Admin dashboard" : data?.role === "landlord" ? "Landlord dashboard" : "Secretary dashboard"}</h1>
          <p className="mt-1 text-sm text-slate-600">{user.email}</p>
        </div>
        <button type="button" onClick={onHome} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">← Back to website</button>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {data?.staffIdentity?.code && <p className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-900">Staff identity code: <strong className="font-mono">{data.staffIdentity.code}</strong> · renews {new Date(data.staffIdentity.expiresAt).toLocaleDateString()}</p>}
      {loading ? <p className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Loading staff dashboard…</p> : !data ? null : !roleAllowed ? (
        <section className="rounded-xl border border-rose-200 bg-white p-8 text-center shadow-card">
          <h2 className="text-lg font-bold text-navy">This dashboard is not assigned to your account</h2>
          <p className="mt-2 text-sm text-slate-600">Ask an administrator to confirm your role, or return to the public website.</p>
          <button type="button" onClick={onHome} className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Back to website</button>
        </section>
      ) : (
        <>
          <nav aria-label="Dashboard panels" className="mb-5 flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
            {dashboardPanels.map((panel) => <button key={panel.id} type="button" aria-current={activePanel === panel.id ? "page" : undefined} onClick={() => setActivePanel(panel.id)} className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold ${activePanel === panel.id ? "bg-navy text-white" : "bg-white text-slate-700 hover:bg-slate-100"}`}>{panel.label}</button>)}
          </nav>
          {activePanel === "overview" && <section aria-label="Dashboard summary" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Metric label={isAdmin ? "Total hostels" : "Assigned hostels"} value={hostels.length} />
            <Metric label="Bookings" value={bookings.length} />
            <Metric label="Paid bookings" value={bookings.filter((booking) => booking.payment_status === "paid").length} />
            <Metric label="Pending payments" value={bookings.filter((booking) => ["pending", "approved"].includes(booking.status) && booking.payment_status !== "paid").length} />
            <Metric label="Pending approvals" value={bookings.filter((booking) => booking.status === "pending").length} />
            {canRegisterStudents && <Metric label="Student accounts" value={data.students.length} />}
          </section>}

          {activePanel === "reports" && <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-navy">Reports</h2><p className="mt-1 text-xs text-slate-500">Generate reports from live records. Admin approval is required before official download.</p></div>
              <button type="button" disabled={documentBusy} onClick={() => { void downloadReport(); }} className="rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white hover:bg-blue-950 disabled:opacity-50">{documentBusy ? "Preparing…" : "Create report"}</button>
            </div>
            <div className="mt-4 divide-y divide-slate-100">{documents.map((document) => <article key={document.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><strong className="text-sm">{document.title}</strong><p className="text-xs text-slate-500">{new Date(document.created_at).toLocaleString()} · {document.approved_at ? "Admin approved" : "Awaiting admin approval"}</p></div>
              <div className="flex gap-2">{isAdmin && !document.approved_at && <button type="button" disabled={Boolean(busy)} onClick={() => { void approveDocument(document); }} className="rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>}<button type="button" disabled={!document.approved_at} onClick={() => downloadDocument(document)} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">{document.approved_at ? "Download" : "Pending"}</button></div>
            </article>)}
              {!documents.length && <p className="py-4 text-xs text-slate-500">No reports requested yet.</p>}
            </div>
          </section>}

          {canRegister && activePanel === "hostels" && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Register a hostel</h2>
              <p className="mt-1 text-xs text-slate-500">A unique three-digit hostel code is generated automatically. New listings remain unpublished until approved by an admin.</p>
              <form onSubmit={registerHostel} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold">Hostel name<input required maxLength={120} value={hostelForm.name} onChange={(event) => setHostelForm({ ...hostelForm, name: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Location / landmark<input required maxLength={200} value={hostelForm.landmark} onChange={(event) => setHostelForm({ ...hostelForm, landmark: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Contact phone<input value={hostelForm.contactPhone} onChange={(event) => setHostelForm({ ...hostelForm, contactPhone: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" /></label>
                <fieldset className="space-y-2 sm:col-span-2 lg:col-span-3">
                  <legend className="text-xs font-semibold">Room types, quantities and semester prices</legend>
                  {hostelForm.roomCategories.map((category, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[1fr_110px_1fr_1fr_auto]">
                      <input required maxLength={80} aria-label={`Room type ${index + 1}`} placeholder="Room type" value={category.roomType} onChange={(event) => setHostelForm({ ...hostelForm, roomCategories: hostelForm.roomCategories.map((item, itemIndex) => itemIndex === index ? { ...item, roomType: event.target.value } : item) })} className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal" />
                      <input required type="number" min="1" max="300" aria-label={`Room count ${index + 1}`} placeholder="Quantity" value={category.roomCount} onChange={(event) => setHostelForm({ ...hostelForm, roomCategories: hostelForm.roomCategories.map((item, itemIndex) => itemIndex === index ? { ...item, roomCount: event.target.value } : item) })} className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal" />
                      <input required type="number" min="1" step="1" aria-label={`Semester price ${index + 1}`} placeholder="UGX / semester" value={category.roomPrice} onChange={(event) => setHostelForm({ ...hostelForm, roomCategories: hostelForm.roomCategories.map((item, itemIndex) => itemIndex === index ? { ...item, roomPrice: event.target.value } : item) })} className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal" />
                      <select aria-label={`Room gender arrangement ${index + 1}`} value={category.genderPolicy} onChange={(event) => setHostelForm({ ...hostelForm, roomCategories: hostelForm.roomCategories.map((item, itemIndex) => itemIndex === index ? { ...item, genderPolicy: event.target.value } : item) })} className="h-10 rounded-md border border-slate-300 bg-white px-2 text-xs"><option value="mixed">Mixed</option><option value="male">Male only</option><option value="female">Female only</option></select>
                      {hostelForm.roomCategories.length > 1 && <button type="button" aria-label={`Remove room type ${index + 1}`} onClick={() => setHostelForm({ ...hostelForm, roomCategories: hostelForm.roomCategories.filter((_, itemIndex) => itemIndex !== index) })} className="rounded-md border border-slate-300 px-3 text-xs">Remove</button>}
                    </div>
                  ))}
                  <button type="button" disabled={hostelForm.roomCategories.length >= 20} onClick={() => setHostelForm({ ...hostelForm, roomCategories: [...hostelForm.roomCategories, { roomType: "", roomCount: "1", roomPrice: "", genderPolicy: "mixed" }] })} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">+ Add room type</button>
                </fieldset>
                <label className="text-xs font-semibold sm:col-span-2">Facilities (comma-separated)<input value={hostelForm.facilities} onChange={(event) => setHostelForm({ ...hostelForm, facilities: event.target.value })} placeholder="Wi-Fi, Security, Laundry" className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold sm:col-span-2">Description<textarea rows="2" value={hostelForm.description} onChange={(event) => setHostelForm({ ...hostelForm, description: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-3 text-sm font-normal" /></label>
                <button type="submit" disabled={busy === "register-hostel"} className="self-end rounded-lg bg-gold px-4 py-3 text-sm font-bold text-navy disabled:opacity-50">{busy === "register-hostel" ? "Registering…" : "Register hostel and rooms"}</button>
              </form>
            </section>
          )}

          {canRegisterStudents && activePanel === "students" && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Register a student</h2>
              <p className="mt-1 text-xs text-slate-500">The student number is generated by BU Nest. An account invitation is emailed to the student.</p>
              <form onSubmit={registerStudent} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold">Full name
                  <input required maxLength={120} value={studentForm.fullName} onChange={(event) => setStudentForm({ ...studentForm, fullName: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Username (shown in chats)
                  <input required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" value={studentForm.username} onChange={(event) => setStudentForm({ ...studentForm, username: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Email
                  <input required type="email" maxLength={254} value={studentForm.email} onChange={(event) => setStudentForm({ ...studentForm, email: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Hostel
                  <select required value={studentForm.hostelId} onChange={(event) => setStudentForm({ ...studentForm, hostelId: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal">
                    <option value="">Choose approved hostel</option>
                    {hostels.filter((hostel) => hostel.is_verified).map((hostel) => <option key={hostel.id} value={hostel.id}>{hostel.name} · {hostel.code}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Admission year
                  <input required type="number" min="2000" max="2099" value={studentForm.admissionYear} onChange={(event) => setStudentForm({ ...studentForm, admissionYear: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Gender
                  <select required value={studentForm.gender} onChange={(event) => setStudentForm({ ...studentForm, gender: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal">
                    <option value="male">Male</option><option value="female">Female</option><option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">Room number (optional)
                  <input maxLength={40} value={studentForm.roomNumber} onChange={(event) => setStudentForm({ ...studentForm, roomNumber: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Student bio
                  <textarea required maxLength={500} rows="2" value={studentForm.bio} onChange={(event) => setStudentForm({ ...studentForm, bio: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-3 text-sm font-normal" />
                </label>
                <button type="submit" disabled={busy === "register-student" || !hostels.some((hostel) => hostel.is_verified)} className="rounded-lg bg-gold px-4 py-3 text-sm font-bold text-navy disabled:opacity-50">{busy === "register-student" ? "Registering…" : "Register and invite student"}</button>
              </form>
            </section>
          )}

          {(isAdmin || canRegisterStudents) && activePanel === "receipts" && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              {isAdmin && <div className="mb-6 border-b border-slate-100 pb-5">
                <h2 className="text-lg font-bold text-navy">Find and approve official receipts</h2>
                <p className="mt-1 text-xs text-slate-500">Search by receipt barcode, receipt number, or generated student number (for example BU260000000).</p>
                <form onSubmit={searchReceipts} className="mt-3 flex flex-wrap gap-2">
                  <input required minLength={2} maxLength={64} value={receiptSearch} onChange={(event) => setReceiptSearch(event.target.value.toUpperCase())} placeholder="Barcode / receipt / BU student number" className="h-10 min-w-56 flex-1 rounded-md border border-slate-300 px-3 text-xs" />
                  <button type="submit" disabled={receiptSearchBusy} className="rounded-lg bg-navy px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{receiptSearchBusy ? "Searching…" : "Search"}</button>
                </form>
                {receiptSearchError && <p role="alert" className="mt-2 text-xs text-rose-700">{receiptSearchError}</p>}
                {receiptResults.map((receipt) => <article key={receipt.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                  <div><strong className="text-xs">{receipt.receipt_number} · {receipt.barcode_value}</strong><p className="mt-1 text-xs text-slate-600">{receipt.student_name} ({receipt.student_number}) · {receipt.hostel_name} · UGX {Number(receipt.amount_ugx).toLocaleString("en-UG")}</p><p className="text-[10px] text-slate-500">{receipt.approved_at ? "Approved for official download" : "Awaiting admin approval"}</p></div>
                  <div className="flex gap-2">{!receipt.approved_at && <button type="button" disabled={Boolean(busy)} onClick={() => { void approveReceipt(receipt); }} className="rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy === receipt.id ? "Approving…" : "Approve"}</button>}<button type="button" disabled={!receipt.approved_at} onClick={() => downloadReceipt(receipt)} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Download</button></div>
                </article>)}
              </div>}
              <h2 className="text-lg font-bold text-navy">Issue payment receipt</h2>
              <p className="mt-1 text-xs text-slate-500">Enter the amount, student&apos;s registered name, and BU Nest number. Other receipt details are filled from their account and booking.</p>
              <form onSubmit={issueReceipt} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold">Student name
                  <input required maxLength={120} value={receiptForm.studentName} onChange={(event) => setReceiptForm({ ...receiptForm, studentName: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">BU Nest number
                  <input required pattern="BU[0-9]{9}" placeholder="BU260000000" value={receiptForm.studentNumber} onChange={(event) => setReceiptForm({ ...receiptForm, studentNumber: event.target.value.toUpperCase() })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Amount received (UGX)
                  <input required type="number" min="1" max="1000000000" step="1" value={receiptForm.amountUgx} onChange={(event) => setReceiptForm({ ...receiptForm, amountUgx: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <button type="submit" disabled={busy === "issue-receipt"} className="self-end rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === "issue-receipt" ? "Issuing…" : "Issue and email receipt"}</button>
              </form>
              {lastReceipt && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4">
                  <div><strong className="text-sm text-slate-800">{lastReceipt.receipt_number}</strong><p className="mt-1 text-xs text-slate-600">{lastReceipt.student_name} · UGX {Number(lastReceipt.amount_ugx).toLocaleString("en-UG")} · {lastReceipt.emailSent ? "Email sent" : "Email not sent"}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{lastReceipt.barcode_value}</p></div>
                  <div className="flex gap-2">{isAdmin && !lastReceipt.approved_at && <button type="button" onClick={() => { void approveReceipt(lastReceipt); }} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">Admin approve</button>}<button type="button" disabled={!lastReceipt.approved_at} onClick={() => downloadReceipt(lastReceipt)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40">{lastReceipt.approved_at ? "Download receipt" : "Awaiting admin approval"}</button></div>
                </div>
              )}
            </section>
          )}

          {!isAdmin && canRegisterStudents && activePanel === "students" && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Students at your hostels</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                  <thead><tr className="border-b border-slate-200 text-slate-500"><th className="p-2">Student</th><th className="p-2">BU Nest number</th><th className="p-2">Username</th><th className="p-2">Hostel / room</th><th className="p-2">Registered</th></tr></thead>
                  <tbody>
                    {(data.students || []).map((student) => (
                      <tr key={student.id} className="border-b border-slate-100">
                        <td className="p-2 font-semibold text-slate-800">{student.full_name}</td>
                        <td className="p-2">{student.student_id}</td>
                        <td className="p-2">@{student.username}</td>
                        <td className="p-2">{hostels.find((hostel) => hostel.id === student.hostel_id)?.name || "Hostel"}<span className="mt-1 block text-slate-500">Room {student.room_number || "—"}</span></td>
                        <td className="p-2">{new Date(student.created_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                    {!data.students?.length && <tr><td colSpan="5" className="p-5 text-center text-slate-500">No student accounts found for your hostels.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activePanel === "hostels" && <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="text-lg font-bold text-navy">{isAdmin ? "Hostel listings and controls" : "Your hostels"}</h2><p className="text-xs text-slate-500">{isAdmin ? "Review listings and manage their public photos." : "Room inventory and listing details."}</p></div>
              {isAdmin && <span className="text-xs text-slate-500">{rooms.length} rooms</span>}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {visibleHostels.map((hostel) => (
                <article key={hostel.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="font-bold text-slate-900">{hostel.name}</h3><p className="mt-1 text-xs text-slate-500">{hostel.landmark} · Code {hostel.code}</p></div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${hostel.is_archived ? "bg-slate-200 text-slate-700" : hostel.is_verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{hostel.is_archived ? "Archived" : hostel.is_verified ? "Published" : "Pending review"}</span>
                  </div>
                  {isAdmin && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <label className="min-w-52 flex-1 text-xs font-semibold text-slate-600">Hostel name<input value={hostelNameDrafts[hostel.id] ?? hostel.name} maxLength={120} disabled={hostel.is_archived || Boolean(busy)} onChange={(event) => setHostelNameDrafts((current) => ({ ...current, [hostel.id]: event.target.value }))} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-sm font-normal" /></label>
                      <button type="button" disabled={Boolean(busy) || hostel.is_archived} onClick={() => { void saveHostelName(hostel); }} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Save name</button>
                      <label className="text-xs font-semibold text-slate-600">Change hostel image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={(event) => { void uploadImage(event.target.files?.[0], "hostels", hostel.id); event.target.value = ""; }} className="mt-1 block max-w-full text-xs" /></label>
                      {!hostel.is_archived && <button type="button" disabled={busy === hostel.id} onClick={() => { void verifyHostel(hostel); }} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50">{hostel.is_verified ? "Unpublish" : "Approve & publish"}</button>}
                      {!hostel.is_archived && <button type="button" disabled={Boolean(busy)} onClick={() => { void archiveHostel(hostel); }} className="rounded-md border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">Archive</button>}
                    </div>
                  )}
                  {hostel.is_verified && !hostel.is_archived && <button type="button" disabled={Boolean(busy)} onClick={() => { void issueRatingCode(hostel); }} className="mt-3 rounded-md bg-navy px-3 py-2 text-xs font-semibold text-white">{busy === `rating-code-${hostel.id}` ? "Issuing…" : "Issue one-time rating code"}</button>}
                  {issuedRatingCode?.hostelId === hostel.id && <p role="status" className="mt-2 rounded-md bg-emerald-50 p-2 text-xs text-emerald-900">Give this code to a checked-in resident; it will be shown only once: <strong className="font-mono">{issuedRatingCode.code}</strong></p>}
                  {isAdmin && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <h4 className="text-xs font-bold text-slate-700">Room photos · {visibleRooms(hostel.id).count} rooms</h4>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {visibleRooms(hostel.id).rooms.map((room) => (
                          <article key={room.id} className="rounded-md bg-slate-50 p-2 text-xs text-slate-700">
                            <strong>Room {room.room_number} · {room.room_type}</strong>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <label className="text-[10px]">Photo 1
                                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={(event) => { void uploadImage(event.target.files?.[0], "rooms", room.id); event.target.value = ""; }} className="mt-1 block max-w-full text-[10px]" />
                              </label>
                              <label className="text-[10px]">Photo 2
                                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={(event) => { void uploadImage(event.target.files?.[0], "rooms", room.id, "secondary"); event.target.value = ""; }} className="mt-1 block max-w-full text-[10px]" />
                              </label>
                            </div>
                          </article>
                        ))}
                      </div>
                      {visibleRooms(hostel.id).count > 4 && <div className="mt-2 flex items-center justify-end gap-2"><span className="text-[10px] text-slate-500">Page {visibleRooms(hostel.id).page + 1} of {Math.ceil(visibleRooms(hostel.id).count / 4)}</span><button type="button" disabled={visibleRooms(hostel.id).page === 0} onClick={() => setRoomPages((current) => ({ ...current, [hostel.id]: Math.max(0, visibleRooms(hostel.id).page - 1) }))} aria-label={`Previous rooms for ${hostel.name}`} className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40">←</button><button type="button" disabled={(visibleRooms(hostel.id).page + 1) * 4 >= visibleRooms(hostel.id).count} onClick={() => setRoomPages((current) => ({ ...current, [hostel.id]: visibleRooms(hostel.id).page + 1 }))} className="rounded bg-navy px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">View others →</button></div>}
                    </div>
                  )}
                </article>
              ))}
              {!hostels.length && <p className="text-sm text-slate-500">No hostels are assigned to this account yet.</p>}
            </div>
            {hostels.length > 4 && <div className="mt-4 flex items-center justify-end gap-2"><span className="mr-1 text-xs text-slate-500">Page {hostelPage + 1} of {Math.ceil(hostels.length / 4)}</span><button type="button" disabled={hostelPage === 0} onClick={() => setHostelPage((current) => Math.max(0, current - 1))} aria-label="Previous hostels" className="rounded-full border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">←</button><button type="button" disabled={(hostelPage + 1) * 4 >= hostels.length} onClick={() => setHostelPage((current) => current + 1)} className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">View others →</button></div>}
          </section>}

          {isAdmin && activePanel === "staff" && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Landlord and secretary access</h2>
              <form onSubmit={assignStaff} className="mt-3 grid gap-3 sm:grid-cols-4">
                <label className="text-xs font-semibold">Student account
                  <select required value={staffForm.userId} onChange={(event) => setStaffForm({ ...staffForm, userId: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal">
                    <option value="">Choose account</option>
                    {(data.students || []).map((student) => <option key={student.id} value={student.id}>{student.full_name} · {student.student_id}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Hostel
                  <select required={staffForm.role !== "admin"} disabled={staffForm.role === "admin"} value={staffForm.hostelId} onChange={(event) => setStaffForm({ ...staffForm, hostelId: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal disabled:bg-slate-100">
                    <option value="">Choose hostel</option>
                    {hostels.map((hostel) => <option key={hostel.id} value={hostel.id}>{hostel.name} · {hostel.code}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Role
                  <select value={staffForm.role} onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal"><option value="manager">Landlord</option><option value="secretary">Secretary</option><option value="admin">Administrator</option></select>
                </label>
                {staffForm.role === "admin" ? <label className="text-xs font-semibold">Admin position / rank
                  <select value={staffForm.rankNumber} onChange={(event) => setStaffForm({ ...staffForm, rankNumber: Number(event.target.value) })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-xs font-normal">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rank) => <option key={rank} value={rank}>{rank.toString().padStart(3, "0")} · {rankTitles[rank]}</option>)}
                  </select>
                </label> : <span aria-hidden="true" />}
                <button type="submit" disabled={busy === "assign-staff"} className="self-end rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === "assign-staff" ? "Saving…" : "Grant staff access"}</button>
              </form>
              <div className="mt-4 divide-y divide-slate-100">
                {(data.adminAssignments || []).map((assignment) => (
                  <p key={`admin-${assignment.user_id}`} className="py-2 text-xs text-slate-700">
                    <strong>{assignment.student?.full_name || "Administrator"}</strong> · {assignment.identityCode || "Pending identity"} · Administrator · {rankTitles[assignment.rank_number] || "Executive"}
                  </p>
                ))}
                {(data.staffAssignments || []).map((assignment) => (
                  <p key={`${assignment.user_id}-${assignment.hostel_id}`} className="py-2 text-xs text-slate-700">
                    <strong>{assignment.student?.full_name || "Student"}</strong> · {assignment.identityCode || "Pending identity"} · {assignment.role === "manager" ? "Landlord" : "Secretary"} · {assignment.hostel?.name || "Hostel"} · {assignment.is_approved ? "Approved" : "Pending"}
                  </p>
                ))}
                {!data.staffAssignments?.length && !data.adminAssignments?.length && <p className="py-3 text-xs text-slate-500">No staff members assigned yet.</p>}
              </div>
            </section>
          )}

          {activePanel === "bookings" && <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-4"><h2 className="text-lg font-bold text-navy">{isAdmin ? "All student bookings" : "Student bookings"}</h2><p className="text-xs text-slate-500">Payment is marked as paid only after staff confirms receipt.</p></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead><tr className="border-b border-slate-200 text-slate-500"><th className="p-2">Student</th><th className="p-2">Hostel / room</th><th className="p-2">Semester</th><th className="p-2">Booking</th><th className="p-2">Payment</th><th className="p-2">Actions</th></tr></thead>
                <tbody>
                  {bookings.map((booking) => (
                    <tr key={booking.id} className="border-b border-slate-100">
                      <td className="p-2"><strong>{booking.student?.full_name || "Student account"}</strong><span className="mt-1 block text-slate-500">{booking.student?.student_id || "—"}</span></td>
                      <td className="p-2">{booking.room?.hostel?.name || "Hostel"}<span className="mt-1 block text-slate-500">Room {booking.room?.room_number} · {booking.room?.room_type}</span></td>
                      <td className="p-2">{booking.semester_code}<span className="mt-1 block text-slate-500">{booking.payment_plan === "full" ? "Full semester" : "50% retention"}</span></td>
                      <td className="p-2 capitalize">{booking.status}</td>
                      <td className="p-2"><span className={booking.payment_status === "paid" ? "font-semibold text-emerald-700" : "text-amber-700"}>{booking.payment_status || "pending"}</span>{booking.paid_at && <span className="mt-1 block text-slate-500">{new Date(booking.paid_at).toLocaleDateString()}</span>}</td>
                      <td className="p-2">
                        <div className="flex flex-wrap gap-1.5">
                          {booking.status === "pending" && <><button type="button" disabled={Boolean(busy)} onClick={() => { void updateBooking(booking.id, { status: "approved" }); }} className="rounded bg-emerald-700 px-2 py-1.5 font-semibold text-white disabled:opacity-50">Approve</button><button type="button" disabled={Boolean(busy)} onClick={() => { void updateBooking(booking.id, { status: "rejected" }); }} className="rounded border border-slate-300 px-2 py-1.5 disabled:opacity-50">Decline</button></>}
                          {booking.payment_status !== "paid" && <button type="button" disabled={Boolean(busy)} onClick={() => { void updateBooking(booking.id, { paymentStatus: "paid" }); }} className="rounded bg-navy px-2 py-1.5 font-semibold text-white disabled:opacity-50">Mark paid</button>}
                          {booking.payment_status === "paid" && <button type="button" disabled={Boolean(busy)} onClick={() => { void updateBooking(booking.id, { paymentStatus: "pending" }); }} className="rounded border border-slate-300 px-2 py-1.5 disabled:opacity-50">Undo payment</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!bookings.length && <tr><td colSpan="6" className="p-5 text-center text-slate-500">No bookings found.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>}

          {isAdmin && activePanel === "students" && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Student accounts</h2>
              <p className="mb-3 text-xs text-slate-500">Deleting an account permanently removes its associated student data.</p>
              <div className="divide-y divide-slate-100">
                {(data.students || []).map((student) => (
                  <div key={student.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div><strong className="text-sm text-slate-800">{student.full_name}</strong><span className="ml-2 text-xs text-slate-500">{student.student_id}</span></div>
                    <button type="button" disabled={Boolean(busy) || student.id === user.id} onClick={() => { void deleteStudent(student); }} className="rounded-md border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40">{busy === student.id ? "Deleting…" : "Delete account"}</button>
                  </div>
                ))}
                {!data.students?.length && <p className="py-4 text-sm text-slate-500">No student accounts found.</p>}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
