import { NextResponse } from "next/server";
import { getAuthenticatedMerchant } from "@/lib/serverAuth";
import { recordUserSale } from "@/lib/userDb";

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { amount } = await request.json() as { amount?: number };
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 1 || value > 1000000) return NextResponse.json({ error: "Enter a payment amount between ₹1 and ₹10,00,000." }, { status: 400 });
    const result = await recordUserSale(auth.merchant.id, Math.round(value * 100) / 100);
    return NextResponse.json({ ok: true, amount: value, bankBalance: result.bank_balance, repaymentDeducted: result.deduction, loanId: result.loan_id });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not record QR payment." }, { status: 500 }); }
}