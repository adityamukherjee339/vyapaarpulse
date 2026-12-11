import { NextResponse } from "next/server";
import { getAuthenticatedMerchant } from "@/lib/serverAuth";
import { getUserSales } from "@/lib/userDb";
import { geminiJson } from "@/lib/gemini";
import type { ForecastPoint, Prediction } from "@/lib/types";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function heuristicForecast(sales: { day: string; amount: number }[]): ForecastPoint[] {
  const open = sales.filter((s) => s.amount > 0);
  const overall = avg(open.map((s) => s.amount));
  const byDow: number[][] = [[], [], [], [], [], [], []];
  for (const s of open) byDow[new Date(s.day + "T00:00:00Z").getUTCDay()].push(s.amount);
  const trend = (() => {
    const l7 = avg(sales.slice(-7).map((s) => s.amount));
    const p7 = avg(sales.slice(-14, -7).map((s) => s.amount));
    return p7 ? Math.min(1.2, Math.max(0.8, l7 / p7)) : 1;
  })();

  const last = new Date(sales[sales.length - 1].day + "T00:00:00Z");
  const out: ForecastPoint[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = new Date(last);
    d.setUTCDate(d.getUTCDate() + i);
    const dow = d.getUTCDay();
    const base = byDow[dow].length ? avg(byDow[dow]) : overall;
    const amount = Math.round(base * trend);
    out.push({ day: d.toISOString().slice(0, 10), amount, dip: amount < overall * 0.9 });
  }
  return out;
}

export async function GET() {
  const auth = await getAuthenticatedMerchant();
  if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const sales = await getUserSales(auth.merchant.id);
  const forecast = heuristicForecast(sales);
  const dips = forecast.filter((f) => f.dip);
  const riskLevel: Prediction["riskLevel"] = dips.length >= 3 ? "high" : dips.length >= 1 ? "medium" : "low";

  // Ask Gemini to turn the numbers into a plain-language, Hindi + English nudge.
  const ai = await geminiJson<{
    riskLevel: Prediction["riskLevel"];
    summary_en: string;
    summary_hi: string;
    suggestion: string;
  }>([
    {
      text: `You are a cash-flow assistant for an Indian kirana shop owner.
Last 30 days of daily QR sales (INR): ${JSON.stringify(sales.map((s) => [s.day, s.amount]))}
Statistical 7-day forecast: ${JSON.stringify(forecast)}
Return ONLY JSON: {"riskLevel":"low|medium|high","summary_en":"<=22 words","summary_hi":"same in simple Hindi (Devanagari)","suggestion":"<=18 words, one concrete action such as pre-ordering stock or taking a small bill-backed credit line"}`,
    },
  ]);

  const dipDays = dips.map((d) => new Date(d.day + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }));
  const prediction: Prediction = ai
    ? { source: "gemini", forecast, ...ai }
    : {
        source: "demo",
        forecast,
        riskLevel,
        summary_en: dips.length
          ? `Sales may dip on ${dipDays.join(", ")} this week. Plan stock and cash ahead.`
          : "Next 7 days look steady. No cash-flow dip expected.",
        summary_hi: dips.length
          ? `इस हफ्ते ${dipDays.join(", ")} को बिक्री कम रह सकती है। स्टॉक और कैश पहले से तैयार रखें।`
          : "अगले 7 दिन स्थिर दिख रहे हैं। कैश की कमी की संभावना नहीं।",
        suggestion: dips.length
          ? "Pre-order fast-moving stock now with a small bill-backed credit line."
          : "Good week to restock and build your Vyapaar Score.",
      };

  return NextResponse.json(prediction);
}
