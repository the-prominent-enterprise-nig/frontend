import { MANILA_TZ } from '@/src/libs/format/manila-date'
import { api } from '@/src/libs/api/client'
import type { TaxOverrideEntry } from '@/src/libs/tax/tax-override'
import {
  commitAcknowledgementReceiptImport,
  previewAcknowledgementReceiptImport,
} from '@/src/libs/data/acknowledgement-import-actions'
import { humanizeAcknowledgementImportError } from '@/src/libs/data/acknowledgement-import-errors'
import type {
  AcknowledgementImportPreview,
  AcknowledgementImportResult,
  AcknowledgementImportRowInput,
} from '@/src/schema/pos/acknowledgement-import'

// ============ Fixed Assets v2 (ACC-21) ============
export type DepreciationMethod = 'STRAIGHT_LINE' | 'DECLINING_BALANCE' | 'UNITS_OF_PRODUCTION'
export type FixedAssetStatus = 'ACTIVE' | 'DISPOSED'
export type FixedAssetHistoryType =
  | 'ACQUIRED'
  | 'DEPRECIATION'
  | 'REVALUATION'
  | 'TRANSFER'
  | 'DISPOSAL'
export interface FixedAssetV2 {
  id: string
  assetCode: string
  name: string
  description?: string | null
  category?: string | null
  acquisitionDate: string
  acquisitionCost: number
  salvageValue: number
  usefulLifeMonths: number
  depreciationMethod: DepreciationMethod
  decliningBalanceRate?: number | null
  totalProductionUnits?: number | null
  unitsProducedToDate: number
  accumulatedDepreciation: number
  bookValue: number
  status: FixedAssetStatus
  disposalDate?: string | null
  disposalProceeds?: number | null
  disposalGainLoss?: number | null
  assetAccountId?: string | null
  accumulatedDepAccountId?: string | null
  depreciationExpenseAccountId?: string | null
  costCenter?: string | null
  lastDepreciationDate?: string | null
  history?: FixedAssetHistoryRecord[]
}
export interface FixedAssetHistoryRecord {
  id: string
  fixedAssetId: string
  type: FixedAssetHistoryType
  occurredAt: string
  amount?: number | null
  description?: string | null
  journalEntryId?: string | null
  performedBy?: string | null
  metadata?: unknown
}
export interface DepreciationRunResult {
  processed: number
  totalDepreciation: number
  journalEntryId: string | null
  results: { assetId: string; assetCode?: string; amount: number; skipped?: boolean }[]
}
export const FixedAssetsV2 = {
  list: () => api.get<FixedAssetV2[]>('/fixed-assets'),
  get: (id: string) => api.get<FixedAssetV2>(`/fixed-assets/${id}`),
  history: (id: string) => api.get<FixedAssetHistoryRecord[]>(`/fixed-assets/${id}/history`),
  create: (body: Partial<FixedAssetV2>) => api.post<FixedAssetV2>('/fixed-assets', body),
  update: (id: string, body: Partial<FixedAssetV2>) =>
    api.patch<FixedAssetV2>(`/fixed-assets/${id}`, body),
  runDepreciation: (body: {
    mode?: 'MONTHLY' | 'ANNUAL'
    unitsByAssetId?: Record<string, number>
    asOfDate?: string
  }) => api.post<DepreciationRunResult>('/fixed-assets/run-depreciation', body),
  dispose: (id: string, body: { proceeds: number; disposalDate?: string }) =>
    api.post<{ asset: FixedAssetV2; journalEntryId: string; gainLoss: number }>(
      `/fixed-assets/${id}/dispose`,
      body
    ),
  remove: (id: string) => api.delete(`/fixed-assets/${id}`),
}

// ============ Budgets (ACC-23) ============
export type BudgetGrain = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'
export interface Budget {
  id: string
  accountId: string
  account?: { id: string; number?: string; name: string; type?: string }
  departmentId?: string | null
  branchId?: string | null
  project?: string | null
  grain: BudgetGrain
  fiscalYear: number
  periodIndex?: number | null
  budgetedAmount: number
  warnThresholdPercent?: number | null
  alertThresholdPercent?: number | null
  ownerEmail?: string | null
  notes?: string | null
}
export interface VarianceRow {
  budgetId: string
  account: { id: string; number?: string; name: string; type?: string } | null
  departmentId?: string | null
  branchId?: string | null
  project?: string | null
  grain: BudgetGrain
  fiscalYear: number
  periodIndex?: number | null
  budgetedAmount: number
  actual: number
  variance: number
  variancePct: number | null
  usedPct: number | null
  forecastFullYear: number | null
  warnTriggered: boolean
  alertTriggered: boolean
  transactionCount: number
}
export const Budgets = {
  list: (params?: {
    fiscalYear?: number
    departmentId?: string
    branchId?: string
    accountId?: string
  }) => api.get<Budget[]>('/budgets', params as any),
  variance: (
    fiscalYear: number,
    params?: { grain?: BudgetGrain; departmentId?: string; branchId?: string }
  ) => api.get<VarianceRow[]>('/budgets/variance-report', { fiscalYear, ...(params as any) }),
  create: (body: Partial<Budget>) => api.post<Budget>('/budgets', body),
  update: (id: string, body: Partial<Budget>) => api.patch<Budget>(`/budgets/${id}`, body),
  remove: (id: string) => api.delete(`/budgets/${id}`),
}

// ============ Cash Forecast (ACC-24) ============
export interface CashFlowEntry {
  source: string
  amount: number
  description?: string
}
export interface ForecastWeek {
  weekStart: string
  weekEnd: string
  label: string
  opening: number
  inflows: CashFlowEntry[]
  outflows: CashFlowEntry[]
  totalIn: number
  totalOut: number
  closing: number
}
export interface CashForecastResult {
  generatedAt: string
  horizonWeeks: number
  assumptions: { openingBalance: number; arDelayDays: number; apAccelerateDays: number }
  weeks: ForecastWeek[]
}
export const CashForecast = {
  get: (params?: {
    weeks?: number
    openingBalance?: number
    arDelayDays?: number
    apAccelerateDays?: number
    startDate?: string
  }) => api.get<CashForecastResult>('/cash-forecast', params as any),
}

// ============ Reports ============
export const Reports = {
  trialBalance: (asOf?: string) =>
    api.get<any>('/reports/trial-balance', asOf ? { asOf } : undefined),
  // SCEN-14 Closing Gap 2: optional branchId scopes the P&L to one branch's
  // posted journal entries instead of aggregating company-wide.
  // SCEN-14 Closing Gap 3: view:'internal' excludes adjusting/eliminating
  // entries (raw management figures); view:'net' (default) includes them.
  pnl: (startDate: string, endDate: string, branchId?: string, view?: 'internal' | 'net') =>
    api.get<any>('/reports/profit-and-loss', {
      startDate,
      endDate,
      ...(branchId && { branchId }),
      ...(view && { view }),
    }),
  balanceSheet: (asOf?: string) =>
    api.get<any>('/reports/balance-sheet', asOf ? { asOf } : undefined),
  generalLedger: (params: {
    accountId?: string
    startDate?: string
    endDate?: string
    // Scenario 62 — same scoping as the P&L a drill-down came from.
    branchId?: string
    view?: string
    // One bank's own lines on the shared Cash and Cash Equivalents account.
    bankAccountId?: string
  }) => api.get<any>('/reports/general-ledger', params as any),
  cashFlow: (startDate: string, endDate: string) =>
    api.get<any>('/reports/cash-flow', { startDate, endDate }),
  aging: (type: 'ar' | 'ap', asOf?: string) =>
    api.get<any>(`/reports/aging/${type}`, asOf ? { asOf } : undefined),
  // Bucket totals only (five numbers) for charts — aging() above is one row per open document
  // (2.9 MB of AR rows on the dev data).
  agingBuckets: (type: 'ar' | 'ap', asOf?: string) =>
    api.get<AgingBuckets>(`/reports/aging/${type}`, { view: 'summary', ...(asOf ? { asOf } : {}) }),
  // Scenario 36 Gap 2 — receipts already posted to the GL but not yet
  // matched to a supplier bill/invoice.
  grni: () => api.get<any>('/reports/grni'),
  // Scenario 36 Gap 11 — every receiving report, matched or not (unlike
  // GRNI above) — Accounting had no way to browse these at all before this.
  receivingReports: () => api.get<any>('/reports/receiving-reports'),
  receivingReportDocument: (id: string) =>
    api.get<any>(`/reports/receiving-reports/${id}/document`),
  customerStatement: (id: string) => api.get<any>(`/reports/customer-statement/${id}`),
  supplierStatement: (id: string) => api.get<any>(`/reports/supplier-statement/${id}`),
  biSummary: () => api.get<any>('/reports/bi-summary'),
  // SCEN-14 Closing Gap 4: groups AR invoices / AP bills / expenses / fixed
  // assets by their (previously write-only) costCenter tag.
  costCenter: (startDate?: string, endDate?: string) =>
    api.get<any>('/reports/cost-center', {
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
    }),
  // Scenario 47 — expenses grouped branch x expense category. Unlike
  // costCenter above (free-text tag), this joins the real Branch table.
  expensesByBranch: (params: {
    startDate?: string
    endDate?: string
    branchId?: string
    includeDrafts?: boolean
  }) =>
    api.get<ExpensesByBranchResponse>('/reports/expenses-by-branch', {
      ...(params.startDate && { startDate: params.startDate }),
      ...(params.endDate && { endDate: params.endDate }),
      ...(params.branchId && { branchId: params.branchId }),
      ...(params.includeDrafts && { includeDrafts: 'true' }),
    }),
}

/** Scenario 47 — shape returned by /reports/expenses-by-branch. */
export interface ExpensesByBranchResponse {
  summary: {
    branchName: string
    categoryAccount: string
    entryCount: number
    amount: number
    taxAmount: number
    total: number
  }[]
  rows: {
    date: string
    expenseNumber: string
    branchId: string | null
    branchName: string
    categoryAccount: string
    categoryNumber: string
    payee: string
    description: string
    costCenter: string
    amount: number
    taxAmount: number
    total: number
    status: string
  }[]
  meta: {
    startDate: string | null
    endDate: string | null
    rowCount: number
    unassignedTotal: number
    totals: { amount: number; taxAmount: number; total: number }
  }
}

// ============ GL Reconciliation (Scenario 29 ACC-07) ============
export interface ArSubledgerReconciliation {
  asOfDate: string
  total: { subledger: number; gl: number; diff: number; matches: boolean }
  glBranchTaggingCoverage: number | null
  byBranch: {
    branchId: string | null
    branchName: string | null
    subledger: number
    gl: number
    diff: number
  }[]
}
export interface UnearnedInterestReconciliation {
  asOfDate: string
  subledgerRemaining: number
  glBalance: number
  diff: number
  matches: boolean
  scheduleWithMarkupCount: number
}
export interface EwalletClearingTrend {
  asOfDate: string
  periodDays: number
  periodStartDate: string
  currentBalance: number
  balanceAtPeriodStart: number
  delta: number
  trend: 'improving' | 'worsening' | 'flat'
  note: string
}
export const GlReconciliation = {
  arSubledger: (asOf?: string) =>
    api.get<ArSubledgerReconciliation>(
      '/reports/reconciliation/ar-subledger',
      asOf ? { asOf } : undefined
    ),
  unearnedInterest: (asOf?: string) =>
    api.get<UnearnedInterestReconciliation>(
      '/reports/reconciliation/unearned-interest',
      asOf ? { asOf } : undefined
    ),
  ewalletClearing: (days?: number) =>
    api.get<EwalletClearingTrend>(
      '/reports/reconciliation/ewallet-clearing',
      days ? { days } : undefined
    ),
}

// ============ AR Invoices ============

// Mirrors the backend's PaymentMethod enum (also used by JournalEntry).
export type PaymentMethod = 'CASH' | 'CARD' | 'CHECK' | 'BANK_TRANSFER' | 'QR'

export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD', label: 'Card' },
  { value: 'CHECK', label: 'Check' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'QR', label: 'QR' },
]

export type WithholdingCertificateStatus = 'pending' | 'received'
// Scenario 38 Gap 5 — "none" until a certificate is received; "flagged" when
// its stated amount doesn't match withholdingAmount (needs Accounting/CPA
// review); "resolved" once a reviewer has logged a decision. Never gates or
// adjusts the GL — see MarkCertificateReceivedDto's backend doc comment.
export type WithholdingVarianceStatus = 'none' | 'flagged' | 'resolved'

export interface ARPayment {
  id: string
  arInvoiceId: string
  amount: number
  withholdingAmount: number
  withholdingCertificateNo?: string | null
  withholdingCertificateStatus?: WithholdingCertificateStatus | null
  withholdingAtc?: string | null
  withholdingTaxableBase?: number | null
  withholdingTaxPeriod?: string | null
  withholdingCertificateDate?: string | null
  withholdingCertificateAmount?: number | null
  withholdingVarianceStatus?: WithholdingVarianceStatus | null
  withholdingVarianceNote?: string | null
  withholdingReviewerId?: string | null
  rebateAmount: number
  penaltyAmount: number
  paymentDate: string
  method?: PaymentMethod | null
  reference?: string | null
  /** The bank's own transaction reference — only meaningful when method is
   *  BANK_TRANSFER, distinct from `reference` (the CR number). */
  bankReferenceNumber?: string | null
  notes?: string | null
  isOverpayment: boolean
  overpaidAmount: number
  wasClosedAccount: boolean
  cancelledAt?: string | null
  cancelledById?: string | null
  cancelReason?: string | null
  branchId?: string | null
  collectorId?: string | null
  createdAt: string
  /** The wider payment this one is a slice of, present only when that
   * payment settled dues other than this invoice (findOne populates it).
   * `amount` is the live total across the receipt's still-active
   * applications, not the raw tendered column. */
  /** This collection's CR number, always present when it has one — unlike
   *  `receipt` below, which only appears when the payment ALSO settled other
   *  invoices. */
  receiptNumber?: string | null
  /** True for the down payment: the collection that settles no due, on an
   *  invoice that has them. It credits the contract as a whole rather than
   *  any one month. */
  isDownPayment?: boolean
  receipt?: {
    id: string
    number: string | null
    reference: string | null
    bankReferenceNumber?: string | null
    amount: number
    settledOthers: {
      arInvoiceId: string
      invoiceNumber: string
      lineNumber: number | null
      termMonths: number | null
      amount: number
      cancelledAt: string | null
    }[]
  } | null
}

// Scenario 38 Gap 5 — row shape for the Pending 2307 / CWT Variance lists,
// each ARPayment plus just enough of its parent invoice to identify it.
export interface WithholdingPaymentListItem extends ARPayment {
  arInvoice: { invoiceNumber: string; customer: { name: string } }
}

export interface MarkCertificateReceivedInput {
  certificateNo?: string
  certificateDate?: string
  certificateAmount: number
  atc?: string
  taxableBase?: number
  taxPeriod?: string
}

export interface ResolveWithholdingVarianceInput {
  notes?: string
}

/**
 * One payment of a collection taken with several methods. The CR number is not
 * here: the collection has one (`reference`), shared by every tender's receipt.
 */
export interface ArTenderInput {
  method: PaymentMethod
  amount: number
  paymentMethodConfigId?: string
  paymentMethodOptionId?: string
  /** The bank's own transaction reference — a BANK_TRANSFER tender only. */
  bankReferenceNumber?: string
  bankAccountId?: string
}

export interface RecordArPaymentInput {
  amount: number
  /** Docket NIG #123 — a VIP coupon taken off one monthly due. */
  vipCouponSerial?: string
  paymentDate: string
  /** Collections override: judge rebate/penalty as of this earlier day; the receipt keeps paymentDate. */
  assessedAsOf?: string
  method?: PaymentMethod
  /** Same per-branch configured payment method POS checkout uses (POS Collections). */
  paymentMethodConfigId?: string
  /** Named sub-choice under paymentMethodConfigId, e.g. which bank/gateway. */
  paymentMethodOptionId?: string
  reference?: string
  /** The bank's own transaction reference — only meaningful when method is
   *  BANK_TRANSFER, distinct from `reference` (the CR number). */
  bankReferenceNumber?: string
  notes?: string
  withholdingAmount?: number
  withholdingCertificateNo?: string
  withholdingCertificateStatus?: WithholdingCertificateStatus
  rebateAmount?: number
  penaltyAmount?: number
  bankAccountId?: string
  branchId?: string
  collectorId?: string
  /**
   * Scenario 53 Part 5b — the open POS session, when this collection is taken
   * over the counter. Cash then counts toward that session's expected drawer
   * total and posts to Undeposited Funds instead of Cash in Bank. Omitted for
   * field collections and Accounting-side entries.
   */
  posSessionId?: string
  /** The collection taken with SEVERAL methods (two or more); their amounts
   * add up to the collection's amount. Omit for a single method. */
  tenders?: ArTenderInput[]
}

