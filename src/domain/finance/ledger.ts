import Decimal from "decimal.js";

export type CurrencyCode = "GHS" | "USD";

export const MONTHLY_GROSS_REVENUE_TARGET_USD = 800;

export interface FinanceSummaryInput {
  entryType:
    | "revenue"
    | "expense"
    | "personal_income"
    | "debt_incurred"
    | "debt_repayment"
    | "savings";
  scope: "business" | "personal";
  amountUsd: string | number;
}

/**
 * Converts an original transaction amount into USD reporting equivalent using its
 * immutable historical FX rate (`amount_original * fx_rate_to_usd`).
 * For USD transactions, fx_rate_to_usd is 1.000000.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function convertToUsdImmutable(
  amountOriginal: number | string,
  currency: CurrencyCode,
  fxRateToUsd: number | string,
): string {
  const amt = new Decimal(amountOriginal);
  if (amt.lt(0)) throw new Error("Transaction amount cannot be negative.");
  const rate = currency === "USD" ? new Decimal(1) : new Decimal(fxRateToUsd);
  if (rate.lte(0)) throw new Error("FX rate to USD must be positive.");
  return amt.times(rate).toDecimalPlaces(2).toFixed(2);
}

/**
 * Computes separated financial measures (DR-014):
 * - Gross business revenue (before expenses)
 * - Business expenses
 * - Net business profit (gross revenue - business expenses)
 * - Personal income received
 * - Personal expenses & savings
 * Never conflates unpaid invoices or proposals with revenue.
 * Time complexity: O(n). Space complexity: O(1).
 */
export function summarizeFinancesUsd(entries: readonly FinanceSummaryInput[]) {
  let grossRevenue = new Decimal(0);
  let businessExpenses = new Decimal(0);
  let personalIncome = new Decimal(0);
  let personalExpenses = new Decimal(0);
  let savings = new Decimal(0);

  for (const e of entries) {
    const amt = new Decimal(e.amountUsd);
    if (e.entryType === "revenue" && e.scope === "business") {
      grossRevenue = grossRevenue.plus(amt);
    } else if (e.entryType === "expense" && e.scope === "business") {
      businessExpenses = businessExpenses.plus(amt);
    } else if (e.entryType === "personal_income") {
      personalIncome = personalIncome.plus(amt);
    } else if (e.entryType === "expense" && e.scope === "personal") {
      personalExpenses = personalExpenses.plus(amt);
    } else if (e.entryType === "savings") {
      savings = savings.plus(amt);
    }
  }

  const netBusinessProfit = grossRevenue.minus(businessExpenses);
  const targetProgressPercent = Decimal.min(
    100,
    grossRevenue.div(MONTHLY_GROSS_REVENUE_TARGET_USD).times(100),
  );

  return {
    grossRevenueUsd: grossRevenue.toFixed(2),
    businessExpensesUsd: businessExpenses.toFixed(2),
    netBusinessProfitUsd: netBusinessProfit.toFixed(2),
    personalIncomeUsd: personalIncome.toFixed(2),
    personalExpensesUsd: personalExpenses.toFixed(2),
    savingsUsd: savings.toFixed(2),
    targetUsd: MONTHLY_GROSS_REVENUE_TARGET_USD.toFixed(2),
    targetProgressPercent: targetProgressPercent.toDecimalPlaces(1).toNumber(),
  };
}
