"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import AuthModal from "./components/auth-modal";
import ChatBubbleIcon from "./components/chat-bubble-icon";
import ChatScreen from "./components/chat-screen";
import HostelDetails from "./components/hostel-details";
import ProfileAvatar from "./components/profile-avatar";
import SupportWidget from "./components/support-widget";
import StudentReceiptsDialog from "./components/student-receipts-dialog";
import StudentProfileDialog from "./components/student-profile-dialog";
import { getSupabaseBrowserClient } from "../lib/supabase";

const benefits = [
  { icon: "🛡", title: "Trusted Hostels", detail: "Verified & safe" },
  { icon: "⚡", title: "Easy Booking", detail: "In a few steps" },
  { icon: "◷", title: "Helpful Support", detail: "Here when you need us" },
  { icon: "♟", title: "Student Friendly", detail: "Designed for you" },
];

function Brand({ onClick, compact = false }) {
  return (
    <button type="button" onClick={onClick} aria-label="BU Nest home" className={`flex shrink-0 items-center gap-2 text-left text-white ${compact ? "scale-90 origin-left" : ""}`}>
      <Image src="/images/bu-nest-logo.jpg" alt="" width={48} height={48} className="h-11 w-11 rounded-full object-cover" priority />
      <span>
        <strong className="block text-[24px] leading-none tracking-[-1px]">BU <span className="text-gold">Nest</span></strong>
        <small className="mt-1 block text-[10px] italic">Find · Compare · Book</small>
      </span>
    </button>
  );
}

function HostelCard({ hostel, onDetails }) {
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-lg">
      <div role="img" aria-label={`${hostel.name} exterior`} className="relative h-36 bg-slate-100 bg-cover" style={{ backgroundImage: hostel.imageUrl ? `url('${hostel.imageUrl}')` : undefined, backgroundPosition: hostel.imagePosition }}>
        <span className="absolute left-2 top-2 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-semibold text-white">● Available</span>
        <span className="absolute right-2 top-2 rounded-full bg-navy/90 px-2.5 py-1 text-[10px] font-bold text-white"><span className="text-gold">★</span> {hostel.ratingCount ? hostel.rating.toFixed(1) : "No ratings"}{hostel.ratingCount ? ` · ${hostel.ratingCount}` : ""}</span>
      </div>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">{hostel.name}</h3>
          <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">✓ Verified</span>
        </div>
        <p className="mt-1 text-xs text-slate-600">⌖ {hostel.landmark}</p>
        <p className="mt-1 text-[10px] text-slate-500">{hostel.residentCount || 0} approved resident students</p>
        <div className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 border-b border-slate-100 pb-2 text-[10px] text-slate-600">{hostel.facilities.slice(0, 3).map((facility) => <span key={facility}>⌁ {facility}</span>)}</div>
        <div className="flex items-end justify-between gap-2 pt-2.5">
          <button type="button" onClick={() => onDetails(hostel)} className="rounded-md bg-navy px-3 py-2 text-center text-[11px] font-semibold text-white transition hover:bg-blue-950">View details <span className="text-gold">→</span></button>
          <p className="text-right"><strong className="block text-xs text-slate-900">UGX {hostel.price.toLocaleString("en-UG")}</strong><span className="text-[10px] text-slate-500">from / semester</span></p>
        </div>
      </div>
    </article>
  );
}

function SearchFilters({ nameQuery, setNameQuery, location, setLocation, roomType, setRoomType, onSearch }) {
  return (
    <form onSubmit={onSearch} className="grid w-full grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg md:grid-cols-[1.2fr_1fr_1fr_110px]">
      <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3"><span className="text-xl text-navy" aria-hidden="true">⌕</span><input aria-label="Search hostel name" value={nameQuery} onChange={(event) => setNameQuery(event.target.value)} placeholder="Search by hostel name..." className="w-full min-w-0 text-xs outline-none" /></label>
      <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3"><span className="text-lg text-navy" aria-hidden="true">⌖</span><select value={location} onChange={(event) => setLocation(event.target.value)} aria-label="Filter by campus location" className="w-full min-w-0 bg-white text-xs text-slate-600 outline-none"><option value="">All locations</option><option>Near Main Campus</option><option>Engineering Block</option><option>Library</option><option>Main Gate</option></select></label>
      <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3"><span className="text-lg text-navy" aria-hidden="true">▦</span><select value={roomType} onChange={(event) => setRoomType(event.target.value)} aria-label="Filter by room type" className="w-full min-w-0 bg-white text-xs text-slate-600 outline-none"><option value="">Any room type</option><option>Single Room</option><option>Double Room</option><option>Shared Room</option></select></label>
      <button type="submit" className="h-11 rounded-lg bg-gold text-xs font-bold text-navy transition hover:bg-amber-300">⌕ Search</button>
    </form>
  );
}

