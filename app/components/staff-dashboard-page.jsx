"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import StaffDashboard from "./staff-dashboard";
import { getSupabaseBrowserClient } from "../../lib/supabase";

export default function StaffDashboardPage({ expectedRole }) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(`Couldn't restore your sign-in: ${sessionError.message}`);
      setUser(data.session?.user || null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user || null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(`Couldn't sign out: ${signOutError.message}`);
    else setUser(null);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 border-b-2 border-gold bg-navy px-[4%] py-2 text-white">
        <Link href="/" className="flex items-center gap-3" aria-label="BU Nest home">
          <Image src="/images/bu-nest-logo.jpg" alt="BU Nest" width={48} height={48} className="h-11 w-11 rounded-full object-cover" priority />
          <span><strong className="block text-lg">BU Nest</strong><small className="text-[10px] text-slate-300">Staff portal</small></span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/" className="rounded-lg border border-white/60 px-3 py-2 text-xs font-semibold hover:bg-white/10">Public website</Link>
          {user && <button type="button" onClick={() => { void signOut(); }} className="rounded-lg border border-white/60 px-3 py-2 text-xs font-semibold hover:bg-white/10">Sign out</button>}
        </div>
      </header>
      {error && <p role="alert" className="mx-auto mt-4 max-w-5xl rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loading ? (
        <p className="mx-auto mt-10 max-w-5xl rounded-xl bg-white p-8 text-center text-sm text-slate-500">Checking your sign-in…</p>
      ) : !user ? (
        <main className="mx-auto mt-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-card">
          <h1 className="text-xl font-bold text-navy">Staff sign-in required</h1>
          <p className="mt-2 text-sm text-slate-600">Sign in on the BU Nest website with your assigned staff account, then open this dashboard again.</p>
          <Link href="/" className="mt-5 inline-flex rounded-lg bg-gold px-5 py-3 text-sm font-bold text-navy">Go to BU Nest</Link>
        </main>
      ) : (
        <StaffDashboard
          supabase={supabase}
          user={user}
          expectedRole={expectedRole}
          onHome={() => window.location.assign("/")}
        />
      )}
      <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500">BU Nest staff dashboards are separate from the public booking website.</footer>
    </div>
  );
}
