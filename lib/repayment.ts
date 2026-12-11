export const CATEGORY_BASE_RATE: Record<string, number> = {
  Kirana: 0.12,
  Vegetables: 0.15,
  Sweets: 0.1,
  "Chai & Snacks": 0.14,
  Salon: 0.18,
};

export const MIN_RATE = 0.1;
export const MAX_RATE = 0.2;

/**
 * Dynamic deduction rate (10-20%). Gentler on weak days, a bit firmer on strong days,
 * so repayment tracks the shop's real cash flow.
 */
export function dynamicRate(category: string, daySales: number, avgSales: number): number {
  const base = CATEGORY_BASE_RATE[category] ?? 0.12;
  let r = base;
  if (avgSales > 0 && daySales < avgSales * 0.6) r = base - 0.03;
  else if (avgSales > 0 && daySales > avgSales * 1.4) r = base + 0.03;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, r));
}

export interface RepayRow {
  day: number;
  sales: number;
  rate: number;
  deduction: number;
  outstanding: number;
}

export interface RepaySim {
  rows: RepayRow[];
  daysToClear: number | null; // null = not cleared inside the window
  totalDeducted: number;
  zeroDays: number;
  autopayFallback: boolean; // remaining balance after max tenure
}

export function simulateRepayment(opts: {
  totalRepayable: number;
  category: string;
  salesPerDay: number[];
  maxTenureDays?: number;
}): RepaySim {
  const maxDays = opts.maxTenureDays ?? 60;
  const avgSales = opts.salesPerDay.length
    ? opts.salesPerDay.reduce((a, b) => a + b, 0) / opts.salesPerDay.length
    : 0;
  let outstanding = opts.totalRepayable;
  let totalDeducted = 0;
  let zeroDays = 0;
  let daysToClear: number | null = null;
  const rows: RepayRow[] = [];

  for (let i = 0; i < Math.min(maxDays, opts.salesPerDay.length); i++) {
    const sales = opts.salesPerDay[i];
    if (outstanding <= 0) break;
    if (sales <= 0) {
      zeroDays++;
      rows.push({ day: i + 1, sales: 0, rate: 0, deduction: 0, outstanding });
      continue;
    }
    const rate = dynamicRate(opts.category, sales, avgSales);
    const deduction = Math.min(outstanding, Math.round(sales * rate));
    outstanding -= deduction;
    totalDeducted += deduction;
    rows.push({ day: i + 1, sales, rate, deduction, outstanding });
    if (outstanding <= 0 && daysToClear === null) daysToClear = i + 1;
  }

  return { rows, daysToClear, totalDeducted, zeroDays, autopayFallback: outstanding > 0 };
}
