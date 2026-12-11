import type { DailySale, Merchant } from "./types";

export const DEMO_MERCHANT_ID = "00000000-0000-0000-0000-000000000001";

export const DEMO_MERCHANT: Merchant = {
  id: DEMO_MERCHANT_ID,
  owner_name: "Ramesh Sharma",
  shop_name: "Sharma Kirana & General Store",
  category: "Kirana",
  upi_id: "sharmakirana@paytm",
  credit_limit: 15000,
  soundbox_active: true,
  repeat_customer_pct: 62,
};

const WEEKDAY = [1.15, 0.85, 0.9, 0.95, 1.0, 1.1, 1.25]; // Sun..Sat

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 30 days of deterministic QR sales ending today. One zero-sale day for realism. */
export function mockSales(days = 30): DailySale[] {
  const out: DailySale[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const dow = d.getUTCDay();
    const noise = 1 + Math.sin((d.getTime() / 86400000) * 12.9898) * 0.12;
    const closed = i === 11;
    const amount = closed ? 0 : Math.round(4500 * WEEKDAY[dow] * noise);
    out.push({ day: isoDay(d), amount, txns: closed ? 0 : 38 + (d.getUTCDate() % 17) });
  }
  return out;
}

export const KNOWN_SUPPLIERS = [
  "agarwal traders",
  "gupta wholesale",
  "metro cash",
  "shree ganesh distributors",
  "hindustan fmcg",
  "jai mata di wholesale",
];