function SiteHeader({ screen, setScreen, onAuth, user, profile, onLogout, hasAssigned, staffRole, onOpenChat, onOpenProfile, onOpenReceipts, onOpenSupport }) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const displayName = profile?.full_name || user?.user_metadata?.full_name;
  const dashboardPath = staffRole === "admin" ? "/admin" : staffRole === "landlord" ? "/landlord" : staffRole === "secretary" ? "/secretary" : "";
  return (
    <header className="relative z-20 flex min-h-[68px] flex-wrap items-center justify-between gap-2 border-b-2 border-gold bg-navy px-[4%] py-2 text-white">
      <Brand onClick={() => setScreen("home")} />
      <nav aria-label="Main navigation" className="order-3 flex w-full items-center justify-center gap-1 md:order-none md:w-auto md:gap-2">
        <button type="button" onClick={() => setScreen("home")} className={`rounded-md px-3 py-2 text-xs sm:text-sm ${screen === "home" ? "bg-white/10 text-gold" : "hover:bg-white/10"}`}>⌂ Home</button>
        <button type="button" onClick={() => setScreen("explore")} className={`rounded-md px-3 py-2 text-xs sm:text-sm ${screen === "explore" ? "bg-white/10 text-gold" : "hover:bg-white/10"}`}>Hostels ⌄</button>
        {hasAssigned && <button type="button" onClick={onOpenChat} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs sm:text-sm ${screen === "chat" ? "bg-white/10 text-gold" : "hover:bg-white/10"}`}><ChatBubbleIcon className="h-4 w-4" /> Chat</button>}
        <button type="button" onClick={() => setScreen("explore")} className="rounded-md px-3 py-2 text-xs hover:bg-white/10 sm:text-sm">About</button>
        <button type="button" onClick={onOpenSupport} className="rounded-md px-3 py-2 text-xs hover:bg-white/10 sm:text-sm">Help</button>
      </nav>
      <div className="flex items-center gap-2">
        {user ? (
          <div className="relative">
            <button type="button" aria-expanded={profileMenuOpen} aria-haspopup="menu" onClick={() => setProfileMenuOpen((open) => !open)} className="flex items-center gap-2 rounded-full p-1 text-left hover:bg-white/10">
              <ProfileAvatar name={displayName} src={profile?.avatar_url} size="h-10 w-10" />
              <span className="hidden max-w-28 sm:block"><strong className="block truncate text-xs">{displayName || "Student"}</strong><small className="block truncate text-[9px] text-slate-300">Student · @{profile?.username || "student"}</small></span>
            </button>
            {profileMenuOpen && (
              <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
                <div className="border-b border-slate-100 px-3 py-3">
                  <strong className="block truncate text-sm">{displayName || "Student"}</strong>
                  <span className="mt-1 block truncate text-xs text-slate-500">@{profile?.username || "student"}</span>
                  {profile?.student_id && <span className="mt-1 block text-[11px] text-slate-500">{profile.student_id}</span>}
                </div>
                <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); onOpenProfile(); }} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50">View profile</button>
                <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); onOpenReceipts(); }} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50">My payment receipts</button>
                {dashboardPath && <Link role="menuitem" href={dashboardPath} onClick={() => setProfileMenuOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50">Staff dashboard</Link>}
                <div className="my-1 border-t border-slate-100" />
                <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); void onLogout(); }} className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50">Sign out</button>
              </div>
            )}
          </div>
        ) : (
          <>
            <button type="button" onClick={() => onAuth("login")} className="rounded-lg border border-white px-3 py-2 text-xs font-semibold hover:bg-white/10 sm:text-sm">♟ Login</button>
            <button type="button" onClick={() => onAuth("signup")} className="rounded-lg bg-gold px-3 py-2 text-xs font-bold text-navy hover:bg-amber-300 sm:text-sm">♟ Sign Up</button>
          </>
        )}
      </div>
    </header>
  );
}

export default function HomePage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [screen, setScreen] = useState("home");
  const [hostels, setHostels] = useState([]);
  const [hostelPage, setHostelPage] = useState(0);
  const [nameQuery, setNameQuery] = useState("");
  const [location, setLocation] = useState("");
  const [roomType, setRoomType] = useState("");
  const [selectedHostel, setSelectedHostel] = useState(hostels[0]);
  const [authMode, setAuthMode] = useState("");
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [receiptsDialogOpen, setReceiptsDialogOpen] = useState(false);
  const [registrationReminderOpen, setRegistrationReminderOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [staffRole, setStaffRole] = useState("");
  const [booking, setBooking] = useState(null);
  const [appError, setAppError] = useState("");
  const userId = user?.id;

  useEffect(() => {
    if (user || authMode) return undefined;
    const reminder = window.setInterval(() => {
      setRegistrationReminderOpen(true);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(reminder);
  }, [user, authMode]);

  const loadHostels = useCallback(async () => {
    if (!supabase) {
      setHostels([]);
      return;
    }

    const [
      { data, error },
      { data: ratingSummaries, error: ratingsError },
      { data: residentCounts, error: residentsError },
    ] = await Promise.all([
      supabase
        .from("hostels")
        .select("id, code, name, landmark, image_url, image_position, description, contact_phone, facilities, is_verified, is_archived, rooms(id, room_number, room_type, price_per_semester, image_url, image_url_secondary, image_position, is_active)")
        .eq("is_verified", true)
        .eq("is_archived", false)
        .order("name"),
      supabase.from("public_hostel_rating_summary")
        .select("hostel_id, rating_count, average_rating"),
      supabase.from("public_hostel_resident_counts").select("hostel_id, resident_count"),
    ]);

    if (error) {
      setHostels([]);
      setAppError(`Couldn't load live hostel listings: ${error.message}`);
      return;
    }
    if (ratingsError || residentsError) {
      setHostels([]);
      setAppError(`Couldn't load live hostel information: ${ratingsError?.message || residentsError?.message}`);
      return;
    }

    const summaryByHostel = Object.fromEntries((ratingSummaries || []).map((summary) => [summary.hostel_id, summary]));
    const residentCountByHostel = Object.fromEntries((residentCounts || []).map((summary) => [summary.hostel_id, summary.resident_count]));
    const liveHostels = (data || []).map((hostel) => {
      const rooms = (hostel.rooms || []).filter((room) => room.is_active);
      const prices = rooms.map((room) => room.price_per_semester);
      const summary = summaryByHostel[hostel.id];
      return {
        ...hostel,
        filterLocation: hostel.landmark,
        imageUrl: hostel.image_url,
        imagePosition: hostel.image_position,
        price: prices.length ? Math.min(...prices) : 0,
        rating: Number(summary?.average_rating || 0),
        ratingCount: Number(summary?.rating_count || 0),
        residentCount: Number(residentCountByHostel[hostel.id] || 0),
        rooms: rooms.map((room) => ({
          ...room,
          name: room.room_type,
          imagePosition: room.image_position,
        })),
        facilities: hostel.facilities || [],
      };
    });
    setHostels(liveHostels);
    setAppError("");
  }, [supabase]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!active) return;
      await loadHostels();
    };
    void refresh();
    return () => { active = false; };
  }, [loadHostels]);

  useEffect(() => {
    if (screen !== "details" || !selectedHostel) return;
    const refreshedHostel = hostels.find((hostel) => hostel.id === selectedHostel.id);
    if (refreshedHostel && refreshedHostel !== selectedHostel) setSelectedHostel(refreshedHostel);
  }, [hostels, screen, selectedHostel]);

  const matchingHostels = useMemo(() => {
    const query = nameQuery.trim().toLowerCase();
    return hostels.filter((hostel) => {
      const matchesName = hostel.name.toLowerCase().includes(query);
      const matchesLocation = !location || hostel.filterLocation.toLowerCase().includes(location.toLowerCase());
      const matchesRoom = !roomType || hostel.rooms.some((room) => room.name === roomType);
      return matchesName && matchesLocation && matchesRoom;
    });
  }, [hostels, nameQuery, location, roomType]);
  const visibleMatchingHostels = matchingHostels.slice(hostelPage * 4, hostelPage * 4 + 4);

  useEffect(() => {
    setHostelPage(0);
  }, [nameQuery, location, roomType]);

  const loadAccountData = useCallback(async (authUser) => {
    if (!supabase || !authUser) return;
    setAppError("");
    const [{ data: student, error: profileError }, { data: bookings, error: bookingError }] = await Promise.all([
      supabase.from("student_profiles")
        .select("id, student_id, full_name, username, bio, room_number, hostel_id, admission_year, gender, avatar_url, cover_image_url, is_online_visible")
        .eq("id", authUser.id)
        .maybeSingle(),
      supabase.from("semester_bookings")
        .select("id, status, room_id, semester_code, payment_plan, created_at, room:rooms!semester_bookings_room_id_fkey(hostel_id, room_number, room_type, price_per_semester, image_url, image_position)")
        .eq("student_id", authUser.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (profileError) {
      setAppError(`Couldn't load your BU Nest profile: ${profileError.message}`);
      return;
    }
    if (bookingError) {
      setAppError(`Couldn't load your bookings: ${bookingError.message}`);
      return;
    }

    const rows = bookings || [];
    const currentBooking = rows.find((row) => row.status === "approved") || rows.find((row) => row.status === "pending") || null;
    const profileHostel = hostels.find((item) => item.id === (currentBooking?.status === "approved" ? currentBooking.room?.hostel_id : student?.hostel_id));
    setProfile(student ? {
      ...student,
      room_number: currentBooking?.status === "approved" ? currentBooking.room?.room_number : student.room_number,
      hostel_name: profileHostel?.name || "Busitema student",
    } : null);
    setBooking(currentBooking ? { ...currentBooking, hostel_id: currentBooking.room?.hostel_id } : null);
  }, [hostels, supabase]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    async function initializeSession() {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error) {
        setAppError(`Couldn't restore your sign-in: ${error.message}`);
        return;
      }
      setUser(data.session?.user || null);
      if (data.session?.user) await loadAccountData(data.session.user);
    }

    void initializeSession();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const authUser = session?.user || null;
      setUser(authUser);
      if (authUser) {
        window.setTimeout(() => {
          if (active) void loadAccountData(authUser);
        }, 0);
      } else {
        setProfile(null);
        setBooking(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase, loadAccountData]);

  useEffect(() => {
    if (!supabase || !user) return undefined;
    const channel = supabase
      .channel(`student-booking-updates-${user.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "semester_bookings",
        filter: `student_id=eq.${user.id}`,
      }, () => { void loadAccountData(user); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, user, loadAccountData]);

  useEffect(() => {
    if (!supabase || !userId) {
      setStaffRole("");
      return undefined;
    }
    let active = true;
    async function loadStaffRole() {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        setAppError(`Couldn't verify staff dashboard access: ${sessionError.message}`);
        return;
      }
      const token = sessionData.session?.access_token;
      if (!token) return;
      try {
        const response = await fetch("/api/dashboard/access", { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json();
        if (!active) return;
        if (response.status === 403) {
          setStaffRole("");
          return;
        }
        if (!response.ok) {
          setAppError(result.error || "Couldn't verify staff dashboard access.");
          return;
        }
        setStaffRole(result.role || "");
      } catch (error) {
        if (active) setAppError("Couldn't verify staff dashboard access. Check your connection and try again.");
      }
    }
    void loadStaffRole();
    return () => { active = false; };
  }, [supabase, userId]);

  async function submitAuth({ mode, name, username, bio, roomNumber, email, password, hostelId, admissionYear, gender }) {
    if (!supabase) {
      throw new Error("Supabase isn't configured. Add the project URL and public key to .env.local, apply the BU Nest migration, and restart the app.");
    }

    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: name.trim(),
            username: username.trim().toLowerCase(),
            bio: bio.trim(),
            room_number: roomNumber.trim(),
            hostel_id: hostelId,
            admission_year: Number(admissionYear),
            gender,
          },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw new Error(error.message);
      if (data.user?.identities?.length === 0) throw new Error("An account may already exist for this email. Try signing in instead.");
      const studentId = data.user?.user_metadata?.student_id || "";
      if (!data.session) return { confirmationRequired: true, studentId };
      return { confirmationRequired: false };
    }

    const loginId = email.trim();
    if (/^BU\d{9}$/i.test(loginId)) {
      const response = await fetch("/api/auth/student-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: loginId, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Couldn't sign in.");
      const { error } = await supabase.auth.setSession({
        access_token: result.accessToken,
        refresh_token: result.refreshToken,
      });
      if (error) throw new Error(error.message);
      return { confirmationRequired: false };
    }

    const { error } = await supabase.auth.signInWithPassword({ email: loginId, password });
    if (error) throw new Error(error.message);
    return { confirmationRequired: false };
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setAppError(`Couldn't sign out: ${error.message}`);
    else setScreen("home");
  }

  function searchHostels(event) {
    event.preventDefault();
    setScreen("explore");
  }

  function openDetails(hostel) {
    setSelectedHostel(hostel);
    setScreen("details");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openChat() {
    if (!user) {
      setAuthMode("signup");
      return;
    }
    if (!profile) {
      setAppError("Complete your student registration before using chat.");
      return;
    }
    setScreen("chat");
  }

  const assignedHostelId = booking?.status === "approved" ? booking.hostel_id : "";
  const assignedHostel = hostels.find((hostel) => hostel.id === assignedHostelId);

  return (
    <div id="top" className="min-h-screen">
      <SiteHeader screen={screen} setScreen={setScreen} onAuth={setAuthMode} user={user} profile={profile} onLogout={signOut} hasAssigned={Boolean(assignedHostel)} staffRole={staffRole} onOpenChat={openChat} onOpenProfile={() => setProfileModalOpen(true)} onOpenReceipts={() => setReceiptsDialogOpen(true)} onOpenSupport={() => setSupportOpen(true)} />
      {appError && <p role="alert" className="mx-auto mt-3 max-w-5xl rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-800">{appError}</p>}

      {screen === "chat" && user && profile ? (
        <ChatScreen
          supabase={supabase}
          user={user}
          profile={profile}
          hasAssigned={Boolean(assignedHostel)}
          hostel={assignedHostel}
          onExplore={() => setScreen("explore")}
          onHome={() => setScreen("home")}
          onProfileChange={setProfile}
        />
      ) : screen === "details" ? (
        <HostelDetails hostel={selectedHostel} supabase={supabase} user={user} profile={profile} booking={booking} onBookingChange={setBooking} onAuth={setAuthMode} onOpenChat={openChat} onRatingsChange={loadHostels} />
      ) : screen === "explore" ? (
        <main className="mx-auto min-h-[calc(100vh-68px)] max-w-[1440px] px-[3%] py-5">
          <div className="mx-auto max-w-5xl"><SearchFilters nameQuery={nameQuery} setNameQuery={setNameQuery} location={location} setLocation={setLocation} roomType={roomType} setRoomType={setRoomType} onSearch={searchHostels} /></div>
          <section aria-label="BU Nest benefits" className="my-5 grid grid-cols-2 gap-4 rounded-xl bg-white p-4 shadow-card md:grid-cols-4">
            {benefits.map((benefit, index) => <div key={benefit.title} className={`flex items-center justify-center gap-3 ${index > 0 ? "md:border-l md:border-slate-200" : ""}`}><span className="text-2xl">{benefit.icon}</span><p><strong className="block text-xs">{benefit.title}</strong><small className="text-[10px] text-slate-500">{benefit.detail}</small></p></div>)}
          </section>
          <section id="hostels">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h1 className="border-l-4 border-gold pl-3 text-2xl font-bold text-slate-900">Available hostels</h1><p className="ml-4 mt-1 text-xs italic text-slate-600">Explore verified student accommodation</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-slate-700">{matchingHostels.length} {matchingHostels.length === 1 ? "hostel" : "hostels"}</span></div>
            {visibleMatchingHostels.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{visibleMatchingHostels.map((hostel) => <HostelCard key={hostel.id} hostel={hostel} onDetails={openDetails} />)}</div> : <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><p className="font-semibold text-slate-800">{hostels.length ? "No hostels match those filters." : "No verified hostels are currently listed."}</p><p className="mt-1 text-sm text-slate-500">{hostels.length ? "Try another name, location or room type." : "New hostels will appear after an administrator approves their details."}</p>{hostels.length > 0 && <button type="button" onClick={() => { setNameQuery(""); setLocation(""); setRoomType(""); }} className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Clear filters</button>}</div>}
            {matchingHostels.length > 4 && <div className="mt-4 flex items-center justify-end gap-2">
              <span className="mr-2 text-xs text-slate-500">Page {hostelPage + 1} of {Math.ceil(matchingHostels.length / 4)}</span>
              <button type="button" disabled={hostelPage === 0} onClick={() => setHostelPage((current) => Math.max(0, current - 1))} aria-label="Previous hostels" className="rounded-full border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">←</button>
              <button type="button" disabled={(hostelPage + 1) * 4 >= matchingHostels.length} onClick={() => setHostelPage((current) => current + 1)} aria-label="View other hostels" className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">View others →</button>
            </div>}
          </section>
          <section className="mt-6 flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-xl bg-navy px-5 py-4 text-white">
            <div className="flex items-center gap-2"><span className="text-3xl text-gold">🎓</span><p><strong className="block text-xs">A better stay</strong><small className="text-[10px]">for a brighter future</small></p></div>
            <div className="hidden items-center gap-2 sm:flex"><span className="text-3xl text-gold">▦</span><p><strong className="block text-xs">Multiple hostels</strong><small className="text-[10px]">one platform</small></p></div>
            <div className="hidden items-center gap-2 md:flex"><span className="text-3xl text-gold">✓</span><p><strong className="block text-xs">{hostels.length} verified hostels</strong><small className="text-[10px]">published by administrators</small></p></div>
            <button type="button" onClick={() => { setNameQuery(""); setLocation(""); setRoomType(""); }} className="rounded-full bg-gold px-5 py-3 text-xs font-bold text-navy">Start exploring today! →</button>
          </section>
        </main>
      ) : (
        <main>
          <section className="relative bg-cover bg-center" style={{ backgroundImage: "linear-gradient(90deg, rgba(7,21,46,.94), rgba(11,35,68,.76), rgba(11,35,68,.32)), url('/images/home-apartments.jpg')" }}>
            <div className="mx-auto flex min-h-[350px] max-w-[1440px] items-center px-[5%] py-10 md:min-h-[380px]">
              <div className="max-w-2xl text-white"><p className="mb-3 text-xs font-bold uppercase tracking-[.2em] text-gold">Find your place at Busitema</p><h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">Your perfect hostel<br />is just a <span className="text-gold">click away!</span></h1><p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-100 sm:text-base">Discover, compare and book student hostels around Busitema University and beyond.</p><button type="button" onClick={() => setScreen("explore")} className="mt-6 inline-flex items-center gap-4 rounded-full bg-gold px-6 py-3 text-sm font-bold text-navy transition hover:bg-amber-300">Explore hostels <span aria-hidden="true">→</span></button></div>
            </div>
            <div className="mx-auto w-[92%] max-w-5xl pb-4 md:absolute md:-bottom-7 md:left-1/2 md:-translate-x-1/2"><SearchFilters nameQuery={nameQuery} setNameQuery={setNameQuery} location={location} setLocation={setLocation} roomType={roomType} setRoomType={setRoomType} onSearch={searchHostels} /></div>
          </section>
          <section aria-label="BU Nest benefits" className="mx-auto mt-4 grid max-w-[1440px] grid-cols-2 gap-y-4 bg-white px-[4%] py-5 md:mt-10 md:grid-cols-4 md:gap-0">{benefits.map((benefit, index) => <div key={benefit.title} className={`flex items-center justify-center gap-3 ${index > 0 ? "md:border-l md:border-slate-300" : ""}`}><span className="text-2xl">{benefit.icon}</span><p><strong className="block text-xs">{benefit.title}</strong><small className="text-[10px] text-slate-500">{benefit.detail}</small></p></div>)}</section>
          <section className="mx-auto max-w-[1440px] px-[4%] py-6"><div className="mb-4 flex items-end justify-between"><div><h2 className="border-l-4 border-gold pl-3 text-2xl font-bold text-slate-900">Available hostels</h2><p className="ml-4 mt-1 text-xs italic text-slate-600">Verified listings from hostel administrators</p></div><button type="button" onClick={() => setScreen("explore")} className="rounded-full bg-gold px-4 py-2 text-xs font-bold text-navy">Explore hostels →</button></div>{hostels.length ? <><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{hostels.slice(hostelPage * 4, hostelPage * 4 + 4).map((hostel) => <HostelCard key={hostel.id} hostel={hostel} onDetails={openDetails} />)}</div>{hostels.length > 4 && <div className="mt-4 flex items-center justify-end gap-2"><span className="mr-2 text-xs text-slate-500">Page {hostelPage + 1} of {Math.ceil(hostels.length / 4)}</span><button type="button" disabled={hostelPage === 0} onClick={() => setHostelPage((current) => Math.max(0, current - 1))} aria-label="Previous hostels" className="rounded-full border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">←</button><button type="button" disabled={(hostelPage + 1) * 4 >= hostels.length} onClick={() => setHostelPage((current) => current + 1)} aria-label="View other hostels" className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">View others →</button></div>}</> : <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No approved hostel listings yet.</p>}</section>
          <section className="flex flex-wrap items-center justify-between gap-4 bg-navy px-[4%] py-4 text-white"><span>🎓 &nbsp; A better stay for a brighter future</span><span>▦ &nbsp; Multiple hostels, one platform</span><span>👥 &nbsp; Student focused</span><button type="button" onClick={() => setScreen("explore")} className="rounded-full bg-gold px-5 py-3 text-sm font-bold text-navy">Start exploring today! →</button></section>
        </main>
      )}

      {screen !== "chat" && <footer className="bg-[#162a49] px-[4%] text-white"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 py-3"><Brand compact onClick={() => setScreen("home")} /><nav aria-label="Footer navigation" className="flex gap-3 text-[11px]"><button type="button" onClick={() => setScreen("home")}>Home</button><button type="button" onClick={() => setScreen("explore")}>Hostels</button><button type="button" onClick={() => setScreen("explore")}>About</button><button type="button" onClick={() => setSupportOpen(true)}>Contact support</button></nav></div><div className="border-t border-white/10 py-2 text-center text-[10px] text-slate-300">© {new Date().getFullYear()} BU Nest. All rights reserved.</div></footer>}
      {registrationReminderOpen && !user && !authMode && (
        <aside aria-labelledby="registration-reminder-title" className="fixed bottom-24 left-4 z-40 w-[min(24rem,calc(100vw-2rem))]">
          <section className="relative rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-2xl">
            <button type="button" aria-label="Dismiss registration reminder" onClick={() => setRegistrationReminderOpen(false)} className="absolute right-4 top-3 text-2xl text-slate-500 hover:text-navy">×</button>
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-2xl">♟</span>
            <h2 id="registration-reminder-title" className="mt-4 text-xl font-bold text-navy">Join the BU Nest community</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Register your student profile to book rooms, chat with students, and use the main BU Nest features.</p>
            <button type="button" onClick={() => { setRegistrationReminderOpen(false); setAuthMode("signup"); }} className="mt-5 w-full rounded-lg bg-gold px-4 py-3 text-sm font-bold text-navy">Register now</button>
            <button type="button" onClick={() => { setRegistrationReminderOpen(false); setAuthMode("login"); }} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">I already have an account · Login</button>
          </section>
        </aside>
      )}
      {authMode && <AuthModal key={authMode} mode={authMode} hostels={hostels} onClose={() => setAuthMode("")} onModeChange={setAuthMode} onSubmit={submitAuth} />}
      {profileModalOpen && profile && <StudentProfileDialog profile={profile} supabase={supabase} isOwnProfile onProfileChange={setProfile} onClose={() => setProfileModalOpen(false)} />}
      {receiptsDialogOpen && supabase && <StudentReceiptsDialog supabase={supabase} onClose={() => setReceiptsDialogOpen(false)} />}
      <SupportWidget open={supportOpen} onOpen={() => setSupportOpen(true)} onClose={() => setSupportOpen(false)} />
    </div>
  );
}
