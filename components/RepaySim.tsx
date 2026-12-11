"use client";

import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, Volume2, X } from "lucide-react";
import { CATEGORY_BASE_RATE, simulateRepayment } from "@/lib/repayment";
import { inr } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Lang, MerchantPayload } from "@/lib/types";

function build60DaySales(sales: MerchantPayload["sales"]): number[] {
  const amounts = sales.map((s) => s.amount);
  if (!amounts.length) return [];
  const out: number[] = [];
  for (let i = 0; i < 60; i++) out.push(amounts[i % amounts.length]);
  return out;
}

export default function RepaySim({
  data,
  lang,
  onLoanChanged,
}: {
  data: MerchantPayload;
  lang: Lang;
  onLoanChanged: () => void;
}) {
  const categories = Object.keys(CATEGORY_BASE_RATE);
  const { loan, merchant } = data;

  const [category, setCategory] = useState(
    categories.includes(merchant.category) ? merchant.category : categories[0]
  );
  const [principal, setPrincipal] = useState(loan ? loan.total_repayable : Math.round(merchant.credit_limit / 2));
  const [qrSwitchAlert, setQrSwitchAlert] = useState(false);
  const [payoffBusy, setPayoffBusy] = useState(false);
  const [payoffResult, setPayoffResult] = useState<{ score: number; limit: number; points: number; oldLimit: number } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const salesPerDay = useMemo(() => build60DaySales(data.sales), [data.sales]);

  const sim = useMemo(
    () =>
      simulateRepayment({
        totalRepayable: loan ? loan.outstanding : principal,
        category,
        salesPerDay,
        maxTenureDays: 60,
      }),
    [loan, principal, category, salesPerDay]
  );

  const chartData = sim.rows.slice(0, 30).map((r) => ({
    day: `D${r.day}`,
    sales: r.sales,
    deduction: r.deduction,
    rate: Math.round(r.rate * 100),
  }));

  async function fastForwardPayoff() {
    setPayoffBusy(true);
    setActionError(null);
    try {
      let loanId = loan?.id;
      if (!loanId) {
        const create = await fetch("/api/loan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: Math.min(1000, merchant.credit_limit), consent: true }) });
        const created = await create.json();
        if (!create.ok) throw new Error(created.error || "Could not start demo payoff.");
        loanId = created.loan.id;
      }
      const response = await fetch("/api/loan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loanId, action: "payoff" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete payoff.");
      setPayoffResult({ score: result.newScore, limit: result.newLimit, points: result.pointsAdded, oldLimit: merchant.credit_limit });
      onLoanChanged();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Payoff failed.");
    } finally {
      setPayoffBusy(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg font-bold text-paytm-navy">{t(lang, "payAsYouEarn")}</h1>

      {loan && (
        <div className="card p-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "remainingBalance")}</p>
              <p className="font-bold text-paytm-navy">{inr(loan.outstanding)}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "paidSoFar")}</p>
              <p className="font-bold text-paytm-green">{inr(loan.total_repayable - loan.outstanding)}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "estimatedDays")}</p>
              <p className="font-semibold">{sim.daysToClear ?? "60+ days — UPI AutoPay fallback"}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "soundboxPerk")}</p>
              <p className="flex items-center gap-1 font-semibold text-paytm-blue">
                <Volume2 size={14} /> {merchant.soundbox_active ? t(lang, "rentalWaived") : t(lang, "inactive")}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="card space-y-3 p-4">
        <div>
          <p className="text-sm font-semibold text-paytm-navy">{t(lang, "qrSwitchTitle")}</p>
          <p className="mt-1 text-xs text-paytm-muted">{t(lang, "qrSwitchDescription")}</p>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm font-medium text-paytm-navy">
          <span>{t(lang, "hideQrToggle")}</span>
          <input type="checkbox" checked={qrSwitchAlert} onChange={(event) => setQrSwitchAlert(event.target.checked)} className="h-5 w-5 accent-[#00baf2]" />
        </label>
        {qrSwitchAlert && (
          <div className="rounded-xl border border-paytm-amber/40 bg-paytm-amber/10 p-3 text-xs text-paytm-navy">
            <p className="flex items-center gap-2 font-bold text-paytm-amber"><AlertTriangle size={15} /> {t(lang, "qrDropDetected")}</p>
            <p className="mt-1">{t(lang, "qrDropExplanation")}</p>
            <p className="mt-2 font-semibold">{t(lang, "waiverPaused")}</p>
            <p className="font-semibold">{t(lang, "autopayFallback")}</p>
          </div>
        )}
        <button onClick={fastForwardPayoff} disabled={payoffBusy || (loan !== null && loan.status !== "active")} className="w-full rounded-xl bg-paytm-navy p-3 text-sm font-semibold text-white disabled:opacity-50">
          {payoffBusy ? t(lang, "processing") : t(lang, "fastForwardPayoff")}
        </button>
        {actionError && <p role="alert" className="text-xs text-paytm-red">{actionError}</p>}
      </div>

      {payoffResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-paytm-navy/60 p-5" role="dialog" aria-modal="true" aria-labelledby="payoff-title">
          <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
            <button onClick={() => setPayoffResult(null)} aria-label={t(lang, "close")} className="absolute right-4 top-4 text-paytm-muted"><X size={18} /></button>
            <CheckCircle2 className="mx-auto text-paytm-green" size={42} />
            <h2 id="payoff-title" className="mt-3 text-lg font-bold text-paytm-navy">{t(lang, "payoffSuccess")}</h2>
            <p className="mt-1 text-sm text-paytm-muted">{t(lang, "scoreUpgrade")}</p>
            <p className="mt-4 text-3xl font-extrabold text-paytm-green">+{payoffResult.points} {t(lang, "scorePoints")}</p>
            <p className="mt-3 text-sm text-paytm-navy">{t(lang, "newScore")}: <strong>{payoffResult.score}</strong></p>
            <p className="mt-1 text-sm text-paytm-navy">{t(lang, "creditLimitUpgrade")}: <strong>{inr(payoffResult.oldLimit)} → {inr(payoffResult.limit)}</strong></p>
            <button onClick={() => setPayoffResult(null)} className="mt-5 w-full rounded-xl bg-paytm-navy p-3 text-sm font-semibold text-white">{t(lang, "done")}</button>
          </div>
        </div>
      )}

      {!loan && (
        <div className="card p-3 text-xs text-paytm-muted">
          {t(lang, "noActiveLoan")}
        </div>
      )}

      <div className="card space-y-3 p-4">
        <p className="text-sm font-semibold text-paytm-navy">{t(lang, "tomorrowSales")}</p>

        <div>
          <p className="mb-1 text-[11px] text-paytm-muted">{t(lang, "shopCategory")}</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  category === c ? "bg-paytm-navy text-white" : "bg-paytm-bg text-paytm-muted"
                }`}
              >
                {c} · {Math.round(CATEGORY_BASE_RATE[c] * 100)}%
              </button>
            ))}
          </div>
        </div>

        {!loan && (
          <div>
            <p className="mb-1 text-[11px] text-paytm-muted">{t(lang, "loanPrincipal")}</p>
            <input
              type="range"
              min={2000}
              max={merchant.credit_limit}
              step={500}
              value={principal}
              onChange={(e) => setPrincipal(Number(e.target.value))}
              className="w-full accent-[#00baf2]"
            />
            <p className="text-right text-sm font-bold text-paytm-navy">{inr(principal)}</p>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="card p-2">
            <p className="text-[10px] text-paytm-muted">{t(lang, "daysToClear")}</p>
            <p className="font-bold text-paytm-navy">{sim.daysToClear ?? "60+"}</p>
          </div>
          <div className="card p-2">
            <p className="text-[10px] text-paytm-muted">{t(lang, "totalDeducted")}</p>
            <p className="font-bold text-paytm-navy">{inr(sim.totalDeducted)}</p>
          </div>
          <div className="card p-2">
            <p className="text-[10px] text-paytm-muted">{t(lang, "zeroSaleDays")}</p>
            <p className="font-bold text-paytm-green">{sim.zeroDays}</p>
          </div>
        </div>

        {sim.autopayFallback && (
          <div className="card flex items-center gap-2 border border-paytm-amber/30 p-2.5 text-xs text-paytm-amber">
            <AlertTriangle size={14} /> {t(lang, "autopayWarning")}
          </div>
        )}
      </div>

      <div className="card p-4">
        <p className="mb-2 text-sm font-semibold text-paytm-navy">{t(lang, "dailyQrChart")}</p>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ left: -20, right: 4, top: 4 }}>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="day" tick={{ fontSize: 9 }} interval={3} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v, name) => [typeof v === "number" ? inr(v) : v, name]} />
              <Area type="monotone" dataKey="sales" stroke="#00baf2" strokeWidth={2} fill="#00baf2" fillOpacity={0.15} />
              <Bar dataKey="deduction" fill="#002970" radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-100 bg-white">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-white text-paytm-muted">
            <tr>
              <th className="p-2">{t(lang, "day")}</th>
              <th className="p-2">{t(lang, "sales")}</th>
              <th className="p-2">{t(lang, "rate")}</th>
              <th className="p-2">{t(lang, "deduction")}</th>
              <th className="p-2">{t(lang, "outstandingTable")}</th>
            </tr>
          </thead>
          <tbody>
            {sim.rows.map((r) => (
              <tr key={r.day} className="border-t border-slate-50">
                <td className="p-2">{r.day}</td>
                <td className="p-2 tabular-nums">{inr(r.sales)}</td>
                <td className="p-2 tabular-nums">{Math.round(r.rate * 100)}%</td>
                <td className="p-2 tabular-nums">{inr(r.deduction)}</td>
                <td className="p-2 tabular-nums">{inr(r.outstanding)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
