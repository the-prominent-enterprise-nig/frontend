// POS Terminal
export type PosTerminalStatus = 'active' | 'inactive'

export interface PosTerminal {
  id: string
  terminalCode: string
  name: string
  branchId: string
  status: PosTerminalStatus
  description?: string | null
  createdAt: string
  updatedAt: string
  branch?: { id: string; name: string }
  /** Scenario 60 — set when this terminal sells at a caravan; `branchId` is then its host. */
  caravanBranchId?: string | null
  caravanBranch?: {
    id: string
    name: string
    isTemporary?: boolean
    eventName?: string | null
    addressLine1?: string | null
  } | null
}

// Cashier Terminal Access
export interface CashierTerminalAccess {
  id: string
  userId: string
  terminalId: string
  createdAt: string
  user: { id: string; name: string | null; email: string | null }
}

export interface CreateTerminalInput {
  terminalCode: string
  name: string
  branchId: string
  status?: PosTerminalStatus
  description?: string
}

export interface UpdateTerminalInput {
  name?: string
  branchId?: string
  status?: PosTerminalStatus
  description?: string
}

// POS Session
export type PosSessionStatus = 'open' | 'closed' | 'handed_over'

export interface PosSession {
  id: string
  terminalId: string
  cashierId: string
  openedAt: string
  openingCash: number
  closedAt?: string | null
  declaredClosingCash?: number | null
  expectedClosingCash?: number | null
  cashVariance?: number | null
  /**
   * Scenario 53 Part 1 — the closing record. Null on every session closed
   * before that migration, and on any still open, so the detail view must
   * treat absence as "not recorded" rather than zero.
   */
  denominationBreakdown?: Record<string, number> | null
  closingNotes?: string | null
  tenderBreakdown?: Record<string, number> | null
  /** Returned by close only — the session's last sale (null when it sold
   * nothing). The Daily Collection report files the session on that day. */
  lastSaleAt?: string | null
  handedOverTo?: string | null
  /** Past date mode: set ('YYYY-MM-DDT00:00:00.000Z') on a Late Entry session,
   * opened for a past business date that had no session. Null otherwise. */
  lateEntryDate?: string | null
  status: PosSessionStatus
  createdAt: string
  updatedAt: string
  terminal?: PosTerminal
  cashier?: { id: string; name: string; email: string }
  _count?: { transactions: number }
}

export interface OpenSessionInput {
  terminalId: string
  openingCash: number
  notes?: string
  cashierId?: string
}

export interface CloseSessionInput {
  declaredClosingCash: number
  notes?: string
  denominationBreakdown?: Record<string, number>
  /** Scenario 38 Gap 3 — required only when declaredClosingCash differs from
   *  the accounting-expected amount; posts the shortage/overage to the GL. */
  managerOverride?: boolean
  managerUserId?: string
}

/**
 * Scenario 53 Part 3 — cash taken this shift, for the close screen's
 * read-only panel. Sales cash only: the opening float, cash drops and petty
 * cash are excluded, so this is what the shift rang up, not what the drawer
 * should hold.
 */
export interface SessionTenderSummary {
  sessionId: string
  status: PosSessionStatus
  totalCash: number
  /**
   * Per-tender non-cash totals, keyed by PosPaymentMethod. The client's own
   * requirement: "the online payment (gcash, bank, etc.) should be displayed
   * and cannot be edited".
   */
  nonCash: Record<string, number>
  totalNonCash: number
  totalTaken: number
  /** Collections taken over the counter on the session, on any tender — MIs
   *  and delivery fees. Cash ones are already in the expected drawer. */
  collections?: SessionCollection[]
  totalCollections?: number
  /** What third-party financiers owe on the shift's sales, by provider
   *  (Tonik, Skyro, Salmon). Not taken at the counter, so in no total above. */
  tpf?: Record<string, number>
  totalTpf?: number
  /** Cash turned over from another branch and acknowledged into this drawer.
   *  Already in the expected drawer; banked with the session. */
  turnovers?: SessionTurnover[]
  totalTurnoversIn?: number
  /** Cash New Receipts the cashier recorded while this drawer was open.
   *  Already in the expected drawer; banked with the session. */
  newReceipts?: SessionNewReceipt[]
  totalNewReceiptsCash?: number
  /** Sales paid from customers' deposits (Docket #104): in the shift's sales,
   *  but no money was taken for them, so in no total above. */
  customerDeposits?: number
}

export interface SessionNewReceipt {
  id: string
  number: string | null
  payerName: string
  amount: number
}

export interface SessionTurnover {
  id: string
  /** The ACK number. */
  number: string | null
  /** 'Turnover from Libertad Caravan'. */
  from: string
  amount: number
}

export interface SessionCollection {
  id: string
  /** The booklet CR the cashier wrote, or the system CR number when none was keyed in. */
  number: string | null
  customerName: string | null
  /** Read as the Daily Collection Report does. Never a down payment: a DP is a
   * tender on its sale, under "Also taken this shift". */
  kind: 'Delivery fee' | 'FP' | 'FMI' | 'MI'
  /** Same shape as the nonCash keys: 'cash', 'qr::Maya', 'check', … */
  tenderKey: string
  isCash: boolean
  amount: number
}

export interface SessionReconciliation {
  sessionId: string
  openingCash: number
  expectedClosingCash: number
  declaredClosingCash: number
  cashVariance: number
  paymentBreakdown: Record<string, number>
  /**
   * Scenario 53 Part 2 — these were always returned by the backend but never
   * declared here, so the close screen couldn't show the sales context behind
   * a variance even though it had it in hand.
   */
  totalSales: number
  totalRefunds: number
  netSales: number
  transactionCount: number
  /** Scenario 61 — SI numbers of the session's completed sales, in order. */
  invoiceNumbers?: string[]
  totalCashDrops: number
  totalPettyCashIn: number
  totalPettyCashOut: number
  /**
   * Scenario 53 Part 5b — installment collections taken over the counter on
   * this session. Part of the drawer, and part of why expected cash can
   * exceed the shift's own sales.
   */
  totalCollectionsCash: number
  /** Cash turned over from another branch, acknowledged into this drawer. */
  totalTurnoversIn?: number
  /** Cash New Receipts recorded into this drawer while it was open. */
  totalNewReceiptsCash?: number
  /** Cash already paid on sales still waiting for approval. */
  totalHeldSalesCash?: number
  /** Every transaction rung up on the shift, voids and refunds included. */
  transactions?: ShiftTransaction[]
}

export interface ShiftTransaction {
  id: string
  /** The SI / DR number, or the transaction number when it has none. */
  docNo: string
  occurredAt: string
  transactionType: string
  invoiceType: string | null
  status: string
  customerName: string | null
  totalAmount: number
  /** Keyed like SessionTenderSummary.nonCash: 'cash', 'card::BDO', 'tpf', … */
  tenders: { key: string; amount: number }[]
}

export interface SalesSummary {
  date: string
  totalSales: number
  totalRefunds: number
  netSales: number
  transactionCount: number
}

// Payment Method Configuration
export type PaymentMethodType = 'standard' | 'custom'

export interface PaymentMethodConfig {
  id: string
  key: string | null
  name: string
  label: string
  type: PaymentMethodType
  isEnabled: boolean
  displayOrder: number
  glAccountId: string | null
  referenceFieldLabel: string | null
  referenceFieldRegex: string | null
  referenceIsRequired: boolean
  /** Named sub-choices (Scenario 37) — POS Terminal for card, bank for
   * bank_transfer, gateway for qr. Empty for methods with no sub-choice. */
  options: PaymentMethodOption[]
}

export interface PaymentMethodOption {
  id: string
  paymentMethodConfigId: string
  name: string
  isEnabled: boolean
  displayOrder: number
  /** The account a payment through this option debits (e.g. Maya's own clearing
   * account). Null = the payment method's own account. */
  glAccountId?: string | null
}

export interface CreateCustomPaymentMethodInput {
  name: string
  label: string
  referenceFieldLabel?: string
  referenceFieldRegex?: string
  referenceIsRequired?: boolean
  glAccountId?: string
}

