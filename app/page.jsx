"use client";

import { useMemo, useState } from "react";

const hostels = [
  {
    name: "Grace Residence",
    landmark: "Near Main Campus",
    price: 750000,
    rating: "4.8",
    roomTypes: ["Single Room", "Double Room", "Shared Room"],
    imagePosition: "20% 48%",
    facilities: ["Wi-Fi", "Secure", "Comfortable"],
  },
  {
    name: "Campus Haven",
    landmark: "Engineering Block",
    price: 660000,
    rating: "4.6",
    roomTypes: ["Single Room", "Double Room"],
    imagePosition: "43% 48%",
    facilities: ["Wi-Fi", "Secure", "Spacious"],
  },
  {
    name: "UniStay Hostel",
    landmark: "Library",
    price: 900000,
    rating: "4.7",
    roomTypes: ["Single Room", "Shared Room"],
    imagePosition: "68% 48%",
    facilities: ["Wi-Fi", "Secure", "Modern"],
  },
  {
    name: "Student Comfort Hostel",
    landmark: "Main Gate",
    price: 600000,
    rating: "4.5",
    roomTypes: ["Double Room", "Shared Room"],
    imagePosition: "88% 48%",
    facilities: ["Wi-Fi", "Secure", "Affordable"],
  },
];

const benefits = [
  { icon: "🛡", title: "Trusted Hostels", detail: "Verified & Safe" },
  { icon: "ϟ", title: "Easy Booking", detail: "In a few steps" },
  { icon: "◷", title: "Helpful Support", detail: "Here when you need us" },
  { icon: "♟", title: "Student Friendly", detail: "Designed for you" },
];

function Brand({ footer = false }) {
  return (
    <a
      href="#top"
      aria-label="HostelHub home"
      className={`flex shrink-0 items-center gap-2.5 text-white no-underline ${
        footer ? "scale-[.82] origin-left" : ""
      }`}
    >
      <span className="relative grid h-11 w-11 place-items-center text-3xl text-gold" aria-hidden="true">
        ⌂
      </span>
      <span>
        <strong className="block text-[25px] leading-none tracking-[-1px]">
          Hostel<span className="text-gold">Hub</span>
        </strong>
        <small className="mt-1 block text-[10px] italic">Find · Compare · Book</small>
      </span>
    </a>
  );
}

function HostelCard({ hostel }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-lg">
      <div
        role="img"
        aria-label={`${hostel.name} hostel`}
        className="relative h-36 bg-cover"
        style={{
          backgroundImage: "url('/images/hostel%20display.jpeg')",
          backgroundPosition: hostel.imagePosition,
        }}
      >
        <span className="absolute left-2 top-2 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-semibold text-white">
          <span aria-hidden="true">● </span>Available
        </span>
        <span className="absolute right-2 top-2 rounded-full bg-navy/90 px-2.5 py-1 text-[10px] font-bold text-white">
          <span className="text-gold">★</span> {hostel.rating}
        </span>
      </div>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">{hostel.name}</h3>
          <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
            ✓ Verified
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-600">⌖ {hostel.landmark}</p>
        <div className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 border-b border-slate-100 pb-2 text-[10px] text-slate-600">
          {hostel.facilities.map((facility) => (
            <span key={facility}>⌁ {facility}</span>
          ))}
        </div>
        <div className="flex items-end justify-between gap-2 pt-2.5">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className="rounded-md bg-navy px-3 py-2 text-center text-[11px] font-semibold text-white transition hover:bg-blue-950"
          >
            {expanded ? "Hide details" : "View details"} <span className="text-gold">→</span>
          </button>
          <p className="text-right">
            <strong className="block text-xs text-slate-900">
              UGX {hostel.price.toLocaleString("en-UG")}
            </strong>
            <span className="text-[10px] text-slate-500">per semester</span>
          </p>
        </div>
      </div>
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50 px-3 py-3" aria-label={`${hostel.name} room information`}>
          <p className="text-[11px] font-semibold text-slate-800">Room types</p>
          <p className="mt-1 text-[10px] text-slate-600">{hostel.roomTypes.join(" · ")}</p>
          <p className="mt-2 text-[10px] text-slate-600">
            Semester payment: UGX {hostel.price.toLocaleString("en-UG")} · Next-semester retention: UGX{" "}
            {(hostel.price / 2).toLocaleString("en-UG")}
          </p>
        </div>
      )}
    </article>
  );
}

