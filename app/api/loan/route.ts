import { NextResponse } from "next/server";
import { getAuthenticatedMerchant } from "@/lib/serverAuth";
import { cancelUserLoan, countUserBills, getUserActiveLoan, getUserLoan, getUserMerchant, getUserSales, insertUserLoan, payoffUserLoan } from "@/lib/userDb";
import { buildKfs, COOLING_OFF_DAYS } from "@/lib/kfs";
import { applyScoreBonus, computeScore } from "@/lib/score";

export async function POST(req: Request) {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { amount, consent, billId } = await req.json() as { amount?: number; consent?: boolean; billId?: string };
    if (consent !== true) return NextResponse.json({ error: "Explicit data consent is required." }, { status: 400 });
    const merchant = await getUserMerchant(auth.merchant.id);
    const principal = Math.round(Number(amount));
    if (!principal || principal < 1000 || principal > merchant.credit_limit) return NextResponse.json({ error: `Amount must be between 1000 and ${merchant.credit_limit}.` }, { status: 400 });
    if (await getUserActiveLoan(merchant.id)) return NextResponse.json({ error: "You already have an active loan." }, { status: 409 });
    const kfs = buildKfs(principal);
    const now = new Date();
    const loan = await insertUserLoan(merchant.id, { bill_id: billId ?? null, principal, fee: kfs.flatFee, total_repayable: kfs.totalRepayable, outstanding: kfs.totalRepayable, status: "active", consent_at: now.toISOString(), cooling_off_until: new Date(now.getTime() + COOLING_OFF_DAYS * 86400000).toISOString(), kfs });
    return NextResponse.json({ loan });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Loan creation failed." }, { status: 500 }); }
}

export async function PATCH(req: Request) {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { loanId, action } = await req.json() as { loanId?: string; action?: string };
    if (!loanId || action !== "payoff") return NextResponse.json({ error: "loanId and action=payoff are required." }, { status: 400 });
    const merchant = await payoffUserLoan(auth.merchant.id, loanId);
    const [sales, bills] = await Promise.all([getUserSales(merchant.id), countUserBills(merchant.id)]);
    const newScore = applyScoreBonus(computeScore({ sales, repeatCustomerPct: merchant.repeat_customer_pct, verifiedBills: bills }), merchant.score_bonus ?? 35).score;
    return NextResponse.json({ ok: true, newScore, newLimit: merchant.credit_limit, pointsAdded: 35, merchant });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not settle loan." }, { status: 409 }); }
}

export async function DELETE(req: Request) {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { loanId } = await req.json() as { loanId?: string };
    if (!loanId) return NextResponse.json({ error: "loanId required" }, { status: 400 });
    const loan = await getUserLoan(auth.merchant.id, loanId);
    if (!loan || loan.status !== "active") return NextResponse.json({ error: "No active loan found." }, { status: 404 });
    if (Date.now() > new Date(loan.cooling_off_until).getTime()) return NextResponse.json({ error: "Cooling-off period has ended." }, { status: 409 });
    await cancelUserLoan(auth.merchant.id, loanId);
    return NextResponse.json({ ok: true, message: "Loan cancelled. No penalty charged." });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Cancellation failed." }, { status: 500 }); }
}