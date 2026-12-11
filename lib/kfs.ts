import type { Kfs } from "./types";

export const FLAT_FEE_PCT = 2; // flat "sachet" fee, not compounding interest
export const EXPECTED_TENURE_DAYS = 30;
export const MAX_TENURE_DAYS = 60;
export const COOLING_OFF_DAYS = 3;

export function feeFor(principal: number): number {
  return Math.round((principal * FLAT_FEE_PCT) / 100);
}

/** Key Facts Statement shown BEFORE the merchant accepts (RBI Digital Lending Directions). */
export function buildKfs(principal: number): Kfs {
  const fee = feeFor(principal);
  const apr = Math.round((fee / principal) * (365 / EXPECTED_TENURE_DAYS) * 1000) / 10;
  return {
    lender: "Partner NBFC / Bank (RBI-regulated Regulated Entity) - placeholder for prototype",
    lsp: "Paytm (acting as Lending Service Provider only)",
    principal,
    flatFee: fee,
    flatFeePct: FLAT_FEE_PCT,
    totalRepayable: principal + fee,
    expectedTenureDays: EXPECTED_TENURE_DAYS,
    maxTenureDays: MAX_TENURE_DAYS,
    apr,
    repayment: "A small % of each day's QR collection is auto-deducted (10-20%). Rs 0 on zero-sale days.",
    disbursal: "Paid directly into your own bank account. Paytm never holds the loan money.",
    coolingOffDays: COOLING_OFF_DAYS,
    coolingOffNote: `Cancel within ${COOLING_OFF_DAYS} days by returning the principal. No penalty.`,
    prepayment: "Pay off early any time. No foreclosure charges.",
    grievance: "Nodal Grievance Officer contact will be shown here (placeholder for prototype).",
    dataConsent:
      "We use only your Paytm QR transaction data and the bill you share, only for this loan decision, and only with your consent (DPDP Act). You can withdraw consent or ask for deletion any time.",
  };
}