export interface ARInvoiceSerialGoodsReceipt {
  code: string
  receivedAt?: string
  supplier: { name: string } | null
  purchaseOrderNumber?: string | null
}

export interface ARInvoiceInstallmentItem {
  id: string
  itemId: string
  quantity: number | string
  unitPrice: number | string
  item: { id: string; name: string; brand: { name: string } | null } | null
  lineTotal: number
  serialNumber: {
    id: string
    serialNumber: string
    goodsReceiptLine?: { goodsReceipt: ARInvoiceSerialGoodsReceipt } | null
  } | null
  secondarySerialNumber: { id: string; serialNumber: string } | null
}

/** One month of an installment plan. The plan's dues all hang off a single
 *  ARInvoice, so these carry their own settlement state rather than each
 *  having an invoice status of its own. */
export interface ARInvoiceDue {
  lineNumber: number
  dueDate: string
  amount: number | string
  paidAmount: number | string
  settledAt: string | null
}

export interface ARInvoiceInstallmentDetail {
  /** The InstallmentSchedule behind this receivable — what the Collections
   * deep link keys on to land on the plan's next open due. */
  scheduleId?: string
  termMonths: number | null
  rebate: number | string | null
  items: ARInvoiceInstallmentItem[]
  /** Always null now: one installment sale is ONE receivable covering every
   * due, so no single due identifies the invoice. Kept so older callers
   * reading it degrade to blank rather than breaking. */
  lineNumber: number | null
  /** The plan's monthly dues, in order. */
  dues?: ARInvoiceDue[]
}

/** A credit or debit memo as it appears on an invoice — enough to explain a
 *  movement in amountPaid without leaving the page. */
export interface ARInvoiceMemo {
  id: string
  memoNumber: string
  memoDate: string
  type: string
  amount: number
  reason?: string | null
  status: string
  journalEntryId?: string | null
  /** Set only on a memo auto-raised from an approved POS return. */
  sourceReturnRequestId?: string | null
}

export interface ARInvoice {
  id: string
  invoiceNumber: string
  customerId: string
  // Address/TIN are only ever populated by get()/getDocument() (findOne
  // returns the whole Customer row) — the list endpoint's lighter select
  // stops at id/name, so the letterhead block on the detail sheet treats
  // them as optional.
  customer?: {
    id: string
    name: string
    address?: string | null
    taxId?: string | null
    /** The customer's own VAT-exempt profile: where a new invoice's class starts. */
    isTaxExempt?: boolean | null
  }
  invoiceDate: string
  dueDate: string
  description?: string
  subtotal: number
  taxAmount: number
  totalAmount: number
  amountPaid: number
  status: string
  costCenter?: string
  /** Scenario 69 Part F — the invoice's output VAT class (VAT-OUT-12,
   * VAT-OUT-GOV-12, VAT-OUT-0ZR or VAT-OUT-EXEMPT), the certificate a
   * zero-rated or exempt one rests on, and who approved it. Null on an invoice
   * that was never classified (older ones, and ones with no VAT left blank). */
  outputVatCode?: string | null
  taxExemptionRef?: string | null
  outputVatApprovedBy?: string | null
  outputVatApprovedByName?: string | null
  /** Scenario 69 Part I — the class when it was changed from the one the invoice
   * started on, with why, who and when. Null when it was not. */
  taxOverride?: TaxOverrideEntry[] | null
  /** Contractual retention: the share the customer holds back until acceptance,
   * completion or the end of the warranty. totalAmount still bills the whole;
   * the retained part sits in Retention Receivable until it is released,
   * offset or written off. */
  retentionPercent?: number | null
  retentionAmount?: number
  /** Released + offset + written off. */
  retentionSettledAmount?: number
  retentionReleaseDate?: string | null
  retentionMilestone?: string | null
  payments?: ARPayment[]
  /** Scenario 25 — present only when this invoice is one due-date line of a
   * POS installment schedule; null for charge-mode invoices. */
  installmentDetail?: ARInvoiceInstallmentDetail | null
  posTransaction?: {
    id: string
    transactionNumber: string
    createdAt?: string
    /** The number off the physical SI booklet, captured at checkout. */
    salesInvoiceNumber?: string | null
  } | null
  /** Financing term (in months) of the installment schedule this due line
   * belongs to — the AR register's "Terms" column. Null for charge-mode
   * invoices, which have no schedule and so no term. */
  termMonths?: number | null
  /** Which due of the plan this invoice is — 3 of 12. Null on a charge
   * invoice, which has no schedule. */
  lineNumber?: number | null
  /** Populated by get()/findOne only — the list endpoint's select stops short. */
  creditMemos?: ARInvoiceMemo[]
  debitMemos?: ARInvoiceMemo[]
}

export interface RecordPaymentResult extends ARInvoice {
  payment: ARPayment
  overpayment: { paymentId: string; overpaidAmount: number; wasClosedAccount: boolean } | null
}

// POS Collections bulk/early-payment ("Pay Selected") — settles several of a
// customer's own upcoming installment dues in one shot, with one shared
// (required) reference number across the whole batch.
export interface BulkPayInstallmentLineInput {
  invoiceId: string
  amount: number
  rebateAmount?: number
  penaltyAmount?: number
}

export interface BulkRecordArPaymentInput {
  lines: BulkPayInstallmentLineInput[]
  /** Docket NIG #123 — comes off the due in lines[0]. */
  vipCouponSerial?: string
  paymentDate: string
  /** Collections override: judge rebate/penalty as of this earlier day; the receipt keeps paymentDate. */
  assessedAsOf?: string
  method?: PaymentMethod
  paymentMethodConfigId?: string
  paymentMethodOptionId?: string
  /** Required only once collectorId is given — that's the only time an OR
   * is actually cut; optional for a walk-in payment with no collector. */
  reference?: string
  /** The bank's own transaction reference — only meaningful when method is
   *  BANK_TRANSFER, distinct from `reference` (the CR number). */
  bankReferenceNumber?: string
  notes?: string
  branchId?: string
  collectorId?: string
  /**
   * Scenario 53 Part 5b — the open POS session, when this collection is taken
   * over the counter. Cash then counts toward that session's expected drawer
   * total and posts to Undeposited Funds instead of Cash in Bank. Omitted for
   * field collections and Accounting-side entries.
   */
  posSessionId?: string
  /** The collection taken with SEVERAL methods (two or more); their amounts
   * add up to the collection's amount. Omit for a single method. */
  tenders?: ArTenderInput[]
}

export interface BulkRecordPaymentResult {
  payments: RecordPaymentResult[]
  totalCollected: number
  invoiceCount: number
}

/** An invoice as the dashboard lists show it: the summary list's columns, nothing heavier. */
export type ARInvoiceDashboardRow = Pick<
  ARInvoice,
  | 'id'
  | 'invoiceNumber'
  | 'customerId'
  | 'invoiceDate'
  | 'dueDate'
  | 'totalAmount'
  | 'amountPaid'
  | 'status'
> & { customer: { id: string; name: string } | null }

/**
 * The dashboards' invoice figures, worked out on the server over every invoice (the same filter and
 * order as the list) so the browser stops downloading the whole list to add it up. Every "overdue"
 * figure is the same one: a live invoice (sent, partial or overdue — not paid, draft or cancelled)
 * with a balance owing that is past its due date.
 */
export interface ARInvoiceDashboardStats {
  /** Invoices the list would return, any status. */
  invoiceCount: number
  /** Σ max(0, total − paid). */
  outstanding: number
  /** Not PAID/VOID: count and Σ(total − paid) (accounting dashboard). */
  open: { count: number; outstanding: number }
  /**
   * Overdue invoices: how many, what they owe, the earliest due date (ISO, null when none) and the
   * first few in list order.
   */
  overdue: {
    count: number
    outstanding: number
    oldestDueDate: string | null
    top: ARInvoiceDashboardRow[]
  }
  /** Positive balance, earliest due first (Outstanding Invoices widget). */
  outstandingTop: ARInvoiceDashboardRow[]
  /** The list's first rows (accounting dashboard's recent invoices). */
  recent: ARInvoiceDashboardRow[]
  /** Distinct customers across the invoices; only present when a branch was asked for. */
  customerIds?: string[]
}

/** Totals per aging bucket, for charting without downloading a row per document. */
export interface AgingBuckets {
  buckets: { bucket: string; outstanding: number; count: number }[]
}

/** One row of the AR Invoices landing: everything a customer owes, rolled up on the server. */
export interface ARInvoiceCustomerRollup {
  customerId: string
  customerName: string
  invoiceCount: number
  total: number
  paid: number
  outstanding: number
  /** Invoices whose displayed status is OVERDUE. */
  overdueCount: number
}

export interface ARInvoiceCustomerResult {
  id: string
  name: string
  phone: string | null
  customerCode: string
  /** Registered as exempt from VAT, with the certificate on file — a new
   * invoice for this customer starts VAT-exempt (Scenario 69 Part F). */
  isTaxExempt?: boolean
  taxExemptionRef?: string | null
}

export interface ARReceiptListItem {
  id: string
  /** Every (arInvoiceId, paymentId) this receipt actually applied to — a
   * single payment action (overflow onto the next due, or "Pay Selected"
   * bulk pay) can touch several invoices at once and they're grouped back
   * into one receipt row here, so this can have more than one entry. Edit/
   * Cancel loop over these against the existing single-row endpoints;
   * empty for a down-payment row (nothing to edit/cancel/view). */
  applications: { arInvoiceId: string; paymentId: string }[]
  arInvoiceId: string
  customerId: string
  customerName: string
  paymentDate: string
  /** System-generated CR number (CR-YYYYMMDD-NNNN). Null for a down-payment
   * row (no CollectionReceipt) or a receipt created before this field
   * existed. Distinct from `reference`, which stays free-text/cashier-entered. */
  number: string | null
  reference: string | null
  notes: string | null
  receivedIn: string
  description: string | null
  accountLine: string
  invoiceNumber: string
  dueDate: string
  branchName: string | null
  amount: number
  withholdingAmount: number
  cancelledAt: string | null
  cancelReason: string | null
  /** 'down_payment' rows are read from PosPayment directly (an in-house
   * installment down payment, which never becomes a real ARPayment — it's
   * already netted out of the financed principal before the schedule's
   * due-date invoices are generated, so it has no ARInvoice to belong to).
   * They're display-only: no edit/cancel/void, no receipt document to
   * print. Absent (undefined) on every real ARPayment-backed row. */
  source?: 'ar_payment' | 'down_payment'
}

// Print/document envelope for one invoice (GET /ar-invoices/:id/document)
// — the invoice plus the letterhead's enterprise block. Mirrors
// APBillDocument: AR Invoice and AP Bill are structural opposites and both
// render the same on-screen sheet their print builder produces.
export interface ARInvoiceDocument {
  documentType: string
  documentNumber: string | null
  generatedAt: string
  enterprise?: {
    companyLegalName?: string | null
    companyTradingName?: string | null
    registrationNumber?: string | null
    taxId?: string | null
    contactPerson?: string | null
    address?: string | null
  } | null
  document: ARInvoice
}
// ── Customer retention (rows 11K-11O) ──────────────────────────────────────

export type RetentionActionType = 'RELEASE' | 'OFFSET' | 'WRITE_OFF' | 'PROVISION'
export type RetentionOffsetReason = 'SALES_RETURN' | 'WARRANTY' | 'PENALTY' | 'OTHER'

export interface RetentionActionRow {
  id: string
  type: RetentionActionType
  amount: number
  actionDate: string
  reference: string | null
  reasonCode: string | null
  offsetAccount: string | null
  method: string | null
  approvedBy: string | null
  notes: string | null
  journalEntryId: string | null
}

export interface RetentionHistory {
  invoiceNumber: string
  retentionPercent: number | null
  retentionAmount: number
  /** Still held by the customer. */
  held: number
  actions: RetentionActionRow[]
}

export interface RetentionScheduleItem {
  arInvoiceId: string
  invoiceNumber: string
  invoiceDate: string
  customerId: string
  customerName: string
  invoiceTotal: number
  retentionPercent: number | null
  retained: number
  released: number
  offset: number
  writtenOff: number
  /** Set aside as doubtful but still held. */
  provided: number
  held: number
  releaseDate: string | null
  milestone: string | null
  daysPastDue: number
}

export interface RetentionSchedule {
  items: RetentionScheduleItem[]
  totals: { held: number; pastDue: number }
  /** What the Retention Receivable account holds; difference is that less the schedule. */
  glBalance: number | null
  difference: number | null
}

export const ARInvoices = {
  retentionSchedule: () => api.get<RetentionSchedule>('/ar-invoices/retention/schedule'),
  retentionHistory: (id: string) => api.get<RetentionHistory>(`/ar-invoices/${id}/retention`),
  releaseRetention: (
    id: string,
    body: {
      amount: number
      releaseDate: string
      method: 'CASH' | 'CARD' | 'CHECK' | 'BANK_TRANSFER' | 'QR'
      bankAccountId?: string
      reference: string
      notes?: string
    }
  ) => api.post<RetentionActionRow>(`/ar-invoices/${id}/retention/release`, body),
  offsetRetention: (
    id: string,
    body: {
      amount: number
      offsetDate: string
      offsetAccountId: string
      reasonCode: RetentionOffsetReason
      reference: string
      approvedBy: string
      notes?: string
    }
  ) => api.post<RetentionActionRow>(`/ar-invoices/${id}/retention/offset`, body),
  doubtfulRetention: (
    id: string,
    body: {
      mode: 'WRITE_OFF' | 'PROVISION'
      amount: number
      actionDate: string
      reference: string
      approvedBy: string
      notes?: string
    }
  ) => api.post<RetentionActionRow>(`/ar-invoices/${id}/retention/doubtful`, body),
  // Without `limit` this is every invoice, in full (~2 KB each — 25 MB at 12.7k). Dashboard
  // widgets only count and sum, so they pass view: 'summary' (a handful of columns); callers that
  // want a page pass limit/offset and read `total` for the full count.
  list: (params?: {
    search?: string
    status?: string
    customerId?: string
    branchId?: string
    /** Only the monthly-installment (MI) invoices — an installment sale's receivable,
     * not an invoice raised by hand. */
    installment?: boolean
    limit?: number
    offset?: number
    view?: 'summary'
  }) => api.get<{ items: ARInvoice[]; total: number }>('/ar-invoices', params as any),
  // One row per customer (count / total / paid / outstanding / overdue), customers owing the most
  // first — the landing page's table, grouped on the server so it receives a page of customers
  // instead of every invoice. `total` is the number of customers.
  byCustomer: (params?: { search?: string; limit?: number; offset?: number }) =>
    api.get<{ items: ARInvoiceCustomerRollup[]; total: number }>(
      '/ar-invoices/by-customer',
      params as any
    ),
  // The home and accounting dashboards' tiles (outstanding, overdue, the few rows their widgets
  // list), summed on the server — a few KB instead of the whole invoice list. Pass branchId to
  // scope to one branch (the response then also carries that branch's customerIds).
  dashboardStats: (params?: { branchId?: string }) =>
    api.get<ARInvoiceDashboardStats>('/ar-invoices/dashboard-stats', params as any),
  // Scenario 44 — flat cross-customer Receipts register (one row per
  // ARPayment) backing the AR Invoices landing page, distinct from list()
  // above which returns ARInvoice rows for the customer-grouped rollup.
  listReceipts: (params?: { search?: string; customerId?: string; branchId?: string }) =>
    api.get<{ items: ARReceiptListItem[]; total: number }>('/ar-invoices/receipts', params as any),
  // Scoped to accounting:ar-invoices:read (not the CRM customer list, which
  // needs crm:customers:read — a permission Accountant doesn't hold) so
  // this screen's own customer picker works without any CRM grant.
  searchCustomers: (q: string) =>
    api.get<ARInvoiceCustomerResult[]>('/ar-invoices/customers/search', { q }),
  // Resolves one specific customer's name directly — used for the
  // "Filtered to X" banner when arriving via a customerId link (e.g. from
  // Customer360) and that customer has zero invoices, so there's nothing
  // in the loaded list to derive their name from otherwise.
  getCustomerById: (id: string) =>
    api.get<ARInvoiceCustomerResult[]>('/ar-invoices/customers/search', { id }),
  get: (id: string) => api.get<ARInvoice>(`/ar-invoices/${id}`),
  // Scenario 25 — print-ready envelope for the per-invoice detail page's
  // Print/Download action, same PrintDocumentEnvelope shape Purchase Orders
  // already use with printInventoryDocument(). Also backs the detail page
  // itself, which renders the same document layout on screen as
  // buildARInvoiceHtml() prints — one fetch for both.
  getDocument: (id: string) => api.get<ARInvoiceDocument>(`/ar-invoices/${id}/document`),
  // Scenario 44 Part 2 — print-ready envelope for one Collection Receipt.
  getReceiptDocument: (invoiceId: string, paymentId: string) =>
    api.get<unknown>(`/ar-invoices/${invoiceId}/payments/${paymentId}/document`),
  create: (body: any) => api.post<ARInvoice>('/ar-invoices', body),
  update: (id: string, body: any) => api.patch<ARInvoice>(`/ar-invoices/${id}`, body),
  send: (id: string) => api.post<ARInvoice>(`/ar-invoices/${id}/send`, {}),
  recordPayment: (id: string, body: RecordArPaymentInput) =>
    api.post<RecordPaymentResult>(`/ar-invoices/${id}/payments`, body),
  recordBulkPayment: (body: BulkRecordArPaymentInput) =>
    api.post<BulkRecordPaymentResult>('/ar-invoices/bulk-payments', body),
  cancelPayment: (invoiceId: string, paymentId: string, reason?: string) =>
    api.post<ARInvoice>(`/ar-invoices/${invoiceId}/payments/${paymentId}/cancel`, { reason }),
  // Scenario 44 Part 3 — reference/notes only; anything else requires
  // cancelPayment + a fresh receipt instead.
  updatePayment: (
    invoiceId: string,
    paymentId: string,
    body: { reference?: string; notes?: string }
  ) => api.patch<ARPayment>(`/ar-invoices/${invoiceId}/payments/${paymentId}`, body),
  remove: (id: string) => api.delete(`/ar-invoices/${id}`),
  void: (id: string) => api.post<ARInvoice>(`/ar-invoices/${id}/void`, {}),
  // Scenario 26 Part 6 — manually-triggered sweep (no @Cron anywhere in the
  // backend), so a real "Check overdue" button is the only way to fire it
  // outside an external scheduler.
  sweepOverdueNotifications: () =>
    api.post<{ notified: number }>('/ar-invoices/sweep-overdue-notifications', {}),
  // Scenario 38 Gap 5 — CWT/2307 reconciliation.
  listPendingCertificates: () =>
    api.get<WithholdingPaymentListItem[]>('/ar-invoices/withholding/pending-certificates'),
  listFlaggedVariances: () =>
    api.get<WithholdingPaymentListItem[]>('/ar-invoices/withholding/variances'),
  markCertificateReceived: (
    invoiceId: string,
    paymentId: string,
    body: MarkCertificateReceivedInput
  ) => api.post<ARPayment>(`/ar-invoices/${invoiceId}/payments/${paymentId}/certificate`, body),
  resolveWithholdingVariance: (
    invoiceId: string,
    paymentId: string,
    body: ResolveWithholdingVarianceInput
  ) =>
    api.post<ARPayment>(
      `/ar-invoices/${invoiceId}/payments/${paymentId}/certificate/resolve-variance`,
      body
    ),
}

