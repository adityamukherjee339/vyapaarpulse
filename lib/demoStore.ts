import type { Bill, DailySale, Loan, Merchant } from "@/lib/types";
import { mockSales } from "@/lib/mock";

export const DEMO_MERCHANT_ID = "00000000-0000-0000-0000-000000000001";
export const demoMerchant: Merchant = {
  id: DEMO_MERCHANT_ID,
  user_id: null,
  owner_name: "Ramesh Sharma",
  shop_name: "Sharma Brass & Kirana",
  category: "Kirana",
  city: "Moradabad",
  upi_id: "sharmabrass@paytm",
  credit_limit: 15000,
  score_bonus: 0,
  soundbox_active: true,
  repeat_customer_pct: 64,
  bank_name: "State Bank of India",
  bank_last4: "4821",
  bank_ifsc: "",
  bank_balance: 24500,
  demo_pin_hash: null,
};

export const demoSales: DailySale[] = mockSales(30);
export const demoBills: Bill[] = [];
export const demoLoans: Loan[] = [];
export const demoBank = {
  bankName: "State Bank of India",
  last4: "4821",
  ifsc: "",
  balance: 24500,
  pin: "1234",
};

export function updateDemoSale(amount: number) {
  const today = new Date().toISOString().slice(0, 10);
  const row = demoSales.find((sale) => sale.day === today);
  if (row) { row.amount += Math.round(amount); row.txns += 1; }
  else demoSales.push({ day: today, amount: Math.round(amount), txns: 1 });
}