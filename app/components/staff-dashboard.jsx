"use client";

import { useCallback, useEffect, useState } from "react";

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
  const [staffForm, setStaffForm] = useState({ userId: "", hostelId: "", role: "manager" });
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
        body: JSON.stringify(staffForm),
      });
      setNotice("Hostel staff access updated.");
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

  function downloadReceipt(receipt) {
    const details = [
      ["Receipt number", receipt.receipt_number],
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
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(receipt.receipt_number)}</title><style>body{font:16px Arial,sans-serif;color:#162a49;max-width:680px;margin:48px auto;padding:24px}h1{border-bottom:3px solid #e8b94f;padding-bottom:12px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}th{width:35%;color:#526079}.print{margin-top:24px;padding:10px 18px;background:#162a49;color:white;border:0;border-radius:6px;cursor:pointer}@media print{.print{display:none}body{margin:0}}</style></head><body><h1>BU Nest payment receipt</h1><table>${rows}</table><button class="print" onclick="window.print()">Print receipt</button></body></html>`;
    downloadFile(`${receipt.receipt_number}.html`, html, "text/html;charset=utf-8");
  }

  function downloadReport() {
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
    const content = [columns, ...studentRows, ...bookingRows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadFile(`bu-nest-report-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${content}`, "text/csv;charset=utf-8");
  }

  const bookings = data?.bookings || [];
  const hostels = data?.hostels || [];
  const isAdmin = data?.role === "admin";
  const canRegister = Boolean(data?.canRegisterHostel);
  const canRegisterStudents = isAdmin || Boolean(data?.roles?.includes("secretary"));
  const rooms = data?.rooms || [];
  const roleAllowed = isAdmin || data?.roles?.includes(expectedRole);

  useEffect(() => {
    if (!studentForm.hostelId) {
      const availableHostel = (data?.hostels || []).find((hostel) => hostel.is_verified);
      if (availableHostel) setStudentForm((current) => ({ ...current, hostelId: availableHostel.id }));
    }
  }, [data?.hostels, studentForm.hostelId]);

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
      {loading ? <p className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Loading staff dashboard…</p> : !data ? null : !roleAllowed ? (
        <section className="rounded-xl border border-rose-200 bg-white p-8 text-center shadow-card">
          <h2 className="text-lg font-bold text-navy">This dashboard is not assigned to your account</h2>
          <p className="mt-2 text-sm text-slate-600">Ask an administrator to confirm your role, or return to the public website.</p>
          <button type="button" onClick={onHome} className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Back to website</button>
        </section>
      ) : (
        <>
          <section aria-label="Dashboard summary" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Metric label={isAdmin ? "Total hostels" : "Assigned hostels"} value={hostels.length} />
            <Metric label="Bookings" value={bookings.length} />
            <Metric label="Paid bookings" value={bookings.filter((booking) => booking.payment_status === "paid").length} />
            <Metric label="Pending payments" value={bookings.filter((booking) => ["pending", "approved"].includes(booking.status) && booking.payment_status !== "paid").length} />
            <Metric label="Pending approvals" value={bookings.filter((booking) => booking.status === "pending").length} />
            {canRegisterStudents && <Metric label="Student accounts" value={data.students.length} />}
          </section>

          <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div><h2 className="text-lg font-bold text-navy">Reports</h2><p className="mt-1 text-xs text-slate-500">Export current student and booking records as a spreadsheet-ready CSV.</p></div>
            <button type="button" onClick={downloadReport} className="rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white hover:bg-blue-950">Download report</button>
          </section>

          {canRegister && (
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

          {canRegisterStudents && (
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

          {(isAdmin || canRegisterStudents) && (
            <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
              <h2 className="text-lg font-bold text-navy">Issue payment receipt</h2>
              <p className="mt-1 text-xs text-slate-500">Enter the amount, student&apos;s registered name, and BU Nest number. Other receipt details are filled from their account and booking.</p>
              <form onSubmit={issueReceipt} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold">Student name
                  <input required maxLength={120} value={receiptForm.studentName} onChange={(event) => setReceiptForm({ ...receiptForm, studentName: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">BU Nest number
                  <input required pattern="BU[0-9]{9}" placeholder="BU261233333" value={receiptForm.studentNumber} onChange={(event) => setReceiptForm({ ...receiptForm, studentNumber: event.target.value.toUpperCase() })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold">Amount received (UGX)
                  <input required type="number" min="1" max="1000000000" step="1" value={receiptForm.amountUgx} onChange={(event) => setReceiptForm({ ...receiptForm, amountUgx: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal" />
                </label>
                <button type="submit" disabled={busy === "issue-receipt"} className="self-end rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === "issue-receipt" ? "Issuing…" : "Issue and email receipt"}</button>
              </form>
              {lastReceipt && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4">
                  <div><strong className="text-sm text-slate-800">{lastReceipt.receipt_number}</strong><p className="mt-1 text-xs text-slate-600">{lastReceipt.student_name} · UGX {Number(lastReceipt.amount_ugx).toLocaleString("en-UG")} · {lastReceipt.emailSent ? "Email sent" : "Email not sent"}</p></div>
                  <button type="button" onClick={() => downloadReceipt(lastReceipt)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">Download receipt</button>
                </div>
              )}
            </section>
          )}

          {!isAdmin && canRegisterStudents && (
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

          <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="text-lg font-bold text-navy">{isAdmin ? "Hostel listings and controls" : "Your hostels"}</h2><p className="text-xs text-slate-500">{isAdmin ? "Review listings and manage their public photos." : "Room inventory and listing details."}</p></div>
              {isAdmin && <span className="text-xs text-slate-500">{rooms.length} rooms</span>}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {hostels.map((hostel) => (
                <article key={hostel.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="font-bold text-slate-900">{hostel.name}</h3><p className="mt-1 text-xs text-slate-500">{hostel.landmark} · Code {hostel.code}</p></div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${hostel.is_verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{hostel.is_verified ? "Published" : "Pending review"}</span>
                  </div>
                  {isAdmin && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <label className="text-xs font-semibold text-slate-600">Change hostel image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={(event) => { void uploadImage(event.target.files?.[0], "hostels", hostel.id); event.target.value = ""; }} className="mt-1 block max-w-full text-xs" /></label>
                      <button type="button" disabled={busy === hostel.id} onClick={() => { void verifyHostel(hostel); }} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50">{hostel.is_verified ? "Unpublish" : "Approve & publish"}</button>
                    </div>
                  )}
                  {isAdmin && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <h4 className="text-xs font-bold text-slate-700">Room photos</h4>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {rooms.filter((room) => room.hostel_id === hostel.id).map((room) => (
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
                    </div>
                  )}
                </article>
              ))}
              {!hostels.length && <p className="text-sm text-slate-500">No hostels are assigned to this account yet.</p>}
            </div>
          </section>

          {isAdmin && (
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
                  <select required value={staffForm.hostelId} onChange={(event) => setStaffForm({ ...staffForm, hostelId: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal">
                    <option value="">Choose hostel</option>
                    {hostels.map((hostel) => <option key={hostel.id} value={hostel.id}>{hostel.name} · {hostel.code}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Role
                  <select value={staffForm.role} onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal"><option value="manager">Landlord / manager</option><option value="secretary">Secretary</option></select>
                </label>
                <button type="submit" disabled={busy === "assign-staff"} className="self-end rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === "assign-staff" ? "Saving…" : "Grant staff access"}</button>
              </form>
              <div className="mt-4 divide-y divide-slate-100">
                {(data.staffAssignments || []).map((assignment) => (
                  <p key={`${assignment.user_id}-${assignment.hostel_id}`} className="py-2 text-xs text-slate-700">
                    <strong>{assignment.student?.full_name || "Student"}</strong> · {assignment.student?.student_id || "—"} · {assignment.role === "manager" ? "Landlord / manager" : "Secretary"} · {assignment.hostel?.name || "Hostel"}
                  </p>
                ))}
                {!data.staffAssignments?.length && <p className="py-3 text-xs text-slate-500">No hostel staff assigned yet.</p>}
              </div>
            </section>
          )}

          <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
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
          </section>

          {isAdmin && (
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
