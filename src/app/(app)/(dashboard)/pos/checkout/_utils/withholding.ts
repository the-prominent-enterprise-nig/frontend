import type { SaleWithholdingType } from '@/src/schema/pos'

/**
 * Docket NIG #121 — tax the customer withholds from a sale to an Institutional
 * (business) customer, entered on the register's Withholding tax card.
 *
 * The customer pays that much LESS, so the card's only effect on the rest of
 * checkout is one number — the amount withheld — taken off what is collected:
 * off the cash on a cash sale, off the down payment on an installment one. The
 * invoice total itself stays gross. Pure, so the rules sit here and not in the
 * 11k-line page.
 *
 * The server repeats every check and works the amounts out again; these exist
 * so the cashier sees the same figure the server will arrive at.
 */

export const WITHHOLDING_TYPE_OPTIONS: { value: SaleWithholdingType; label: string }[] = [
  { value: 'income_tax', label: 'Income tax (EWT)' },
  { value: 'vat', label: 'VAT' },
]

/** What a line reads as, e.g. "Less: Income tax withholding (2%)". */
export const WITHHOLDING_TYPE_NAME: Record<SaleWithholdingType, string> = {
  income_tax: 'Income tax',
  vat: 'VAT',
}

/** The rate chips on the card; "Custom" takes a typed percentage. */
export const WITHHOLDING_RATE_CHIPS = [1, 2, 5, 10] as const

/** A card never offers more than one row per type. */
export const MAX_WITHHOLDING_ROWS = WITHHOLDING_TYPE_OPTIONS.length