// POS Transaction
export type PosTransactionType = 'sale' | 'refund' | 'exchange'
export type PosTransactionStatus = 'completed' | 'voided'
// 'charge' is no longer selectable from checkout (dropped in favor of Pay
// Now/Installment) — kept in the type only because historical transactions
// still carry it.
/** Mirrors the Prisma PosInvoiceType enum. 'charge' is retired from checkout
 * but kept for historical rows; 'mixed' is PosTransaction-level only — set when
 * a cart's lines don't all agree on one mode — and is never a line's own value. */
export type PosInvoiceType = 'cash' | 'charge' | 'installment' | 'mixed'
// 'gcash'/'maya' are no longer offered from checkout (superseded by 'qr',
// Scenario 37) — kept in the type only because historical transactions still
// carry them.
export type PosPaymentMethod =
  | 'cash'
  | 'card'
  | 'gcash'
  | 'maya'
  | 'gift_card'
  | 'store_credit'
  | 'loyalty_points'
  | 'bank_transfer'
  | 'tpf'
  | 'qr'
  | 'custom'
  // Docket NIG #104 — the customer's unapplied deposit used as payment at
  // Checkout. Only the server creates it (POST /pos/transactions/:id/customer-deposit);
  // never a configurable method.
  | 'customer_deposit'

// Which financing an installment line runs on: NIG's own underwriting
// (inhouse, the default) or an outside financing company that pays NIG in
// full at time of sale (tpf) — no local CreditApplication/PromissoryNote.
export type InstallmentProvider = 'inhouse' | 'tpf'

// Cosmetic sub-choice under a 'cash'-mode line — how the customer intends
// to pay, for receipt/reporting only. Never affects the PAYMENT section.
export type PayNowMethod = 'cash' | 'credit_card'

export interface BranchPaymentMethod extends PaymentMethodConfig {
  isOverridden: boolean
  tenantEnabled: boolean
}

export interface BranchPaymentMethodsResponse {
  data: BranchPaymentMethod[]
  meta: { branchId: string; branchName: string }
}

export interface BranchReceiptConfig {
  logoUrl: string | null
  headerText: string | null
  footerText: string | null
  overrides: { logoUrl: boolean; headerText: boolean; footerText: boolean }
}

export interface BranchReceiptConfigResponse {
  data: BranchReceiptConfig
  meta: { branchId: string; branchName: string }
}

export interface PosTransactionLine {
  id: string
  itemId: string
  itemName: string
  sku?: string | null
  quantity: number
  unitPrice: number
  discountAmount: number
  taxAmount: number
  lineTotal: number
  notes?: string | null
  serialNumber?: string | null
  secondarySerialNumber?: string | null
  invoiceType?: PosInvoiceType
  installmentProvider?: InstallmentProvider | null
  payNowMethod?: PayNowMethod | null
  /** Resolved from this line's own financingTerm — only set on installment
   * lines, and only by endpoints that include it (findOne, getCustomerHistory). */
  termMonths?: number | null
  /** The Price Use (WIP / CR-BR / SSC…) this line was priced under — set by
   * findOne only. */
  priceUseName?: string | null
  priceUseTypeId?: string | null
  /** A freebie or tie-up — a ₱0 line given with a sold item. */
  promoTag?: 'freebie' | 'tie_up' | null
  /** The caravan this line's unit was sold out of. A caravan sale rung on its
   * host's own counter is a caravan sale by this alone. The caravan's details
   * come with the Transactions list. */
  caravanBranchId?: string | null
  caravanBranch?: PosTerminal['caravanBranch']
}

export interface PosPayment {
  id: string
  paymentMethod: PosPaymentMethod
  amount: number
  referenceNumber?: string | null
  checkNumber?: string | null
  giftCardId?: string | null
  /** The bank / gateway / biller the cashier picked, where the method has any. */
  paymentMethodOption?: { name: string } | null
  /** The POS payment method config and option rung up (Accounting's edit). */
  paymentMethodConfigId?: string | null
  paymentMethodOptionId?: string | null
  createdAt: string
}

/** Scenario 71 — a sale's exception in words: the price override per line, the
 * reason and note the cashier gave, and whether the credit application was
 * waived or the terms typed by hand. Null/absent when the sale had none. */
export interface PosExceptionLine {
  itemName: string
  quantity: number
  /** Null when no price list covered the item. */
  listUnitPrice: number | null
  unitPrice: number
  /** Discount granted, in pesos (negative when raised above list); null with no list price. */
  difference: number | null
}

/** Scenario 71 — what a credit application override looked like when the sale
 * posted: the application, what it covered, what was sold and the difference. */
export interface CreditApplicationOverrideSnapshot {
  applicationId: string
  applicationNumber: string
  /** The application's status then, e.g. 'approved', 'draft', 'under_investigation'. */
  applicationStatus: string
  applicationItems: string[]
  soldItems: string[]
  missing: string[]
  extra: string[]
}

export interface PosExceptionSummary {
  reason: string | null
  note: string | null
  creditApplicationWaived: boolean
  /** The credit application was overridden, and what differed. */
  creditOverride?: CreditApplicationOverrideSnapshot | null
  typedTerms: boolean
  overriddenBy: string | null
  lines: PosExceptionLine[]
}

/** Docket NIG #121 — the two kinds of tax a customer can withhold at the register. */
export type SaleWithholdingType = 'income_tax' | 'vat'

/** One tax the customer withheld, as the server kept it. */
export interface SaleWithholdingEntry {
  type: SaleWithholdingType
  /** Percent, e.g. 2 for 2%. */
  rate: number
  taxBase: number
  amount: number
  /** The installment schedule whose down payment it came off. */
  installmentScheduleId?: string
}

