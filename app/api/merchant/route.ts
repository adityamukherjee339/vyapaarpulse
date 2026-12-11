import { NextResponse } from "next/server";
import { getAuthenticatedMerchant } from "@/lib/serverAuth";
import { countUserBills, getUserActiveLoan, getUserMerchant, getUserSales } from "@/lib/userDb";
import { hasGemini } from "@/lib/gemini";
import { applyScoreBonus, computeScore } from "@/lib/score";
import { DEMO_MERCHANT_ID } from "@/lib/serverAuth";

export async function GET() {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const id = auth.merchant.id;
    const [merchant, sales, loan, verifiedBills] = await Promise.all([getUserMerchant(id), getUserSales(id), getUserActiveLoan(id), countUserBills(id)]);
    const score = applyScoreBonus(computeScore({ sales, repeatCustomerPct: merchant.repeat_customer_pct, verifiedBills }), merchant.score_bonus ?? 0);
    return NextResponse.json({ merchant, sales, score, loan, verifiedBills, mode: { supabase: id !== DEMO_MERCHANT_ID, gemini: hasGemini } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load merchant." }, { status: 500 }); }
}