/** One row as the cashier is editing it. */
export interface WithholdingRow {
  /** Stable React key. */
  key: number
  type: SaleWithholdingType | ''
  /** A chip's percentage, or 'custom' (then `customRate` is the rate). */
  rate: (typeof WITHHOLDING_RATE_CHIPS)[number] | 'custom'
  customRate: string
  /** What the cashier typed; null = still following the sale's default base. */
  taxBase: string | null
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** A new row: the first type not already used, at the card's default 1%. */
export function newWithholdingRow(key: number, used: readonly WithholdingRow[]): WithholdingRow {
  const taken = new Set(used.map((r) => r.type))
  const type = WITHHOLDING_TYPE_OPTIONS.find((o) => !taken.has(o.value))?.value ?? ''
  return { key, type, rate: 1, customRate: '', taxBase: null }
}

/**
 * What the rate applies to unless the cashier edits it: the total net of VAT,
 * or the whole total when the sale carries no VAT (zero-rated / exempt).
 */
export function defaultWithholdingBase(total: number, vatInTotal: number, noVat: boolean): number {
  if (noVat) return round2(Math.max(0, total))
  return round2(Math.max(0, total - vatInTotal))
}

/** A typed number, or null when blank / not a number. */
function parseNumber(s: string): number | null {
  const t = s.trim().replace(/,/g, '')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** The row's rate in percent, or null when it is not a usable number yet. */
export function rowRate(row: WithholdingRow): number | null {
  return row.rate === 'custom' ? parseNumber(row.customRate) : row.rate
}

/** The row's base: what was typed, else the sale's default. Null when typed junk. */
export function rowBase(row: WithholdingRow, defaultBase: number): number | null {
  return row.taxBase === null ? defaultBase : parseNumber(row.taxBase)
}

export interface ResolvedWithholding {
  type: SaleWithholdingType
  rate: number
  taxBase: number
  amount: number
}

export interface WithholdingResult {
  /** Rows that are complete and valid, with their amounts. */
  entries: ResolvedWithholding[]
  /** What those entries withhold in all (0 while there is a problem). */
  withheld: number
  /** Why the card cannot be sent yet, in the order the cashier would fix them. */
  issues: string[]
}

/**
 * Checks the card and works out each amount. `withheld` is 0 whenever there is
 * an issue, so the register falls back to the full total rather than showing a
 * half-typed figure — and the issues stop the sale from being sent.
 */
export function resolveWithholdings(
  rows: readonly WithholdingRow[],
  total: number,
  defaultBase: number
): WithholdingResult {
  const issues: string[] = []
  const entries: ResolvedWithholding[] = []
  const seen = new Set<string>()

  rows.forEach((row, i) => {
    const n = i + 1
    if (row.type === '') {
      issues.push(`Withholding ${n}: choose the type.`)
      return
    }
    const name = WITHHOLDING_TYPE_NAME[row.type]
    if (seen.has(row.type)) {
      issues.push(`${name} withholding is entered twice — each type can be used once.`)
      return
    }
    seen.add(row.type)

    const rate = rowRate(row)
    if (rate === null || !(rate > 0) || rate > 100) {
      issues.push(`${name} withholding: the rate must be above 0% and at most 100%.`)
      return
    }
    const base = rowBase(row, defaultBase)
    if (base === null || !(base > 0) || base > total + 0.005) {
      issues.push(
        `${name} withholding: the tax base must be above 0 and no more than the sale total.`
      )
      return
    }
    entries.push({
      type: row.type,
      rate,
      taxBase: round2(base),
      amount: round2((base * rate) / 100),
    })
  })

  let withheld = round2(entries.reduce((s, e) => s + e.amount, 0))
  if (issues.length === 0 && entries.length > 0 && withheld >= round2(total)) {
    issues.push('The tax withheld must be less than the sale total.')
  }
  if (issues.length > 0) withheld = 0
  return { entries: issues.length > 0 ? [] : entries, withheld, issues }
}

/** The body the create-transaction call takes: type, rate, and the base shown. */
export function withholdingPayload(
  entries: readonly ResolvedWithholding[]
): { type: SaleWithholdingType; rate: number; taxBase: number }[] | undefined {
  if (entries.length === 0) return undefined
  return entries.map((e) => ({ type: e.type, rate: e.rate, taxBase: e.taxBase }))
}

/** "Less: Income tax withholding (2%)". */
export function withholdingLineLabel(entry: Pick<ResolvedWithholding, 'type' | 'rate'>): string {
  return `Less: ${WITHHOLDING_TYPE_NAME[entry.type]} withholding (${entry.rate}%)`
}

/**
 * Which amount collected today the tax comes off: the cash lines when there is
 * no installment line or they are more than the tax, else the down payment.
 * Something must still be handed over there. Mirrors withholdingTarget on the
 * server; the monthly dues are never touched.
 */
export function placeWithholding(input: {
  withheld: number
  /** Cash lines collected today, after any coupon on them. */
  cashDue: number
  /** The in-house down payment, after any coupon on it. */
  downPayment: number
  hasInstallment: boolean
}): { onCash: number; onDownPayment: number; issue: string | null } {
  const withheld = round2(input.withheld)
  if (!input.hasInstallment || withheld === 0 || round2(input.cashDue) > withheld) {
    return { onCash: withheld, onDownPayment: 0, issue: null }
  }
  if (round2(input.downPayment) > withheld) {
    return { onCash: 0, onDownPayment: withheld, issue: null }
  }
  return {
    onCash: 0,
    onDownPayment: 0,
    issue: `The down payment must be more than the tax withheld (${withheld.toFixed(2)}), because the tax comes off the down payment. Raise the down payment or untick Has WHT.`,
  }
}

/**
 * Whether a sale can carry withholding at all: a cash or in-house installment
 * sale to a business customer, made online. Mirrors what the server accepts.
 */
export function withholdingEligible(input: {
  saleMode: 'sale' | 'reserve'
  customerType: string | null | undefined
  cartLineModes: readonly (string | null | undefined)[]
  /** A line financed by a third party: the partner pays, not the customer. */
  hasTpfLine: boolean
  xDeal: boolean
  employeeApplianceLoan: boolean
  alreadyCreated: boolean
  offline: boolean
}): boolean {
  return (
    input.saleMode === 'sale' &&
    input.customerType === 'business' &&
    input.cartLineModes.length > 0 &&
    input.cartLineModes.every((m) => ['cash', 'installment'].includes(m ?? 'cash')) &&
    !input.hasTpfLine &&
    !input.xDeal &&
    !input.employeeApplianceLoan &&
    !input.alreadyCreated &&
    !input.offline
  )
}
