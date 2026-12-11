import "server-only";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import type { Bill, DailySale, Loan, Merchant } from "@/lib/types";
import { DEMO_MERCHANT_ID, demoBills, demoLoans, demoMerchant, demoSales, demoBank, updateDemoSale } from "@/lib/demoStore";

const db = () => getSupabaseAdmin();

export async function getUserMerchant(merchantId: string): Promise<Merchant> {
  if (merchantId === DEMO_MERCHANT_ID) return { ...demoMerchant, bank_name: demoBank.bankName, bank_last4: demoBank.last4, bank_balance: demoBank.balance };
  const { data, error } = await db().from("merchants").select("id,owner_name,shop_name,category,city,upi_id,credit_limit,score_bonus,soundbox_active,repeat_customer_pct,bank_name,bank_last4").eq("id", merchantId).single();
  if (error || !data) throw error ?? new Error("Merchant profile not found.");
  return data as Merchant;
}

export async function getUserSales(merchantId: string): Promise<DailySale[]> {
  if (merchantId === DEMO_MERCHANT_ID) {
    return demoSales.slice(-30).map((row) => ({ ...row }));
  }
  const since = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await db().from("daily_sales").select("day,amount,txns").eq("merchant_id", merchantId).gte("day", since).order("day");
  if (error) throw error;
  const byDay = new Map((data ?? []).map((row) => [row.day, row]));
  return Array.from({ length: 30 }, (_, index) => {
    const day = new Date(Date.now() - (29 - index) * 86400000).toISOString().slice(0, 10);
    const row = byDay.get(day);
    return row ? { day, amount: Number(row.amount), txns: Number(row.txns) } : { day, amount: 0, txns: 0 };
  });
}

export async function countUserBills(merchantId: string): Promise<number> {
  if (merchantId === DEMO_MERCHANT_ID) return demoBills.filter((bill) => bill.verified).length;
  const { count, error } = await db().from("bills").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId).eq("verified", true);
  if (error) throw error;
  return count ?? 0;
}

export async function findUserBillByHash(merchantId: string, hash: string): Promise<Bill | null> {
  if (merchantId === DEMO_MERCHANT_ID) return demoBills.find((bill) => bill.bill_hash === hash) ?? null;
  const { data, error } = await db().from("bills").select("*").eq("merchant_id", merchantId).eq("bill_hash", hash).maybeSingle();
  if (error) throw error;
  return data as Bill | null;
}

export async function insertUserBill(merchantId: string, bill: Omit<Bill, "id" | "created_at" | "merchant_id">): Promise<Bill> {
  if (merchantId === DEMO_MERCHANT_ID) {
    const saved: Bill = { ...bill, id: crypto.randomUUID(), merchant_id: merchantId, created_at: new Date().toISOString() };
    demoBills.push(saved);
    return saved;
  }
  const { data, error } = await db().from("bills").insert({ ...bill, merchant_id: merchantId }).select("*").single();
  if (error) throw error;
  return data as Bill;
}

export async function getUserActiveLoan(merchantId: string): Promise<Loan | null> {
  if (merchantId === DEMO_MERCHANT_ID) return demoLoans.filter((loan) => loan.status === "active").sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const { data, error } = await db().from("loans").select("*").eq("merchant_id", merchantId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as Loan | null;
}

export async function insertUserLoan(merchantId: string, loan: Omit<Loan, "id" | "created_at" | "merchant_id">): Promise<Loan> {
  if (merchantId === DEMO_MERCHANT_ID) {
    const saved: Loan = { ...loan, id: crypto.randomUUID(), merchant_id: merchantId, created_at: new Date().toISOString() };
    demoLoans.push(saved);
    return saved;
  }
  const { data, error } = await db().from("loans").insert({ ...loan, merchant_id: merchantId }).select("*").single();
  if (error) throw error;
  return data as Loan;
}

export async function getUserLoan(merchantId: string, loanId: string): Promise<Loan | null> {
  if (merchantId === DEMO_MERCHANT_ID) return demoLoans.find((loan) => loan.id === loanId) ?? null;
  const { data, error } = await db().from("loans").select("*").eq("merchant_id", merchantId).eq("id", loanId).maybeSingle();
  if (error) throw error;
  return data as Loan | null;
}

export async function cancelUserLoan(merchantId: string, loanId: string) {
  if (merchantId === DEMO_MERCHANT_ID) {
    const loan = demoLoans.find((item) => item.id === loanId);
    if (loan) { loan.status = "cancelled"; loan.outstanding = 0; }
    return;
  }
  const { error } = await db().from("loans").update({ status: "cancelled", outstanding: 0 }).eq("merchant_id", merchantId).eq("id", loanId);
  if (error) throw error;
}

export async function payoffUserLoan(merchantId: string, loanId: string) {
  if (merchantId === DEMO_MERCHANT_ID) {
    const loan = demoLoans.find((item) => item.id === loanId);
    if (!loan || loan.status !== "active") throw new Error("No active loan found.");
    loan.status = "closed"; loan.outstanding = 0;
    demoMerchant.credit_limit = 30000; demoMerchant.score_bonus = (demoMerchant.score_bonus ?? 0) + 35;
    return { ...demoMerchant };
  }
  const loan = await getUserLoan(merchantId, loanId);
  if (!loan || loan.status !== "active") throw new Error("No active loan found.");
  const { error: loanError } = await db().from("loans").update({ status: "closed", outstanding: 0 }).eq("merchant_id", merchantId).eq("id", loanId);
  if (loanError) throw loanError;
  const merchant = await getUserMerchant(merchantId);
  const { error: merchantError } = await db().from("merchants").update({ credit_limit: 30000, score_bonus: (merchant.score_bonus ?? 0) + 35 }).eq("id", merchantId);
  if (merchantError) throw merchantError;
  return getUserMerchant(merchantId);
}

export async function recordUserSale(merchantId: string, amount: number) {
  if (merchantId === DEMO_MERCHANT_ID) {
    const activeLoan = demoLoans.filter((loan) => loan.status === "active").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const deduction = activeLoan ? Math.min(activeLoan.outstanding, Math.round(amount * 0.1 * 100) / 100) : 0;
    if (activeLoan) {
      activeLoan.outstanding = Math.max(0, activeLoan.outstanding - deduction);
      if (activeLoan.outstanding <= 0) activeLoan.status = "closed";
    }
    updateDemoSale(amount);
    demoBank.balance += amount - deduction;
    return { bank_balance: demoBank.balance, deduction, loan_id: activeLoan?.id ?? null };
  }
  const { data, error } = await db().rpc("record_qr_sale", { p_merchant_id: merchantId, p_amount: amount });
  if (error) throw error;
  return data as { bank_balance: number; deduction: number; loan_id: string | null };
}