// ============ Acknowledgement Receipts (Scenario 57) ============
// The non-customer sibling of Collection Receipt — money received with no
// Customer/ARInvoice behind it (e.g. a walk-in miscellaneous payment or a
// refund). payerName is free text by developer decision: no search/link to
// an existing Customer/Supplier/Employee record.
export interface AcknowledgementReceipt {
  id: string
  /** System-generated ACK-YYYYMMDD-NNNN, set once at creation. */
  number: string | null
  payerName: string
  /** Scenario 83 — set when this receipt acknowledges another branch's cash
   * turnover; `reference` is the turnover slip number. */
  turnoverLine?: {
    id: string
    reference: string | null
    turnoverAcknowledgedAt?: string | null
    acknowledgedByName?: string | null
  } | null
  /** With `banked: 'true'` — the posted deposits that banked it, and how
   * much of it each took. */
  depositAllocations?: {
    cashAmount: string | number
    /** A receipt received in a clearing account (GCash) is banked by a
     * clearing slip, so its share is here instead. */
    clearingAmount?: string | number
    posDeposit: {
      id: string
      depositDate: string
      lines: {
        reference: string | null
        bankAccount: { name: string; accountNumber: string | null } | null
      }[]
    }
  }[]
  /** Real GL account this receipt credits — a Chart of Accounts pick,
   * matching the client's own reference tool. Null means it fell back to
   * the MISC_COLLECTIONS mapping. */
  accountId: string | null
  /** Posted as a credit to Accounts Receivable — so it is on the customer's
   * ledger and in AR Aging. */
  creditsAr?: boolean
  receivedInAccountId?: string | null
  /** The money landed in a bank itself, so there is no deposit to make. */
  directToBank?: boolean
  /** The aging account this receipt pays down, if any. */
  installmentAccountId?: string | null
  /** The account it credits now, and the deposit it recorded — get(id) only. */
  creditAccountId?: string
  customerDeposit?: { id: string } | null
  account?: { id: string; name: string; number: string | null } | null
  reason: string | null
  amount: number
  /** What cleared deposits have banked of it — above 0 for one a short
   * deposit left partly to bank. */
  depositedAmount?: number | string
  paymentDate: string
  /** Which of the two this record is — drives which title/download shows on
   * the detail page. Null on records saved before this field existed. */
  receiptType: 'COLLECTION' | 'ACKNOWLEDGEMENT' | null
  method: PaymentMethod | null
  /** SAME_DATE | LATER_DATE | PAST_DATE — whether the payment clears the
   * bank on paymentDate itself, on a later date, or already cleared on an
   * earlier date (receipts imported after the fact). Informational only. */
  clearedType: string | null
  clearedDate: string | null
  /** Which of the tenant's own bank/cash accounts this landed in — matches
   * "Received in" on the client's reference tool. Informational only. */
  bankAccountId: string | null
  reference: string | null
  notes: string | null
  branchId: string | null
  branch?: { id: string; name: string; code: string } | null
  collectorId: string | null
  collector?: { id: string; name: string; stubNumber: string } | null
  journalEntryId: string | null
  /** Settlement receipts — the customer and sales invoice this money is
   * for. The invoice number is a reference only: it does not change the
   * invoice's balance. All null on a plain receipt. */
  customerId?: string | null
  customer?: { id: string; name: string; customerCode: string } | null
  invoiceNo?: string | null
  arInvoiceId?: string | null
  /** The gross AR amount; `amount` above is then the Net that reached the
   * bank (gross − subsidy − withholding). Null on a plain receipt. */
  grossAmount?: number | null
  subsidyAmount?: number | null
  subsidyAccountId?: string | null
  subsidyAccount?: { id: string; name: string; number: string | null } | null
  withholdingAmount?: number | null
  withholdingAccountId?: string | null
  withholdingAccount?: { id: string; name: string; number: string | null } | null
  createdAt: string
  /** Letterhead info for the printed document — only present on get(id), not list(). */
  enterprise?: { companyLegalName?: string | null; address?: string | null } | null
}
export interface CreateAcknowledgementReceiptInput {
  payerName: string
  /** The account the money was received in — the debit side. Left out, it is
   * Cash in Bank / Cash on Hand by the receipt's branch. */
  receivedInAccountId?: string
  /** Overrides the credit. Left out, a receipt with a customer credits
   * Accounts Receivable (their ledger) and one without credits Other /
   * Miscellaneous Collections. */
  accountId?: string
  /** The third-party financing partner this settles (Tonik, Salmon, Skyro…).
   * The credit goes to that partner's own receivable instead of the customer's
   * Accounts Receivable, and the receipt stays off the customer's ledger. */
  tpfProviderId?: string
  /** Docket NIG #90 — what a customer's Collection receipt credits when it is
   * not a Chart of Accounts pick: pay down one aging account
   * (`installmentAccountId`, required with it) or hold the money as a customer
   * deposit. Needs `customerId`; not combined with `accountId`. */
  creditEntry?: 'MONTHLY_INSTALMENT' | 'CUSTOMER_DEPOSIT'
  installmentAccountId?: string
  reason?: string
  amount: number
  paymentDate: string
  receiptType: 'COLLECTION' | 'ACKNOWLEDGEMENT'
  method?: PaymentMethod
  clearedType?: string
  clearedDate?: string
  bankAccountId?: string
  reference?: string
  notes?: string
  branchId?: string
  collectorId?: string
  customerId?: string
  invoiceNo?: string
  arInvoiceId?: string
  /** Settlement receipt: gross AR amount. `amount` is then the Net (gross −
   * subsidy − withholding), which the backend recomputes. */
  grossAmount?: number
  subsidyAmount?: number
  subsidyAccountId?: string
  withholdingAmount?: number
  withholdingAccountId?: string
}
/** Everything is editable (developer decision, 2026-09-27). Changing amount
 * and/or accountId requires correctionReason — the backend posts a new
 * adjusting journal entry for just the delta rather than touching the
 * original (mirrors the RR unit-cost correction pattern). */
export interface UpdateAcknowledgementReceiptInput {
  payerName?: string
  accountId?: string
  /** Moves it onto one of the customer's aging accounts. Not sent with `accountId`. */
  installmentAccountId?: string
  customerId?: string
  invoiceNo?: string
  arInvoiceId?: string | null
  reason?: string
  amount?: number
  correctionReason?: string
  /** Why the receipt is being changed. Required of the Business Owner
   * (pos:new-receipts:edit); kept in the audit log. */
  editReason?: string
  paymentDate?: string
  receiptType?: 'COLLECTION' | 'ACKNOWLEDGEMENT'
  method?: PaymentMethod
  clearedType?: string
  clearedDate?: string
  bankAccountId?: string
  reference?: string
  notes?: string
  branchId?: string
  collectorId?: string
}
/** Docket NIG #90 — one of a customer's open aging accounts, as the New
 * Receipt (Collection) form's Aging account pick lists it. */
export interface AgingAccountOption {
  id: string
  accountNumber: string
  /** The SI No. the customer holds — the account number without our `IA-`. */
  siNo: string
  branchName: string | null
  /** What is still owed, with every collection and receipt laid over it. */
  outstanding: number
  nextDueDate: string
  /** The Chart of Accounts receivable it is carried in. */
  receivableAccountId: string
}
// ============ Customer deposits applied to an aging account (Docket NIG #91) ============
export type DepositApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
export interface CustomerDepositRow {
  id: string
  receiptId: string
  date: string
  /** The CR number off the paper receipt. */
  reference: string | null
  /** Where it was received in — a bank, a fund, or Cash on Hand. */
  receivedIn: string
  amount: number
  available: number
}
export interface DepositApplicationRow {
  id: string
  status: DepositApplicationStatus
  customerId: string
  customerName: string | null
  installmentAccountId: string
  /** The aging account's SI No. and the branch it sits in. */
  siNo: string | null
  branchName: string | null
  amount: number
  remarks: string | null
  /** The deposit receipt(s) it was drawn from. */
  depositReferences: string[]
  requestedAt: string
  requestedBy: string | null
  resolvedAt: string | null
  resolvedBy: string | null
  rejectionReason: string | null
  /** The date the entry posts as of, once approved: the ORIGINAL deposit date
   * (the older, when it drew on two). The day it was applied is `resolvedAt`. */
  postingDate: string | null
  /** The same date before approval too: where a waiting request will post. */
  entryDate: string
  /** Approvals list, for a request that is still waiting. */
  accountOutstanding?: number | null
  customerAvailableDeposit?: number | null
}
export interface CustomerDepositSummary {
  customerId: string
  /** Every live deposit received. */
  received: number
  /** Taken by approved applications. */
  applied: number
  /** Held by requests waiting for approval (still unapplied). */
  reserved: number
  /** What a new request may still draw: received − applied − reserved. */
  available: number
  deposits: CustomerDepositRow[]
  applications: DepositApplicationRow[]
  /** Docket NIG #104 — of `applied`, the part used as payment at POS Checkout. */
  appliedAtPos?: number
  /** Docket NIG #104 — each use at POS Checkout, newest first. */
  posDraws?: CustomerDepositPosDrawRow[]
  /** Account id → what waiting requests hold on it. */
  pendingByAccount: Record<string, number>
}
/** Docket NIG #104 — the deposit used as payment at POS Checkout. A void or a
 * full refund of the sale gives it back (REVERSED). */
export interface CustomerDepositPosDrawRow {
  id: string
  status: 'APPLIED' | 'REVERSED'
  /** What is still used (APPLIED), or what the void / last refund gave back
   * (REVERSED). */
  amount: number
  /** What the sale first took from the deposit: amount + every give-back. */
  appliedAmount?: number
  /** Partial refunds that gave part of it back, oldest first. */
  givenBack?: { id: string; amount: number; date: string; reason: string | null }[]
  date: string
  posTransactionId: string
  /** The sale's Sales Invoice No. (or Delivery Receipt No.; the POS number
   * only when neither was typed). */
  invoiceNumber: string
  /** Which number invoiceNumber is. */
  invoiceLabel?: 'Sales Invoice No.' | 'Delivery Receipt No.' | 'POS No.'
  branchName: string | null
  /** Paid an in-house plan's down payment rather than a cash sale. */
  downPayment: boolean
  /** The deposit receipts' references it drew on. */
  references: string[]
  reversedAt: string | null
  reverseReason: string | null
}
export const CustomerDeposits = {
  /** The CRM profile's Deposits card. */
  summary: (customerId: string) =>
    api.get<CustomerDepositSummary>(`/accounting/customer-deposits/customers/${customerId}`),
  /** Approvals & Reviews. */
  list: (params?: { status?: DepositApplicationStatus; customerId?: string }) =>
    api.get<{ pendingCount: number; applications: DepositApplicationRow[] }>(
      '/accounting/customer-deposits/applications',
      params as any
    ),
  apply: (body: {
    customerId: string
    installmentAccountId: string
    amount: number
    remarks?: string
  }) => api.post<{ id: string }>('/accounting/customer-deposits/applications', body),
  cancel: (id: string) =>
    api.post<{ id: string }>(`/accounting/customer-deposits/applications/${id}/cancel`, {}),
  approve: (id: string) =>
    api.post<{ id: string }>(`/accounting/customer-deposits/applications/${id}/approve`, {}),
  reject: (id: string, reason: string) =>
    api.post<{ id: string }>(`/accounting/customer-deposits/applications/${id}/reject`, {
      reason,
    }),
}

export const AcknowledgementReceipts = {
  /** A customer's open aging accounts (every branch's), for the Collection
   * form's Aging account pick under a receivable credit entry. */
  agingAccounts: (customerId: string) =>
    api.get<AgingAccountOption[]>(
      `/accounting/acknowledgement-receipts/customers/${customerId}/aging-accounts`
    ),
  /** `unbanked: 'true'` asks for only what the branch still has to bank —
   * not cancelled, not already on a deposit (Scenario 70 G11). */
  list: (params?: {
    branchId?: string
    unbanked?: 'true'
    /** Scenario 83 — banked by a posted deposit, with those deposits. */
    banked?: 'true'
    /** Payment date range, YYYY-MM-DD. */
    from?: string
    to?: string
  }) => api.get<AcknowledgementReceipt[]>('/accounting/acknowledgement-receipts', params as any),
  get: (id: string) =>
    api.get<AcknowledgementReceipt>(`/accounting/acknowledgement-receipts/${id}`),
  /** The form's "+ Add as new customer" — a name is all a settlement needs, so
   * this skips the phone and email the CRM form insists on, and needs no CRM
   * permission. An existing customer of the same name is returned as-is. */
  createCustomer: (body: { name: string; phone?: string }) =>
    api.post<{ id: string; name: string; customerCode: string }>(
      '/accounting/acknowledgement-receipts/customers',
      body
    ),
  create: (body: CreateAcknowledgementReceiptInput) =>
    api.post<AcknowledgementReceipt>('/accounting/acknowledgement-receipts', body),
  update: (id: string, body: UpdateAcknowledgementReceiptInput) =>
    api.patch<AcknowledgementReceipt>(`/accounting/acknowledgement-receipts/${id}`, body),
  /** Bulk upload, step 1 — reads the CSV and reports what each row would do.
   * Writes nothing. Multipart, so it goes through a server action rather than
   * the JSON api client. */
  importPreview: (file: File, paidBy: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('paidBy', paidBy)
    return previewAcknowledgementReceiptImport(body)
  },
  /** Bulk upload, step 2 — posts every row (all or none). A row whose uploaded
   * Net differs from the calculated one is only a warning; it posts with the
   * calculated Net. */
  importCommit: (file: File, paidBy: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('paidBy', paidBy)
    return commitAcknowledgementReceiptImport(body)
  },
  /** The review screen's re-check — the same preview as `importPreview`, but
   * for rows the user has edited on screen instead of a file. Plain JSON, so
   * it goes through the normal api client. Writes nothing; 500 rows at most. */
  importPreviewRows: async (rows: AcknowledgementImportRowInput[], paidBy: string) => {
    const res = await api.post<AcknowledgementImportPreview>(
      '/accounting/acknowledgement-receipts/import/rows/preview',
      { rows, paidBy }
    )
    return res.success ? res : { ...res, message: humanizeAcknowledgementImportError(res.message) }
  },
  /** The real import for edited rows — all or none, same errors as the file
   * commit. */
  importCommitRows: async (rows: AcknowledgementImportRowInput[], paidBy: string) => {
    const res = await api.post<AcknowledgementImportResult>(
      '/accounting/acknowledgement-receipts/import/rows',
      { rows, paidBy }
    )
    return res.success ? res : { ...res, message: humanizeAcknowledgementImportError(res.message) }
  },
}

