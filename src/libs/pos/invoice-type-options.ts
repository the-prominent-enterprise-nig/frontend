/** The Invoice Type filter's choices, shared by the Transactions list (Docket
 * #24) and the Sales Report (Docket #106) so the two read the same. The server
 * reads the same values (backend transactions.service.ts invoiceTypeWhere,
 * pos/reports/sales-invoice-type.ts invoiceTypeLineWhere, whose export labels
 * use these same words). */
export type InvoiceTypeFilterOption = { value: string; label: string; group?: string }

// The installment choices sit under an "Installment" heading with short
// labels, so the filter box stays narrow enough for a one-row filter bar.
export const INVOICE_TYPE_FILTER_OPTIONS: InvoiceTypeFilterOption[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'charge', label: 'Charge' },
  { value: 'installment', label: 'All installment', group: 'Installment' },
  { value: 'installment_inhouse', label: 'In-house', group: 'Installment' },
  { value: 'installment_tpf', label: 'TPF', group: 'Installment' },
]

/** NIG (Dec 2026) — no "Mixed" choice: a freebie no longer makes a sale
 * mixed, and a priced installment line makes it Installment (backend
 * sale-invoice-type.ts). The Sales Report reads the same choices. */
export const SALES_REPORT_INVOICE_TYPE_OPTIONS: InvoiceTypeFilterOption[] =
  INVOICE_TYPE_FILTER_OPTIONS

/** The filter's values — a tab that remembered one since dropped starts on All. */
export function isInvoiceTypeFilterValue(value: string): boolean {
  return INVOICE_TYPE_FILTER_OPTIONS.some((o) => o.value === value)
}