export interface PosTransaction {
  id: string
  transactionNumber: string
  /** Scenario 71 — see PosExceptionSummary. */
  exception?: PosExceptionSummary | null
  /** Scenario 71 — what the credit check would have said (over the limit, an
   * overdue balance), kept on an in-house installment sale because it posts
   * without a manager seeing it. */
  creditWarnings?: string[] | null
  sessionId: string
  transactionType: PosTransactionType
  invoiceType?: PosInvoiceType
  customerId?: string | null
  /** The customer's name, on the transactions list — so a screen never has to
   * look it up in a page of the customer list (which is 235,000 long). */
  customerName?: string | null
  promoCodeId?: string | null
  subtotal: number
  discountTotal: number
  taxTotal: number
  totalAmount: number
  vatableAmount?: number | null
  vatExemptAmount?: number | null
  zeroRatedAmount?: number | null
  taxRoundingAdjustment?: number | null
  scPwdDiscountType?: 'SC' | 'PWD' | null
  scPwdIdNumber?: string | null
  scPwdName?: string | null
  scPwdDiscountTotal?: number | null
  currency: string
  fxRate?: number | null
  isTaxExempt: boolean
  /** Scenario 69 Part F — the sale's output VAT class (VAT-OUT-12,
   * VAT-OUT-0ZR or VAT-OUT-EXEMPT). Null on a sale from before classification
   * existed: read it as VAT-OUT-12, or VAT-OUT-EXEMPT when isTaxExempt. */
  outputVatCode?: string | null
  /** Docket NIG #121 — tax the customer withheld from this sale (BIR 2307):
   * up to two {type, rate, taxBase, amount}. totalAmount stays gross; the
   * customer pays totalAmount − withholdingTotal. Absent / empty = none. */
  withholdings?: SaleWithholdingEntry[] | null
  /** Sum of withholdings. Arrives as a string (Prisma Decimal) — Number() it. */
  withholdingTotal?: number | string | null
  /** The certificate / reference a zero-rated or exempt sale rests on. */
  taxExemptionRef?: string | null
  /** The manager who approved a zero-rated or exempt sale, and their name. */
  outputVatApprovedBy?: string | null
  outputVatApprovedByName?: string | null
  /** Scenario 69 Part I — the class when it was changed from the one the sale
   * started on, with why, who and when. Null when it was not. */
  taxOverride?: import('@/src/libs/tax/tax-override').TaxOverrideEntry[] | null
  isOfflineSynced?: boolean
  status: PosTransactionStatus
  occurredAt: string
  createdAt: string
  journalEntryId?: string | null
  arInvoiceId?: string | null
  /** Sales Invoice number — optional, free-text, once per whole transaction
   * (not per payment/tender like the per-payment CR/referenceNumber). */
  salesInvoiceNumber?: string | null
  /** Delivery Receipt number — same once-per-transaction convention as
   * salesInvoiceNumber above. */
  deliveryReceiptNumber?: string | null
  /** Scenario 66 — who receives the delivery; set only on a sale for delivery. */
  deliverTo?: string | null
  deliveryAddress?: string | null
  deliveryBarangayCode?: string | null
  /** Never part of totalAmount — collected on its own collection receipt. */
  deliveryFee?: number | string | null
  deliveryFeeReferenceNumber?: string | null
  /** The fee's own receipt: its tender, system number, and whether a void
   * cancelled it. Null when there is no fee. */
  deliveryFeeCollectionReceipt?: {
    id?: string
    number: string | null
    reference: string | null
    method: 'CASH' | 'CARD' | 'CHECK' | 'BANK_TRANSFER' | 'QR' | null
    amount: number
    cancelledAt: string | null
    /** The tender's details, as the sale's payments carry them. */
    checkNumber?: string | null
    bankTransferVerifiedAtRegister?: boolean
    cardTxnMode?: PosCardTxnMode | null
    cardInstallmentTerm?: number | null
    paymentMethodOption?: { name: string } | null
  } | null
  sellingAgent?: { id: string; name: string; email: string } | null
  lines?: PosTransactionLine[]
  payments?: PosPayment[]
  session?: PosSession
  invoices?: PosTransactionInvoice[]
  tpfProviderId?: string | null
  tpfReferenceNumber?: string | null
  tpfApprovedAmount?: number | null
  /** Scenario 60 — true when this sale is an Employee Appliance Loan (no
   * down payment, no credit application). Server-verified against the
   * customer's own customerType, never taken from the request alone. */
  isEmployeeApplianceLoan?: boolean | null
  /** HR's own approval reference for the employee appliance loan — set
   * whenever isEmployeeApplianceLoan is true. */
  hrApplianceLoanApplicationNumber?: string | null
  /** Scenario 67 — true when this sale is an X-Deal (barter): inhouse
   * installment, no down payment, no credit application; accounting clears
   * its balance with an X-Deal credit memo. */
  isXDeal?: boolean | null
  /** The barter agreement / counterparty reference, set whenever isXDeal is
   * true. */
  xDealReference?: string | null
  /** Present on create()/findOne() — one per distinct financing term used in
   * the cart. Used to split the down payment's tendered rows across
   * schedules via addPayment's installmentScheduleId. */
  installmentSchedules?: { id: string; downPayment: number }[]
  /** Docket NIG #123 — the VIP coupon on this sale. The amount arrives as a
   * string (Prisma Decimal) — Number() it. */
  vipCouponAmount?: number | string
  vipCouponScheduleId?: string | null
  vipCouponSerial?: { serial: string } | null
  /** Set by GET /pos/transactions/:id only: the installment account figures
   * printed beside the receipt. Null for a sale that opened no account
   * (cash, charge, partner financing). */
  accountSummary?: PosSaleAccountSummary | null
  /** Set by GET /pos/transactions/:id for a sale with no installment account
   * (cash, charge, TPF): its recorded commission and SMI, read the same way
   * as the account summary's. Null when the viewer may not read agents. */
  saleCommission?: { commission: number; smi: number } | null
  /** Docket #49 (Nov 16): what each item row carries of the Credit, CM and SMI
   * the sale recorded, keyed by line id — the Items table's columns, which add
   * up to the Agent and credit card. `commissions` and `smis` are null when the
   * viewer may not read agents. Set by GET /pos/transactions/:id only. */
  lineFigures?: PosSaleLineFigures
  /** Docket #49: what Edit entry changed for the POS Sales Report. Null when
   * nothing has been; a null field inside is not edited. */
  reportEdit?: PosSaleReportEdit | null
}

export interface PosSaleLineFigures {
  credits: Record<string, number>
  commissions: Record<string, number> | null
  smis: Record<string, number> | null
}

/** What Edit entry changed on one item row, for the Sales Report only. A null
 * field is not edited. */
export interface PosSaleLineReportEdit {
  priceUseTypeId: string | null
  priceUseName: string | null
  credit: number | null
  commission: number | null
  smi: number | null
}

export interface PosSaleReportEdit {
  agentId: string | null
  agentName: string | null
  /** The sale-level amounts the first build took, before the rows were
   * editable; an older edit keeps showing. New edits are per row (`lines`). */
  credit: number | null
  commission: number | null
  smi: number | null
  /** 'YYYY-MM-DD'. */
  invoiceDate: string | null
  /** Per item row, keyed by line id; only the rows that have an edit. */
  lines?: Record<string, PosSaleLineReportEdit>
}

/** Decimals arrive as numbers here — the backend rounds them for display. */
export interface PosSaleAccountSummary {
  accountNumbers: string[]
  /** LCP — the listed cash price. */
  listedCashPrice: number
  downPayment: number
  /** The credit: LCP less the down payment. */
  amountFinanced: number
  monthlyInstallment: number
  termMonths: number[]
  /** Rebates applied against the account so far. */
  rebate: number
  agentName: string | null
  /** Null when the viewer may not read agents. */
  commission: number | null
  /** The SMI paid on the sale; null when the viewer may not read agents. */
  smi: number | null
  /** Each unit's own share of the credit, keyed by line id. */
  lineCredits: Record<string, number>
  /** Each unit's share of the commission and the SMI; null when the viewer may
   * not read agents. */
  lineCommissions?: Record<string, number> | null
  lineSmis?: Record<string, number> | null
}

/** An installment-due payment collected later via POS Collections
 * ("Pay Selected Dues") — a CollectionReceipt, not a PosTransaction, so it
 * has no line items/transactionNumber of its own. Merged with sale
 * transactions by getCustomerHistoryWithPayments() so it shows up in the
 * customer's Transaction History. */
export interface CustomerHistoryPayment {
  kind: 'PAYMENT'
  id: string
  paymentDate: string
  amount: number
  reference: string | null
  method: string | null
  invoiceNumbers: string[]
  cancelledAt: string | null
}

export type CustomerHistoryItem = ({ kind: 'SALE' } & PosTransaction) | CustomerHistoryPayment

// Scenario 23 Gap 1 — what a transaction left the customer owing, one row
// per thing they actually pay: a charge sale's single invoice, or one row per
// DUE of each installment schedule. `source` distinguishes the two;
// lineNumber/totalLines/termMonths are only set for installment rows.
//
// An installment row is a DUE, not an invoice — Scenario 47 made a whole
// installment sale one receivable, and these are the InstallmentScheduleLine
// rows hanging off it. `invoiceNumber` is therefore shared by every due of a
// plan and cannot identify a row; `id` (the due's own) can.
export interface PosTransactionInvoice {
  id: string
  invoiceNumber: string
  /** The due's own date. NOT the receivable's, which AR keeps pointed at the
   * earliest still-unpaid due and so reads the same on every row. */
  dueDate: string
  /** The due's own amount — one month. The contract total (down payment +
   * total payable) is deliberately not surfaced here; it lives in AR and in
   * Customer 360's plan modal. */
  totalAmount: number
  amountPaid: number
  status: string
  source: 'charge' | 'installment'
  /** The installment schedule this due belongs to — what the Collections
   * deep link needs to land on it. Absent on a charge invoice. */
  scheduleId?: string
  lineNumber: number | null
  totalLines: number | null
  termMonths: number | null
}

