"use client";

import { useEffect, useMemo, useState } from "react";
import ProfileAvatar from "./profile-avatar";

const semesters = (() => {
  const year = new Date().getFullYear();
  return [`${year}-S1`, `${year}-S2`, `${year + 1}-S1`];
})();

export default function HostelDetails({ hostel, supabase, user, profile, booking, onBookingChange, onAuth, onOpenChat }) {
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
  const tabs = ["About", "Rooms", "Facilities", "Reviews", "Location"];

  const selectedRoom = rooms.find((room) => room.id === roomId);
  const hostelBooking = booking?.hostel_id === hostel.id ? booking : null;
  const occupiedBooking = hostelBooking && ["pending", "approved"].includes(hostelBooking.status);
  const displayedRooms = activeTab === "Rooms" || activeTab === "About";
  const currentYear = useMemo(() => new Date().getFullYear(), []);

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
      setRoomId((current) => availableRooms.some((room) => room.id === current) ? current : "");
    }

    void loadRooms();
    return () => { active = false; };
  }, [supabase, hostel.id, semester]);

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
        <div className="grid min-h-[230px] grid-cols-[1fr_82px] gap-2">
          <div role="img" aria-label={`${hostel.name} hostel gallery`} className="relative min-h-[240px] rounded-xl bg-cover shadow-card" style={{ backgroundImage: `url('${hostel.imageUrl}')`, backgroundPosition: hostel.imagePosition }}>
            <span className="absolute bottom-3 left-3 rounded bg-black/70 px-3 py-1 text-sm font-semibold text-white">▣ 1 / 6</span>
          </div>
          <div className="grid grid-rows-3 gap-2">
            {[hostel.rooms[0]?.imagePosition, "43% 47%", "68% 47%"].map((position, index) => (
              <div key={index} role="img" aria-label={`Gallery photo ${index + 2}`} className="rounded-lg bg-cover shadow-card" style={{ backgroundImage: `url('${hostel.imageUrl}')`, backgroundPosition: position }} />
            ))}
          </div>
        </div>
        <div className="py-1">
          <span className="inline-flex rounded-md bg-gold px-3 py-1 text-xs font-bold text-navy">✓ Verified Hostel</span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">{hostel.name}</h1>
          <p className="mt-1 text-sm text-slate-700">⌖ {hostel.landmark}</p>
          <p className="mt-2 text-lg tracking-wide text-amber-500">★★★★★ <span className="text-sm font-bold text-slate-800">{hostel.rating}</span> <span className="text-xs text-slate-500">(120 reviews)</span></p>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">A modern and comfortable hostel offering a secure, conducive and friendly environment for students.</p>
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
                      <div key={`${imageUrl}-${index}`} role="img" aria-label={`Room ${selectedRoom.room_number} photo ${index + 1}`} className="rounded-md bg-cover bg-center" style={{ backgroundImage: `url('${imageUrl}')`, backgroundPosition: selectedRoom.image_position }} />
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
              <p className="text-center text-[10px] text-slate-500">OR</p>
              <button type="button" onClick={onOpenChat} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">☏ &nbsp; Contact hostel</button>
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
        <section className="mt-4 rounded-xl bg-white p-6 shadow-card"><h2 className="text-lg font-bold text-slate-900">⌖ Location</h2><p className="mt-2 text-sm text-slate-600">{hostel.name} is {hostel.landmark}. It is convenient for students traveling to Busitema University.</p><div className="mt-4 grid h-48 place-items-center rounded-lg border border-slate-200 bg-slate-100 text-center text-sm text-slate-500">Campus area map preview<br /><strong className="text-navy">{hostel.landmark}</strong></div></section>
      ) : activeTab === "Reviews" ? (
        <section className="mt-4 grid gap-4 md:grid-cols-2">{["Brian Okello", "Aisha Nakaayi"].map((review, index) => <article key={review} className="rounded-xl bg-white p-5 shadow-card"><ProfileAvatar name={review} size="h-10 w-10" /><strong className="ml-3 text-sm text-slate-900">{review}</strong><p className="my-1 text-amber-500">★★★★★</p><p className="text-sm text-slate-600">{index === 0 ? "Great hostel! Clean, secure and very close to campus." : "Excellent services and friendly staff."}</p></article>)}</section>
      ) : activeTab === "Facilities" ? (
        <section className="mt-4 rounded-xl bg-white p-5 shadow-card"><h2 className="text-lg font-bold">Facilities & services</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{hostel.facilities.map((facility) => <div key={facility} className="rounded-lg border border-slate-100 p-4 text-sm">✓ &nbsp;{facility}</div>)}</div></section>
      ) : (
        <section className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.5fr_280px]">
          <article className="rounded-xl bg-white p-5 shadow-card"><h2 className="text-base font-bold text-slate-900">ⓘ &nbsp; About this hostel</h2><p className="mt-3 text-xs leading-relaxed text-slate-600">{hostel.name} is strategically located {hostel.landmark}, offering comfortable rooms, reliable Wi-Fi, and excellent services at affordable semester rates.</p><div className="mt-4 rounded-lg bg-amber-50 p-4"><h3 className="text-sm font-bold">🏆 Why choose {hostel.name}?</h3><ul className="mt-2 space-y-1 text-xs text-slate-700"><li>✓ Prime location near campus</li><li>✓ Modern and clean facilities</li><li>✓ Semester-based booking</li><li>✓ Friendly management</li></ul></div></article>
          <article className="rounded-xl bg-white p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-slate-900">▰ &nbsp; Available rooms</h2><button type="button" onClick={() => setActiveTab("Rooms")} className="text-xs font-semibold text-amber-700">View all rooms →</button></div>
            {roomError ? <p className="rounded-lg bg-amber-50 p-4 text-xs text-amber-900">{roomError}</p> : rooms.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rooms.map((room) => <article key={room.id} className="overflow-hidden rounded-lg border border-slate-200"><div role="img" aria-label={`Room ${room.room_number}`} className="h-24 bg-cover" style={{ backgroundImage: `url('${room.image_url}')`, backgroundPosition: room.image_position }} /><div className="p-2.5"><h3 className="text-xs font-bold">Room {room.room_number} · {room.room_type}</h3><p className="mt-1 text-[10px] text-slate-600">UGX {room.price_per_semester.toLocaleString("en-UG")} / Semester</p><button type="button" onClick={() => { setRoomId(room.id); document.getElementById("room-booking")?.scrollIntoView({ behavior: "smooth" }); }} className="mt-2 w-full rounded-md bg-navy px-2 py-2 text-[10px] font-semibold text-white hover:bg-blue-950">Select room →</button></div></article>)}</div>
            ) : <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">No rooms are currently available for {semester}.</p>}
          </article>
          <aside className="rounded-xl bg-white p-4 shadow-card"><h2 className="font-bold text-slate-900">☁ Student reviews</h2><div className="mt-4 space-y-4 text-xs"><p><strong>Brian Okello</strong><span className="block text-amber-500">★★★★★</span><span className="text-slate-600">“Great hostel! Clean, secure and very close to campus.”</span></p><p><strong>Aisha Nakaayi</strong><span className="block text-amber-500">★★★★★</span><span className="text-slate-600">“Excellent services and friendly staff.”</span></p><button type="button" onClick={() => setActiveTab("Reviews")} className="font-semibold text-amber-700">See more reviews →</button></div></aside>
        </section>
      )}
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy px-5 py-4 text-xs text-white"><span>🎓 &nbsp; A better stay for a brighter future</span><span>🛡 &nbsp; Secure & comfortable</span><span>🤝 &nbsp; Student focused</span></footer>
    </main>
  );
}