// ============ Credit Memos ============
export type CreditMemoStatus = 'ISSUED' | 'VOID'
export type CreditMemoType =
  | 'sales_return'
  | 'billing_adjustment'
  | 'goodwill'
  | 'x_deal'
  // Waives an installment account's pending penalties; voided through
  // PenaltyWaiverMemos.
  | 'penalty_waiver'
  // Scenario 79 — the interest an early settlement forgives; issued with the
  // payoff from the CRM account page, voided through EarlySettlementMemos.
  | 'early_settlement'
export interface CreditMemoLine {
  id: string
  itemId: string
  itemName?: string | null
  itemSku?: string | null
  quantity: number
  unitPrice: number
  serialNumberId?: string | null
  serialNumber?: { id: string; serialNumber: string } | null
  deductionAmount: number
}
export interface CreditMemo {
  id: string
  memoNumber: string
  customerId: string
  customer?: { id: string; name: string; customerCode?: string } | null
  arInvoiceId: string
  arInvoice?: {
    id: string
    invoiceNumber: string
    totalAmount: number
    amountPaid: number
    status: string
  } | null
  memoDate: string
  type: CreditMemoType
  amount: number
  lines: CreditMemoLine[]
  reason?: string | null
  status: CreditMemoStatus
  journalEntryId?: string | null
  /** Set when this memo was auto-created from an approved POS return/refund
   * (Scenario 13 Part 3) rather than issued by hand. */
  sourceReturnRequestId?: string | null
  /** Scenario 67 — set on an x_deal memo: the X-Deal sale it cleared. */
  posTransactionId?: string | null
}
export interface CreateCreditMemoLineInput {
  itemId: string
  quantity: number
  unitPrice: number
  serialNumberId?: string
  deductionAmount?: number
}
export const CreditMemos = {
  list: (params?: {
    search?: string
    /** One status, or several comma-separated — 'DRAFT,RECEIVED,PARTIAL,OVERDUE'
     * is the open-items view. Ignored when `search` is given. */
    status?: string
    customerId?: string
    arInvoiceId?: string
  }) => api.get<{ items: CreditMemo[]; total: number }>('/credit-memos', params as any),
  get: (id: string) => api.get<CreditMemo>(`/credit-memos/${id}`),
  issue: (body: {
    arInvoiceId: string
    type: CreditMemoType
    lines: CreateCreditMemoLineInput[]
    reason?: string
    memoDate?: string
  }) => api.post<CreditMemo>('/credit-memos', body),
  void: (id: string) => api.post<CreditMemo>(`/credit-memos/${id}/void`, {}),
}

// ============ X-Deal memos (Scenario 67) ============
/** An open X-Deal sale an X-Deal memo can clear. */
export interface XDealCandidate {
  posTransactionId: string
  transactionNumber: string
  salesInvoiceNumber: string | null
  saleDate: string
  xDealReference: string | null
  customer: { id: string; name: string }
  branchName: string | null
  installmentAccountId: string
  accountNumber: string
  arInvoiceId: string
  invoiceNumber: string
  outstanding: number
}
/** The journal entry an X-Deal memo would post. Debits: clearing +
 * unearnedInterest; credits: outstanding (A/R) + financingIncome. */
export interface XDealPreview {
  posTransactionId: string
  transactionNumber: string
  salesInvoiceNumber?: string | null
  invoiceNumber: string
  xDealReference: string | null
  outstanding: number
  clearing: number
  unearnedInterest: number
  financingIncome: number
}
export const XDealMemos = {
  candidates: () => api.get<XDealCandidate[]>('/credit-memos/x-deal/candidates'),
  preview: (posTransactionId: string) =>
    api.get<XDealPreview>('/credit-memos/x-deal/preview', { posTransactionId }),
  issue: (body: { posTransactionId: string; reason?: string; memoDate?: string }) =>
    api.post<CreditMemo>('/credit-memos/x-deal', body),
  void: (id: string) => api.post<CreditMemo>(`/credit-memos/x-deal/${id}/void`, {}),
}

/** Scenario 79 — voiding one reopens the installment account it settled. */
export const EarlySettlementMemos = {
  void: (id: string) => api.post<CreditMemo>(`/credit-memos/early-settlement/${id}/void`, {}),
}

/** Voiding one makes the waived penalties apply again. */
export const PenaltyWaiverMemos = {
  void: (id: string) => api.post<CreditMemo>(`/credit-memos/penalty-waiver/${id}/void`, {}),
}

// ============ Debit Memos ============
export type DebitMemoStatus = 'ISSUED' | 'VOID'
export type DebitMemoType = 'unit_replacement' | 'billing_adjustment'
export interface DebitMemoLine {
  id: string
  itemId: string
  itemName?: string | null
  itemSku?: string | null
  quantity: number
  unitPrice: number
  serialNumberId?: string | null
  serialNumber?: { id: string; serialNumber: string } | null
  additionAmount: number
}
export interface DebitMemo {
  id: string
  memoNumber: string
  customerId: string
  customer?: { id: string; name: string; customerCode?: string } | null
  arInvoiceId: string
  arInvoice?: {
    id: string
    invoiceNumber: string
    totalAmount: number
    amountPaid: number
    status: string
  } | null
  memoDate: string
  type: DebitMemoType
  amount: number
  lines: DebitMemoLine[]
  reason?: string | null
  status: DebitMemoStatus
  journalEntryId?: string | null
}
export interface CreateDebitMemoLineInput {
  itemId: string
  quantity: number
  unitPrice: number
  serialNumberId?: string
  additionAmount?: number
}
export const DebitMemos = {
  list: (params?: {
    search?: string
    status?: string
    customerId?: string
    arInvoiceId?: string
  }) => api.get<{ items: DebitMemo[]; total: number }>('/debit-memos', params as any),
  get: (id: string) => api.get<DebitMemo>(`/debit-memos/${id}`),
  issue: (body: {
    arInvoiceId: string
    type: DebitMemoType
    lines: CreateDebitMemoLineInput[]
    reason?: string
    memoDate?: string
  }) => api.post<DebitMemo>('/debit-memos', body),
  void: (id: string) => api.post<DebitMemo>(`/debit-memos/${id}/void`, {}),
}

// ============ AP Bills ============
export interface APBillPayment {
  id: string
  amount: number
  withholdingAmount?: number
  paymentDate: string
  method?: string | null
  reference?: string | null
  notes?: string | null
  // Scenario 10 Part 5 — cheque number, present when method is "check".
  chequeNumber?: string | null
  /** The payment transaction this belongs to. The voucher lives here, not on
   * the bill — APBill.voucherNumber is the retired approve-then-pay field and
   * nothing writes it any more. */
  disbursement?: { id: string; voucherNumber: string | null } | null
}
/** A posted supplier debit memo as it appears on the bill it was applied
 * against — a returned-goods or concession deduction, not a payment. */
export interface APBillDebitMemo {
  id: string
  memoNumber: string
  memoDate: string
  amount: number
  reason?: string | null
}
export interface APBill {
  id: string
  // The company's own AP invoice control number (SUPAP0926-NNN), generated on
  // save. Distinct from billNumber, which is the supplier's invoice number.
  controlNumber?: string | null
  // Scenario 41 — the supplier's own invoice number, as printed on their
  // invoice. Never generated by this system. Null on a DRAFT bill
  // auto-generated straight off a goods receipt, before anyone's typed in
  // the real invoice number yet — required before it can be received.
  billNumber: string | null
  // Scenario 33 collapsed the old separate vendorId (required) + supplierId
  // (optional) pair into this single required field.
  supplierId: string
  supplier?: {
    id: string
    code: string
    name: string
    // Letterhead fields — findOne() returns the whole Supplier row, so the
    // detail page's document view can print the same party block the PDF does.
    address?: string | null
    taxId?: string | null
    // Scenario 43 Part B — fallback account for the printed/on-screen
    // Account breakdown table when the bill has no override of its own.
    defaultExpenseAccount?: { id: string; name: string } | null
  } | null
  // Scenario 43 Part B — override expense account for this bill; falls
  // back to supplier.defaultExpenseAccount, then (print-only, resolved
  // server-side in getDocument()) the tenant's DEFAULT_EXPENSE mapping.
  expenseAccountId?: string | null
  expenseAccount?: { id: string; name: string } | null
  // Scenario 10 Part 2 — the PO this invoice bills against, and the RRs
  // matched to it, for the 3-way match.
  purchaseOrderId?: string | null
  purchaseOrder?: {
    id: string
    code: string
    status:
      | 'draft'
      | 'approved'
      | 'sent'
      | 'partially_received'
      | 'fully_received'
      | 'closed'
      | 'cancelled'
  } | null
  goodsReceipts?: {
    id: string
    code: string
    receivedAt?: string
    purchaseOrderNumber?: string | null
    deliveryReceiptNumber?: string | null
    supplierInvoiceNumber?: string | null
    // The receipt's own VAT and withholding — Decimal columns, so they arrive
    // as strings. Present on APBills.get() (findOne includes the whole row).
    vatAmount?: number | string | null
    withheldAmount?: number | string | null
    // Line-level detail — populated by APBills.get() (the detail page) and by
    // APBills.list({ withDetail: 'true' }); the plain list view stays on the
    // lighter shape above.
    lines?: {
      id: string
      quantityReceived: number
      unitCost?: number | null
      isFreebie?: boolean
      item?: { id: string; name: string; sku?: string } | null
      // Scenario 46 PO→RR→SI parity — the receipt captures the same pricing
      // and tax the invoice states, so a bill with no APBillLine rows of its
      // own can still be shown line by line.
      srp?: number | null
      discounts?: APBillLineDiscount[] | null
      discountedCost?: number | null
      taxCode?: string | null
      taxAmount?: number | null
    }[]
  }[]
  // Scenario 10 Part 4 — voucher + two-step approval status. Scenario 43 —
  // voucherNumber is system-generated (never typed in); 'voided' means a
  // still-pending voucher was retracted before approval — its number stays
  // on the row permanently (retired, not reissued) rather than clearing.
  voucherNumber?: string | null
  voucherApprovalStatus?:
    | 'pending_online_approval'
    | 'pending_onsite_approval'
    | 'approved'
    | 'rejected'
    | 'voided'
    | null
  voucherRejectedReason?: string | null
  /** Scenario 46 — a pending deletion request awaiting approval. */
  deletionRequestedAt?: string | null
  deletionRequestedById?: string | null
  deletionReason?: string | null
  /** The vouchers this bill sits on, newest first. Present on APBills.get()
   * and on APBills.list().
   * A voucher raised but not yet paid has no payment rows, so this is the only
   * way an unpaid one is visible from the invoice. */
  disbursementAllocations?: {
    id: string
    amount: number
    /** This voucher's claim on the invoice's withholding. Subtract the claims
     * of every non-cancelled voucher from the invoice's withholdingAmount to
     * get what a new voucher still has left to take. */
    withholdingAmount?: number
    disbursement: {
      id: string
      voucherNumber: string | null
      status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED'
      voucherDate: string
      paymentDate: string | null
    }
  }[]
  /** The invoice's own line items — empty on bills entered before Scenario 46. */
  lines?: APBillLine[]
  /** Net-of-discount delivered cost, mirroring GoodsReceipt.nndpCost. */
  nndpCost?: number | null
  /** What this bill charged for the item passed as `itemId` to APBills.list —
   * from the goods receipt's cost, else the PO line's price. Only present on
   * that item-filtered call, and null when neither carries a price. */
  matchedItemUnitPrice?: number | null
  billDate: string
  dueDate: string
  description?: string
  subtotal: number
  // Input tax (VAT) on this purchase.
  taxAmount: number
  // Withholding tax withheld from the supplier — defaults to the
  // supplier's configured withholding rate × subtotal (editable override).
  // Reclassified out of AP into WHT Payable when the bill is received, not at
  // payment time. It is NOT a payment: see apOutstanding().
  withholdingAmount?: number
  /** Scenario 69 Part D — the EWT tax code the withholding was computed at
   * (EWT-GOODS-1, EWT-RENT-5, EWT-NONE…). Null on a bill that mixed rates
   * (a receipt with goods and services lines) and on bills from before codes
   * existed. */
  withholdingTaxCode?: string | null
  /** The ATC the code carried when the bill was made; null until NIG's
   * accountant supplies the ATC list. */
  withholdingAtc?: string | null
  /** Scenario 69 Part I — the line input VAT codes and the withholding code that
   * were changed from the supplier's defaults, with why, who and when. Null when
   * nothing was. */
  taxOverride?: TaxOverrideEntry[] | null
  totalAmount: number
  // Cash actually disbursed to the supplier. Never includes withholding.
  amountPaid: number
  status: string
  costCenter?: string
  // How this bill will be paid — captured on the bill (while still DRAFT)
  // instead of at Record Payment. Feeds APPaymentMethodConfig resolution.
  sourceOfPayment?: string | null
  // Payment/transfer reference — captured on the bill instead of at Record
  // Payment.
  referenceNumber?: string | null
  // Cheque/payment-instrument serial number — captured on the bill instead
  // of at Record Payment (was APPaymentPayment.chequeNumber's input).
  serialNumber?: string | null
  payments?: APBillPayment[]
  // Scenario 46 — posted supplier debit memos applied against this bill.
  // They reduce what's owed exactly as a payment does (both land in
  // amountPaid), so the invoice breakdown has to list them or Total minus
  // the visible deductions won't reach Balance due. FINAL only; a draft
  // memo hasn't touched the bill.
  debitMemos?: APBillDebitMemo[]
  // True when scaffolded automatically from a goods receipt rather than
  // typed in by hand — see ap-bills.service.ts's createOrAttachDraftFromReceipt.
  isAutoGenerated?: boolean
}
// Scenario 43 Part D — one row of the standalone Payments list, across all
// bills (GET /ap-bills/payments). Read-only, no create/edit type needed.
export interface APPaymentListItem {
  id: string
  billId: string
  paymentDate: string
  reference: string | null
  bankAccount: { id: string; name: string } | null
  description: string | null
  payee: string | null
  billNumber: string | null
  voucherNumber: string | null
  effectiveExpenseAccount: { id: string; name: string } | null
  amount: number
}
// Print/document envelope for one bill (GET /ap-bills/:id/document) — the
// bill plus the letterhead's enterprise block and the server-resolved
// expense account. Also backs the detail page, which renders the same
// document layout on screen as buildAPBillHtml() prints.
export interface APBillDocument {
  documentType: string
  documentNumber: string | null
  generatedAt: string
  enterprise?: {
    companyLegalName?: string | null
    companyTradingName?: string | null
    registrationNumber?: string | null
    taxId?: string | null
    contactPerson?: string | null
    address?: string | null
  } | null
  document: APBill & { effectiveExpenseAccount?: { id: string; name: string } | null }
}
/** Scenario 46 — one line of a disbursement: how much of this cheque goes
 * against one bill. Defaults to that bill's whole outstanding balance;
 * overtyping it is what makes a staggered payment. */