export interface CreateTransactionLineInput {
  itemId: string
  variantId?: string
  itemName: string
  sku?: string
  quantity: number
  unitPrice: number
  discountAmount?: number
  taxAmount?: number
  pricingMode?: 'inclusive' | 'exclusive'
  notes?: string
  serialNumberId?: string
  secondarySerialNumberId?: string
  /** This line's own Price Use (WIP/CR-BR/SSC/PROMO/etc.) — lets one cart
   * mix items priced under different Price Use types. Falls back to the
   * transaction-level priceUseTypeId when omitted. */
  priceUseTypeId?: string
  /** PriceListItem this line resolved to under this line's own Price
   * Use — omit if unitPrice was set via a manual price override instead. */
  priceListItemId?: string
  /** True when unitPrice was typed over the resolved price by whoever is at
   * the till — no manager involved (Scenario 71). The sale then needs an
   * exceptionReasonId and exceptionNote. */
  priceOverride?: boolean
  /** Scenario 71 — only with priceOverride: the price-list row the line was
   * priced from before the override. The server reads the list price off it;
   * a list price is never sent. Omit when there was no price-list match. */
  overriddenFromPriceListItemId?: string
  /** Nov UAT #28 — marks the line a freebie or a tie-up: given with a sold item
   * at ₱0.00. Not a price override, never financed. */
  promoTag?: 'freebie' | 'tie_up'
  /** Only with promoTag: the itemId of the sold line it goes with. */
  tiedToItemId?: string
  /** Per-line payment mode — lets one cart mix cash/installment lines.
   * Falls back to the transaction-level invoiceType when omitted. */
  invoiceType?: PosInvoiceType
  /** Which financing this installment line runs on — only meaningful when
   * invoiceType is 'installment'. Omit for inhouse (the default). */
  installmentProvider?: InstallmentProvider
  /** Cosmetic sub-choice for a 'cash'-mode line — how the customer intends
   * to pay, for receipt/reporting only. */
  payNowMethod?: PayNowMethod
  /** This line's own financing term (inhouse installment lines only). */
  financingTermId?: string
  /** This line's own down payment (inhouse installment lines only) — each
   * installment line carries its own down payment rather than one pooled
   * across the cart. */
  downPayment?: number
  /** Scenario 71 — the cashier typed this line's plan: manualTermMonths,
   * manualMonthlyInstallment and firstDueDate are then required and
   * financingTermId is not sent. The sale needs an exceptionReasonId and
   * exceptionNote. */
  manualPlan?: boolean
  manualTermMonths?: number
  manualMonthlyInstallment?: number
  /** This line's share of the rebate (per month) typed with typed terms
   * (Docket NIG #118). Left out = the automatic rebate. */
  manualRebate?: number
  /** yyyy-mm-dd. */
  firstDueDate?: string
}

export interface CreateTransactionInput {
  sessionId: string
  /** Past date mode (NIG, 2026-12-01): the branch's open Head Office
   * permission. The server dates the sale on its business date and files it
   * under that date's session (or a Late Entry one). */
  pastDateEntryId?: string
  /** Required with pastDateEntryId: the 'YYYY-MM-DD' on the cashier's screen.
   * Refused if Head Office has changed it since. */
  pastDateBusinessDate?: string
  /** Required with pastDateEntryId: the cashier's reason for the late entry. */
  pastDateRemarks?: string
  /** Default Price Use (WIP/CR-BR/SSC/PROMO/etc.) for lines that omit their
   * own priceUseTypeId — each line normally sets its own now, so checkout
   * doesn't send this; kept as a fallback for older callers. */
  priceUseTypeId?: string
  transactionType?: PosTransactionType
  invoiceType?: PosInvoiceType
  chargeDueDays?: number
  /** installment invoices only */
  financingTermId?: string
  /** Scenario 17 Part 6 — inhouse installment invoices only, required. The
   * customer's approved, not-yet-used CreditApplication this sale fulfills. */
  creditApplicationId?: string
  /** yyyy-mm-dd — the FMI date entered on the sale: when the first installment
   * falls due on its in-house installment lines. Wins over the application's
   * FMI date. Its own field, not part of an override. */
  fmiDate?: string
  /** Scenario 72 Part 6 — the approved "sales invoice to follow" DR this sale
   * invoices; lets it claim the units the DR holds. */
  deliveryReceiptId?: string
  /** inhouse installment invoices only — amount collected up front. Defaults to 0. */
  downPayment?: number
  /** TPF financing company backing this sale's TPF-mode line(s) — required
   * whenever any line has installmentProvider: 'tpf'. */
  tpfProviderId?: string
  /** This financier's own application/reference number — required
   * alongside tpfProviderId. */
  tpfReferenceNumber?: string
  /** The amount this financier approved, for audit/reconciliation only. */
  tpfApprovedAmount?: number
  /** Register account the TPF lines' down payment debits — the financed
   * balance debits the financier's receivable instead. Defaults to cash. */
  tpfDownPaymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'qr'
  /** The collection receipt reference for a pure-TPF sale's down payment —
   * required whenever that down payment is greater than 0. Separate from
   * tpfReferenceNumber (the financier's own application/reference number). */
  tpfDownPaymentReferenceNumber?: string
  /** Scenario 60 — marks this sale as an Employee Appliance Loan: waives
   * the down-payment 10% floor and the credit-application requirement.
   * Only honored server-side when the customer is actually customerType
   * 'employee' — never trusted from this flag alone. */
  isEmployeeApplianceLoan?: boolean
  /** HR's own approval reference for the employee appliance loan —
   * required whenever isEmployeeApplianceLoan is true. */
  hrApplianceLoanApplicationNumber?: string
  /** Scenario 67 — marks this sale as an X-Deal (barter). Every line must
   * be inhouse installment on one financing term with a ₱0 down payment,
   * and no creditApplicationId may be sent. */
  isXDeal?: boolean
  /** Required whenever isXDeal is true, rejected otherwise. */
  xDealReference?: string
  customerId?: string
  originalTransactionId?: string
  promoCodeId?: string
  discountAmount?: number
  taxAmount?: number
  subtotal: number
  totalAmount: number
  /** Sales Invoice number, free-text, once per whole transaction (not per
   * payment/tender like the per-payment CR/referenceNumber) — required on
   * every new sale; optional here only because a refund submission reuses
   * this same shape without one. */
  salesInvoiceNumber?: string
  /** Delivery Receipt number — same once-per-transaction convention as
   * salesInvoiceNumber above. */
  deliveryReceiptNumber?: string
  /** Scenario 66 — sending deliverTo marks the sale for delivery;
   * deliveryAddress is then required. The fee (0 = free delivery) is never
   * part of subtotal/totalAmount; when it is above 0 its tender and its own
   * CR number are required. */
  deliverTo?: string
  deliveryAddress?: string
  deliveryBarangayCode?: string
  deliveryFee?: number
  deliveryFeeMethod?: 'cash' | 'card' | 'bank_transfer' | 'qr'
  deliveryFeeReferenceNumber?: string
  /** The fee's tender details, each only on its own tender (a check is cash
   * with a check number) — the same ones addPayment takes for the sale. */
  deliveryFeeCheckNumber?: string
  deliveryFeePaymentMethodOptionId?: string
  deliveryFeeCardTxnMode?: PosCardTxnMode
  deliveryFeeCardInstallmentTerm?: number
  /** Scenario 68 — an X-Deal's down payment (the part paid at the register;
   * the amount is the lines' downPayment). Rejected on any other sale. */
  xDealDownPaymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'qr'
  xDealDownPaymentReferenceNumber?: string
  xDealDownPaymentCheckNumber?: string
  xDealDownPaymentMethodOptionId?: string
  /** The sale's output VAT class (Scenario 69 Part F): VAT-OUT-12 when left
   * out, or VAT-OUT-0ZR / VAT-OUT-EXEMPT, which need taxExemptionRef and a
   * manager's approval (managerOverride + managerUserId). */
  outputVatCode?: string
  /** Docket NIG #121 — tax the customer withholds: up to two entries, one per
   * type. The server works the amount out; taxBase defaults to the total net
   * of VAT. Only a plain cash sale to a business customer takes one. */
  withholdings?: { type: SaleWithholdingType; rate: number; taxBase?: number }[]
  /** Docket NIG #123 — the VIP coupon serial applied to this sale. */
  vipCouponSerial?: string
  /** Older shorthand for outputVatCode VAT-OUT-EXEMPT. */
  isTaxExempt?: boolean
  taxExemptionRef?: string
  /** Scenario 69 Part I — why the class is not the one the sale started on
   * (VAT-OUT-12, or VAT-OUT-EXEMPT for a tax-exempt customer). Required when it
   * is not. */
  taxOverrideReason?: string
  /** Scenario 71 — the cashier waives the credit application on this in-house
   * installment sale: no creditApplicationId is sent and none is consumed. The
   * sale then needs exceptionReasonId and exceptionNote. */
  creditApplicationWaived?: boolean
  /** Scenario 71 — the cashier overrides the credit application: creditApplicationId
   * names one that does not cover the cart or is not approved yet, and the sale
   * then needs exceptionReasonId and exceptionNote. */
  creditApplicationOverridden?: boolean
  /** Scenario 71 — why the sale carries an exception (a price override, typed
   * terms or a waived credit application), from the business's own reason list
   * (GET /pos/override-reasons), with a short note. Both are required with any
   * of them; nobody approves it at the till. */
  exceptionReasonId?: string
  exceptionNote?: string
  /** Set when a manager has PIN-approved an override (receiptless return,
   * discount threshold, or charge-sale credit/terms block). */
  managerOverride?: boolean
  managerUserId?: string
  allowNegativeStock?: boolean
  currency?: string
  fxRate?: number
  notes?: string
  /** Mandatory when transactionType is 'refund' — the backend rejects a
   * refund submission with no reason. */
  reason?: string
  sellingAgentId?: string
  lines: CreateTransactionLineInput[]
}