export default function HomePage() {
  const [nameQuery, setNameQuery] = useState("");
  const [location, setLocation] = useState("");
  const [roomType, setRoomType] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const matchingHostels = useMemo(() => {
    const query = nameQuery.trim().toLowerCase();
    return hostels.filter((hostel) => {
      const matchesName = hostel.name.toLowerCase().includes(query);
      const matchesLocation = !location || hostel.landmark === location;
      const matchesRoom = !roomType || hostel.roomTypes.includes(roomType);
      return matchesName && matchesLocation && matchesRoom;
    });
  }, [nameQuery, location, roomType]);

  function searchHostels(event) {
    event.preventDefault();
    setHasSearched(true);
    document.getElementById("hostels")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div id="top" className="min-h-screen">
      <header className="relative z-10 flex min-h-[72px] flex-wrap items-center justify-between gap-3 bg-navy px-[4%] py-3 text-white">
        <Brand />
        <nav aria-label="Main navigation" className="order-3 flex w-full items-center justify-center gap-1 md:order-none md:w-auto md:gap-3">
          <a className="rounded-md bg-white/10 px-3 py-2 text-sm text-white" href="#top"><span className="text-gold">⌂</span> Home</a>
          <a className="rounded-md px-3 py-2 text-sm text-white hover:bg-white/10" href="#hostels">Hostels <span aria-hidden="true">⌄</span></a>
          <a className="rounded-md px-3 py-2 text-sm text-white hover:bg-white/10" href="#about">About</a>
          <a className="rounded-md px-3 py-2 text-sm text-white hover:bg-white/10" href="#help">Help</a>
          <a className="rounded-md px-3 py-2 text-sm text-white hover:bg-white/10" href="#contact">Contact</a>
        </nav>
        <div className="flex gap-2">
          <button
            className="rounded-lg border border-white px-3 py-2 text-xs font-semibold hover:bg-white/10 sm:px-4 sm:text-sm"
            onClick={() => setShowLogin((visible) => !visible)}
          >
            ♟ Login
          </button>
          <button className="rounded-lg bg-gold px-3 py-2 text-xs font-bold text-navy hover:bg-amber-300 sm:px-4 sm:text-sm">
            ♟ Sign Up
          </button>
        </div>
      </header>

      <main>
        <section className="relative min-h-[355px] bg-cover bg-center md:min-h-[330px]" style={{ backgroundImage: "url('/images/hostel%20display.jpeg')" }}>
          <div className="absolute inset-0 bg-gradient-to-r from-[#07152e]/90 via-[#0b2344]/65 to-[#0b2344]/10" />
          <div className="relative mx-auto flex min-h-[355px] max-w-[1440px] items-start px-[4%] pt-12 md:min-h-[330px] md:pt-10">
            <div className="max-w-[620px] text-white">
              <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
                Your Perfect Hostel<br />is Just a <span className="text-gold">Click Away!</span>
              </h1>
              <p className="mt-3 text-sm font-medium leading-relaxed sm:text-base">
                Discover, compare and book student hostels<br className="hidden sm:block" /> around Busitema University and beyond.
              </p>
              <a href="#hostels" className="mt-5 inline-flex items-center gap-4 rounded-full bg-gold px-5 py-3 text-sm font-bold text-navy transition hover:bg-amber-300">
                Explore hostels <span aria-hidden="true">→</span>
              </a>
            </div>

            {showLogin && (
              <aside className="fixed inset-x-4 top-24 z-30 mx-auto w-full max-w-[290px] rounded-xl border border-slate-300 bg-white p-4 text-slate-800 shadow-xl md:absolute md:inset-x-auto md:right-[4%] md:top-4 md:mx-0">
                <button aria-label="Close login" className="absolute right-3 top-2 text-xl text-slate-500" onClick={() => setShowLogin(false)}>×</button>
                <div className="mb-3 flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-gold text-lg">♟</span>
                  <div><strong className="block text-sm">Welcome back!</strong><small className="text-[10px] text-slate-500">Login to manage your bookings</small></div>
                </div>
                <form className="space-y-2" onSubmit={(event) => event.preventDefault()}>
                  <input aria-label="Email address" type="email" placeholder="Email address" className="h-9 w-full rounded-md border border-slate-200 px-3 text-xs outline-none focus:border-blue-500" />
                  <input aria-label="Password" type="password" placeholder="Password" className="h-9 w-full rounded-md border border-slate-200 px-3 text-xs outline-none focus:border-blue-500" />
                  <div className="flex justify-between text-[10px] text-slate-500"><label className="flex items-center gap-1"><input type="checkbox" /> Remember me</label><a href="#help">Forgot password?</a></div>
                  <button type="submit" className="h-9 w-full rounded-md bg-gold text-xs font-bold text-navy hover:bg-amber-300">Login</button>
                  <p className="text-center text-[10px] text-slate-600">Don&apos;t have an account? <a className="font-semibold text-blue-700" href="#signup">Sign up</a></p>
                  <div className="flex items-center gap-2 py-1 text-[10px] text-slate-400"><span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" /></div>
                  <button type="button" className="h-8 w-full rounded-md border border-slate-200 text-[10px] font-medium hover:bg-slate-50"><span className="mr-2 font-bold text-blue-600">G</span>Continue with Google</button>
                </form>
              </aside>
            )}
          </div>

          <form onSubmit={searchHostels} className="absolute -bottom-12 left-1/2 z-[2] grid w-[92%] max-w-4xl -translate-x-1/2 grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg md:bottom-[-24px] md:grid-cols-[1.2fr_1fr_1fr_100px]">
            <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3">
              <span className="text-xl text-navy" aria-hidden="true">⌕</span>
              <input value={nameQuery} onChange={(event) => setNameQuery(event.target.value)} placeholder="Search hostel name..." className="w-full min-w-0 text-xs outline-none" />
            </label>
            <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3">
              <span className="text-lg text-navy" aria-hidden="true">⌖</span>
              <select value={location} onChange={(event) => setLocation(event.target.value)} aria-label="Filter by campus location" className="w-full min-w-0 bg-white text-xs text-slate-600 outline-none">
                <option value="">All locations</option><option>Near Main Campus</option><option>Engineering Block</option><option>Library</option><option>Main Gate</option>
              </select>
            </label>
            <label className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-3">
              <span className="text-lg text-navy" aria-hidden="true">▦</span>
              <select value={roomType} onChange={(event) => setRoomType(event.target.value)} aria-label="Filter by room type" className="w-full min-w-0 bg-white text-xs text-slate-600 outline-none">
                <option value="">Any room type</option><option>Single Room</option><option>Double Room</option><option>Shared Room</option>
              </select>
            </label>
            <button type="submit" className="h-11 rounded-lg bg-gold text-xs font-bold text-navy transition hover:bg-amber-300">⌕ Search</button>
          </form>
        </section>

        <section aria-label="HostelHub benefits" className="mx-auto mt-14 grid max-w-[1440px] grid-cols-2 gap-y-4 bg-white px-[4%] py-5 md:mt-6 md:grid-cols-4 md:gap-0">
          {benefits.map((benefit, index) => (
            <div key={benefit.title} className={`flex items-center justify-center gap-3 ${index > 0 ? "md:border-l md:border-slate-300" : ""}`}>
              <span aria-hidden="true" className="text-2xl">{benefit.icon}</span>
              <p><strong className="block text-xs">{benefit.title}</strong><small className="text-[10px] text-slate-500">{benefit.detail}</small></p>
            </div>
          ))}
        </section>

        <section id="hostels" className="mx-auto max-w-[1440px] px-[4%] py-7">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="border-l-4 border-gold pl-3 text-xl font-bold text-slate-900 sm:text-2xl">Available hostels</h2>
              <p className="ml-4 mt-1 text-xs italic text-slate-600">Explore verified student accommodation</p>
            </div>
            <span className="text-xs font-medium text-slate-500">{matchingHostels.length} {matchingHostels.length === 1 ? "hostel" : "hostels"}</span>
          </div>
          {matchingHostels.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {matchingHostels.map((hostel) => <HostelCard key={hostel.name} hostel={hostel} />)}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <p className="font-semibold text-slate-800">No hostels match those filters.</p>
              <p className="mt-1 text-sm text-slate-500">Try another name, location or room type.</p>
              <button onClick={() => { setNameQuery(""); setLocation(""); setRoomType(""); setHasSearched(false); }} className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Clear filters</button>
            </div>
          )}
          {hasSearched && matchingHostels.length > 0 && <p className="mt-3 text-xs text-slate-500" role="status">Showing {matchingHostels.length} matching {matchingHostels.length === 1 ? "hostel" : "hostels"}.</p>}
        </section>

        <section id="about" className="relative flex min-h-[84px] flex-wrap items-center justify-between gap-4 overflow-hidden bg-navy px-[4%] py-4 text-white">
          <div className="flex items-center gap-3"><span className="text-3xl text-gold">▣</span><p><strong className="block text-xs">A better stay</strong><small className="text-[10px]">for a brighter future</small></p></div>
          <div className="hidden items-center gap-3 sm:flex"><span className="text-3xl text-gold">▤</span><p><strong className="block text-xs">Multiple hostels</strong><small className="text-[10px]">One platform</small></p></div>
          <div className="hidden items-center gap-3 md:flex"><span className="text-3xl text-gold">♟</span><p><strong className="block text-xs">Student focused</strong><small className="text-[10px]">Built for your campus life</small></p></div>
          <a href="#hostels" className="relative z-[1] rounded-full bg-gold px-5 py-3 text-xs font-bold text-navy sm:text-sm">Start exploring today! →</a>
        </section>
      </main>

      <footer id="contact" className="bg-[#162a49] px-[4%] text-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 py-4">
          <Brand footer />
          <nav aria-label="Footer navigation" className="flex gap-3 text-[11px]">
            <a href="#top">Home</a><a href="#hostels">Hostels</a><a href="#about">About</a><a id="help" href="#contact">Help</a><a href="#contact">Contact</a>
          </nav>
          <a className="text-[11px] text-white" href="mailto:support@hostelhub.ug">support@hostelhub.ug</a>
        </div>
        <div className="border-t border-white/10 py-2 text-center text-[10px] text-slate-300">© 2026 HostelHub. All rights reserved.</div>
      </footer>
    </div>
  );
}
