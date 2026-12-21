// Income tax estimate for a single-member LLC (taxed as a sole proprietor) in Cincinnati, Ohio.
// All money in cents. An estimate to plan with, not tax advice: confirm with a CPA.
// Sources: IRS 2026 inflation adjustments (Rev. Proc. 2025-32), SSA 2026 wage base,
// Ohio HB 96 (2026 rates), City of Cincinnati earnings tax.

export type Filing = 'single' | 'joint'

/** 2026 federal brackets: [top of bracket, rate]. */
export const FED_2026: Record<Filing, { std: number; brackets: [number, number][]; addlMedicare: number }> = {
  single: { std: 1610000, addlMedicare: 20000000, brackets: [[1240000, 0.10], [5040000, 0.12], [10570000, 0.22], [20177500, 0.24], [25622500, 0.32], [64060000, 0.35], [Infinity, 0.37]] },
  joint:  { std: 3220000, addlMedicare: 25000000, brackets: [[2480000, 0.10], [10080000, 0.12], [21140000, 0.22], [40355000, 0.24], [51245000, 0.32], [76870000, 0.35], [Infinity, 0.37]] },
}

export interface TaxSettings {
  filing_status: Filing
  other_income_cents: number      // household income outside the business, such as a spouse's wages
  ss_wage_base_cents: number      // 2026: $184,500
  qbi_pct: number                 // 20
  ohio_biz_exempt_cents: number   // first $250,000 of business income
  ohio_biz_rate: number           // 0.03 above that
  city_rate: number               // Cincinnati 0.018
}

export const DEFAULT_TAX: TaxSettings = {
  filing_status: 'single', other_income_cents: 0, ss_wage_base_cents: 18450000, qbi_pct: 20,
  ohio_biz_exempt_cents: 25000000, ohio_biz_rate: 0.03, city_rate: 0.018,
}

const r = (n: number) => Math.round(n)

export function bracketTax(taxable: number, brackets: [number, number][]): number {
  let tax = 0, low = 0
  for (const [top, rate] of brackets) {
    if (taxable <= low) break
    tax += (Math.min(taxable, top) - low) * rate
    low = top
  }
  return r(tax)
}

export interface TaxEstimate {
  profit: number; se: number; halfSe: number; qbi: number; taxable: number
  federal: number; ohio: number; city: number; total: number; effective: number; keep: number
}

/** Tax on a year's business profit, on top of any other household income. */
export function estimateTax(profitCents: number, s: TaxSettings = DEFAULT_TAX): TaxEstimate {
  const f = FED_2026[s.filing_status]
  const profit = Math.max(0, profitCents)
  // Self-employment tax: 92.35% of profit; 12.4% Social Security up to the wage base, 2.9% Medicare, 0.9% more over the threshold.
  const base = profit * 0.9235
  const se = base < 40000 ? 0 : r(Math.min(base, s.ss_wage_base_cents) * 0.124 + base * 0.029)
  const addl = r(Math.max(0, base - f.addlMedicare) * 0.009)
  const halfSe = r(se / 2)
  // Federal: half of SE tax comes off income, then the standard deduction and the 20% qualified business income deduction.
  const other = Math.max(0, s.other_income_cents)
  const agi = other + profit - halfSe
  const beforeQbi = Math.max(0, agi - f.std)
  const qbi = r(Math.min((profit - halfSe) * s.qbi_pct / 100, beforeQbi * s.qbi_pct / 100))
  const taxable = Math.max(0, beforeQbi - qbi)
  const federal = Math.max(0, bracketTax(taxable, f.brackets) - bracketTax(Math.max(0, other - f.std), f.brackets)) + addl
  // Ohio: business income up to $250,000 is deducted; the rest is taxed at a flat 3%.
  const ohio = r(Math.max(0, profit - halfSe - s.ohio_biz_exempt_cents) * s.ohio_biz_rate)
  // Cincinnati: earnings tax on net profit.
  const city = r(profit * s.city_rate)
  const total = se + federal + ohio + city
  return { profit, se, halfSe, qbi, taxable, federal, ohio, city, total, effective: profit ? total / profit : 0, keep: profit - total }
}

/** Federal estimated tax due dates for a tax year. */
export const estimateDueDates = (year: number) => [`${year}-04-15`, `${year}-06-15`, `${year}-09-15`, `${year + 1}-01-15`]

/** Full-year profit: what's in so far, plus the recent monthly pace for the months left. */
export function projectYear(ytdProfit: number, recentMonthly: number, monthsLeft: number) {
  return ytdProfit + Math.max(0, recentMonthly) * Math.max(0, monthsLeft)
}