export interface DisbursementAllocation {
  apBillId: string
  amount: number
  /** How much of this invoice's withholding the voucher claims.
   *
   * The withheld slice left AP at receive() (Dr AP / Cr WHT Payable), so this
   * posts nothing — it decides which payment the withholding rides with, and so
   * which BIR 2307 the supplier is handed. An invoice settled by several
   * vouchers has one pot to share: summed across them this can never exceed the
   * invoice's own withholdingAmount, and the server rejects it if it does.
   * Omitted means zero — never the invoice's whole withholding. */
  withholdingAmount?: number
}
export interface CreateDisbursementBody {
  supplierId?: string
  bankAccountId?: string
  chequeNumber?: string
  method?: string
  reference?: string
  paymentDate: string
  /** When the voucher was raised. Distinct from paymentDate — a voucher raised
   * on the 7th and paid on the 15th has both. Defaults to now. */
  voucherDate?: string
  /** SAME_DATE (default) or LATER_DATE — when the cheque clears the bank. */
  clearedType?: string
  /** Required when clearedType is LATER_DATE. */
  clearedDate?: string
  notes?: string
  allocations: DisbursementAllocation[]
  /** Where the money comes from, one entry per method — a payment can be part
   * cheque and part bank transfer, as an expense can. Their amounts must add
   * up to the allocated total. Omit to fund the whole payment from the single
   * bankAccountId/chequeNumber/method above; the server records that as one
   * source either way, and the voucher number derives from the first. */
  sources?: DisbursementSource[]
  /** Amounts held back from the supplier on this payment, each credited to a
   * Chart of Accounts account. The invoices are still settled in full; the
   * sources fund the allocated total less these. */
  deductions?: DisbursementDeduction[]
}
/** One deduction taken off a payment to a supplier. */
export interface DisbursementDeduction {
  accountId: string
  /** Whose payment it comes out of. Omitted means the voucher's own payee. */
  supplierId?: string
  description?: string
  amount: number
  /** Scenario 72 Part 8 — applies this posted supplier debit memo. The server
   * credits Due from Suppliers for the memo's amount, whatever is sent. */
  supplierDebitMemoId?: string
}
/** One funding source of a disbursement. */
export interface DisbursementSource {
  method: string
  bankAccountId?: string
  /** Still accepted by the API, but Record Payment no longer collects it —
   * the cheque number was being typed into `reference` too. The voucher
   * series falls back from this to `reference`, so nothing changed there. */
  chequeNumber?: string
  reference?: string
  /** What this source was for, so a split payment's halves can be told apart. */
  description?: string
  amount: number
}
/** One row of the Payments screen — a whole transaction, not one invoice's
 * share of it. `kind: 'payment'` rows are pre-disbursement payments made
 * through the retired per-bill route; they settle exactly one invoice.
 * `kind: 'expense'` rows are paid Expenses, present only when the list is
 * asked for them (`includeExpenses`); `id` is then the expense's id. */
export interface APDisbursementListItem {
  id: string
  kind: 'disbursement' | 'payment' | 'expense'
  voucherNumber: string | null
  /** UNPAID until a cheque is cut. Raising a voucher posts nothing — it is the
   * authorisation to pay, and settlement is what moves the money. */
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED'
  payee: string | null
  supplierId: string | null
  /** When the voucher was raised. Always set. */
  voucherDate: string
  /** Null until settled. */
  paymentDate: string | null
  method: string | null
  reference: string | null
  bankAccount: { id: string; name: string; accountNumber: string } | null
  /** What the cheque is for: the invoices settled less any deductions. */
  amount: number
  /** The invoices settled, before deductions. Absent on payments and expenses. */
  settledAmount?: number
  /** What was held back from the supplier, and the account it was credited to. */
  deductions?: {
    accountId: string
    account: { id: string; number: string; name: string } | null
    supplierId: string | null
    supplier: { id: string; name: string } | null
    description: string | null
    amount: number
    /** Set when the deduction applies a supplier debit memo. */
    supplierDebitMemoId?: string | null
    supplierDebitMemo?: { id: string; memoNumber: string; amount: number } | null
  }[]
  clearedType: string | null
  clearedDate: string | null
  notes: string | null
  journalEntryId: string | null
  invoices: {
    billId: string
    billNumber: string | null
    amount: number
    /** What this voucher claims of the invoice's withholding. */
    withholdingAmount?: number
  }[]
  sources: {
    method: string
    reference: string | null
    chequeNumber?: string | null
    description: string | null
    amount: number
    bankAccount: { id: string; name: string; accountNumber: string } | null
  }[]
}

/** One payment transaction — one cheque, one voucher, settling N bills. */
export interface APDisbursement {
  id: string
  voucherNumber: string | null
  supplierId: string | null
  supplier?: { id: string; name: string } | null
  bankAccountId: string | null
  chequeNumber: string | null
  method: string | null
  /** The full funding split. The scalars above are source #1 (the primary),
   * which is what the voucher number and bank reconciliation read. */
  sources?: (DisbursementSource & { id: string; lineNumber: number })[]
  reference: string | null
  paymentDate: string
  clearedType: string | null
  clearedDate: string | null
  notes: string | null
  journalEntryId: string | null
  totalAmount: number
  payments: {
    id: string
    apBillId: string
    amount: number
    apBill?: { id: string; billNumber: string | null } | null
  }[]
}

export interface APBillReceiptChange {
  field: string
  from: number
  to: number
}
export interface APBillReceiptLine {
  receiptCode: string
  item: string | null
  quantity: number
  unitCost: number
  srp: number | null
  discountedCost: number | null
  taxCode: string | null
  taxAmount: number
}
export interface APBillReceiptChanges {
  edited: boolean
  editedAt: string | null
  syncedAt: string | null
  /** Scenario 51 — this bill's own current status/amountPaid, and what would
   * still be owed if this correction is accepted. Lets the notice warn about
   * a paid invoice, and say what remains, before Update is even clicked. */
  status: string
  amountPaid: number
  projectedOutstanding: number
  receipts: { id: string; code: string; contentEditedAt: string | null }[]
  /** Only the figures that move the payable. Empty when the correction touched
   * prices alone — an RR edit never restates unitCost, so the subtotal is
   * frozen at receipt and a price fix can leave the total untouched. */
  changes: APBillReceiptChange[]
  lines: APBillReceiptLine[]
}
export const APBills = {
  list: (params?: {
    search?: string
    status?: string
    supplierId?: string
    /** Bills covering this item — matched through the bill's PO / goods receipts. */
    itemId?: string
    /** 'true' to also load the goods-receipt lines behind each bill — the only
     * record of what a receiving-scaffolded bill (which has no APBillLine rows
     * of its own) is billing for. Off by default: the plain list view renders
     * none of it and it isn't free. */
    withDetail?: 'true'
  }) =>
    api.get<{ items: APBill[]; total: number; totalUnfiltered: number }>(
      '/ap-bills',
      params as any
    ),
  get: (id: string) => api.get<APBill>(`/ap-bills/${id}`),
  getDocument: (id: string) => api.get<APBillDocument>(`/ap-bills/${id}/document`),
  /** Corrections made to this invoice's receiving report since the invoice
   * last agreed with it. A receipt stays editable after the goods land, and
   * nothing used to tell AP. */
  receiptChanges: (id: string) => api.get<APBillReceiptChanges>(`/ap-bills/${id}/receipt-changes`),
  applyReceiptChanges: (id: string) =>
    api.post<APBill>(`/ap-bills/${id}/receipt-changes/apply`, {}),
  supersedeFromReceipt: (id: string) =>
    api.post<APBill>(`/ap-bills/${id}/receipt-changes/supersede`, {}),
  create: (body: any) => api.post<APBill>('/ap-bills', body),
  update: (id: string, body: any) => api.patch<APBill>(`/ap-bills/${id}`, body),
  receive: (id: string) => api.post<APBill>(`/ap-bills/${id}/receive`, {}),
  // Scenario 46 — each bill posts its own entry, so failures come back per
  // bill rather than rolling the whole batch back.
  receiveMany: (ids: string[]) =>
    api.post<{
      received: { id: string; billNumber: string | null }[]
      failed: { id: string; billNumber: string | null; reason: string }[]
    }>('/ap-bills/receive-many', { ids }),
  recordPayment: (id: string, body: any) => api.post<APBill>(`/ap-bills/${id}/payments`, body),
  remove: (id: string) => api.delete(`/ap-bills/${id}`),
  // Scenario 46 — one payment transaction across one or more bills: one
  // cheque, one voucher. The voucher number is derived server-side from the
  // bank and cheque, never sent by the caller.
  //
  // The old createVoucher / voidVoucher / approveVoucherOnline /
  // approveVoucherOnsite / rejectVoucher clients were removed with their
  // routes — the client asked for "no need digital approval for voucher", and
  // the voucher moved off the bill onto the payment that produces it.
  createDisbursement: (body: CreateDisbursementBody) =>
    api.post<APDisbursement>('/ap-bills/disbursements', body),
  /** Pay a voucher raised earlier — the invoices were decided when it was
   * raised, so this supplies only the funding. */
  settleDisbursement: (id: string, body: Record<string, unknown>) =>
    api.post<APDisbursement>(`/ap-bills/disbursements/${id}/settle`, body),
  /** Amend an unpaid voucher. Refused once it has been paid. */
  updateDisbursement: (id: string, body: Record<string, unknown>) =>
    api.patch<APDisbursement>(`/ap-bills/disbursements/${id}`, body),
  /** Cancel an unpaid voucher — kept as CANCELLED, not deleted. */
  cancelDisbursement: (id: string) => api.delete(`/ap-bills/disbursements/${id}`),
  /** The Payments screen — one row per transaction. */
  listDisbursements: (params?: {
    search?: string
    supplierId?: string
    /** Adds every paid Expense as a row of kind 'expense'. Only the Payments
     * screen wants these — callers hunting for vouchers to settle do not. */
    includeExpenses?: boolean
  }) =>
    api.get<{ items: APDisbursementListItem[]; total: number }>(
      '/ap-bills/disbursements',
      params as any
    ),
  // Scenario 46 Part D — a settled bill is editable only through the override
  // route, which is gated on a permission only an owner holds.
  updateWithOverride: (id: string, body: any) =>
    api.patch<APBill>(`/ap-bills/${id}/override`, body),
  // Deletion of a non-DRAFT bill is a request, then an approval — the request
  // marks the bill, only the approval removes it.
  requestDeletion: (id: string, reason: string) =>
    api.post<APBill>(`/ap-bills/${id}/deletion-request`, { reason }),
  approveDeletion: (id: string) => api.post<APBill>(`/ap-bills/${id}/deletion-request/approve`, {}),
  rejectDeletion: (id: string) => api.post<APBill>(`/ap-bills/${id}/deletion-request/reject`, {}),
  // Scenario 43 Part D — standalone Payments list across all bills.
  listPayments: (params?: { search?: string; supplierId?: string }) =>
    api.get<{ items: APPaymentListItem[]; total: number }>('/ap-bills/payments', params as any),
}

// ============ File Attachments (shared — used by AP voucher, Scenario 10 Part 4) ============
export interface FileAttachment {
  id: string
  fileId: string
  entityType: string
  entityId: string
  attachedAt: string
  file: {
    id: string
    originalName: string
    mimeType: string
    size: number
  }
}
export const FileAttachments = {
  listForEntity: (entityType: string, entityId: string) =>
    api.get<FileAttachment[]>('/file-attachments', { entityType, entityId }),
  attach: (fileId: string, entityType: string, entityId: string) =>
    api.post<FileAttachment>('/file-attachments', { fileId, entityType, entityId }),
  detach: (id: string) => api.delete(`/file-attachments/${id}`),
}

// ============ AP Bill Suppliers (Scenario 10 Part 1) ============
/** Scenario 46 — one line of a supplier invoice. The AP bill IS the SI, so it
 * carries its own lines rather than borrowing the PO's: the PO is what we
 * ordered, this is what they billed, and they are allowed to differ. */
export interface APBillLineDiscount {
  name?: string | null
  type: 'percentage' | 'amount'
  value: number
}
export interface APBillLine {
  id: string
  lineNumber: number
  itemId?: string | null
  item?: { id: string; name: string; sku?: string | null } | null
  description?: string | null
  quantity: number
  unitPrice: number
  /** Supplier SRP the discount chain applies off, when priced that way. */
  srp?: number | null
  discounts?: APBillLineDiscount[] | null
  /** Computed from srp + the discounts chain — stored under the same name PO
   * and RR lines use, so a 3-way match compares like with like. */
  discountedCost?: number | null
  lineTotal: number
  /** Scenario 69 Part G — the line's input VAT code from the tax code master
   * (VAT-IN-12, VAT-IN-CAPEX, VAT-IN-NONVAT, VAT-IN-EXEMPT, VAT-IN-OOS). Null,
   * or one of the older spellings, on a line from before codes. */
  taxCode?: string | null
  /** Derived from the code's rate on the bill date. */
  taxAmount: number
  /** The project or asset a VAT-IN-CAPEX line is for. */
  projectAssetRef?: string | null
  /** The account this line's net posts to when it is not the bill's own
   * expense account: a capital good's asset account, an out-of-scope item's
   * balance-sheet account. */
  accountId?: string | null
  account?: { id: string; number: string; name: string } | null
  /** A promotional/zero-cost unit that was still billed as a line. */
  isFreebie?: boolean
  notes?: string | null
}

export interface APBillSupplierOption {
  id: string
  code: string
  name: string
  /** Minor suppliers are paid straight from Expenses with no invoice. */
  tier?: 'MAJOR' | 'MINOR'
}
export const APBillSuppliers = {
  list: () =>
    // The whole active list, Minor suppliers included (about 4,100 of them at
    // go-live), because the picker filters in the browser: a cap of 200 would
    // silently drop every supplier but the newest. A type-to-search lookup is
    // the right fix before this list grows further.
    api.get<{ data: APBillSupplierOption[]; total: number }>('/suppliers', {
      status: 'active',
      limit: 5000,
    }),
}

// ============ AP Bill 3-way match — PO/RR picker + match-check (Scenario 10 Part 2) ============
export interface APBillPurchaseOrderOption {
  id: string
  code: string
  status: string
  totalAmount: number
}
export interface APBillGoodsReceiptOption {
  id: string
  code: string
  receivedAt: string
}
export interface APBillMatchCheck {
  applicable: boolean
  poTotal: number | null
  /** Scenario 56 — the PO's value of just the received units; the match
   * compares against this, so a bill for a partial delivery can match. */
  poReceivedTotal?: number | null
  /** True when the matched receipts cover only part of the order. */
  partial?: boolean
  rrTotal: number | null
  invoiceTotal: number
  matched: boolean
  varianceFromPo: number | null
  varianceFromRr: number | null
  goodsReceiptCount?: number
}
export const APBillMatching = {
  purchaseOrders: (supplierId: string) =>
    api.get<{ data: APBillPurchaseOrderOption[]; total: number }>('/procurement/purchase-orders', {
      supplierId,
      limit: 100,
    }),
  receipts: (poId: string) =>
    api.get<{ data: APBillGoodsReceiptOption[] }>(`/procurement/purchase-orders/${poId}/receipts`),
  matchCheck: (billId: string) => api.get<APBillMatchCheck>(`/ap-bills/${billId}/match-check`),
}

// ============ Supplier Debit Memos — supplier returns (Scenario 10 Part 9, reworked by Scenario 46) ============
// DRAFT and APPROVED post nothing: the GL, the AP bill and stock on hand are
// untouched until FINAL. That is what "final to be available for accounting"
// means, and it's why the Inventory surface can only reach the first two.
export type SupplierDebitMemoStatus = 'DRAFT' | 'APPROVED' | 'FINAL' | 'VOID'

export interface SupplierDebitMemoLine {
  id: string
  lineNumber: number
  itemId?: string | null
  item?: { id: string; sku: string; name: string } | null
  serialNumberId?: string | null
  serialNumber?: { id: string; serialNumber: string } | null
  accountId?: string | null
  account?: { id: string; number: string; name: string } | null
  /** Where the unit originally came in. Provenance only — never validated
   * against the memo's own settlement bill. */
  sourceApBillId?: string | null
  sourceApBill?: { id: string; billNumber: string | null } | null
  sourceGoodsReceiptId?: string | null
  sourceGoodsReceipt?: { id: string; code: string } | null
  description?: string | null
  quantity: number
  unitPrice: number
  taxCode?: string | null
  taxAmount: number
  lineTotal: number
}

