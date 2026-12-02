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
  { value: 'mixed', label: 'Mixed' },
  { value: 'installment', label: 'All installment', group: 'Installment' },
  { value: 'installment_inhouse', label: 'In-house', group: 'Installment' },
  { value: 'installment_tpf', label: 'TPF', group: 'Installment' },
]

/** The Sales Report is one row per unit, and a unit is never "mixed" — only a
 * whole sale can be — so that choice is left out there. */
export const SALES_REPORT_INVOICE_TYPE_OPTIONS: InvoiceTypeFilterOption[] =
  INVOICE_TYPE_FILTER_OPTIONS.filter((o) => o.value !== 'mixed')
