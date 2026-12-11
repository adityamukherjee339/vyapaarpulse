"use client";

import { useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, BadgeCheck, Sparkles, Volume2, TrendingUp } from "lucide-react";
import ScoreGauge from "./ScoreGauge";
import BankBalanceCard from "./BankBalanceCard";
import { inr, shortDay } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Lang, MerchantPayload, Prediction } from "@/lib/types";

export default function Dashboard({
  data,
  lang,
  onGetLoan,
  onMerchantChanged,
}: {
  data: MerchantPayload;
  lang: Lang;
  onGetLoan: () => void;
  onMerchantChanged: () => void;
}) {
  const [pred, setPred] = useState<Prediction | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/predict")
      .then((r) => r.json())
      .then((p: Prediction) => live && setPred(p))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const { merchant, sales, score, loan } = data;
  const today = sales[sales.length - 1];

  const chart = useMemo(() => {
    const recent = sales.slice(-14).map((s) => ({ day: shortDay(s.day), actual: s.amount, forecast: null as number | null }));
    if (pred && recent.length) {
      recent[recent.length - 1].forecast = recent[recent.length - 1].actual;
      for (const f of pred.forecast) recent.push({ day: shortDay(f.day), actual: null as unknown as number, forecast: f.amount });
    }
    return recent;
  }, [sales, pred]);

  const riskColor = pred?.riskLevel === "high" ? "text-paytm-red" : pred?.riskLevel === "medium" ? "text-paytm-amber" : "text-paytm-green";

  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="text-sm text-paytm-muted">
          {t(lang, "namaste")}, {merchant.owner_name.split(" ")[0]} ji 👋
        </p>
        <h1 className="text-lg font-bold text-paytm-navy">{merchant.shop_name}</h1>
        {merchant.soundbox_active && (
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-paytm-sky px-2 py-0.5 text-[11px] font-medium text-paytm-navy">
            <Volume2 size={12} /> Soundbox active
          </span>
        )}
      </div>

      <BankBalanceCard merchant={merchant} onUpdated={onMerchantChanged} />

      {score.qrDropAlert && (
        <div className="card flex gap-2 border border-paytm-red/30 p-3 text-xs text-paytm-red">
          <AlertTriangle size={16} className="shrink-0" />
          QR collections are down {score.qrDropPct}% vs your usual. Loan limit is paused until activity recovers.
        </div>
      )}

      <div className="card p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-paytm-navy">{t(lang, "score")}</span>
          <span className="flex items-center gap-1 text-[11px] text-paytm-muted">
            <BadgeCheck size={13} className="text-paytm-blue" /> from QR data, no bank papers
          </span>
        </div>
        <ScoreGauge score={score} />
        <div className="mt-4 space-y-1.5">
          {score.parts.map((p) => (
            <div key={p.key} className="flex items-center gap-2 text-[11px]">
              <span className="w-28 text-paytm-muted">{p.label}</span>
              <div className="h-1.5 flex-1 rounded-full bg-paytm-bg">
                <div className="h-1.5 rounded-full bg-paytm-blue" style={{ width: `${p.value}%` }} />
              </div>
              <span className="w-7 text-right font-medium">{p.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="card p-3">
          <p className="text-[11px] text-paytm-muted">{t(lang, "today")}</p>
          <p className="mt-1 text-xl font-bold text-paytm-navy">{inr(today?.amount ?? 0)}</p>
          <p className="flex items-center gap-1 text-[11px] text-paytm-green">
            <TrendingUp size={12} /> {today?.txns ?? 0} payments
          </p>
        </div>
        <button onClick={onGetLoan} className="card bg-paytm-navy p-3 text-left text-white active:scale-[0.98]">
          <p className="text-[11px] text-white/70">{loan ? "Active loan" : t(lang, "preApproved")}</p>
          <p className="mt-1 text-xl font-bold">{loan ? inr(loan.outstanding) : inr(merchant.credit_limit)}</p>
          <p className="text-[11px] text-paytm-blue">{loan ? "left to repay" : t(lang, "loan") + " →"}</p>
        </button>
      </div>

      <div className="card p-4">
        <p className="mb-2 text-sm font-semibold text-paytm-navy">{t(lang, "last14")}</p>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ left: -20, right: 4, top: 4 }}>
              <defs>
                <linearGradient id="a" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00baf2" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#00baf2" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="day" tick={{ fontSize: 9 }} interval={3} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 9 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => inr(Number(v))} />
              <Area type="monotone" dataKey="actual" stroke="#002970" strokeWidth={2} fill="url(#a)" connectNulls={false} />
              <Area type="monotone" dataKey="forecast" stroke="#f5a524" strokeWidth={2} strokeDasharray="4 3" fill="none" connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-4">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-paytm-navy">
          <Sparkles size={15} className="text-paytm-blue" /> {t(lang, "aiAlert")}
          {pred && <span className={`ml-auto text-[11px] font-bold uppercase ${riskColor}`}>{pred.riskLevel} risk</span>}
        </div>
        {pred ? (
          <>
            <p className="text-sm">{lang === "hi" ? pred.summary_hi : pred.summary_en}</p>
            <p className="mt-2 rounded-lg bg-paytm-sky p-2 text-xs text-paytm-navy">💡 {pred.suggestion}</p>
            <p className="mt-2 text-[10px] text-paytm-muted">
              {pred.source === "gemini" ? "Insight by Gemini" : "Demo insight (add GEMINI_API_KEY for live AI)"}
            </p>
          </>
        ) : (
          <p className="text-xs text-paytm-muted">Reading your last 30 days of QR sales…</p>
        )}
      </div>
    </div>
  );
}