// Scenario 03, Part 3 — SKU-level reservation ("Reserve" checkout mode).
// Deliberately NOT a PosTransaction — reserving an item never creates a
// sale; it creates a SkuReservation (+ optional CustomerAdvance deposit).
// Full lifecycle (Parts 4-6): open -> earmarked -> fulfilled, or
// open/earmarked -> cancel_requested -> cancelled/back.
export type SkuReservationStatus =
  | 'open'
  | 'earmarked'
  | 'fulfilled'
  | 'cancel_requested'
  | 'cancelled'

export interface SkuReservation {
  id: string
  branchId: string
  branch?: { id: string; name: string; code: string }
  itemId: string
  item?: { id: string; sku: string; name: string; sellingPrice: number }
  customerId: string
  customer?: { id: string; customerCode: string; name: string }
  quantity: number
  depositAmount: number
  amountPaid: number
  status: SkuReservationStatus
  earmarkedSerialNumberId?: string | null
  earmarkedAt?: string | null
  earmarkedWarehouseId?: string | null
  fulfilledAt?: string | null
  fulfilledJournalEntryId?: string | null
  cancelRequestedById?: string | null
  cancelRequestedAt?: string | null
  cancelReason?: string | null
  cancelActedById?: string | null
  cancelActedAt?: string | null
  cancelRejectedReason?: string | null
  notes?: string | null
  createdAt: string
}

export interface CreateSkuReservationInput {
  itemId: string
  customerId: string
  quantity: number
  notes?: string
}

export interface SkuReservationFilters {
  status?: SkuReservationStatus
  itemId?: string
  customerId?: string
  branchId?: string
}

export interface FulfilSkuReservationInput {
  paymentMethod?: string
}

export type CustomerAdvanceStatus = 'ACTIVE' | 'APPLIED' | 'REFUNDED'

export interface CustomerAdvance {
  id: string
  branchId: string
  customerId: string
  amount: number
  unappliedAmount: number
  referenceType: string
  referenceId: string
  paymentMethod?: string | null
  status: CustomerAdvanceStatus
  journalEntryId?: string | null
  createdAt: string
}

export interface CreateCustomerAdvanceInput {
  customerId: string
  amount: number
  referenceType: string
  referenceId: string
  paymentMethod?: string
}

export interface CustomerAdvanceFilters {
  status?: CustomerAdvanceStatus
  customerId?: string
  referenceType?: string
  referenceId?: string
  branchId?: string
}

// Customer (lightweight shape used in POS checkout)
export interface PosCustomer {
  id: string
  name?: string
  firstName?: string
  lastName?: string
  phone?: string
  email?: string
  customerType?: 'individual' | 'business' | 'employee'
  businessCategory?: 'private' | 'government'
  /** Registered as exempt from VAT, with the certificate on file — checkout
   * starts that customer's sale VAT-exempt (Scenario 69 Part F). */
  isTaxExempt?: boolean
  taxExemptionRef?: string | null
}

// Checkout's buyer picker — an Employee not yet linked to a Customer.
// Picking one resolves to a real PosCustomer via createCustomerFromEmployee
// (get-or-create), never used as the buyer directly.
export interface PosEmployeeResult {
  id: string
  employeeCode: string
  firstName: string
  lastName: string
  middleName?: string | null
  branch?: { id: string; name: string } | null
}

// POS Collections — one row per customer with at least one outstanding
// installment due, aggregated across all their installment schedules.
export interface CollectionsCustomer {
  id: string
  name: string
  phone: string | null
  outstandingCount: number
  outstandingAmount: number
  /** An employee buyer — tagged on the row. */
  isEmployee?: boolean
  /** The part of outstandingAmount that is an Employee Appliance Loan. */
  applianceOutstanding?: number
  // Scenario 29 ACC-05 — the collector's number: only installment lines
  // whose own due date has actually passed, unlike outstandingAmount
  // above (which counts every open line regardless of maturity).
  dueCount: number
  dueAmount: number
  nextDueDate: string
}

export interface CreateWalkInCustomerInput {
  firstName: string
  middleName?: string
  lastName: string
  phoneNumber: string
  email?: string
  customerType?: import('@/src/schema/crm/types').CustomerType
  companyName?: string
  businessCategory?: 'private' | 'government'
  employeeNumber?: string
  birthday?: Date
  groupId?: string
  taxId?: string
  isTaxExempt?: boolean
  taxExemptionRef?: string
  address?: string
  barangayCode?: string
  paymentTerms?: string
  status?: import('@/src/schema/crm/types').CustomerStatus
  note?: string
  coMakers?: import('@/src/schema/crm/customer').CoMakerFormValues[]
  idType?: string
  idNumber?: string
  idDocumentFileId?: string
  consentGiven?: boolean
  consentGivenAt?: Date
}

// card only — straight charge vs. the card issuer's own installment plan
// (Scenario 37). Captured only, never calculated.
export type PosCardTxnMode = 'straight' | 'installment'

export interface AddPaymentInput {
  paymentMethod: PosPaymentMethod
  amount: number
  giftCardId?: string
  referenceNumber?: string
  /** The check's own number — cash tendered via the Check sub-mode. */
  checkNumber?: string
  paymentMethodConfigId?: string
  /** Named sub-choice used (Scenario 37) — POS Terminal for card, bank for
   * bank_transfer, gateway for qr. */
  paymentMethodOptionId?: string
  cardTxnMode?: PosCardTxnMode
  /** Months (3/6/9/12/18/24) — required when cardTxnMode is 'installment'. */
  cardInstallmentTerm?: number
  currency?: string
  fxRate?: number
  notes?: string
  /** Tags this payment as funding a specific installment schedule's down
   * payment, instead of the transaction's cash/TPF total — restricts
   * paymentMethod to cash/bank_transfer/qr/card server-side. */
  installmentScheduleId?: string
}

// Parked Sale
export type ParkedSaleStatus = 'parked' | 'resumed' | 'cancelled'

export interface ParkedSale {
  id: string
  terminalId: string
  label: string
  cartData: Record<string, unknown>
  parkedBy: string
  parkedAt: string
  resumedAt?: string | null
  status: ParkedSaleStatus
  createdAt: string
  terminal?: PosTerminal
}

export interface ParkSaleInput {
  sessionId: string
  terminalId: string
  label: string
  cartData: Record<string, unknown>
}

// Promo Code
export type PromoDiscountType = 'percentage' | 'fixed_amount' | 'bogo'
export type PromoStatus = 'active' | 'paused' | 'expired'

export interface PromoCode {
  id: string
  code: string
  name: string
  description?: string | null
  discountType: PromoDiscountType
  discountValue: number
  minPurchaseAmount?: number | null
  maxUsesTotal?: number | null
  maxUsesPerCustomer?: number | null
  currentUses: number
  validFrom?: string | null
  validUntil?: string | null
  applicableItems?: string[]
  status: PromoStatus
  createdAt: string
  updatedAt: string
}