export interface SupplierDebitMemo {
  id: string
  tenantId: string
  memoNumber: string
  /** Scenario 72 Part 8 — null until an AP voucher applies the memo. A memo
   * raised before Part 8 carries the bill it named and settled directly. */
  apBillId: string | null
  apBill?: {
    id: string
    billNumber: string | null
    totalAmount: number
    amountPaid: number
    status: string
    dueDate: string
  } | null
  supplierId: string
  supplier?: { id: string; name: string; code?: string } | null
  warehouseId: string
  warehouse?: { id: string; name: string } | null
  memoDate: string
  deliveryReceiptNumber?: string | null
  subtotal: number
  taxAmount: number
  amount: number
  reason?: string | null
  status: SupplierDebitMemoStatus
  journalEntryId?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  finalizedBy?: string | null
  finalizedAt?: string | null
  voidedBy?: string | null
  voidedAt?: string | null
  voidReason?: string | null
  /** The "Return units to supplier" DR whose approval drafted this memo. Its
   * goods follow the DR: prices may change here, the units may not. */
  deliveryReceiptId?: string | null
  deliveryReceipt?: { id: string; drNumber: string; status: string } | null
  /** The voucher deduction that applied it. Applied memos are locked. */
  appliedDeduction?: {
    id: string
    disbursement: { id: string; voucherNumber: string | null; status: string }
  } | null
  lines: SupplierDebitMemoLine[]
}

export interface SupplierDebitMemoLineInput {
  itemId?: string
  serialNumberId?: string
  accountId?: string
  sourceApBillId?: string
  sourceGoodsReceiptId?: string
  description?: string
  quantity: number
  unitPrice: number
  taxCode?: string
  taxAmount?: number
}

export interface SupplierDebitMemoInput {
  supplierId: string
  warehouseId: string
  lines: SupplierDebitMemoLineInput[]
  deliveryReceiptNumber?: string
  reason?: string
  memoDate?: string
  /** Overrides the generated SDM-YYYYMMDD-NNNN. Omit for the normal case. */
  memoNumber?: string
}

export const SupplierDebitMemos = {
  list: (params?: {
    search?: string
    status?: SupplierDebitMemoStatus
    supplierId?: string
    apBillId?: string
    /** 'true' — posted and not yet applied: what the AP voucher can pick. */
    unapplied?: 'true' | 'false'
    fromDate?: string
    toDate?: string
  }) =>
    api.get<{ items: SupplierDebitMemo[]; total: number }>('/supplier-debit-memos', params as any),
  get: (id: string) => api.get<SupplierDebitMemo>(`/supplier-debit-memos/${id}`),
  create: (body: SupplierDebitMemoInput) =>
    api.post<SupplierDebitMemo>('/supplier-debit-memos', body),
  update: (id: string, body: Partial<SupplierDebitMemoInput>) =>
    api.patch<SupplierDebitMemo>(`/supplier-debit-memos/${id}`, body),
  approve: (id: string) => api.post<SupplierDebitMemo>(`/supplier-debit-memos/${id}/approve`, {}),
  /** The inventory account each item currently resolves to (item → category →
   * tenant mapping) — what the form prefills a goods line with, so what is on
   * screen is what would post if nobody changes it. */
  inventoryAccounts: (itemIds: string[]) =>
    api.get<Record<string, string>>('/supplier-debit-memos/inventory-accounts', {
      itemIds: itemIds.join(','),
    }),
  void: (id: string, voidReason?: string) =>
    api.post<SupplierDebitMemo>(`/supplier-debit-memos/${id}/void`, { voidReason }),
}

// ============ AP Payment Methods — supplier payment method + GL config (Scenario 10 Part 3) ============
export interface APPaymentMethodConfig {
  id: string
  key?: string | null
  name: string
  label: string
  isEnabled: boolean
  displayOrder: number
  glAccountId?: string | null
}
export const APPaymentMethods = {
  list: () => api.get<APPaymentMethodConfig[]>('/ap-payment-methods'),
  create: (body: { name: string; label: string; glAccountId?: string }) =>
    api.post<APPaymentMethodConfig>('/ap-payment-methods', body),
  update: (id: string, body: { name?: string; label?: string; glAccountId?: string }) =>
    api.patch<APPaymentMethodConfig>(`/ap-payment-methods/${id}`, body),
  remove: (id: string) => api.delete(`/ap-payment-methods/${id}`),
}

// ============ Business Expenses ============
export type BusinessExpenseStatus = 'DRAFT' | 'RECORDED' | 'VOID'
// Scenario 40 Gap 1 + Part 2 — Payee is now typed; OTHER unlocks the
// Special Account list, including CA_LIQUIDATION (Part 2's settlement flow).
export type PayeeType = 'CUSTOMER' | 'SUPPLIER' | 'EMPLOYEE' | 'AGENT' | 'OTHER'
// Payee → Other sub-choice. UTILITIES/SALARIES_WAGES/PAYROLL behave like
// SUPPLIER (each line picks its own category); SPECIAL_ACCOUNTS is the
// pre-existing Employee Cash Advance/Loan/Cash Loan-Others/CA-Liquidation
// flow. PAYROLL is the only one the Expense screen sends, off a typed
// "Payroll" in its free-text Other Category box.
export type OtherCategory = 'UTILITIES' | 'SALARIES_WAGES' | 'SPECIAL_ACCOUNTS' | 'PAYROLL'
export type SpecialAccountType =
  | 'EMPLOYEE_CASH_ADVANCE'
  | 'EMPLOYEE_CASH_LOAN'
  | 'CASH_LOAN_OTHERS'
  | 'CA_LIQUIDATION'
// The three types a liquidation can actually close out.
export type LiquidatableType = 'EMPLOYEE_CASH_ADVANCE' | 'EMPLOYEE_CASH_LOAN' | 'CASH_LOAN_OTHERS'
// A line's VAT treatment. The form sends the treatment and the server
// computes the amount from it at the flat rate — a typed VAT figure could
// disagree with the line it sat on, and the Input VAT debit posted from it
// had no way to tell.
export type ExpenseTaxCode = 'NON_TAXABLE' | 'INPUT_VAT'
// Scenario 40 Part 6 — one entry is now a header + N lines. Which
// dimension is fixed at the header vs. varies per line depends on
// payeeType: CUSTOMER/SUPPLIER fixes the payee and lets each line pick its
// own category; OTHER fixes the Special Account category and lets each
// line pick its own recipient.
export interface BusinessExpenseLine {
  id: string
  lineNumber: number
  categoryAccountId: string
  categoryAccount?: { id: string; name: string; number?: string } | null
  employeeId?: string | null
  employee?: { id: string; firstName: string; lastName: string; employeeCode: string } | null
  payee?: string | null
  /** SUPPLIER-only — optional catalog item this line is purchasing. */
  itemId?: string | null
  qty?: number | null
  unitPrice?: number | null
  /** Which Supplier Invoice (AP Bill) this item's purchase is against, when unambiguous. */
  apBillId?: string | null
  description?: string | null
  amount: number
  taxCode?: ExpenseTaxCode | string | null
  taxAmount: number
  /** Scenario 69 Part G — the project or asset a VAT-IN-CAPEX line is for. */
  projectAssetRef?: string | null
  /** Scenario 69 Part E — the EWT tax code this line is withheld at, and what
   * that came to (the code's rate × the amount net of VAT). Null / 0 = not
   * withheld. The amount is derived server-side, never sent. */
  withholdingTaxCode?: string | null
  withholdingAtc?: string | null
  withholdingAmount?: number
  /** Read-only. Set by the API when this line's account is one of the
   * mapped Special Accounts — it's how an advance or loan line reopens as
   * itself rather than as an ordinary category line. */
  specialAccountType?: SpecialAccountType | null
  /** This line's Division — one pick from the tenant's branches and
   * departments, so exactly one of the two is ever set. */
  divisionBranchId?: string | null
  divisionBranch?: { id: string; name: string; code?: string | null } | null
  divisionDepartmentId?: string | null
  divisionDepartment?: { id: string; name: string; code?: string | null } | null
  /** Fuel / vehicle-repair lines — the vehicle from the fleet roster. */
  vehicleId?: string | null
  vehicle?: { id: string; plateNo: string; tag?: string | null } | null
  /** Fuel lines — litres bought (optional). */
  liters?: number | null
  /** Vehicle-repair lines — the kind of job, and a remark on it. */
  repairServiceType?: string | null
  serviceDetail?: string | null
  /** Electricity lines — the electric account, previous reading and kWh consumed. */
  electricityAccountId?: string | null
  electricityAccount?: {
    id: string
    accountNumber: string
    branch: { id: string; name: string }
  } | null
  previousReading?: number | null
  kwhConsumed?: number | null
  /** Commission lines — the POS sale whose commission this line releases. */
  posTransactionId?: string | null
  posTransaction?: {
    id: string
    transactionNumber: string
    salesInvoiceNumber?: string | null
    subtotal: number | string
    /** Whose commission it is — the line's Sales Agent. */
    sellingAgent?: { id: string; name: string } | null
  } | null
}
// One entry can be paid through several methods at once (e.g. part Cash,
// part Bank Transfer) — rows must sum to the entry's total.
export interface BusinessExpensePayment {
  id: string
  lineNumber: number
  paymentMethod: string
  bankAccountId?: string | null
  /** Resolved bank name — list() only; bankAccountId has no relation to join on. */
  bankAccount?: string | null
  reference?: string | null
  amount: number
}
export type ClearedType = 'SAME_DATE' | 'LATER_DATE'
export interface BusinessExpense {
  id: string
  expenseNumber: string
  expenseDate: string
  /** Whether the payment clears the bank on expenseDate itself or later (e.g. an uncashed check). */
  clearedType?: ClearedType | null
  clearedDate?: string | null
  payeeType?: PayeeType | null
  otherCategory?: OtherCategory | null
  supplierId?: string | null
  supplier?: { id: string; name: string; tier?: 'MAJOR' | 'MINOR' } | null
  /** SUPPLIER-only — the disbursement voucher number. */
  voucherNumber?: string | null
  /** The fund the entry is drawn from. Its voucherPrefix series issues the voucher number. */
  sourceOfFundId?: string | null
  customerId?: string | null
  customer?: { id: string; name: string } | null
  /** payeeType=CUSTOMER only — optional Sales Invoice reference. No
   * relation server-side, so there's no joined invoiceNumber here — the
   * form re-resolves it against the customer's invoices. */
  arInvoiceId?: string | null
  /** Free-text Sales Invoice number, for when there's no ARInvoice on file
   * to link via arInvoiceId. */
  salesInvoiceNumber?: string | null
  employeeId?: string | null
  employee?: { id: string; firstName: string; lastName: string; employeeCode: string } | null
  /** payeeType=AGENT — the sales agent being paid (commission release). */
  agentId?: string | null
  agent?: { id: string; name: string } | null
  /** Free-text notes on the voucher (the form's ④ Notes). */
  notes?: string | null
  specialAccountType?: SpecialAccountType | null
  liquidatesType?: LiquidatableType | null
  payee?: string | null
  description?: string | null
  lines: BusinessExpenseLine[]
  subtotal: number
  taxAmount: number
  totalAmount: number
  /** Scenario 69 Part E — withheld from the payee and owed to the BIR; the
   * payments total totalAmount less this (the cash that actually leaves). */
  withholdingAmount?: number
  payments: BusinessExpensePayment[]
  costCenter?: string | null
  /** Scenario 47 — set server-side from the creating user's branch; null on
   * pre-Scenario-47 rows, which report as "Unassigned". */
  branchId?: string | null
  branch?: { id: string; name: string } | null
  status: BusinessExpenseStatus
  journalEntryId?: string | null
  /** Set on a RECORDED expense whose payee, accounts and amounts are frozen
   * (it settled a special account); the text says why. Description, notes,
   * voucher number and cost center stay editable. */
  editLock?: string | null
}
/** Print-ready expense voucher — same envelope shape as APBillDocument.
 * Also backs the read-only detail view, so it carries record-only fields
 * (item, qty, SI number, bank, cleared date) the paper voucher never
 * prints; buildExpenseVoucherHtml simply ignores them. */
export interface ExpenseDocument {
  documentType: string
  documentNumber: string | null
  generatedAt: string
  enterprise?: {
    companyLegalName?: string | null
    companyTradingName?: string | null
    registrationNumber?: string | null
    taxId?: string | null
    contactPerson?: string | null
    address?: string | null
  } | null
  document: {
    payee: string | null
    payeeAddress: string | null
    payeeTin: string | null
    expenseNumber: string
    voucherNumber: string | null
    /** payeeType=CUSTOMER only — the linked ARInvoice's own number, or the
     * free-text one typed on the form when there's no ARInvoice on file. */
    salesInvoice: string | null
    expenseDate: string
    description: string | null
    payments: {
      paymentMethod: string
      reference: string | null
      amount: number
      bankAccount: string | null
    }[]
    /** Supplier invoice numbers these lines settle — the "PAYMENT FOR …" line. */
    paidFor: string[]
    lines: {
      account: string | null
      description: string | null
      total: number
      item: string | null
      qty: number | null
      unitPrice: number | null
      siNumber: string | null
      lineEmployee: string | null
      linePayee: string | null
      taxCode: string | null
      /** Scenario 69 Part G — the project or asset a VAT-IN-CAPEX line is for. */
      projectAssetRef?: string | null
      /** Fuel / vehicle-repair lines — the plate, and what kind of vehicle it is. */
      plateNo?: string | null
      vehicleType?: string | null
      liters?: number | null
      repairServiceType?: string | null
      serviceDetail?: string | null
      /** Commission lines — the Sales Invoice No. whose commission was released. */
      saleNumber?: string | null
      /** Electricity lines — whose bill it was, and its reading. */
      electricAccountNumber?: string | null
      electricBranchName?: string | null
      previousReading?: number | null
      kwhConsumed?: number | null
      amount: number
      taxAmount: number
      withholdingTaxCode?: string | null
      withholdingAtc?: string | null
      withholdingAmount?: number
    }[]
    subtotal: number
    taxAmount: number
    totalAmount: number
    /** Withheld from the payee, and the cash that actually left (the payment
     * rows total `netPayable`). */
    withholdingAmount?: number
    netPayable?: number
    notes?: string | null
    status: string
    payeeType: PayeeType | null
    otherCategory: OtherCategory | null
    clearedType: ClearedType | null
    clearedDate: string | null
    costCenter: string | null
    journalEntryId: string | null
  }
}
/** One row of the Special Accounts register. */
export interface SpecialAccountRow {
  /** Null for a balance that exists only in the expense lines — nobody
   * opened it, it appeared when the first entry named it. Still a real
   * balance with a real ledger; it just has no record to edit. */
  id: string | null
  name: string
  controlAccount: { id: string; number: string; name: string }
  /** Who the name is, when the account was opened against someone on file. */
  employee: { id: string; name: string } | null
  customer: { id: string; name: string } | null
  notes: string | null
  active: boolean
  /** What is still carried against this person under that account. */
  balance: number
  entries: number
  lastActivity: string | null
}
/** One name on a control account, as the Expense form sees it. */
export interface SpecialAccountOption {
  name: string
  balance: number
  employee: { id: string; name: string } | null
}
export interface SpecialAccountRegister {
  rows: SpecialAccountRow[]
  totals: { people: number; balance: number }
}

/** One movement on a named balance. Debit is money out to them, credit is
 * money recovered — shown as two positive columns rather than one signed
 * figure, which is how a subsidiary ledger reads. */
export interface SpecialAccountLedgerEntry {
  /** Null for a movement that is not an expense: a loan disbursement, an
   * appliance sale, a collection against one. */
  expenseId: string | null
  /** Scenario 63 — the Employee Cash Loan behind it (a release or a
   * payment), if any. */
  loanId: string | null
  source: 'expense' | 'loan' | 'loan_payment' | 'appliance_sale' | 'collection'
  date: string | null
  reference: string
  description: string | null
  debit: number
  credit: number
  /** Running balance after this entry, oldest first. */
  balance: number
  divisionName: string | null
  status: string
}
export interface SpecialAccountLedger {
  account: {
    id: string | null
    name: string
    controlAccount: { id: string; number: string; name: string }
    employee: { id: string; name: string } | null
    customer: { id: string; name: string } | null
    notes: string | null
    active: boolean
  }
  entries: SpecialAccountLedgerEntry[]
  totals: { debit: number; credit: number; balance: number }
}

export interface CreateSpecialAccountBody {
  name: string
  controlAccountId: string
  employeeId?: string
  customerId?: string
  notes?: string
}

// ─── Recurring Expense list ──────────────────────────────────────────────
/** One entry on the client's List of Recurring Expenses (rental, electricity, water…):
 * a name and the account it is filed under. */
export interface RecurringExpenseType {
  id: string
  name: string
  accountId: string | null
  account: { id: string; number: string; name: string } | null
  sortOrder: number
}
export const RecurringExpenseTypes = {
  list: () => api.get<RecurringExpenseType[]>('/recurring-expense-types'),
  get: (id: string) => api.get<RecurringExpenseType>(`/recurring-expense-types/${id}`),
  create: (body: { name: string; accountId?: string }) =>
    api.post<RecurringExpenseType>('/recurring-expense-types', body),
  /** `accountId: null` clears the account. */
  update: (id: string, body: { name?: string; accountId?: string | null }) =>
    api.patch<RecurringExpenseType>(`/recurring-expense-types/${id}`, body),
  remove: (id: string) => api.delete(`/recurring-expense-types/${id}`),
}

