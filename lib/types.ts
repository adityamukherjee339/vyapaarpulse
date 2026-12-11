export type Lang = "en" | "hi";

export interface Merchant {
  id: string;
  owner_name: string;
  shop_name: string;
  category: string;
  upi_id: string;
  credit_limit: number;
  soundbox_active: boolean;
  repeat_customer_pct: number;
  user_id?: string | null;
  city?: string;
  bank_name?: string | null;
  bank_last4?: string | null;
  bank_ifsc?: string | null;
  bank_balance?: number;
  demo_pin_hash?: string | null;
  score_bonus?: number;
}

export interface DailySale {
  day: string; // YYYY-MM-DD
  amount: number;
  txns: number;
}

export interface Bill {
  id: string;
  merchant_id: string;
  supplier: string | null;
  total: number;
  bill_date: string | null;
  bill_hash: string;
  verified: boolean;
  handwritten: boolean;
  raw?: unknown;
  created_at: string;
}

export interface Kfs {
  lender: string;
  lsp: string;
  principal: number;
  flatFee: number;
  flatFeePct: number;
  totalRepayable: number;
  expectedTenureDays: number;
  maxTenureDays: number;
  apr: number;
  repayment: string;
  disbursal: string;
  coolingOffDays: number;
  coolingOffNote: string;
  prepayment: string;
  grievance: string;
  dataConsent: string;
}

export interface Loan {
  id: string;
  merchant_id: string;
  bill_id: string | null;
  principal: number;
  fee: number;
  total_repayable: number;
  outstanding: number;
  status: "active" | "cancelled" | "closed";
  consent_at: string;
  cooling_off_until: string;
  kfs: Kfs;
  created_at: string;
}

export interface ScoreBreakdown {
  score: number;
  band: "Building" | "Fair" | "Good" | "Excellent";
  parts: { key: string; label: string; value: number }[]; // value 0..100
  qrDropAlert: boolean;
  qrDropPct: number;
  qrSwitchAlert: boolean;
}

export interface MerchantPayload {
  merchant: Merchant;
  sales: DailySale[];
  score: ScoreBreakdown;
  loan: Loan | null;
  verifiedBills: number;
  mode: { supabase: boolean; gemini: boolean };
}

export interface ForecastPoint {
  day: string;
  amount: number;
  dip: boolean;
}

export interface Prediction {
  source: "gemini" | "demo";
  forecast: ForecastPoint[];
  riskLevel: "low" | "medium" | "high";
  summary_en: string;
  summary_hi: string;
  suggestion: string;
}

export interface BillExtraction {
  supplier: string;
  billDate: string | null;
  items: { name: string; qty: number | null; amount: number | null }[];
  total: number;
  handwritten: boolean;
  language: string;
  confidence: number;
  requestedAmount: number | null;
  tamperSignals: string[];
}

export interface Check {
  ok: boolean;
  msg: string;
}

export interface ScanResult {
  source: "gemini" | "demo";
  billId: string;
  extraction: BillExtraction;
  checks: {
    duplicate: Check;
    timestamp: Check;
    supplierGraph: Check;
    forensics: Check;
  };
  verified: boolean;
  offer: { amount: number; max: number };
  rejectionReason?: string;
}
