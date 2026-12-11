"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, ShieldCheck, Sparkles, Store } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";

export default function LoginPage() {
  const [signup, setSignup] = useState(false);
  const [setup, setSetup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shopName, setShopName] = useState("");
  const [category, setCategory] = useState("Kirana");
  const [city, setCity] = useState("");
  const [demoPin, setDemoPin] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function persistSession(accessToken: string) {
    const response = await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: accessToken }) });
    if (!response.ok) throw new Error("Could not establish secure application session.");
  }

  async function finishMerchantSetup() {
    const response = await fetch("/api/onboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shopName, category, city, demoPin }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Merchant setup failed.");
    // A full document navigation bypasses the stale App Router client cache after setting the auth cookie.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  }

  async function loginDemo() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Demo login failed.");
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start demo session.");
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const supabase = getSupabaseBrowserClient();
      if (setup) { await finishMerchantSetup(); return; }
      if (signup) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: shopName.trim() || "Merchant" } } });
        if (error) throw error;
        if (!data.session) { setMessage("Check your email to confirm your account, then sign in to finish shop setup."); setSignup(false); setSetup(false); return; }
        await persistSession(data.session.access_token);
        await finishMerchantSetup();
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!data.session) throw new Error("Sign-in did not return an active session.");
        await persistSession(data.session.access_token);
        const response = await fetch("/api/merchant", { cache: "no-store" });
        if (response.ok) {
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.href = "/";
        } else { setSetup(true); setMessage("Welcome back. Complete your merchant profile to continue."); }
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f3f7fc] px-4 py-8">
      <section className="w-full max-w-md overflow-hidden rounded-[30px] bg-white shadow-[0_24px_80px_rgba(0,41,112,.16)]">
        <div className="bg-[#002970] px-6 pb-8 pt-8 text-white">
          <div className="flex items-center gap-2"><span className="grid size-10 place-items-center rounded-2xl bg-[#00baf2]"><Store size={22}/></span><span className="text-lg font-extrabold">Paytm <span className="text-[#00baf2]">VyapaarPulse</span></span></div>
          <p className="mt-7 text-2xl font-bold">{setup ? "Set up your shop" : signup ? "Create your account" : "Welcome back"}</p>
          <p className="mt-1 text-sm text-white/70">Smarter credit. Stronger business. Built for Bharat.</p>
        </div>
        <form onSubmit={submit} className="space-y-4 p-6">
          {!setup && <>
            <label className="block text-sm font-semibold text-[#002970]">Email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 font-normal outline-none focus:border-[#00baf2]" placeholder="you@example.com"/></label>
            <label className="block text-sm font-semibold text-[#002970]">Password<span className="relative mt-1.5 block"><input required minLength={6} type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 pr-12 font-normal outline-none focus:border-[#00baf2]" placeholder="At least 6 characters"/><button type="button" onClick={()=>setShowPassword(!showPassword)} className="absolute right-3 top-3 text-slate-400">{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></span></label>
          </>}
          {(signup || setup) && <>
            <label className="block text-sm font-semibold text-[#002970]">Shop name<input required value={shopName} onChange={e=>setShopName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 font-normal outline-none focus:border-[#00baf2]" placeholder="e.g. Sharma General Store"/></label>
            <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold text-[#002970]">Category<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-3 font-normal"><option>Kirana</option><option>Grocery</option><option>Pharmacy</option><option>Electronics</option><option>Clothing</option><option>Other</option></select></label><label className="block text-sm font-semibold text-[#002970]">City<input required value={city} onChange={e=>setCity(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-3 font-normal" placeholder="Your city"/></label></div>
            <label className="block text-sm font-semibold text-[#002970]">4-digit VyapaarPulse demo verification PIN<input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={demoPin} onChange={e=>setDemoPin(e.target.value.replace(/\D/g,"").slice(0,4))} className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 tracking-[.45em]" placeholder="••••"/><span className="mt-1 block text-xs font-normal text-slate-500">App-only security PIN for the demo balance screen. Never enter your bank or UPI PIN.</span></label>
          </>}
          {message && <p role="alert" className="rounded-xl bg-[#fff6e8] p-3 text-sm text-[#8a5600]">{message}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00baf2] px-4 py-3.5 font-bold text-[#002970] shadow-lg shadow-cyan-100 disabled:opacity-60">{busy?"Please wait…":setup?"Save shop profile":signup?"Create account":"Sign in"}<ArrowRight size={18}/></button>
          {!setup && (
            <button
              type="button"
              disabled={busy}
              onClick={loginDemo}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#002970]/20 bg-[#f0f7ff] px-4 py-3 text-sm font-bold text-[#002970] transition hover:bg-[#e1f0ff] disabled:opacity-60"
            >
              <Sparkles size={16} className="text-[#00baf2]" />
              1-Click Demo Login (PIN: 1234)
            </button>
          )}
          {!setup && <button type="button" onClick={()=>{setSignup(!signup);setMessage("");}} className="w-full py-2 text-sm font-semibold text-[#007bb5]">{signup?"Already registered? Sign in":"New to VyapaarPulse? Create account"}</button>}
          <p className="flex items-center justify-center gap-1 text-center text-[11px] text-slate-400"><ShieldCheck size={13}/> Supabase-secured authentication · Your merchant data stays private</p>
        </form>
      </section>
    </main>
  );
}