/** The pickers behind a Fuel / Vehicle Repair / Commission expense line. */
export interface ExpenseVehicleOption {
  id: string
  plateNo: string
  /** The Vehicle Type, as the Drivers screen calls it — the roster's `tag`
   * column. Blank when none has been entered. */
  tag?: string | null
  branchId?: string | null
}
/** `<plate number> - <vehicle type>` — how a vehicle reads in a picker. The
 * roster has no make or model, so the Vehicle Type is the only description it
 * holds; a vehicle without one reads as its plate alone. Never the driver, and
 * not the category (Delivery / Service / Collector) either. */
export function vehicleLabel(v: { plateNo: string; tag?: string | null }): string {
  const type = v.tag?.trim()
  return type ? `${v.plateNo} - ${type}` : v.plateNo
}
/** One electric account an Electricity line can name. */
export interface ExpenseElectricityAccount {
  id: string
  accountNumber: string
  branchId: string
  branchName: string
}
/** `<account number> - <branch>`, as the client writes it. */
export function electricityAccountLabel(a: { accountNumber: string; branchName: string }): string {
  return `${a.accountNumber} - ${a.branchName}`
}
export interface ExpenseAgentOption {
  id: string
  name: string
  branchId?: string | null
}
/** One sale credited to an agent. `commission` is what the system accrued on
 * it (null when the agent had no rate then); `releasedOn` is the live voucher
 * already carrying it, which the picker hides. */
export interface ExpenseAgentSale {
  id: string
  number: string
  /** Whose sale it is — picking it fills a commission line's Sales Agent. */
  agentId?: string | null
  agentName?: string | null
  date: string
  customerName: string | null
  subtotal: number
  totalAmount: number
  commission: number | null
  releasedOn: { expenseId: string; voucherNumber: string } | null
}

export const Expenses = {
  electricityAccounts: () =>
    api.get<ExpenseElectricityAccount[]>('/expenses/lookups/electricity-accounts'),
  vehicles: (search?: string) =>
    api.get<ExpenseVehicleOption[]>('/expenses/lookups/vehicles', search ? { search } : undefined),
  agents: (search?: string) =>
    api.get<ExpenseAgentOption[]>('/expenses/lookups/agents', search ? { search } : undefined),
  agentSales: (agentId: string, params?: { search?: string; excludeExpenseId?: string }) =>
    api.get<ExpenseAgentSale[]>(`/expenses/lookups/agents/${agentId}/sales`, params as any),
  /** The sales a commission line can release — one agent's with `agentId`, any agent's without.
   * With `kind: 'SMI'`, the same list for an SMI line, except that `releasedOn` means
   * already on another SMI line (a commission line on the sale doesn't count). */
  commissionSales: (params?: {
    agentId?: string
    search?: string
    excludeExpenseId?: string
    kind?: 'AGENT_COMMISSION' | 'SMI'
  }) => api.get<ExpenseAgentSale[]>('/expenses/lookups/sales', params as any),
  list: (params?: {
    search?: string
    status?: string
    categoryAccountId?: string
    supplierId?: string
    startDate?: string
    endDate?: string
    divisionBranchId?: string
    divisionDepartmentId?: string
  }) => api.get<{ items: BusinessExpense[]; total: number }>('/expenses', params as any),
  get: (id: string) => api.get<BusinessExpense>(`/expenses/${id}`),
  getDocument: (id: string) => api.get<ExpenseDocument>(`/expenses/${id}/document`),
  create: (body: any) => api.post<BusinessExpense>('/expenses', body),
  update: (id: string, body: any) => api.patch<BusinessExpense>(`/expenses/${id}`, body),
  record: (id: string) => api.post<BusinessExpense>(`/expenses/${id}/record`, {}),
  void: (id: string) => api.post<BusinessExpense>(`/expenses/${id}/void`, {}),
  remove: (id: string) => api.delete(`/expenses/${id}`),
  // Scenario 40 Part 2 — outstanding balance for a person/party on a
  // Special Account type, shown before a CA-Liquidation amount is entered.
  /** The Special Accounts register — every named person a balance is
   * carried against, under the control account carrying it. */
  specialAccounts: (params?: { search?: string; accountId?: string }) =>
    api.get<SpecialAccountRegister>('/expenses/special-accounts', params),
  /** The Special Account control accounts (1-01-320 …) the caller's role may
   * use (Access Levels Part 2). */
  specialAccountControls: () =>
    api.get<{ id: string; number: string; name: string }[]>('/expenses/special-accounts/controls'),
  /** The names on one control account with their balances — the Expense
   * form's picker. Open to expense roles; the register above is not. */
  specialAccountOptions: (params: { accountId: string; search?: string }) =>
    api.get<SpecialAccountOption[]>('/expenses/special-accounts/options', params),
  /** Open a named balance under a control account, before anything has been
   * posted to it. */
  createSpecialAccount: (body: CreateSpecialAccountBody) =>
    api.post<SpecialAccountRow>('/expenses/special-accounts', body),
  /** One account's ledger — every debit and credit posted under that name.
   * Identified by (control account, name), not by id: the balances that
   * predate the register have no id of their own. */
  specialAccountLedger: (params: { accountId: string; name: string }) =>
    api.get<SpecialAccountLedger>('/expenses/special-accounts/ledger', params),
  getSpecialAccountBalance: (params: {
    specialAccountType: LiquidatableType
    employeeId?: string
    payee?: string
  }) => api.get<{ outstanding: number }>('/expenses/special-account-balance', params as any),
}

// ─── Employees (search-pick a Special Account expense payee) ──
export interface EmployeeLite {
  id: string
  employeeCode: string
  firstName: string
  lastName: string
  middleName?: string | null
  branch?: { id: string; name: string } | null
}
export const EmployeesApi = {
  // The Employees master-list page (src/app/.../accounting/employees) owns
  // GET /accounting/employees itself now — this picker's bounded,
  // active-only typeahead moved to its own sub-route so the two don't
  // collide.
  search: (search?: string) =>
    api.get<EmployeeLite[]>('/accounting/employees/search', search ? { search } : undefined),
}

// ============ Bank Accounts ============
export interface BankAccount {
  id: string
  name: string
  bankName: string
  accountNumber: string
  accountType: string
  currencyCode: string
  currentBalance: number
  isActive: boolean
  /** GL account this bank/fund posts to instead of the shared Default Cash/Bank mapping. */
  glAccountId?: string | null
  /** The fund's control-voucher series, e.g. PCFBCBN0926- — null when it has none. */
  voucherPrefix?: string | null
}
/** A bank account as the picker returns it: no balance. */
export type BankAccountOption = Pick<
  BankAccount,
  'id' | 'name' | 'bankName' | 'accountNumber' | 'accountType' | 'isActive'
>
// Scenario 42 — the itemized worksheet. sourceType/direction mirror the
// backend's BankReconciliationLineSourceType/Direction enums.
export type BankReconciliationLineSourceType =
  | 'AR_PAYMENT'
  | 'AP_PAYMENT'
  | 'CLEARING_SETTLEMENT'
  | 'FUND_TRANSFER_OUT'
  | 'FUND_TRANSFER_IN'
  /** Scenario 61 Part 6 — a cleared POS deposit, on its deposit date. */
  | 'POS_DEPOSIT'
  /** A recorded expense's (or payroll's) bank-paid row — a check until it clears. */
  | 'EXPENSE_PAYMENT'
export type BankReconciliationLineDirection = 'DEPOSIT' | 'WITHDRAWAL'

/**
 * Scenario 61 Part C — the bank side of a reconciliation. A checked line has
 * cleared (it is already in the statement balance); an unchecked one is
 * outstanding: deposits in transit are added, outstanding withdrawals and
 * checks subtracted. Mirrors the backend's adjustedStatementBalance().
 */
export function adjustedStatementBalance(
  statementBalance: number,
  lines: { checked: boolean; direction: BankReconciliationLineDirection; amount: number }[]
): number {
  return lines
    .filter((l) => !l.checked)
    .reduce(
      (bal, l) => (l.direction === 'DEPOSIT' ? bal + l.amount : bal - l.amount),
      statementBalance
    )
}

/**
 * Scenario 61 Part C — RECONCILED is never picked by hand: it is set only by
 * Mark Reconciled, which the backend refuses unless the difference is zero.
 * Until then a worksheet is In Progress (still a difference) or For Review
 * (zero — ready for someone to sign it off).
 */
export type ReconStatus = 'Reconciled' | 'For Review' | 'In Progress' | 'Draft'
export function reconStatus(
  reconciled: boolean,
  discrepancy: number,
  // An auto-created draft that does not have its statement balance yet.
  awaitingStatement = false
): ReconStatus {
  if (reconciled) return 'Reconciled'
  if (awaitingStatement) return 'Draft'
  return Math.abs(discrepancy) < 0.01 ? 'For Review' : 'In Progress'
}
export const RECON_STATUS_STYLE: Record<ReconStatus, string> = {
  Reconciled: 'text-emerald-700 font-medium',
  'For Review': 'text-blue-700 font-medium',
  'In Progress': 'text-amber-700 font-medium',
  Draft: 'text-purple-700 font-medium',
}
export interface BankReconciliationLine {
  id: string
  bankReconciliationId: string
  sourceType: BankReconciliationLineSourceType
  sourceId: string
  direction: BankReconciliationLineDirection
  amount: number
  date: string
  reference?: string | null
  checked: boolean
  /** Docket #61 — the day a ticked line cleared; null while unticked and on lines ticked before it existed. */
  clearedDate?: string | null
}
export interface BankReconciliation {
  id: string
  bankAccountId: string
  bankAccount?: BankAccount
  statementDate: string
  statementBalance: number
  systemBalance: number
  /** Persisted at Complete time only — null until then. */
  discrepancy?: number | null
  reconciled: boolean
  /** Made by the month-end job (or "Create drafts"), not typed in by a person. */
  autoCreated?: boolean
  /** True until the bank statement's closing balance is entered; the statement
   * balance is then a placeholder and Mark Reconciled is locked. */
  awaitingStatement?: boolean
  notes?: string | null
  reconciledAt?: string | null
  lines: BankReconciliationLine[]
  /** Only present on the single-worksheet GET — not the list endpoint. */
  pendingDeposits?: BankReconciliationLine[]
  pendingWithdrawals?: BankReconciliationLine[]
}
// One GL movement through a bank's own account — the drill-down rows behind
// the reconciliation worksheet's Discrepancy tile.
export interface BankLedgerEntry {
  id: string
  date: string
  reference?: string | null
  description?: string | null
  account?: { id: string; name: string; number?: string } | null
  debit: number
  credit: number
  balance: number | null
  journalEntryId?: string | null
  /** Scenario 61 Part C — CLEARED / OUTSTANDING for a reconciling item
   * (collection, check payment, settlement, transfer); null for anything
   * that isn't one (bank charges, adjusting entries, deposits…). */
  clearingStatus?: 'CLEARED' | 'OUTSTANDING' | null
}
export interface BankLedgerWindow {
  bankAccount: { id: string; name: string; glAccountId: string | null }
  // Null when the account has never been reconciled before, i.e. the window
  // opens at the start of its history.
  startDate: string | null
  endDate: string
  transactions: BankLedgerEntry[]
  totals: { debit: number; credit: number; net: number; count: number }
}
export const BankAccounts = {
  list: () => api.get<BankAccount[]>('/bank-accounts'),
  /** The bank-account picker (Access Levels Part 2): names and numbers, no
   * balances, limited to the accounts the caller's role may use. Opened by
   * every feature that picks a bank account, so it needs no Cash & Banking
   * permission. purpose 'expense-fund' narrows it to an expense's "Paid from". */
  options: (purpose?: 'expense-fund') =>
    api.get<BankAccountOption[]>('/bank-accounts/options', purpose ? { purpose } : undefined),
  get: (id: string) => api.get<BankAccount>(`/bank-accounts/${id}`),
  create: (body: any) => api.post<BankAccount>('/bank-accounts', body),
  update: (id: string, body: any) => api.patch<BankAccount>(`/bank-accounts/${id}`, body),
  remove: (id: string) => api.delete(`/bank-accounts/${id}`),
  listReconciliations: (bankAccountId?: string) =>
    api.get<BankReconciliation[]>(
      '/bank-accounts/reconciliations',
      bankAccountId ? { bankAccountId } : undefined
    ),
  createReconciliation: (body: {
    bankAccountId: string
    statementDate: string
    statementBalance: number
    notes?: string
  }) => api.post<BankReconciliation>('/bank-accounts/reconciliations', body),
  getReconciliationWorksheet: (id: string) =>
    api.get<BankReconciliation>(`/bank-accounts/reconciliations/${id}`),
  // Editing the statement date rebuilds the worksheet server-side (the
  // candidate list is generated from that cutoff), so re-read after saving.
  updateReconciliation: (
    id: string,
    body: { statementDate?: string; statementBalance?: number; notes?: string }
  ) => api.patch<BankReconciliation>(`/bank-accounts/reconciliations/${id}`, body),
  // `uncleared` counts the payments handed back to future worksheets when a
  // completed reconciliation is deleted.
  deleteReconciliation: (id: string) =>
    api.delete<{ deleted: boolean; uncleared: number }>(`/bank-accounts/reconciliations/${id}`),
  toggleReconciliationLine: (id: string, lineId: string, checked: boolean) =>
    api.patch<BankReconciliationLine>(`/bank-accounts/reconciliations/${id}/lines/${lineId}`, {
      checked,
    }),
  completeReconciliation: (id: string) =>
    api.post<any>(`/bank-accounts/reconciliations/${id}/complete`, {}),
  // The Discrepancy tile's drill-down: every GL movement through this bank
  // over the period. With no dates the server defaults to the day after the
  // previous reconciliation's statement date through this one's.
  getReconciliationTransactions: (id: string, params?: { startDate?: string; endDate?: string }) =>
    api.get<BankLedgerWindow>(`/bank-accounts/reconciliations/${id}/transactions`, params),
  /** Bank and Cash Accounts' balance drill-down: one account's posted lines,
   * without the General Ledger permission (a Branch Cashier's petty cash fund). */
  getTransactions: (id: string, params?: { startDate?: string; endDate?: string }) =>
    api.get<BankAccountTransactions>(`/bank-accounts/${id}/transactions`, params),
}
export interface BankAccountTransaction {
  id: string
  date: string
  reference: string | null
  description: string | null
  sourceDocumentNo: string | null
  debit: number
  credit: number
  balance: number | null
}
export interface BankAccountTransactions {
  account: BankAccount
  startDate: string | null
  endDate: string | null
  openingBalance: number
  totalIn: number
  totalOut: number
  closingBalance: number
  /** Newest first. */
  transactions: BankAccountTransaction[]
}

// ============ Fixed Assets ============
export interface FixedAsset {
  id: string
  assetCode: string
  name: string
  category?: string
  acquisitionDate: string
  acquisitionCost: number
  salvageValue: number
  usefulLifeMonths: number
  depreciationMethod: string
  accumulatedDepreciation: number
  bookValue: number
  status: string
  costCenter?: string
}
export const FixedAssets = {
  list: () => api.get<FixedAsset[]>('/fixed-assets'),
  get: (id: string) => api.get<FixedAsset>(`/fixed-assets/${id}`),
  create: (body: any) => api.post<FixedAsset>('/fixed-assets', body),
  update: (id: string, body: any) => api.patch<FixedAsset>(`/fixed-assets/${id}`, body),
  remove: (id: string) => api.delete(`/fixed-assets/${id}`),
  runDepreciation: () => api.post<any>('/fixed-assets/run-depreciation', {}),
}

// ============ Recurring Entries ============
export interface RecurringEntry {
  id: string
  name: string
  description?: string
  frequency: string
  startDate: string
  endDate?: string
  nextRunDate: string
  template: any
  isActive: boolean
  lastRunAt?: string
}
export const RecurringEntries = {
  list: () => api.get<RecurringEntry[]>('/recurring-entries'),
  get: (id: string) => api.get<RecurringEntry>(`/recurring-entries/${id}`),
  create: (body: any) => api.post<RecurringEntry>('/recurring-entries', body),
  update: (id: string, body: any) => api.patch<RecurringEntry>(`/recurring-entries/${id}`, body),
  remove: (id: string) => api.delete(`/recurring-entries/${id}`),
  runNow: (id: string) => api.post<any>(`/recurring-entries/${id}/run`, {}),
}

