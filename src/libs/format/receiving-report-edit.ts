/**
 * The arithmetic behind "Correct this receiving report" (the edit form).
 *
 * Docket #119 — the owner typed a price on a receiving report and the printed
 * RR came out as a different amount (typed 890 → printed 881.48, so the report
 * did not balance). Three things were wrong, all in how the form turned the
 * typed price into the stored figures:
 *
 *  1. The unit cost was backed out of the price using the receipt's AS-LOADED
 *     VAT, even when the owner typed a corrected VAT in the same save.
 *  2. A price change left the stored VAT where it was, so the next edit
 *     recovered a smaller net share from a smaller net over the same VAT — and
 *     the cost drifted lower on every re-save.
 *  3. The printed RR shows net ÷ net-share per unit (see
 *     receivingReportGrossUnitCosts), so net + a VAT that does not belong to
 *     that net prints a price nobody typed.
 *
 * The rule here is the one receiving itself uses (receiveStock): the typed
 * price is the GROSS, VAT is the figure on the invoice, and the stock is
 * carried at gross − VAT. Because the net is always derived from the same VAT
 * the report stores, the printed unit price is the typed price exactly, and
 * saving the same form twice changes nothing.
 */

export interface EditDiscountInput {
  value: string
  type: 'percentage' | 'amount'
}

export interface StoredDiscount {
  type?: string | null
  value?: number | string | null
}

export interface ReceivingEditLineInput {
  /** Quantity received — never editable. */
  quantity: number
  /** Stored unit cost, net of VAT. */
  storedUnitCost: number | null
  /** SRP and discount chain exactly as stored on the line. */
  storedSrp: number | string | null | undefined
  storedDiscounts: StoredDiscount[] | null | undefined
  /** SRP and discount chain as they stand in the form. */
  srp: string
  discounts: EditDiscountInput[]
}

export interface ReceivingEditInput {
  lines: ReceivingEditLineInput[]
  /** Receipt VAT / withholding as stored (0 when none). */
  storedVat: number
  storedWithheld: number
  /** What the owner typed in the VAT / withholding box; null when untouched,
   * in which case the figure follows the price. */
  typedVat: string | null
  typedWithheld: string | null
}

export interface ReceivingEditResult {
  /** New net unit cost per line (4 dp), null where there is no SRP to derive
   * it from — such a line's cost cannot be corrected on this form. */
  unitCosts: (number | null)[]
  /** The price per unit the supplier quoted, VAT included — what the printed
   * RR shows as Unit cost. Null where the line has no SRP. */
  grossUnitPrices: (number | null)[]
  /** Σ quantity × price — the receipt total as it will print. */
  grossTotal: number
  /** The VAT / withholding the report will be saved with. */
  vat: number
  withheld: number
  /** True once the typed price (SRP after discounts) differs from stored. */
  priceChanged: boolean
  /** VAT typed higher than the whole receipt: there is no net to carry. */
  vatExceedsTotal: boolean
}

const round2 = (n: number) => Math.round(n * 100) / 100
const round4 = (n: number) => Math.round(n * 10000) / 10000

/** SRP walked through the discount chain, each step feeding the next. Null
 * when there is no usable SRP. Same chain math receiving and the PO use. */
export function discountedPrice(
  srp: number | string | null | undefined,
  discounts: { type?: string | null; value?: number | string | null }[] | null | undefined
): number | null {
  if (srp === '' || srp == null) return null
  const base = Number(srp)
  if (!Number.isFinite(base)) return null
  return (discounts ?? [])
    .filter((d) => d != null && d.value !== '' && d.value != null)
    .reduce((price, d) => {
      const v = Number(d.value)
      if (!Number.isFinite(v)) return price
      return d.type === 'percentage' ? price * (1 - v / 100) : price - v
    }, base)
}

export function deriveReceivingReportEdit(input: ReceivingEditInput): ReceivingEditResult {
  const { lines, storedVat, storedWithheld } = input

  // What the printed RR does today (receivingReportGrossUnitCosts): recover the
  // share of the stored net that is not VAT. Used only as the price of a line
  // that carries no SRP, so such a line still counts toward the receipt total.
  const storedNet = lines.reduce((s, l) => s + l.quantity * (l.storedUnitCost ?? 0), 0)
  const loadedShare = storedNet > 0 && storedVat > 0 ? storedNet / (storedNet + storedVat) : 1

  // The price each line carries as stored, and as it now stands in the form.
  const storedPrices = lines.map(
    (l) =>
      discountedPrice(l.storedSrp, l.storedDiscounts) ??
      (l.storedUnitCost != null ? l.storedUnitCost / loadedShare : 0)
  )
  const formPrices = lines.map((l) => discountedPrice(l.srp, l.discounts))
  const effectivePrices = formPrices.map((p, i) => p ?? storedPrices[i])

  const storedGross = lines.reduce((s, l, i) => s + l.quantity * storedPrices[i], 0)
  const grossTotal = lines.reduce((s, l, i) => s + l.quantity * effectivePrices[i], 0)
  const priceChanged = Math.abs(grossTotal - storedGross) > 0.005

  // VAT: what the owner typed wins. Untouched, it follows the price — the same
  // proportion of the receipt it was before — so a price edit alone still
  // balances. Untouched and unmoved prices leave it exactly as stored.
  const typedVat = input.typedVat != null && input.typedVat !== '' ? Number(input.typedVat) : null
  const vat =
    typedVat != null && Number.isFinite(typedVat)
      ? typedVat
      : priceChanged && storedVat > 0 && storedGross > 0
        ? round2((storedVat * grossTotal) / storedGross)
        : storedVat

  const vatExceedsTotal = grossTotal > 0 && vat > grossTotal
  // Net is gross − VAT, exactly receiving's own relationship.
  const netShare = grossTotal > 0 && !vatExceedsTotal ? 1 - vat / grossTotal : 1

  // Withholding is taken on the net (you never withhold on the VAT), so it
  // follows the net the same way when the owner has not typed their own.
  const typedWithheld =
    input.typedWithheld != null && input.typedWithheld !== '' ? Number(input.typedWithheld) : null
  const storedNetBasis = storedGross - storedVat
  const withheld =
    typedWithheld != null && Number.isFinite(typedWithheld)
      ? typedWithheld
      : priceChanged && storedWithheld > 0 && storedNetBasis > 0 && !vatExceedsTotal
        ? round2((storedWithheld * (grossTotal - vat)) / storedNetBasis)
        : storedWithheld

  // A cost within half a centavo of what is stored is the stored cost. Stored
  // net is kept to 4 dp and VAT to centavos, so re-deriving an untouched line
  // can land a ten-thousandth away — which must not read as a correction (it
  // would demand a reason and post an entry for nothing).
  const unitCosts = formPrices.map((p, i) => {
    if (p == null) return null
    const derived = round4(p * netShare)
    const stored = lines[i].storedUnitCost
    return stored != null && Math.abs(derived - stored) <= 0.005 ? stored : derived
  })

  return {
    unitCosts,
    grossUnitPrices: formPrices,
    grossTotal,
    vat,
    withheld,
    priceChanged,
    vatExceedsTotal,
  }
}
