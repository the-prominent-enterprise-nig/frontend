/**
 * The arithmetic behind "Correct this receiving report" (the edit form).
 *
 * Docket #119 — the owner typed a price on a receiving report and the printed
 * RR came out as a different amount (typed 890 → printed 881.48, so the report
 * did not balance). Two things were wrong, both in how the form turned the
 * typed price into the stored figures:
 *
 *  1. The unit cost was backed out of the price using the share of VAT in the
 *     receipt AS LOADED (old net ÷ old gross), not the share the corrected
 *     receipt will have — so the net and the VAT being saved did not add up
 *     to the price typed.
 *  2. The printed RR shows net ÷ net-share per unit (see
 *     receivingReportGrossUnitCosts), so net + a VAT that does not belong to
 *     that net prints a price nobody typed, and every re-save moved it again.
 *
 * The rule here is the one receiving itself uses (receiveStock): the typed
 * price is the GROSS (VAT included), the VAT is the figure on the supplier's
 * invoice, and the stock is carried at gross − VAT. The VAT is NOT touched by
 * a price change — the owner types it when it changed — so the whole price
 * difference lands on the net cost, which is the one figure a correction
 * posts to the ledger (Inventory/COGS against AP). Because the net is always
 * derived from the same VAT the report stores, the printed unit price is the
 * typed price exactly, the books and the printout agree, and saving the same
 * form twice changes nothing.
 */

export interface EditDiscountInput {
  value: string
  type: 'percentage' | 'amount'
}

export interface ReceivingEditLineInput {
  /** Quantity received — never editable. */
  quantity: number
  /** Stored unit cost, net of VAT. */
  storedUnitCost: number | null
  /** SRP and discount chain as they stand in the form. */
  srp: string
  discounts: EditDiscountInput[]
}

export interface ReceivingEditInput {
  lines: ReceivingEditLineInput[]
  /** Receipt VAT as stored (0 when none). */
  storedVat: number
  /** What is in the VAT box. Blank leaves the stored figure as it is. */
  typedVat: string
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
  /** The VAT the report will be saved with. */
  vat: number
  /** VAT typed higher than the whole receipt: there is no net to carry. */
  vatExceedsTotal: boolean
}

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
  const { lines, storedVat } = input

  // What the printed RR does today (receivingReportGrossUnitCosts): recover the
  // share of the stored net that is not VAT. Used only as the price of a line
  // that carries no SRP, so such a line still counts toward the receipt total.
  const storedNet = lines.reduce((s, l) => s + l.quantity * (l.storedUnitCost ?? 0), 0)
  const loadedShare = storedNet > 0 && storedVat > 0 ? storedNet / (storedNet + storedVat) : 1

  const formPrices = lines.map((l) => discountedPrice(l.srp, l.discounts))
  const effectivePrices = formPrices.map((p, i) =>
    p != null ? p : lines[i].storedUnitCost != null ? lines[i].storedUnitCost! / loadedShare : 0
  )
  const grossTotal = lines.reduce((s, l, i) => s + l.quantity * effectivePrices[i], 0)

  // VAT: the figure in the box, or as stored when it is blank. A price change
  // does not move it — only the owner typing a new one does.
  const typed = input.typedVat !== '' ? Number(input.typedVat) : null
  const vat = typed != null && Number.isFinite(typed) ? typed : storedVat

  const vatExceedsTotal = grossTotal > 0 && vat > grossTotal
  // Net is gross − VAT, exactly receiving's own relationship.
  const netShare = grossTotal > 0 && !vatExceedsTotal ? 1 - vat / grossTotal : 1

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
    vatExceedsTotal,
  }
}