// ============ Fiscal Periods (ACC-25 period close) ============
export type FiscalPeriodStatus = 'OPEN' | 'SOFT_CLOSED' | 'HARD_CLOSED'
export type ChecklistKey =
  | 'bankReconciliation'
  | 'arAgingReview'
  | 'apAgingReview'
  | 'fixedAssetDepreciation'
  | 'accruals'
  | 'taxAccruals'
  | 'taxCodeExceptions'

export interface ChecklistItem {
  done: boolean
  completedAt?: string | null
  completedBy?: string | null
}
export type Checklist = Partial<Record<ChecklistKey, ChecklistItem>>

export interface FiscalPeriod {
  id: string
  name: string
  startDate: string
  endDate: string
  status?: FiscalPeriodStatus
  softClosedAt?: string | null
  softClosedBy?: string | null
  isLocked: boolean
  lockedAt?: string | null
  lockedBy?: string | null
  closeChecklist?: Checklist | null
  notes?: string | null
}

export interface PeriodReopenLog {
  id: string
  fiscalPeriodId: string
  reopenedAt: string
  reopenedBy: string
  reason: string
  previousStatus: FiscalPeriodStatus
}

export interface ChecklistStatus {
  checklist: Checklist
  completed: number
  total: number
  complete: boolean
}

export const CHECKLIST_LABELS: Record<ChecklistKey, string> = {
  bankReconciliation: 'Bank reconciliation',
  arAgingReview: 'AR aging review',
  apAgingReview: 'AP aging review',
  fixedAssetDepreciation: 'Fixed asset depreciation',
  accruals: 'Accruals',
  taxAccruals: 'Tax accruals',
  taxCodeExceptions: 'Tax code exceptions reviewed',
}

export const FiscalPeriods = {
  list: () => api.get<FiscalPeriod[]>('/fiscal-periods'),
  create: (body: any) => api.post<FiscalPeriod>('/fiscal-periods', body),
  softClose: (id: string) => api.post<FiscalPeriod>(`/fiscal-periods/${id}/soft-close`, {}),
  hardClose: (id: string) => api.post<FiscalPeriod>(`/fiscal-periods/${id}/hard-close`, {}),
  reopen: (id: string, reason: string) =>
    api.post<FiscalPeriod>(`/fiscal-periods/${id}/reopen`, { reason }),
  getReopenLogs: (id: string) => api.get<PeriodReopenLog[]>(`/fiscal-periods/${id}/reopen-logs`),
  getChecklist: (id: string) => api.get<ChecklistStatus>(`/fiscal-periods/${id}/checklist`),
  setChecklistItem: (id: string, key: ChecklistKey, done: boolean) =>
    api.patch<FiscalPeriod>(`/fiscal-periods/${id}/checklist/${key}`, { done }),
  // Legacy
  lock: (id: string) => api.post<FiscalPeriod>(`/fiscal-periods/${id}/hard-close`, {}),
  unlock: (id: string) => api.post<FiscalPeriod>(`/fiscal-periods/${id}/unlock`, {}),
  remove: (id: string) => api.delete(`/fiscal-periods/${id}`),
}

// ============ Tax Codes (Scenario 69 Part C) ============
export type TaxCodeType =
  | 'OUTPUT_VAT'
  | 'INPUT_VAT'
  | 'EWT_PAYABLE'
  | 'CWT_RECEIVABLE'
  | 'WTC'
  | 'OTHER'
export type TaxBaseRule =
  | 'GROSS'
  | 'VAT_EXCLUSIVE'
  | 'VAT_INCLUSIVE_EXTRACT'
  | 'NET_OF_VAT'
  | 'FIXED'
  | 'VARIABLE'
export type TaxCodeVersionStatus = 'CURRENT' | 'UPCOMING' | 'ENDED'
/** One VERSION of a tax code. A rate change is a new version with a later
 * effectiveFrom, so a transaction keeps the rate in force on its own date. */
export interface TaxCode {
  id: string
  code: string
  name: string
  taxType: TaxCodeType
  /** Percent, not a fraction: 12 means 12%. */
  ratePercent: number
  baseRule: TaxBaseRule
  atc: string | null
  /** The AccountMapping key the tax posts to; null = posts no tax. */
  accountMappingKey: string | null
  description: string | null
  isDefault: boolean
  requiresApproval: boolean
  /** Same on every version of a code. */
  isActive: boolean
  /** YYYY-MM-DD */
  effectiveFrom: string
  effectiveTo: string | null
  status: TaxCodeVersionStatus
  createdAt: string
  updatedAt: string
}
export interface TaxCodeListItem extends TaxCode {
  versionCount: number
  /** The change already scheduled after this version, if any. */
  next: { id: string; ratePercent: number; effectiveFrom: string } | null
}
export interface TaxCodeInput {
  code: string
  name: string
  taxType: TaxCodeType
  ratePercent: number
  baseRule: TaxBaseRule
  atc?: string | null
  accountMappingKey?: string | null
  description?: string | null
  isDefault?: boolean
  requiresApproval?: boolean
  isActive?: boolean
  effectiveFrom: string
  effectiveTo?: string | null
}
/** What can change on an existing version — the rate and dates cannot. */
export interface TaxCodeEdit {
  name?: string
  description?: string | null
  atc?: string | null
  accountMappingKey?: string | null
  isDefault?: boolean
  requiresApproval?: boolean
  /** Applies to every version of the code. */
  isActive?: boolean
}
/** What a picker needs of a code: the version in force today, active codes only. */
export interface TaxCodeOption {
  code: string
  name: string
  taxType: TaxCodeType
  /** Percent, not a fraction: 5 means 5%. */
  ratePercent: number
  baseRule: TaxBaseRule
  accountMappingKey: string | null
  requiresApproval: boolean
  isDefault: boolean
}
export const TaxCodes = {
  list: (params?: {
    type?: TaxCodeType
    search?: string
    includeInactive?: boolean
    asOf?: string
  }) => api.get<TaxCodeListItem[]>('/tax-codes', params),
  // Scenario 69 Part D — readable by whoever picks a code (supplier, AP bill and
  // receiving screens), not just the people who maintain the master.
  options: (type?: TaxCodeType) => api.get<TaxCodeOption[]>('/tax-codes/options', { type }),
  history: (code: string) => api.get<TaxCode[]>(`/tax-codes/by-code/${encodeURIComponent(code)}`),
  get: (id: string) => api.get<TaxCode>(`/tax-codes/${id}`),
  // Posting a code that already exists adds a NEW VERSION of it.
  create: (body: TaxCodeInput) => api.post<TaxCode>('/tax-codes', body),
  update: (id: string, body: TaxCodeEdit) => api.patch<TaxCode>(`/tax-codes/${id}`, body),
}

// ============ Account Mapping ============
export interface AccountMapping {
  key: string
  label: string
  description?: string
  accountId?: string | null
}
export const AccountMappings = {
  list: () => api.get<AccountMapping[]>('/account-mapping'),
  setOne: (key: string, accountId: string | null) =>
    api.patch<AccountMapping>(`/account-mapping/${key}`, { accountId }),
  setBulk: (mappings: { key: string; accountId: string | null }[]) =>
    api.post<AccountMapping[]>('/account-mapping/bulk', { mappings }),
}

// ============ COA Seed ============
export const COASeed = {
  seedPH: () =>
    api.post<{ created: number; skipped: number; total: number; mappingsConfigured: number }>(
      '/coa-seed/ph',
      {}
    ),
}

// ============ Bank Adjusting ============
export const BankAdjusting = {
  create: (body: {
    bankAccountId: string
    type: 'BANK_CHARGE' | 'INTEREST_INCOME'
    amount: number
    date: string
    description?: string
    // Scenario 61 Part C — printed on the adjusting entry's voucher.
    voucherControlNo: string
  }) => api.post<any>('/bank-accounts/adjusting-entry', body),
}

// Scenario 61 Part C — printable Journal Voucher for any journal entry
// (bank adjusting entries, unidentified bank credits, reprints).
export const JournalVouchers = {
  getDocument: (journalEntryId: string) =>
    api.get<unknown>(`/journal-entries/${journalEntryId}/document`),
}

// Scenario 40 Gap 5 — inter-account transfer (e.g. funding a Petty Cash
// Fund / the Revolving Fund from the main operating account).
// Scenario 61 — Inter-Account Transfer (formerly "Fund Transfer"). Now a
// persisted record with a history, a voucher, and a limited edit.
export type FundTransferBank = Pick<
  BankAccount,
  'id' | 'name' | 'bankName' | 'accountNumber' | 'accountType'
>

export type FundTransferStatus = 'POSTED' | 'VOID'
// Scenario 72 Part 3 — derived by the backend from the clearing date.
export type FundTransferClearingStatus = 'pending' | 'cleared' | 'void'

export interface FundTransfer {
  id: string
  transferNumber: string
  date: string
  clearingDate: string | null
  // Scenario 72 — a void transfer keeps its row; its journal entry is reversed.
  status: FundTransferStatus
  clearingStatus: FundTransferClearingStatus
  // Scenario 72 Part 6 — the branch / location responsible; null = head office.
  branchId: string | null
  branch?: { id: string; name: string; code?: string | null } | null
  voidedAt: string | null
  voidedById: string | null
  voidReason: string | null
  sourceBankAccountId: string
  destinationBankAccountId: string
  sourceBankAccount: FundTransferBank
  destinationBankAccount: FundTransferBank
  amount: number
  reference: string | null
  description: string | null
  journalEntryId: string | null
  createdById: string | null
  sourceClearedAt: string | null
  destinationClearedAt: string | null
  // Detail only.
  sourceClearedInReconciliation?: { id: string; statementDate: string } | null
  destinationClearedInReconciliation?: { id: string; statementDate: string } | null
  journalEntry?: { id: string; code: string; status: string } | null
  createdAt: string
}

export const BankTransfers = {
  create: (body: {
    sourceBankAccountId: string
    destinationBankAccountId: string
    amount: number
    date: string
    clearingDate?: string
    reference?: string
    description?: string
    branchId?: string
  }) => api.post<FundTransfer>('/bank-accounts/transfer', body),
  list: (params?: {
    bankAccountId?: string
    startDate?: string
    endDate?: string
    search?: string
    status?: FundTransferClearingStatus
    branchId?: string
  }) => api.get<FundTransfer[]>('/bank-accounts/transfers', params),
  get: (id: string) => api.get<FundTransfer>(`/bank-accounts/transfers/${id}`),
  // Anyone who may transfer can change the clearing date and the reference once
  // posted (null clears a field). The rest is the Business Owner's, with a reason:
  // the journal entry is reversed and posted again.
  update: (
    id: string,
    body: {
      clearingDate?: string | null
      reference?: string | null
      date?: string
      amount?: number
      sourceBankAccountId?: string
      destinationBankAccountId?: string
      description?: string | null
      branchId?: string | null
      editReason?: string
    }
  ) => api.patch<FundTransfer>(`/bank-accounts/transfers/${id}`, body),
  getDocument: (id: string) => api.get<unknown>(`/bank-accounts/transfers/${id}/document`),
  // Scenario 72 — reverses the transfer's journal entry; the reason is required.
  void: (id: string, reason: string) =>
    api.post<FundTransfer>(`/bank-accounts/transfers/${id}/void`, { reason }),
}

// ============ Clearing Settlements & Unidentified Bank Credits (Scenario 38 Gap 1) ============
export type ClearingSettlementType = 'card' | 'ewallet' | 'bank_transfer' | 'tpf'

export interface ClearingSettlement {
  id: string
  clearingType: ClearingSettlementType
  tpfProviderId?: string | null
  tpfProvider?: { id: string; name: string } | null
  bankAccountId: string
  bankAccount?: BankAccount
  amount: number
  feeAmount: number
  referenceNo?: string | null
  settledAt: string
  journalEntryId?: string | null
  createdAt: string
}

export interface UnidentifiedBankCredit {
  id: string
  bankAccountId: string
  bankAccount?: BankAccount
  amount: number
  creditDate: string
  bankRef?: string | null
  voucherControlNo?: string | null
  status: 'unmatched' | 'reclassified'
  reclassifiedNote?: string | null
  reclassifiedAt?: string | null
  journalEntryId?: string | null
  reclassJournalEntryId?: string | null
  createdAt: string
}

export const ClearingSettlements = {
  list: (filters?: { clearingType?: ClearingSettlementType; tpfProviderId?: string }) =>
    api.get<ClearingSettlement[]>('/bank-accounts/clearing-settlements', filters as any),
  record: (body: {
    bankAccountId: string
    clearingType: ClearingSettlementType
    tpfProviderId?: string
    amount: number
    feeAmount?: number
    referenceNo?: string
    settledAt: string
  }) => api.post<ClearingSettlement>('/bank-accounts/clearing-settlements', body),
  activeTpfProviders: () => api.get<{ id: string; name: string }[]>('/bank-accounts/tpf-providers'),
}

// ============ Unapplied Customer Collections (Scenario 38 Gap 4) ============
export type UnappliedCollectionStatus = 'UNMATCHED' | 'APPLIED' | 'REFUNDED'

export interface UnappliedCustomerCollection {
  id: string
  customerId: string
  customer?: { id: string; name: string; customerCode?: string | null }
  branchId: string
  branch?: { id: string; name: string; code?: string | null }
  amount: number
  unappliedAmount: number
  paymentMethod?: string | null
  reference?: string | null
  notes?: string | null
  status: UnappliedCollectionStatus
  journalEntryId?: string | null
  createdAt: string
}

export const UnappliedCollections = {
  list: (filters?: {
    status?: UnappliedCollectionStatus
    customerId?: string
    branchId?: string
  }) => api.get<UnappliedCustomerCollection[]>('/accounting/unapplied-collections', filters as any),
  get: (id: string) =>
    api.get<UnappliedCustomerCollection>(`/accounting/unapplied-collections/${id}`),
  record: (body: {
    customerId: string
    amount: number
    paymentMethod?: string
    reference?: string
    notes?: string
    branchId?: string
  }) => api.post<UnappliedCustomerCollection>('/accounting/unapplied-collections', body),
  apply: (id: string, body: { arInvoiceId: string; amount?: number; paymentDate?: string }) =>
    api.post<UnappliedCustomerCollection>(`/accounting/unapplied-collections/${id}/apply`, body),
  refund: (id: string, body: { amount?: number; reason?: string }) =>
    api.post<UnappliedCustomerCollection>(`/accounting/unapplied-collections/${id}/refund`, body),
}

export const UnidentifiedBankCredits = {
  list: (status?: 'unmatched' | 'reclassified') =>
    api.get<UnidentifiedBankCredit[]>(
      '/bank-accounts/unidentified-bank-credits',
      status ? { status } : undefined
    ),
  record: (body: { bankAccountId: string; amount: number; creditDate: string; bankRef?: string }) =>
    api.post<UnidentifiedBankCredit>('/bank-accounts/unidentified-bank-credits', body),
  reclassify: (id: string, body: { targetType: ClearingSettlementType; tpfProviderId?: string }) =>
    api.post<UnidentifiedBankCredit>(
      `/bank-accounts/unidentified-bank-credits/${id}/reclassify`,
      body
    ),
}

// ============ Helpers ============

/**
 * Cash still owed to the supplier on an AP bill.
 *
 * Mirrors apOutstanding() in the backend's
 * accounting/shared/invoice-status.util.ts — keep the two in step.
 *
 * withholdingAmount is not a payment: at receive() it moves from Accounts
 * Payable to WHT Payable and is remitted to the BIR, so the supplier can claim
 * that much less while no cash leaves the business. It used to be folded into
 * amountPaid, which made an untouched invoice display "Paid ₱300 · PARTIAL".
 *
 * ARInvoice is deliberately not symmetric — there the customer withholds from
 * us and remits on our behalf, which genuinely settles the receivable — so
 * this helper is AP-only.
 */
export function apOutstanding(bill: {
  totalAmount?: number | null
  amountPaid?: number | null
  withholdingAmount?: number | null
}): number {
  return (bill.totalAmount ?? 0) - (bill.withholdingAmount ?? 0) - (bill.amountPaid ?? 0)
}

export function fmtMoney(n: number | string | undefined | null): string {
  if (n === null || n === undefined || n === '') return '—'
  const v = typeof n === 'string' ? Number(n) : n
  if (Number.isNaN(v)) return String(n)
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(v)
}
export function fmtDate(d: string | Date | undefined | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: MANILA_TZ,
  })
}
