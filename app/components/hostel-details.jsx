"use client";

import { useEffect, useState } from "react";

const semesters = (() => {
  const year = new Date().getFullYear();
  return [`${year}-S1`, `${year}-S2`, `${year + 1}-S1`];
})();

const ratingCategories = [
  ["safety", "Safety"],
  ["cleanliness", "Cleanliness"],
  ["waterPower", "Water & power"],
  ["internet", "Internet"],
  ["campusAccess", "Campus access"],
  ["valueForMoney", "Value for money"],
];

export default function HostelDetails({ hostel, supabase, user, profile, booking, onBookingChange, onAuth, onOpenChat, onRatingsChange }) {
  const [activeTab, setActiveTab] = useState("About");
  const [semester, setSemester] = useState(semesters[0]);
  const [rooms, setRooms] = useState([]);
  const [roomId, setRoomId] = useState("");
  const [roomError, setRoomError] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [busy, setBusy] = useState(false);
  const [staffRole, setStaffRole] = useState("");
  const [pendingBookings, setPendingBookings] = useState([]);
  const [staffError, setStaffError] = useState("");
  const [reviews, setReviews] = useState([]);
  const [ratingError, setRatingError] = useState("");
  const [ratingNotice, setRatingNotice] = useState("");
  const [ratingBusy, setRatingBusy] = useState(false);
  const [checkinCode, setCheckinCode] = useState("");
  const [ratingForm, setRatingForm] = useState({
    safety: 0,
    cleanliness: 0,
    waterPower: 0,
    internet: 0,
    campusAccess: 0,
    valueForMoney: 0,
  });
  const [roomsPage, setRoomsPage] = useState(0);
  const tabs = ["About", "Rooms", "Facilities", "Reviews", "Location"];

  const selectedRoom = rooms.find((room) => room.id === roomId);
  const hostelBooking = booking?.hostel_id === hostel.id ? booking : null;
  const occupiedBooking = hostelBooking && ["pending", "approved"].includes(hostelBooking.status);
  const visibleRooms = rooms.slice(roomsPage * 6, roomsPage * 6 + 6);
  const approvedResident = Boolean(user && booking?.status === "approved" && booking?.hostel_id === hostel.id);

  useEffect(() => {
    let active = true;

    async function loadRooms() {
      if (!supabase) {
        setRooms([]);
        setRoomId("");
        setRoomError("Room inventory is unavailable until Supabase is configured.");
        return;
      }

      setRoomError("");
      const { data, error } = await supabase.rpc("available_rooms", {
        p_hostel_id: hostel.id,
        p_semester_code: semester,
      });

      if (!active) return;
      if (error) {
        setRooms([]);
        setRoomId("");
        setRoomError(`Couldn't load live rooms: ${error.message}`);
        return;
      }

      const availableRooms = data || [];
      setRooms(availableRooms);
      setRoomsPage(0);
      setRoomId((current) => availableRooms.some((room) => room.id === current) ? current : "");
    }

    void loadRooms();
    return () => { active = false; };
  }, [supabase, hostel.id, semester]);

  useEffect(() => {
    let active = true;
    async function loadReviews() {
      if (!supabase) return;
      const { data, error } = await supabase.from("public_hostel_rating_reviews")
        .select("id, hostel_id, safety, cleanliness, water_power, internet, campus_access, value_for_money, created_at")
        .eq("hostel_id", hostel.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (!active) return;
      if (error) {
        setRatingError(`Couldn't load verified student ratings: ${error.message}`);
        return;
      }
      setReviews(data || []);
      setRatingError("");
    }
    void loadReviews();
    return () => { active = false; };
  }, [supabase, hostel.id]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    const channel = supabase.channel(`hostel-rating-updates-${hostel.id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "hostel_rating_events",
        filter: `hostel_id=eq.${hostel.id}`,
      }, async () => {
        const { data, error } = await supabase.from("public_hostel_rating_reviews")
          .select("id, hostel_id, safety, cleanliness, water_power, internet, campus_access, value_for_money, created_at")
          .eq("hostel_id", hostel.id)
          .order("created_at", { ascending: false })
          .limit(50);
        if (!active) return;
        if (error) {
          setRatingError(`A new rating arrived but couldn't be loaded: ${error.message}`);
          return;
        }
        setReviews(data || []);
        await onRatingsChange?.();
      })
      .subscribe((status) => {
        if (active && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          setRatingError("Live rating updates are unavailable. Reload the page to see the latest ratings.");
        }
      });
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, hostel.id, onRatingsChange]);

  useEffect(() => {
    let active = true;
    if (!supabase || !user) {
      setStaffRole("");
      setPendingBookings([]);
      return () => { active = false; };
    }

    async function loadStaffQueue() {
      const { data: assignment, error: roleError } = await supabase
        .from("hostel_staff")
        .select("role")
        .eq("user_id", user.id)
        .eq("hostel_id", hostel.id)
        .maybeSingle();

      if (!active) return;
      if (roleError) {
        setStaffError(`Couldn't check hostel staff access: ${roleError.message}`);
        return;
      }

      setStaffRole(assignment?.role || "");
      if (!assignment) {
        setPendingBookings([]);
        return;
      }

      const { data, error } = await supabase
        .from("semester_bookings")
        .select("id, semester_code, payment_plan, created_at, room:rooms!inner(hostel_id, room_number, room_type)")
        .eq("status", "pending")
        .order("created_at", { ascending: true });

      if (!active) return;
      if (error) {
        setStaffError(`Couldn't load booking approvals: ${error.message}`);
        return;
      }
      setPendingBookings((data || []).filter((row) => row.room?.hostel_id === hostel.id));
      setStaffError("");
    }

    void loadStaffQueue();
    return () => { active = false; };
  }, [supabase, user, hostel.id]);

  async function submitBooking(event) {
    event.preventDefault();
    setBookingError("");
    if (!user || !profile) {
      onAuth("signup");
      return;
    }
    if (!supabase) {
      setBookingError("Connect BU Nest to Supabase before requesting a live booking.");
      return;
    }
    if (!selectedRoom) {
      setBookingError("Choose an available room number first.");
      return;
    }

    setBusy(true);
    const { data, error } = await supabase
      .from("semester_bookings")
      .insert({
        student_id: user.id,
        room_id: selectedRoom.id,
        semester_code: semester,
        payment_plan: "full",
      })
      .select("id, status, room_id, semester_code, payment_plan, created_at")
      .single();
    setBusy(false);

    if (error) {
      setBookingError(error.code === "23505"
        ? "That room was just reserved. Choose another available room."
        : `Booking request failed: ${error.message}`);
      return;
    }

    onBookingChange({
      ...data,
      hostel_id: hostel.id,
      room: selectedRoom,
    });
    setRooms((current) => current.filter((room) => room.id !== selectedRoom.id));
    setRoomId("");
  }

  async function reviewBooking(id, status) {
    setStaffError("");
  }

  async function submitRating(event) {
    event.preventDefault();
    setRatingError("");
    setRatingNotice("");
    setRatingBusy(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`Couldn't verify your sign-in: ${sessionError.message}`);
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Sign in with the resident account to submit a rating.");
      const response = await fetch("/api/hostels/ratings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: checkinCode, hostelId: hostel.id, ...ratingForm }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Couldn't submit your rating.");
      setRatingNotice("Thank you. Your one-time check-in rating was recorded.");
      setCheckinCode("");
      setRatingForm({ safety: 0, cleanliness: 0, waterPower: 0, internet: 0, campusAccess: 0, valueForMoney: 0 });
      const { data, error } = await supabase.from("public_hostel_rating_reviews")
        .select("id, hostel_id, safety, cleanliness, water_power, internet, campus_access, value_for_money, created_at")
        .eq("hostel_id", hostel.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(`Rating saved, but the live review list did not refresh: ${error.message}`);
      setReviews(data || []);
      await onRatingsChange?.();
    } catch (submitError) {
      setRatingError(submitError.message);
    } finally {
      setRatingBusy(false);
    }
    const { error } = await supabase
      .from("semester_bookings")
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      setStaffError(`Couldn't ${status} this request: ${error.message}`);
      return;
    }
    setPendingBookings((current) => current.filter((bookingRow) => bookingRow.id !== id));
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-[2%] py-4">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>⌂ Home</span><span>›</span><span>Hostels</span><span>›</span><strong className="text-slate-800">{hostel.name}</strong>
      </div>

      <section className="grid gap-4 xl:grid-cols-[1.1fr_1fr_300px]">
        <div role="img" aria-label={`${hostel.name} hostel photo`} className="min-h-[240px] rounded-xl bg-cover bg-center shadow-card" style={{ backgroundImage: hostel.imageUrl ? `url('${hostel.imageUrl}')` : undefined, backgroundPosition: hostel.imagePosition }} />
        <div className="py-1">
          <span className="inline-flex rounded-md bg-gold px-3 py-1 text-xs font-bold text-navy">✓ Verified Hostel</span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">{hostel.name}</h1>
          <p className="mt-1 text-sm text-slate-700">⌖ {hostel.landmark}</p>
          <p className="mt-2 text-lg tracking-wide text-amber-500">{hostel.ratingCount ? "★".repeat(Math.round(hostel.rating)) : "☆☆☆☆☆"} <span className="text-sm font-bold text-slate-800">{hostel.ratingCount ? Number(hostel.rating).toFixed(1) : "Not rated yet"}</span> <span className="text-xs text-slate-500">({hostel.ratingCount || 0} verified check-ins)</span></p>
          {hostel.description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">{hostel.description}</p>}
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {hostel.facilities.slice(0, 5).map((facility, index) => <div key={facility} className="rounded-lg bg-amber-50 p-2 text-center text-[10px] font-medium text-slate-700"><span className="mb-1 block text-xl">{["🛡", "⌁", "▰", "♨", "⌂"][index]}</span>{facility}</div>)}
          </div>
        </div>

        <aside id="room-booking" className="h-fit overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <h2 className="bg-navy px-4 py-3 text-sm font-bold text-white">▦ &nbsp; Book this hostel</h2>
          {occupiedBooking ? (
            <div className="space-y-3 p-4">
              <div className={`rounded-lg p-3 text-sm ${hostelBooking.status === "approved" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                <strong className="block">{hostelBooking.status === "approved" ? "✓ Booking approved" : "◷ Approval pending"}</strong>
                <span className="mt-1 block text-xs">Room {hostelBooking.room?.room_number || "—"} · {hostelBooking.semester_code}</span>
              </div>
              {hostelBooking.status === "approved" && <button type="button" onClick={onOpenChat} className="w-full rounded-lg bg-gold px-3 py-2.5 text-xs font-bold text-navy hover:bg-amber-300">Open {hostel.name} chat →</button>}
              <p className="text-center text-[10px] text-slate-500">Your booking status is updated by hostel staff.</p>
            </div>
          ) : (
            <form onSubmit={submitBooking} className="space-y-3 p-4">
              <label className="block text-xs font-semibold text-slate-700">Academic semester
                <select value={semester} onChange={(event) => setSemester(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal">
                  {semesters.map((semesterCode) => <option key={semesterCode} value={semesterCode}>{semesterCode.replace("-S", " · Semester ")}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">Room number
                <select aria-label="Room number" value={roomId} onChange={(event) => setRoomId(event.target.value)} disabled={!rooms.length} className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal disabled:bg-slate-50">
                  <option value="">{rooms.length ? "Select an available room" : "No available rooms"}</option>
                  {rooms.map((room) => <option key={room.id} value={room.id}>Room {room.room_number} · {room.room_type} · {room.gender_policy === "mixed" ? "Mixed" : room.gender_policy === "female" ? "Female" : "Male"}</option>)}
                </select>
              </label>
              {selectedRoom && (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <div className="grid h-32 grid-cols-2 gap-1 bg-slate-100 p-1">
                    {[selectedRoom.image_url, selectedRoom.image_url_secondary || selectedRoom.image_url].map((imageUrl, index) => (
                      <div key={`${imageUrl}-${index}`} role="img" aria-label={`Room ${selectedRoom.room_number} photo ${index + 1}`} className="rounded-md bg-slate-100 bg-cover bg-center" style={{ backgroundImage: imageUrl ? `url('${imageUrl}')` : undefined, backgroundPosition: selectedRoom.image_position }} />
                    ))}
                  </div>
                  <div className="p-3 text-xs">
                    <strong className="block text-slate-900">Room {selectedRoom.room_number} · {selectedRoom.room_type}</strong>
                    <span className="mt-1 block text-slate-600">UGX {selectedRoom.price_per_semester.toLocaleString("en-UG")} / semester</span>
                    <span className="mt-1 block text-slate-500">Room arrangement: {selectedRoom.gender_policy === "mixed" ? "Mixed gender" : selectedRoom.gender_policy === "female" ? "Female" : "Male"}</span>
                  </div>
                </div>
              )}
              {roomError && <p role="status" className="text-[10px] leading-relaxed text-amber-800">{roomError}</p>}
              {bookingError && <p role="alert" className="text-[10px] leading-relaxed text-rose-700">{bookingError}</p>}
              <button type="submit" disabled={!selectedRoom || busy} className="w-full rounded-lg bg-gold px-3 py-2.5 text-xs font-bold text-navy hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? "Sending request…" : "▦ &nbsp; Request booking"}
              </button>
              {(!user || !profile) && <p className="text-center text-[10px] text-slate-500">Student registration is required to request a room.</p>}
              {hostel.contact_phone ? <a href={`tel:${hostel.contact_phone}`} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-xs font-semibold text-slate-800 hover:bg-slate-50">Contact hostel · {hostel.contact_phone}</a> : <p className="text-center text-[10px] text-slate-500">The hostel administrator has not added a contact phone.</p>}
            </form>
          )}
        </aside>
      </section>

      {staffRole && pendingBookings.length > 0 && (
        <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-bold text-slate-900">Booking approval queue · {staffRole}</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {pendingBookings.map((request) => (
              <article key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-3">
                <p className="text-xs"><strong>Room {request.room.room_number} · {request.room.room_type}</strong><span className="mt-1 block text-slate-500">{request.semester_code} · {request.payment_plan === "full" ? "Full semester" : "50% retention"}</span></p>
                <div className="flex gap-2"><button type="button" onClick={() => reviewBooking(request.id, "rejected")} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs">Decline</button><button type="button" onClick={() => reviewBooking(request.id, "approved")} className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">Approve</button></div>
              </article>
            ))}
          </div>
          {staffError && <p role="alert" className="mt-2 text-xs text-rose-700">{staffError}</p>}
        </section>
      )}
      {staffError && !pendingBookings.length && <p role="alert" className="mt-3 text-xs text-rose-700">{staffError}</p>}

      <nav aria-label="Hostel information" className="mt-5 flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {tabs.map((tab) => <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold ${activeTab === tab ? "bg-gold text-navy" : "bg-white text-slate-600 hover:bg-slate-100"}`}>{tab === "About" ? "⌂" : tab === "Rooms" ? "▰" : tab === "Facilities" ? "♧" : tab === "Reviews" ? "☷" : "⌖"} &nbsp; {tab}</button>)}
      </nav>

      {activeTab === "Location" ? (
        <section className="mt-4 rounded-xl bg-white p-6 shadow-card"><h2 className="text-lg font-bold text-slate-900">⌖ Location</h2><p className="mt-2 text-sm text-slate-600">{hostel.landmark}</p><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hostel.name}, ${hostel.landmark}, Uganda`)}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Open location in Maps →</a></section>
      ) : activeTab === "Reviews" ? (
        <section className="mt-4 space-y-4">
          {approvedResident && <form onSubmit={submitRating} className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-lg font-bold text-navy">Rate your first check-in</h2>
            <p className="mt-1 text-xs text-slate-500">Ask the hostel administrator for a one-time check-in code. Each code can submit one rating.</p>
            <label className="mt-4 block text-xs font-semibold">One-time check-in code
              <input required value={checkinCode} onChange={(event) => setCheckinCode(event.target.value.toUpperCase())} placeholder="BN-…" maxLength={35} className="mt-1 h-10 w-full max-w-sm rounded-md border border-slate-300 px-3 font-mono text-sm" />
            </label>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ratingCategories.map(([field, label]) => <fieldset key={field}>
                <legend className="text-xs font-semibold text-slate-700">{label}</legend>
                <div className="mt-1 flex gap-1" role="radiogroup" aria-label={label}>
                  {[1, 2, 3, 4, 5].map((score) => <button key={score} type="button" role="radio" aria-checked={ratingForm[field] === score} aria-label={`${score} of 5 for ${label}`} onClick={() => setRatingForm((current) => ({ ...current, [field]: score }))} className={`text-2xl ${ratingForm[field] >= score ? "text-amber-500" : "text-slate-300"}`}>★</button>)}
                </div>
              </fieldset>)}
            </div>
            {ratingError && <p role="alert" className="mt-3 text-xs text-rose-700">{ratingError}</p>}
            {ratingNotice && <p role="status" className="mt-3 text-xs text-emerald-700">{ratingNotice}</p>}
            <button type="submit" disabled={ratingBusy || ratingCategories.some(([field]) => ratingForm[field] < 1)} className="mt-4 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{ratingBusy ? "Submitting…" : "Submit verified rating"}</button>
          </form>}
          {ratingError && !approvedResident && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{ratingError}</p>}
          {reviews.length ? <div className="grid gap-3 md:grid-cols-2">{reviews.map((review) => {
            const scores = ratingCategories.map(([field]) => review[field === "waterPower" ? "water_power" : field === "campusAccess" ? "campus_access" : field === "valueForMoney" ? "value_for_money" : field]);
            const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
            return <article key={review.id} className="rounded-xl bg-white p-5 shadow-card">
              <strong className="text-sm text-slate-900">Verified hostel check-in</strong>
              <p className="my-1 text-amber-500">{"★".repeat(Math.round(average))}{"☆".repeat(5 - Math.round(average))} <span className="text-xs text-slate-600">{average.toFixed(1)} / 5</span></p>
              <p className="text-xs text-slate-500">Submitted {new Date(review.created_at).toLocaleDateString()}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-slate-600">{ratingCategories.map(([field, label], index) => <div key={field}><dt>{label}</dt><dd className="font-semibold">{scores[index]} / 5</dd></div>)}</dl>
            </article>;
          })}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No verified student ratings yet.</p>}
        </section>
      ) : activeTab === "Facilities" ? (
        <section className="mt-4 rounded-xl bg-white p-5 shadow-card"><h2 className="text-lg font-bold">Facilities & services</h2>{hostel.facilities.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{hostel.facilities.map((facility) => <div key={facility} className="rounded-lg border border-slate-100 p-4 text-sm">✓ &nbsp;{facility}</div>)}</div> : <p className="mt-3 text-sm text-slate-500">No facilities have been listed by the hostel administrator.</p>}</section>
      ) : (
        <section className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.5fr_280px]">
          <article className="rounded-xl bg-white p-5 shadow-card"><h2 className="text-base font-bold text-slate-900">ⓘ &nbsp; About this hostel</h2><p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-slate-600">{hostel.description || "The hostel administrator has not added a description yet."}</p><p className="mt-4 text-xs text-slate-600">⌖ {hostel.landmark}</p><p className="mt-2 text-xs text-slate-600">{hostel.residentCount || 0} students with approved bookings</p></article>
          <article className="rounded-xl bg-white p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-slate-900">▰ &nbsp; Available rooms</h2><span className="text-[10px] text-slate-500">{rooms.length} available</span></div>
            {roomError ? <p className="rounded-lg bg-amber-50 p-4 text-xs text-amber-900">{roomError}</p> : rooms.length ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visibleRooms.map((room) => <article key={room.id} className="overflow-hidden rounded-lg border border-slate-200"><div className="grid h-24 grid-cols-2 gap-0.5 bg-slate-100"><div role="img" aria-label={`Room ${room.room_number} photo 1`} className="bg-slate-100 bg-cover bg-center" style={{ backgroundImage: room.image_url ? `url('${room.image_url}')` : undefined, backgroundPosition: room.image_position }} /><div role="img" aria-label={`Room ${room.room_number} photo 2`} className="bg-slate-100 bg-cover bg-center" style={{ backgroundImage: room.image_url_secondary || room.image_url ? `url('${room.image_url_secondary || room.image_url}')` : undefined, backgroundPosition: room.image_position }} /></div><div className="p-2.5"><h3 className="text-xs font-bold">Room {room.room_number} · {room.room_type}</h3><p className="mt-1 text-[10px] text-slate-600">UGX {room.price_per_semester.toLocaleString("en-UG")} / Semester</p><button type="button" onClick={() => { setRoomId(room.id); document.getElementById("room-booking")?.scrollIntoView({ behavior: "smooth" }); }} className="mt-2 w-full rounded-md bg-navy px-2 py-2 text-[10px] font-semibold text-white hover:bg-blue-950">Select room →</button></div></article>)}</div>
                {rooms.length > 6 && <div className="mt-3 flex items-center justify-end gap-2"><span className="mr-1 text-[10px] text-slate-500">Showing {roomsPage * 6 + 1}–{Math.min((roomsPage + 1) * 6, rooms.length)} of {rooms.length}</span><button type="button" disabled={roomsPage === 0} onClick={() => setRoomsPage((current) => Math.max(0, current - 1))} aria-label="Previous rooms" className="rounded border border-slate-300 px-2.5 py-1 text-xs disabled:opacity-40">←</button><button type="button" disabled={(roomsPage + 1) * 6 >= rooms.length} onClick={() => setRoomsPage((current) => current + 1)} className="rounded bg-navy px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">View others →</button></div>}
              </>
            ) : <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">No rooms are currently available for {semester}.</p>}
          </article>
          <aside className="rounded-xl bg-white p-4 shadow-card"><h2 className="font-bold text-slate-900">Verified student ratings</h2><p className="mt-3 text-3xl font-bold text-navy">{hostel.ratingCount ? Number(hostel.rating).toFixed(1) : "—"}<span className="text-sm font-normal text-slate-500"> / 5</span></p><p className="mt-1 text-xs text-slate-500">{hostel.ratingCount || 0} one-time check-in ratings</p><button type="button" onClick={() => setActiveTab("Reviews")} className="mt-4 font-semibold text-amber-700">View verified ratings →</button></aside>
        </section>
      )}
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy px-5 py-4 text-xs text-white"><span>🎓 &nbsp; BU Nest student accommodation</span><span>✓ &nbsp; Verified hostel listing</span><span>★ &nbsp; Ratings from verified check-ins</span></footer>
    </main>
  );
}
