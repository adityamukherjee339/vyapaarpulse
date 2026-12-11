import type { DailySale, ScoreBreakdown } from "./types";

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * Paytm Vyapaar Score (300-900). Built from QR behaviour, not bank paperwork.
 *  - consistency : how steady daily QR collections are
 *  - momentum    : last 7 days vs the 7 before
 *  - repeat      : share of repeat customers
 *  - bills       : verified supplier bills
 *  - repayment   : on-time micro-loan payoff (starts neutral)
 */
export function computeScore(input: {
  sales: DailySale[];
  repeatCustomerPct: number;
  verifiedBills: number;
  onTimeRepayments?: number;
}): ScoreBreakdown {
  const amounts = input.sales.map((s) => s.amount);
  const open = amounts.filter((a) => a > 0);
  const mean = avg(open);
  const variance = avg(open.map((a) => (a - mean) ** 2));
  const cv = mean ? Math.sqrt(variance) / mean : 1;
  const consistency = clamp(1 - cv * 1.5);

  const last7 = avg(amounts.slice(-7));
  const prev7 = avg(amounts.slice(-14, -7));
  const baseline = avg(amounts.slice(0, -7));
  const momentum = prev7 ? clamp(0.5 + (last7 / prev7 - 1) * 1.2) : 0.5;

  const repeat = clamp(input.repeatCustomerPct / 100);
  const bills = clamp(input.verifiedBills / 5);
  const repayment = clamp(0.5 + (input.onTimeRepayments ?? 0) * 0.1);

  const weighted = 0.3 * consistency + 0.2 * momentum + 0.2 * repeat + 0.15 * bills + 0.15 * repayment;
  const score = Math.round(300 + 600 * weighted);

  // QR-switching guard: sales falling >60% vs the shop's own baseline
  const dropPct = baseline ? Math.round((1 - last7 / baseline) * 100) : 0;

  return {
    score,
    band: score >= 780 ? "Excellent" : score >= 700 ? "Good" : score >= 600 ? "Fair" : "Building",
    parts: [
      { key: "consistency", label: "QR consistency", value: Math.round(consistency * 100) },
      { key: "momentum", label: "Sales momentum", value: Math.round(momentum * 100) },
      { key: "repeat", label: "Repeat customers", value: Math.round(repeat * 100) },
      { key: "bills", label: "Verified bills", value: Math.round(bills * 100) },
      { key: "repayment", label: "On-time payoff", value: Math.round(repayment * 100) },
    ],
    qrDropAlert: dropPct > 60,
    qrDropPct: Math.max(0, dropPct),
    qrSwitchAlert: dropPct > 60,
  };
}

export function applyScoreBonus(score: ScoreBreakdown, bonus: number): ScoreBreakdown {
  const value = Math.min(900, score.score + bonus);
  return { ...score, score: value, band: value >= 780 ? "Excellent" : value >= 700 ? "Good" : value >= 600 ? "Fair" : "Building" };
}