export interface CreatePromoCodeInput {
  code: string
  name: string
  description?: string
  discountType: PromoDiscountType
  discountValue: number
  minPurchaseAmount?: number
  validFrom?: string
  validUntil?: string
  maxUsesTotal?: number
  maxUsesPerCustomer?: number
  applicableItems?: string[]
  status?: PromoStatus
}

export interface UpdatePromoCodeInput extends Partial<CreatePromoCodeInput> {}

export interface ValidatePromoCodeInput {
  code: string
  orderTotal: number
  customerId?: string
  itemIds?: string[]
}

export interface PromoValidationResult {
  valid: boolean
  promoCode?: PromoCode
  discountAmount?: number
  message?: string
}

// Gift Card
export type GiftCardStatus = 'active' | 'depleted' | 'expired' | 'voided'

export interface GiftCard {
  id: string
  cardNumber: string
  initialValue: number
  currentBalance: number
  currency: string
  issuedAt: string
  issuedToCustomerId?: string | null
  expiresAt?: string | null
  status: GiftCardStatus
  createdAt: string
  updatedAt: string
}

export interface IssueGiftCardInput {
  cardNumber: string
  initialValue: number
  currency?: string
  issuedToCustomerId?: string
  expiresAt?: string
  status?: GiftCardStatus
}

// Loyalty
export type LoyaltyEventType = 'earned' | 'redeemed' | 'expired' | 'adjusted'

export interface LoyaltyAccount {
  id: string
  customerId: string
  currentPoints: number
  lifetimeEarned: number
  lifetimeRedeemed: number
  tier?: string | null
  createdAt: string
  updatedAt: string
}

export interface LoyaltyTransaction {
  id: string
  loyaltyAccountId: string
  posTransactionId?: string | null
  eventType: LoyaltyEventType
  pointsChange: number
  balanceAfter: number
  createdAt: string
}

export interface EarnPointsInput {
  points: number
  transactionAmount?: number
  notes?: string
  posTransactionId?: string
}

export interface RedeemPointsInput {
  points: number
  orderTotal?: number
  notes?: string
  posTransactionId?: string
}

export interface CreateLoyaltyAccountInput {
  customerId: string
  currentPoints?: number
}

