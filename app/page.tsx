"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Home, Loader2, ScanLine, Wallet, Volume2 } from "lucide-react";
import Dashboard from "@/components/Dashboard";
import LoanFlow from "@/components/LoanFlow";
import RepaySim from "@/components/RepaySim";
import { t } from "@/lib/i18n";
import type { Lang, MerchantPayload } from "@/lib/types";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";

type Screen = "home" | "loan" | "repay";

export default function Page() {
  const router = useRouter();
  const [data, setData] = useState<MerchantPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [lang, setLang] = useState<Lang>("en");

  const refresh = useCallback(() => {
    fetch("/api/merchant")
      .then(async (r) => {
        if (r.status === 401) { router.replace("/login"); throw new Error("Please sign in to continue."); }
        if (!r.ok) throw new Error("Could not load merchant data.");
        return r.json() as Promise<MerchantPayload>;
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [router]);

  useEffect(() => {
    let alive = true;
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!alive) return;
      if (session) {
        await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: session.access_token }) });
        if (alive) refresh();
        return;
      }
      // Demo fallback sessions are represented by an HttpOnly server cookie,
      // so they intentionally have no browser-side Supabase session.
      const response = await fetch("/api/merchant", { cache: "no-store" });
      if (!alive) return;
      if (response.ok) setData(await response.json() as MerchantPayload);
      else router.replace("/login");
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!session) {
        if (event === "SIGNED_OUT") { await fetch("/api/auth/session", { method: "DELETE" }); if (alive) router.replace("/login"); }
        return;
      }
      await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: session.access_token }) });
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [refresh, router]);

  async function logout() {
    await getSupabaseBrowserClient().auth.signOut();
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/login");
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-paytm-bg pb-20">
      <header className="sticky top-0 z-40 bg-paytm-navy px-4 py-3 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">Paytm VyapaarPulse AI</p>
            {data && (
              <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-white/70">
                <Volume2 size={11} /> Soundbox Active • Free Rental
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <div className="flex gap-1">
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-medium">
                  {data.mode.supabase ? "DB: Live" : "DB: Demo"}
                </span>
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-medium">
                  {data.mode.gemini ? "AI: Live" : "AI: Demo"}
                </span>
              </div>
            )}
            <button
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
              className="rounded-full bg-white/15 px-2 py-1 text-[11px] font-semibold"
            >
              {lang === "en" ? "EN | हिं" : "हिं | EN"}
            </button>
            <button onClick={logout} className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold">Logout</button>
          </div>
        </div>
      </header>

      <main>
        {error && (
          <div className="m-4 rounded-2xl border border-paytm-red/30 bg-white p-4 text-sm text-paytm-red">
            {error}
          </div>
        )}
        {!data && !error && (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-2 text-paytm-muted">
            <Loader2 className="animate-spin" size={24} />
            <p className="text-sm">Loading your Paytm Vyapaar data…</p>
          </div>
        )}
        {data && screen === "home" && (
          <Dashboard data={data} lang={lang} onGetLoan={() => setScreen("loan")} onMerchantChanged={refresh} />
        )}
        {data && screen === "loan" && <LoanFlow data={data} lang={lang} onLoanChanged={refresh} />}
        {data && screen === "repay" && <RepaySim data={data} lang={lang} onLoanChanged={refresh} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-md border-t border-slate-100 bg-white">
        {(
          [
            { key: "home", icon: Home, label: t(lang, "home") },
            { key: "loan", icon: ScanLine, label: t(lang, "loan") },
            { key: "repay", icon: Wallet, label: t(lang, "repay") },
          ] as const
        ).map(({ key, icon: Icon, label }) => (
          <button
            key={key}
            onClick={() => setScreen(key)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
              screen === key ? "text-paytm-navy" : "text-paytm-muted"
            }`}
          >
            <Icon size={20} className={screen === key ? "text-paytm-blue" : ""} />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
