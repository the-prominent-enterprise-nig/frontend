import type { PosInvoiceType, PosTransaction } from '@/src/schema/pos'

/** Ticket #24 follow-up — "add column for invoice type, example cash or
 * installment". How the customer is paying for the sale, as the Transactions
 * list shows it beside the sale / refund / exchange Type. */
export interface InvoiceTypeTag {
  label: string
  className: string
}

type LineMode = Exclude<PosInvoiceType, 'mixed'>

const MODE_LABEL: Record<LineMode, string> = {
  cash: 'Cash',
  charge: 'Charge',
  installment: 'Installment',
}

const TAG_CLASS: Record<PosInvoiceType, string> = {
  cash: 'bg-emerald-50 text-emerald-700',
  charge: 'bg-amber-50 text-amber-700',
  installment: 'bg-prominent-purple-50 text-prominent-purple-700',
  mixed: 'bg-sky-50 text-sky-700',
}

/** The Invoice Type filter's choices — the same names the column shows. Shared
 * with the Sales Report (Docket #106), so they live in libs/pos. */
export { INVOICE_TYPE_FILTER_OPTIONS } from '@/src/libs/pos/invoice-type-options'

interface ModeLine {
  mode: LineMode
  provider: string
  priced: boolean
}

/** "Installment (TPF)" when every installment line is TPF, "Installment
 * (In-house)" when none is — a line with no provider is in-house, the
 * default, and so is an older sale whose lines never recorded one — and
 * plain "Installment" for a sale with both. */
function installmentLabel(lines: ModeLine[]): string {
  const providers = new Set(lines.filter((l) => l.mode === 'installment').map((l) => l.provider))
  if (!providers.has('tpf')) return 'Installment (In-house)'
  return providers.size === 1 ? 'Installment (TPF)' : MODE_LABEL.installment
}

/** NIG (Dec 2026) — "there should be no Mixed transaction", read the way the
 * backend tags a sale (sale-invoice-type.ts): a freebie or ₱0 line doesn't
 * count, and a priced installment line makes it Installment. Worked out here
 * too, so a sale stored as 'mixed' before that fix reads right as well.
 * Null for an old charge sale with priced cash lines, the one mix left. */
function modeOfLines(lines: ModeLine[]): LineMode | null {
  const priced = lines.filter((l) => l.priced)
  const modes = new Set((priced.length ? priced : lines).map((l) => l.mode))
  if (modes.size === 1) return [...modes][0]
  return modes.has('installment') ? 'installment' : null
}

function modeLines(tx: PosTransaction): ModeLine[] {
  const saleType: PosInvoiceType = tx.invoiceType ?? 'cash'
  return (tx.lines ?? []).map((l) => {
    const mode = l.invoiceType ?? saleType
    return {
      mode: mode === 'mixed' ? 'cash' : mode,
      provider: l.installmentProvider ?? 'inhouse',
      priced: !l.promoTag && Math.abs(Number(l.lineTotal)) > 0,
    }
  })
}

/** Each line's own mode is the source of truth; the sale's invoiceType is
 * the fallback for a sale listed without its lines. */
export function invoiceTypeTag(tx: PosTransaction): InvoiceTypeTag {
  const lines = modeLines(tx)
  const saleType: PosInvoiceType = tx.invoiceType ?? 'cash'
  const mode = lines.length ? modeOfLines(lines) : saleType === 'mixed' ? null : saleType
  if (mode === null) {
    const modes = [...new Set(lines.map((l) => l.mode))]
    return {
      label: modes.length ? modes.map((m) => MODE_LABEL[m]).join(' + ') : 'Mixed',
      className: TAG_CLASS.mixed,
    }
  }
  const label = mode === 'installment' ? installmentLabel(lines) : MODE_LABEL[mode]
  return { label, className: TAG_CLASS[mode] }
}