export interface LoyaltyProgram {
  id: string
  tenantId: string
  pointsPerUnit: number
  pointsValue: number
  maxRedeemPct: number
  minimumRedeem: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateLoyaltyProgramInput {
  tenantId: string
  pointsPerUnit: number
  pointsValue: number
  maxRedeemPct: number
  minimumRedeem: number
  isActive?: boolean
}

export interface UpdateLoyaltyProgramInput {
  pointsPerUnit?: number
  pointsValue?: number
  maxRedeemPct?: number
  minimumRedeem?: number
  isActive?: boolean
}

export interface PosConfig {
  id: string
  tenantId: string
  discountOverrideThreshold: number
  /** Scenario 71 — how far below list (%) a price override is flagged in the
   * end-of-day review. */
  priceOverrideFlagPct?: number
  receiptlessReturnDays: number
  allowNegativeStock?: boolean
  defaultPricingMode?: 'inclusive' | 'exclusive'
  createdAt: string
  updatedAt: string
}

export interface CreatePosConfigInput {
  tenantId: string
  discountOverrideThreshold: number
  priceOverrideFlagPct?: number
  receiptlessReturnDays: number
  allowNegativeStock?: boolean
}

export interface UpdatePosConfigInput {
  discountOverrideThreshold?: number
  priceOverrideFlagPct?: number
  receiptlessReturnDays?: number
  allowNegativeStock?: boolean
  defaultPricingMode?: 'inclusive' | 'exclusive'
}

// Cash Drawer
export type CashDrawerEventType = 'no_sale_open' | 'cash_drop' | 'petty_cash_in' | 'petty_cash_out'

export interface CashDrawerEvent {
  id: string
  sessionId: string
  eventType: CashDrawerEventType
  amount?: number | null
  authorizedByUserId?: string | null
  notes?: string | null
  occurredAt: string
  createdAt: string
}

export interface CreateCashDrawerEventInput {
  sessionId: string
  eventType: CashDrawerEventType
  amount?: number
  authorizedByUserId?: string
  notes?: string
}

// Session Handover
export interface HandoverSessionInput {
  incomingCashierId: string
  declaredCash: number
  notes?: string
}

export interface HandoverSessionResult {
  handedOverSession: string
  newSession: PosSession
}

// Receipt
export interface SendReceiptInput {
  email?: string
  phone?: string
}

export interface SendReceiptResult {
  message: string
  transactionId: string
}

// Offline Sync
export interface SyncTransactionItem extends CreateTransactionInput {
  isOfflineSynced: boolean
  transactionNumber?: string
  offlinePaymentMethods?: string[]
}

export interface SyncTransactionsInput {
  transactions: SyncTransactionItem[]
}

export interface SyncTransactionsResult {
  synced: number
  skipped: number
  errors: Array<{ index: number; error: string }>
  pendingManagerReview?: Array<{ index: number; transactionNumber?: string; reason: string }>
}

// Gift Card History
export interface GiftCardHistoryEntry {
  id: string
  giftCardId: string
  type: 'issued' | 'used' | 'voided' | 'adjusted'
  amount: number
  balanceBefore: number
  balanceAfter: number
  referenceId?: string | null
  notes?: string | null
  occurredAt: string
  createdAt: string
}

// Customer-facing session display
export interface SessionDisplayLine {
  itemName: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface SessionDisplay {
  sessionId: string
  status: 'idle' | 'active'
  lines: SessionDisplayLine[]
  subtotal: number
  discountTotal: number
  taxTotal: number
  totalAmount: number
  currency: string
  updatedAt: string
}

// Cross-branch stock — one entry per warehouse currently holding this item
// (POS-15). The backend returns a bare array (pos-inventory.service.ts's
// crossBranchStock), not the {message, itemId, branches} shape this type
// used to claim — nothing actually reads those old fields today.
export interface CrossBranchStockEntry {
  availableQty: number
  onHandQty: number
  warehouse: { id: string; name: string; code: string; branchId: string | null }
}
export type CrossBranchStockResult = CrossBranchStockEntry[]

// Financing Terms (Phase 3 — Installment Financing)
export interface FinancingTerm {
  id: string
  tenantId: string
  branchId?: string | null
  branch?: { id: string; name: string } | null
  termMonths: number
  factorRate: number
  isActive: boolean
  notes?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateFinancingTermInput {
  branchId?: string
  termMonths: number
  factorRate: number
  notes?: string
}

export interface UpdateFinancingTermInput {
  termMonths?: number
  factorRate?: number
  isActive?: boolean
  notes?: string
}

// TPF (third-party financing) Providers
export interface TpfProvider {
  id: string
  tenantId: string
  name: string
  isActive: boolean
  /** This partner's own receivable. Null = the generic "Other Partners" one. */
  glAccountId?: string | null
  /** Credited when a sale this partner already settled is returned. */
  payableAccountId?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTpfProviderInput {
  name: string
  glAccountId?: string
  payableAccountId?: string
}

export interface UpdateTpfProviderInput {
  name?: string
  isActive?: boolean
  glAccountId?: string | null
  payableAccountId?: string | null
}

export interface InstallmentPreviewLine {
  lineNumber: number
  dueDate: string
  amount: number
}

export interface InstallmentPreview {
  amountFinanced: number
  totalPayable: number
  monthlyInstallment: number
  lines: InstallmentPreviewLine[]
  /** Prompt-payment discount from the curated rate card
   *  (`PriceListItemTerm.ppd`). Only present when a curated term was found
   *  for this SKU and term — the generic factor-rate path has no PPD to
   *  quote, so `undefined` means "no rate card said", not "zero". */
  ppd?: number
}

export interface ComputeInstallmentPreviewInput {
  totalAmount: number
  downPayment?: number
  /** Omit for a plan the cashier typed (Scenario 71) — send manualTermMonths,
   * manualMonthlyInstallment and firstDueDate instead. */
  financingTermId?: string
  manualTermMonths?: number
  manualMonthlyInstallment?: number
  /** yyyy-mm-dd — the typed plan's first installment date (FMI). */
  firstDueDate?: string
  /** When given, a curated PriceListItemTerm (the real rate card) for this
   * SKU + term wins over the generic factorRate calculation, if one exists
   * — see FinancingTermsService.preview(). */
  priceListItemId?: string
  /** A multi-item bundle: every item's price-list row. When all of them have
   * a rate-card row for the term, the preview is the sum of their monthly
   * installments and PPD rebates; if any one does not, the whole bundle falls
   * back to the generic calculation. Ignored when priceListItemId is sent. */
  priceListItemIds?: string[]
}

export interface InstallmentScheduleLineWithInvoice {
  /** Per-due identity. A plan's dues all hang off ONE ARInvoice now (the
   * receivable for the whole sale), so arInvoice.id no longer tells one due
   * apart from another — anything keyed per due (selection, React keys) has
   * to use this. */
  id: string
  lineNumber: number
  dueDate: string
  amount: number
  /** Per-due settlement state, advanced by ARInvoicesService's oldest-due-
   * first allocation as collections come in. The shared invoice's own
   * amountPaid/totalAmount/status are plan-wide (and its totalAmount includes
   * the down payment), so per-due "how much of this month is paid" can only
   * be read here. */
  paidAmount: number
  settledAt: string | null
  /** One month of a loaded (aging-sheet) account, laid out from its contract
   * the way a system-made plan's schedule is. Collected against the account's
   * one invoice, so several ticked months go in as one payment — with the
   * rebate and late penalty each month earned. */
  isAgingAccount?: boolean
  arInvoice: {
    id: string
    invoiceNumber: string
    dueDate: string
    totalAmount: number
    amountPaid: number
    status: string
    /** Employee Appliance Loan — settled by payroll deduction, so Collections
     * shows it but never offers to collect it. */
    isEmployeeApplianceLoan?: boolean | null
    /** Non-cancelled payments only — used to warn "already collected today"
     * before the Collect modal is even opened. */
    payments: { paymentDate: string; amount: number }[]
  }
}

export interface InstallmentSchedule {
  id: string
  termMonths: number
  factorRate: number
  downPayment: number
  amountFinanced: number
  monthlyInstallment: number
  totalPayable: number
  createdAt: string
  /** The sale this plan came from. Present on every POS-originated schedule;
   * it is what a caller holding only the plan can narrow a customer ledger
   * by (`txn:<id>`). */
  posTransactionId?: string | null
  posTransaction?: {
    transactionNumber: string
    /** NIG's own Sales Invoice No. — the document the customer holds, and
     * what every Ref on this plan's ledger prints. Null only for a sale
     * booked before it became required at checkout. */
    salesInvoiceNumber: string | null
    occurredAt: string
  } | null
  financingTerm?: { termMonths: number; factorRate: number } | null
  /** A loaded (aging-sheet) account, returned as a plan with a due per month of
   * its term so POS Collections can collect it. Only sent when Collections asks
   * for it. */
  isAgingAccount?: boolean
  agingAccount?: {
    accountNumber: string
    /** The SI No. the customer holds. */
    siNo: string
    branchId: string | null
    /** Where the account sits; null on an account with no branch. */
    branchName: string | null
    /** The sheet's balance, before collections taken in the system. */
    storedBalance: number
    /** What those collections have relieved since. */
    collected: number
    /** Still owed — what the ledger and the aging report show. */
    outstanding: number
    /** Demandable today: the sheet's Total Due once its due date has come. */
    dueNow: number
    nextDueDate: string
    /** The sheet's late penalty — shown beside the balance, never added to it. */
    penalty: number
  }
  lines: InstallmentScheduleLineWithInvoice[]
  // Scenario 23 Gap 2 — plural since Gap 5's term-grouping means a schedule
  // can cover several items sharing one term, not just one.
  posTransactionLines: {
    id: string
    itemId: string
    quantity: number
    unitPrice: number
    lineTotal: number
    item: { name: string; brand: { name: string } | null } | null
    serialNumber: { id: string; serialNumber: string } | null
    secondarySerialNumber: { id: string; serialNumber: string } | null
  }[]
  // ppd is the rebate — fixed 7.5% of the monthly installment. status is the
  // plan's overall finished/ongoing state (closed/early_closed/written_off
  // all mean "no longer active", just via different paths — see Customer360's
  // InstallmentPlanStatusBadge). Null if this schedule has no linked
  // InstallmentAccount (shouldn't normally happen, every POS installment
  // line creates one, but the relation is optional).
  installmentAccount: {
    id: string
    /** Null on a loaded (aging-sheet) account — it has no plan to earn one. */
    ppd: number | null
    status: 'active' | 'closed' | 'early_closed' | 'written_off'
  } | null
}

// Void Requests
export type PosVoidRequestStatus = 'pending' | 'approved' | 'rejected'
export type PosVoidRequestType = 'void' | 'edit'

export interface PosVoidRequest {
  id: string
  tenantId?: string | null
  transactionId: string
  requestType: PosVoidRequestType
  requestedById: string
  reason: string
  status: PosVoidRequestStatus
  reviewedById?: string | null
  reviewNotes?: string | null
  createdAt: string
  reviewedAt?: string | null
  transaction?: {
    transactionNumber: string
    salesInvoiceNumber?: string | null
    totalAmount: number
    occurredAt: string
  }
  requestedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
  reviewedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
}

export interface SubmitVoidRequestInput {
  reason: string
  requestType?: PosVoidRequestType
}

export interface ReviewVoidRequestInput {
  reviewNotes?: string
}

// ─── Cancellation Requests ────────────────────────────────────────────────────

export type PosCancellationStatus = 'pending' | 'approved' | 'rejected'

export interface PosCancellationRequest {
  id: string
  tenantId?: string | null
  sessionId: string
  requestedById: string
  reason: string
  cartSnapshot?: Record<string, unknown>[] | null
  status: PosCancellationStatus
  reviewedById?: string | null
  reviewNotes?: string | null
  createdAt: string
  reviewedAt?: string | null
  session?: {
    cashier?: { id: string; name: string } | null
    terminal?: { terminalCode: string; branch?: { name: string } | null } | null
  }
}

export interface SubmitCancellationInput {
  reason: string
  cartSnapshot?: Record<string, unknown>[]
}

export interface ReviewCancellationInput {
  reviewNotes?: string
}

// ─── Release Form Requests (serial-tracked sale approval) ────────────────────

export type PosReleaseFormStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired'

/** Response shape when POST /pos/transactions defers to manager approval
 * instead of completing the sale immediately. */
export interface PosTransactionPendingApproval {
  status: 'pending_approval'
  releaseFormRequestId: string
  sessionId: string
}

export type CreateTransactionResult =
  | PosTransaction
  | PosTransactionPendingApproval
  | PosRefundPendingApproval

export function isPendingApproval(
  data: CreateTransactionResult
): data is PosTransactionPendingApproval {
  return (data as PosTransactionPendingApproval)?.status === 'pending_approval'
}

export interface PosReleaseFormCartLine {
  itemId: string
  itemName: string
  sku?: string
  quantity: number
  unitPrice: number
  discountAmount?: number
  taxAmount?: number
  serialNumberId?: string
  serialNumberLabel?: string
  serialNumber?: string
  /** Set on a ₱0 freebie / tie-up line given with a sold item (Docket #28). */
  promoTag?: 'freebie' | 'tie_up'
  /** Per-line payment mode (2026-08-06) — falls back to the cart snapshot's
   * own invoiceType when a line omits it, same as the backend's
   * lineInvoiceType resolution. */
  invoiceType?: PosInvoiceType
  financingTermId?: string
  downPayment?: number
}

export interface PosReleaseFormCartSnapshot {
  sessionId?: string
  customerId?: string | null
  customer?: { id: string; name?: string | null } | null
  lines?: PosReleaseFormCartLine[]
  subtotal?: number
  discountAmount?: number
  discountTotal?: number
  taxAmount?: number
  taxTotal?: number
  totalAmount?: number
  invoiceType?: PosInvoiceType
  financingTermId?: string
  downPayment?: number
  creditApplicationId?: string
  /** Scenario 67 — the snapshot is the submitted cart, X-Deal flags included. */
  isXDeal?: boolean
  xDealReference?: string | null
  /** Scenario 68 — the part of an X-Deal paid at the counter, recorded on
   * approval; the amount itself is the lines' downPayment. */
  xDealDownPaymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'qr'
  xDealDownPaymentReferenceNumber?: string
}

export interface PosReleaseFormRequest {
  id: string
  tenantId?: string | null
  sessionId: string
  requestedById: string
  status: PosReleaseFormStatus
  reviewedById?: string | null
  reviewNotes?: string | null
  createdAt: string
  reviewedAt?: string | null
  createdTransactionId?: string | null
  /** Only populated once approved — mirrors the same transaction number
   * shown in this request's resolution notification title (see
   * ReleaseFormRequestsService.notifyResolved on the backend). */
  createdTransaction?: { transactionNumber: string; salesInvoiceNumber?: string | null } | null
  cartSnapshot: PosReleaseFormCartSnapshot
  requestedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
  reviewedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
  session?: {
    cashier?: { id: string; name: string } | null
    terminal?: { terminalCode: string; name?: string; branch?: { name: string } | null } | null
  } | null
  /** Derived label — no dedicated model. Whether this is a plain RFD (serial
   * hold), a credit-sale Application Form, or both. */
  requestType?: 'RFD' | 'Application Form' | 'RFD + Application Form'
  /** Live-computed credit/terms concerns for a charge sale (COD terms, over
   * Net-N days, over credit limit) — advisory only, empty for cash sales. */
  creditWarnings?: string[]
  /** Scenario 17 Part 7 — generated for installment sales only; empty for
   * plain RFD/charge requests. Per-line financing (2026-08-06) means one
   * note per installment line, not one per request. Release is blocked in
   * approve() until every note's signedAt is set. */
  promissoryNotes?: {
    id: string
    creditApplicationId: string
    lineIndex: number
    termMonths: number
    factorRate: number
    totalAmount: number
    downPayment: number
    amountFinanced: number
    totalPayable: number
    monthlyInstallment: number
    scheduleLines: { lineNumber: number; dueDate: string; amount: number }[]
    generatedAt: string
    signedAt?: string | null
    signedById?: string | null
  }[]
}

export interface ReleaseFormStatusResult {
  status: PosReleaseFormStatus
  reviewedAt?: string | null
  reviewNotes?: string | null
  createdTransactionId?: string | null
}

export interface ReviewReleaseFormInput {
  reviewNotes?: string
}

// ─── Return/Refund Requests (unified cancellation/void/refund approval queue) ─
// Backend unifies the three legacy approval mechanisms (cancellation, void,
// refund) onto a single ReturnRefundRequest model. Cancellation and void keep
// their own dedicated pages (resolving any already-pending old-model rows);
// this queue is the NEW shared surface going forward for all three types.

export type PosReturnRefundType = 'cancellation' | 'void' | 'refund'
export type PosReturnRefundStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired'

export interface PosReturnRefundRequest {
  id: string
  tenantId?: string | null
  type: PosReturnRefundType
  sessionId: string
  /** Dual-purpose on the backend: the source transaction for type='void',
   * and the *result* transaction (set on approval) for type='refund'. */
  transactionId?: string | null
  requestedById: string
  reason?: string | null
  status: PosReturnRefundStatus
  reviewedById?: string | null
  reviewNotes?: string | null
  createdAt: string
  reviewedAt?: string | null
  /** Present for refund requests only (cart-snapshot based) — the wire
   * field is refundCartSnapshot, not cartSnapshot. */
  refundCartSnapshot?: PosReleaseFormCartSnapshot | null
  requestedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
  reviewedBy?: {
    name: string | null
    employee?: { employeeCode: string } | null
  } | null
  session?: {
    cashier?: { id: string; name: string } | null
    terminal?: { terminalCode: string; name?: string; branch?: { name: string } | null } | null
  } | null
  /** Present for void requests (transaction-based, not cart-snapshot based). */
  transaction?: {
    transactionNumber: string
    salesInvoiceNumber?: string | null
    totalAmount: number
    occurredAt: string
  } | null
}

export interface ReturnRefundStatusResult {
  status: PosReturnRefundStatus
  reviewedAt?: string | null
  reviewNotes?: string | null
  /** Set once a refund request is approved — the newly-created transaction. */
  transactionId?: string | null
}

export interface ReviewReturnRefundInput {
  reviewNotes?: string
}

/** Response shape when POST /pos/transactions defers a refund to manager
 * approval instead of completing it immediately. Mirrors
 * PosTransactionPendingApproval's release-form shape with the return-refund
 * id field instead. */
export interface PosRefundPendingApproval {
  status: 'pending_approval'
  returnRefundRequestId: string
  sessionId: string
}

export function isRefundPendingApproval(
  data: CreateTransactionResult
): data is PosRefundPendingApproval {
  return (
    (data as PosRefundPendingApproval)?.status === 'pending_approval' &&
    'returnRefundRequestId' in data
  )
}

// ─── Price Override Log (Scenario 71 Part 4, was Override Review) ─────────────

export type OverrideFlag =
  | 'over_threshold'
  | 'no_list_price'
  | 'typed_terms'
  | 'dp_waived'
  | 'credit_waived'
  | 'credit_overridden'
  | 'institution_no_credit'
  | 'credit_warning'
  // Docket #92 — an in-house installment that collects no more than the cash price, on a
  // price use that asks a reason for that (SPLIT REGULAR, SPLIT OUT OF TOWN)
  | 'zero_percent'
  // Docket NIG #116 — the overridden price was typed on the credit application the sale used
  | 'credit_app_price'

export type OverridePlanKind = 'cash' | 'installment_term' | 'installment_typed' | 'tpf'

export interface PriceOverrideLogEntry {
  id: string
  branchId: string
  branchName: string | null
  transactionId: string
  transactionNumber: string
  salesInvoiceNumber: string | null
  occurredAt: string
  /** Null for a walk-in sale with no customer on it. */
  customer: { id: string; name: string; customerCode: string } | null
  /** The whole sale's total, not just this line's. */
  saleTotal: number
  item: { id: string; name: string; sku: string | null }
  /** The item's Brand and Type, as an override names the unit it was applied to (Nov UAT #28). */
  brand: string | null
  itemType: string | null
  /** Serial number(s) of the unit sold — two for a split-type item; empty when not serial-tracked. */
  serials: string[]
  /** The installment account this line's plan became; null for a cash or TPF line. */
  installmentAccount: { id: string; accountNumber: string } | null
  quantity: number
  sellerName: string | null
  cashierName: string | null
  listUnitPrice: number | null
  unitPrice: number
  /** Discount granted against list, in pesos; null with no list price. */
  difference: number | null
  belowListPct: number | null
  planKind: OverridePlanKind
  downPayment: number | null
  termMonths: number | null
  monthlyInstallment: number | null
  /** A typed plan's rebate per month, this line's share (Docket NIG #118). */
  rebate: number | null
  firstDueDate: string | null
  reason: { id: string; name: string } | null
  note: string | null
  flags: OverrideFlag[]
  creditWarnings: string[]
  /** The credit application override and what differed, when there was one. */
  creditOverride: CreditApplicationOverrideSnapshot | null
  /** Docket NIG #116 — the price was typed on this credit application, by this person. Optional
   * for a backend without it. */
  creditAppPrice?: {
    applicationNumber: string
    price: number
    byName: string | null
    at: string | null
  } | null
  /** The sale was voided after the override was taken. */
  voided: boolean
}

/** The Price Override Log over a period — read-only, nothing waits for a decision. */
export interface PriceOverrideLog {
  /** First and last business day read, yyyy-mm-dd. */
  from: string
  to: string
  branchId: string | null
  /** The business's "flag when further below list than this" %, for the flag chip. */
  flagThresholdPct: number
  kpis: {
    entries: number
    totalDifference: number
    averageBelowListPct: number | null
    flagged: number
    dpWaived: number
  }
  entries: PriceOverrideLogEntry[]
}
