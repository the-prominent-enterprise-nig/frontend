import { api } from '@/src/libs/api/client'

// Docket NIG #109 — the Cash Receipts Journal. These types mirror the backend's
// contract (src/pos/cash-receipts-journal); the server decides every line, every
// figure and which fields may be corrected, so nothing here recomputes one.

type Params = Record<string, string | number | boolean | undefined>
const params = (q: object | undefined): Params | undefined => q as unknown as Params | undefined

export type JournalSource = 'pos_sale' | 'cash_invoice' | 'credit_collection' | 'other_receipt'
export type JournalMethod = 'cash' | 'check' | 'card' | 'bank_transfer' | 'qr' | 'other'
export type EditableField =
  | 'receiptNo'
  | 'stub'
  | 'payor'
  | 'amount'
  /** A credit collection's method and date (Accounting, NIG 2026-12-01). */
  | 'method'
  | 'date'

export interface JournalRow {
  key: string
  source: JournalSource
  sourceLabel: string
  /** The receipt, or for a sale's own tender the payment, behind the line. */
  recordId: string
  /** The day the money was taken. An edit never changes it. */
  date: string
  receiptNo: string | null
  /** 'office', or a collector's id. */
  stubOwner: string
  stub: string
  payor: string
  branchId: string | null
  branch: string
  cashier: string
  method: string
  methodKey: JournalMethod
  bucket: 'cash' | 'ewallet_bank' | 'cheque' | 'other'
  amount: number
  /** What Head Office may correct on this line. Empty: it is a sale's own
   * payment, changed through the sale. */
  editableFields: EditableField[]
  transactionId: string | null
}

export interface JournalSummary {
  total: number
  totalCount: number
  cash: number
  cashCount: number
  ewalletBank: number
  ewalletBankCount: number
  cheque: number
  chequeCount: number
}

export interface JournalCollector {
  id: string
  name: string
  stubNumber: string
}

export interface CashReceiptsJournal {
  from: string
  to: string
  /** One page of the lines. */
  rows: JournalRow[]
  /** How many lines the filters leave, across every page. */
  total: number
  page: number
  limit: number
  /** Each day on this page, totalled over every line of that day. */
  dayTotals: Record<string, { amount: number; count: number }>
  /** The cards: over every line, not just this page. */
  summary: JournalSummary
  /** The collectors of the branch in view, for the Stub filter. */
  collectors: JournalCollector[]
  scope: {
    /** A branch-assigned user: their own branch, locked, no Edit. */
    branchLocked: boolean
    branchId: string | null
    branchName: string | null
  }
}

export interface JournalQuery {
  from?: string
  to?: string
  branchId?: string
  /** 'office' or a collector's id. */
  stub?: string
  method?: JournalMethod
  source?: JournalSource
  page?: number
}

/** One line as its Edit and Delete pages open it. */
export type JournalLine = JournalRow & {
  collectors: JournalCollector[]
  /** A credit collection's stored POS method, for the method picker. */
  methodChoice: {
    paymentMethodConfigId: string | null
    paymentMethodOptionId: string | null
  } | null
  /** A credit collection's amount (penalty apart), and why it is locked. */
  money: {
    amount: number
    penalty: number
    rebate: number
    lockedWhy: string | null
  } | null
  /** What Delete would take, or why it cannot. Null off a credit collection. */
  removal: {
    lockedWhy: string | null
    receipts: Array<{ receiptNo: string | null; method: string; amount: number }>
  } | null
}

export interface EditJournalEntryInput {
  editReason: string
  receiptNo?: string
  stub?: string
  payor?: string
  amount?: number
  /** A credit collection only. */
  penaltyAmount?: number
  rebateAmount?: number
  /** A credit collection's new method; its entry is reclassified. */
  paymentMethodConfigId?: string
  paymentMethodOptionId?: string
  /** 'YYYY-MM-DD' — a credit collection's new date; its entry moves with it. */
  date?: string
}

/** The edit's answer: the line as it now reads, and what the edit touched. */
export type EditedJournalRow = JournalRow & { updatedRecords: string[] }

const BASE = '/pos/cash-receipts-journal'

export const CashReceiptsJournalApi = {
  list: (query?: JournalQuery) => api.get<CashReceiptsJournal>(BASE, params(query)),
  get: (source: JournalSource, id: string) => api.get<JournalLine>(`${BASE}/${source}/${id}`),
  remove: (source: JournalSource, id: string, reason: string) =>
    api.post<{ deleted: boolean; updatedRecords: string[] }>(`${BASE}/${source}/${id}/delete`, {
      reason,
    }),
  edit: (source: JournalSource, id: string, body: EditJournalEntryInput) =>
    api.patch<EditedJournalRow>(`${BASE}/${source}/${id}`, body),
}

export const SOURCE_FILTERS: Array<{ value: JournalSource | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pos_sale', label: 'POS sales' },
  { value: 'cash_invoice', label: 'Cash Invoice' },
  { value: 'credit_collection', label: 'Credit collections' },
  { value: 'other_receipt', label: 'Other receipts' },
]

export const METHOD_FILTERS: Array<{ value: JournalMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Cheque' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'qr', label: 'QR / Online (GCash, Maya…)' },
  { value: 'other', label: 'Other' },
]
