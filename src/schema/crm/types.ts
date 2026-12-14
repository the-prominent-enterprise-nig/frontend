import { z } from 'zod'

export const LeadStatusEnum = z.enum(['active', 'won', 'lost', 'archived'])
export type LeadStatus = z.infer<typeof LeadStatusEnum>

export const CustomerSourceChannelEnum = z.enum(['pos_walkin', 'sales', 'crm_lead', 'online'])
export type CustomerSourceChannel = z.infer<typeof CustomerSourceChannelEnum>

export const CustomerStatusEnum = z.enum(['active', 'inactive', 'blocked'])
export type CustomerStatus = z.infer<typeof CustomerStatusEnum>

// How a customer buys. Stored on the customer rather than derived from
// whether they hold an installment account: a cash customer who takes one
// installment shouldn't silently change category, and the client needs to
// be able to correct it by hand.
export const CustomerAccountTypeEnum = z.enum(['cash', 'charge'])
export type CustomerAccountType = z.infer<typeof CustomerAccountTypeEnum>

export const CustomerTypeEnum = z.enum([
  'individual',
  'business',
  'employee',
  /** Scenario 64 item 27 (client, 2026-09-30) — how the applicant
   *  earns, answered once here rather than in a second Self-employed
   *  Yes/No field beside it. Their own business name goes in
   *  `companyName`, the same column an employer would use. */
  'self_employed',
])
export type CustomerType = z.infer<typeof CustomerTypeEnum>

/** How each type reads on screen. `self_employed` is the reason this exists:
 *  every list and detail view used to `capitalize` the raw value, which was
 *  fine while the members were single words and gives "Self_employed" now. */
export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  individual: 'Individual',
  self_employed: 'Self-employed',
  // Docket #117 — private companies and government offices alike.
  business: 'Institution',
  employee: 'Employee',
}

/** Docket #117 — an institution is Government or Private, and a Private one is
 * a Corporation or a Sole Proprietorship. */
export const INSTITUTION_TYPE_OPTIONS = [
  { value: 'government', label: 'Government' },
  { value: 'private', label: 'Private' },
] as const
export const INSTITUTION_BUSINESS_TYPE_OPTIONS = [
  { value: 'corporation', label: 'Corporation' },
  { value: 'sole_proprietorship', label: 'Sole Proprietorship' },
] as const
export type InstitutionType = (typeof INSTITUTION_TYPE_OPTIONS)[number]['value']
export type InstitutionBusinessType = (typeof INSTITUTION_BUSINESS_TYPE_OPTIONS)[number]['value']

/** The type, and what kind of institution it is — "Individual",
 * "Institution · Government", "Institution · Private · Corporation". */
export function customerTypeLine(c: {
  customerType: CustomerType
  businessCategory?: InstitutionType | null
  businessType?: InstitutionBusinessType | null
}): string {
  const label = CUSTOMER_TYPE_LABELS[c.customerType] ?? c.customerType
  if (c.customerType !== 'business') return label
  return [
    label,
    INSTITUTION_TYPE_OPTIONS.find((o) => o.value === c.businessCategory)?.label,
    INSTITUTION_BUSINESS_TYPE_OPTIONS.find((o) => o.value === c.businessType)?.label,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** What is still to be picked, by field. Both are required while shown. */
export function institutionTypeErrors(v: {
  businessCategory?: string | null
  businessType?: string | null
}): { businessCategory?: string; businessType?: string } {
  if (!v.businessCategory) return { businessCategory: 'Choose Government or Private' }
  if (v.businessCategory === 'private' && !v.businessType)
    return { businessType: 'Choose Corporation or Sole Proprietorship' }
  return {}
}

/** Docket #117 — a source of income tag, managed in CRM Settings. */
export type IncomeSource = {
  id: string
  /** What a customer's incomeSources holds. */
  key: string
  name: string
  isActive: boolean
  displayOrder: number
}

export const CustomerLifecycleStatusEnum = z.enum(['alive', 'dead', 'employed'])
export type CustomerLifecycleStatus = z.infer<typeof CustomerLifecycleStatusEnum>

export const InteractionTypeEnum = z.enum(['call', 'email', 'meeting', 'visit', 'message', 'other'])
export type InteractionType = z.infer<typeof InteractionTypeEnum>

export const ReminderTypeEnum = z.enum(['call', 'email', 'visit', 'other'])
export type ReminderType = z.infer<typeof ReminderTypeEnum>

export const ReminderStatusEnum = z.enum(['pending', 'completed', 'overdue', 'cancelled'])
export type ReminderStatus = z.infer<typeof ReminderStatusEnum>

export const CollectorStatusEnum = z.enum(['active', 'inactive'])
export type CollectorStatus = z.infer<typeof CollectorStatusEnum>

export const InstallmentAccountCategoryEnum = z.enum(['A', 'B', 'C', 'D'])
export type InstallmentAccountCategory = z.infer<typeof InstallmentAccountCategoryEnum>

export const InstallmentAccountClassificationEnum = z.enum(['official', 'arrears', 'not_moving'])
export type InstallmentAccountClassification = z.infer<typeof InstallmentAccountClassificationEnum>

export const LegalEscalationStatusEnum = z.enum([
  'none',
  'soa_prepared',
  'demand_letter_sent',
  'small_claims_pack_ready',
  'filed',
])
export type LegalEscalationStatus = z.infer<typeof LegalEscalationStatusEnum>

export const InstallmentAccountStatusEnum = z.enum([
  'active',
  'closed',
  'early_closed',
  'written_off',
])
export type InstallmentAccountStatus = z.infer<typeof InstallmentAccountStatusEnum>

export const AgentStatusEnum = z.enum(['active', 'inactive'])
export type AgentStatus = z.infer<typeof AgentStatusEnum>

/** Docket NIG #130 — what kind of seller an agent is; sales are read per category. */
export const AgentCategoryEnum = z.enum(['sales_agent', 'promodiser', 'employee'])
export type AgentCategory = z.infer<typeof AgentCategoryEnum>

export const AGENT_CATEGORY_LABELS: Record<AgentCategory, string> = {
  sales_agent: 'Sales Agent',
  promodiser: 'Promodiser',
  employee: 'Employee',
}

/** In the order the Category dropdowns list them. */
export const AGENT_CATEGORY_OPTIONS = AgentCategoryEnum.options.map((value) => ({
  value,
  label: AGENT_CATEGORY_LABELS[value],
}))

export const CollectionIncentiveStatusEnum = z.enum([
  'auto_approved',
  'pending_approval',
  'approved',
  'rejected',
])
export type CollectionIncentiveStatus = z.infer<typeof CollectionIncentiveStatusEnum>

export interface PipelineStage {
  id: string
  tenantId: string
  name: string
  orderIndex: number
  isWonStage: boolean
  isLostStage: boolean
  createdAt: string
  updatedAt: string
}

export interface Lead {
  id: string
  tenantId: string
  firstName: string
  lastName?: string | null
  company?: string | null
  email?: string | null
  phone?: string | null
  sourceChannel?: string | null
  stageId: string
  estimatedValue?: number | string | null
  assignedTo?: string | null
  branchId?: string | null
  convertedToCustomerId?: string | null
  notes?: string | null
  status: LeadStatus
  createdAt: string
  updatedAt: string
}

export interface CustomerBankAccount {
  id: string
  bankName: string
  accountNumber: string
  accountName?: string | null
  isPrimary: boolean
  createdAt: string
  updatedAt: string
}

export interface DuplicateCheckResult {
  duplicate: boolean
  /** Docket #117 — an institution is also matched on its TIN and company name. */
  matchedField?: 'email' | 'phone' | 'taxId' | 'companyName'
  customer?: { id: string; name: string }
}

export interface DuplicatePairCustomer {
  id: string
  customerCode: string
  name: string
  customerType: CustomerType
  email?: string | null
  phone?: string | null
  address?: string | null
  createdAt: string
}

export interface DuplicatePair {
  customerA: DuplicatePairCustomer
  customerB: DuplicatePairCustomer
  matchedField: 'email' | 'phone'
}

export interface CoMaker {
  id: string
  name: string
  relationship: string
  contactNumber: string
  email?: string | null
  createdAt: string
  updatedAt: string
}

export interface Customer {
  id: string
  /** Scenario 67 — X-Deal (barter) installment accounts; list responses only. */
  xDealAccountCount?: number
  tenantId: string
  customerCode: string
  name: string
  // Real stored name parts (developer-requested 2026-08-27) — null for a
  // customer created before these existed and never re-saved since.
  firstName?: string | null
  middleName?: string | null
  lastName?: string | null
  customerType: CustomerType
  /** Doubles as the mockup's "Employer" for an individual (Scenario 64 item
   *  27): one column for "the organisation this person is attached to",
   *  rather than a second column holding the same kind of value. The form
   *  labels it Company name for a business and Employer otherwise. */
  companyName?: string | null
  businessCategory?: InstitutionType | null
  /** Docket #117 — set only for a private institution. */
  businessType?: InstitutionBusinessType | null
  /** Docket #117 — individuals only; the `key`s of IncomeSource tags. */
  incomeSources?: string[]
  employeeNumber?: string | null
  birthday?: string | null
  // Scenario 64 item 27 — the credit application mockup's CUSTOMER PROFILE
  // block. Stored on the customer so an application can prefill from it,
  // which is what the mockup asks for ("prefill for returning customers,
  // then confirm or edit"). Null on every customer captured before 2026-09-30.
  altPhone?: string | null
  civilStatus?: 'Single' | 'Married' | 'Widowed' | 'Separated' | null
  gender?: 'M' | 'F' | null
  facebookName?: string | null
  taxId?: string | null
  isTaxExempt: boolean
  taxExemptionRef?: string | null
  email?: string | null
  phone?: string | null
  /** The CURRENT address. Scenario 64 items 9/10 kept it in these two
   *  columns rather than renaming them: `barangayCode` is the key collector
   *  assignment matches on, and a collector visits where the customer lives
   *  now. Home is the pair below, null before 2026-09-30. */
  address?: string | null
  barangayCode?: string | null
  /** Town / city and province of the current address, as plain names (the
   *  CRM Customers list filters on them). Null when unknown. */
  town?: string | null
  province?: string | null
  homeAddress?: string | null
  homeBarangayCode?: string | null
  paymentTerms?: string | null
  creditLimit?: number | string | null
  groupId?: string | null
  branchId?: string | null
  branch?: { id: string; name: string } | null
  accountType?: CustomerAccountType
  sourceChannel: CustomerSourceChannel
  status: CustomerStatus
  notes?: string | null
  bankAccounts?: CustomerBankAccount[]
  coMakers?: CoMaker[]
  idType?: string | null
  idNumber?: string | null
  idDocumentFile?: {
    id: string
    originalName: string
    mimeType: string
    size: number
  } | null
  consentGiven: boolean
  consentGivenAt?: string | null
  createdAt: string
  updatedAt: string
  /** Only present when this response came from following an old, merged-away
   * customer id — the UI shows a notice instead of silently swapping data. */
  mergedFrom?: {
    id: string
    customerCode: string
    name: string
    mergedAt?: string | null
  }
}

export interface Agent {
  id: string
  tenantId: string
  name: string
  phone?: string | null
  email?: string | null
  status: AgentStatus
  /** Docket NIG #130 — Sales Agent, Promodiser or Employee. */
  category: AgentCategory
  commissionRate?: number | null
  branchId?: string | null
  createdAt: string
  updatedAt: string
}

export type AgentSaleType = 'installment' | 'tpf' | 'cash' | 'charge' | 'mixed'

/** One completed sale an agent is the selling agent on — GET
 * /crm/agents/:id/invoices. Listed whether or not a commission accrued on it
 * (`commission` is null when the agent had no rate at the time). */
export interface AgentInvoice {
  id: string
  date: string
  salesInvoiceNumber: string | null
  transactionNumber: string
  /** Who the sale is credited to — what the customer ledger's commissions
   * history shows (Scenario 78 Part 3). */
  agentId: string | null
  agentName: string | null
  customerName: string | null
  type: AgentSaleType
  /** Pre-VAT, pre-discount. */
  subtotal: number
  totalAmount: number
  /** What accounting recorded in Expenses for this sale's commission — the
   * Commissions - Sales line's amount. Null until a recorded entry exists (a
   * draft carries none). */
  commission: number | null
  /** The live Commissions - Sales voucher paying this sale's commission. */
  released: AgentInvoiceRelease | null
  /** What accounting recorded in Expenses for this sale's SMI — the
   * Commissions - SMI line's amount, read exactly like `commission`. Null
   * until a recorded entry exists (a draft carries none). */
  smi: number | null
  /** The live Commissions - SMI voucher paying this sale's SMI. */
  smiReleased: AgentInvoiceRelease | null
}

export interface AgentInvoiceRelease {
  expenseId: string
  voucherNumber: string
  date: string
  amount: number
  /** Still a draft — the sale is taken but not yet paid out. */
  isDraft: boolean
}

export interface Interaction {
  id: string
  tenantId: string
  customerId?: string | null
  leadId?: string | null
  installmentAccountId?: string | null
  collectorId?: string | null
  contactPhone?: string | null
  interactionType: InteractionType
  summary: string
  outcome?: string | null
  isPromiseToPay?: boolean
  ptpAmount?: number | string | null
  ptpDate?: string | null
  loggedBy: string
  occurredAt: string
  createdAt: string
}

export interface Reminder {
  id: string
  tenantId: string
  customerId?: string | null
  leadId?: string | null
  installmentAccountId?: string | null
  collectorId?: string | null
  assignedTo: string
  reminderType: ReminderType
  dueAt: string
  note?: string | null
  status: ReminderStatus
  completedAt?: string | null
  isOverdue?: boolean
  createdAt: string
  customer?: { name: string } | null
  lead?: { firstName: string; lastName?: string | null } | null
  installmentAccount?: { accountNumber: string } | null
}

export interface CustomerSegment {
  id: string
  tenantId: string
  name: string
  description?: string | null
  ruleDefinition: Record<string, unknown>
  memberCount: number
  lastRefreshedAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface Collector {
  id: string
  stubNumber: string
  name: string
  branchId?: string | null
  userId?: string | null
  status: CollectorStatus
  /** Free-text supervisor name from the client's collector list. */
  supervisorName?: string | null
  /** Municipality/town-level area, e.g. "Antique_North" — "Area:" on the AR Aging print. */
  area?: string | null
  /** Old IAS area code, e.g. "ANTIQUE N" — the AR Aging print sorts and heads collectors by it. */
  areaCode?: string | null
  createdAt: string
  updatedAt: string
}

export interface CollectorRemittance {
  id: string
  collectorId: string
  amount: number | string
  remittedAt: string
  cashierId?: string | null
  reference?: string | null
  collectionBatch?: string | null
  notes?: string | null
  createdAt: string
}

export interface CollectorInstallmentAccountSummary {
  id: string
  accountNumber: string
  category?: InstallmentAccountCategory | null
  classification?: InstallmentAccountClassification | null
  currentBalance: number | string
}

export interface CollectorDetail extends Collector {
  branch?: { id: string; name: string; code: string } | null
  installmentAccounts: CollectorInstallmentAccountSummary[]
  remittances: CollectorRemittance[]
  areas: { barangayCode: string }[]
  towns: { cityCode: string; cityName: string }[]
}

export interface AccountingCustomerLite {
  id: string
  name: string
  // Real stored name parts (developer-requested 2026-08-27) — null for a
  // customer created before these existed and never re-saved since; `name`
  // stays the field to display when they're not all present.
  firstName?: string | null
  middleName?: string | null
  lastName?: string | null
  phone?: string | null
  email?: string | null
}

export interface InstallmentAccount {
  id: string
  accountNumber: string
  customerId: string
  branchId?: string | null
  collectorId?: string | null
  currentBalance: number | string
  category?: InstallmentAccountCategory | null
  classification?: InstallmentAccountClassification | null
  inDam: boolean
  damEnteredAt?: string | null
  legalEscalationStatus?: LegalEscalationStatus
  legalEscalationNotes?: string | null
  legalEscalationUpdatedAt?: string | null
  status: InstallmentAccountStatus
  /** The AR edit screen's recorded-only status; the account stays active. */
  arStatus?: import('./account-adjustment').ArStatus | null
  remarks?: string | null
  /** Scenario 67 — set when this account came from an X-Deal (barter) sale. */
  isXDeal?: boolean
  xDealReference?: string | null
  createdAt: string
  customer?: { name: string; phone?: string | null } | null
  branch?: { name: string } | null
  collector?: { stubNumber: string; name: string } | null
  // List-only, worked out by the server: the Sales Invoice No. this contract
  // came from, when its next monthly installment falls due, and how much of
  // that installment is still asked for (the list's "MI Due"; not the stored
  // `miDue` on the detail, which nothing recalculates). Both are null on an
  // account nothing falls due on any more (closed, written off).
  siNumber?: string
  dueDate?: string | null
  dueAmount?: number | null
}

/** One row of GET /crm/customers/:id/accounts — an active account for the
 * customer profile's "Active accounts" card and its Statement of Account /
 * Demand Letter prints, whatever the account's origin (aging sheet or POS
 * sale). */
export interface CustomerAccountSummary {
  id: string
  accountNumber: string
  /** The invoice number the customer holds — the linked AR invoice's number
   * when there is one, the account's own SI No. otherwise. */
  invoiceNumber: string
  unitDescription: string | null
  unitType: string | null
  /** What this account is for, for display — the aging sheet's own
   * unitType/unitDescription combo for an imported account, else the linked
   * sale's item name(s) (comma-separated) for a POS-originated one. "—"
   * when an account has neither. */
  unitLabel: string
  branchName: string | null
  /** The field/office collector assigned to this account, for the Demand
   * Letter's signatory. Null when the account has none. */
  collectorName: string | null
  status: InstallmentAccountStatus
  termMonths: number
  monthsRun: number
  monthlyInstallment: number
  downPayment: number
  /** The total selling price (contract total). */
  totalPrice: number
  /** What is still owed. */
  currentBalance: number
  /** What is currently demandable — distinct from currentBalance, the whole
   * remaining contract. */
  totalDue: number
  nextDueDate: string | null
  /** The account's current late penalty, already at the system's 5% rate. */
  penalty: number
  /** What has been paid so far against the total selling price, 0-100. */
  percentPaid: number
  /** When the contract was sold — the SOA's per-account row date. */
  saleDate: string
  /** The SOA's itemized "what's been paid" breakdown for this account. */
  paymentLines: SoaPaymentLine[]
}

/** One row of CustomerAccountSummary.paymentLines. `kind` picks how the SOA
 * labels it; `label` carries the raw ledger description, used only as a
 * fallback for a kind the SOA has no dedicated wording for (e.g. a rebate). */
export interface SoaPaymentLine {
  kind: 'down_payment' | 'prior_unitemized' | 'payment' | 'other'
  label: string
  date: string | null
  ref: string | null
  amount: number
}

/** The Existing customer ledger's "W/tax received" tick box (Docket NIG #38
 * mockup) — a marker that the customer's withholding tax has been received.
 * It posts nothing and moves no figure. At/By are whoever last ticked or
 * unticked it; both null on a box never touched. */
export interface WithholdingTaxReceivedMarker {
  withholdingTaxReceived: boolean
  withholdingTaxReceivedAt: string | null
  withholdingTaxReceivedBy: { id: string; name: string | null } | null
}

export interface InstallmentAccountDetail
  extends InstallmentAccount, Partial<WithholdingTaxReceivedMarker> {
  arInvoiceId?: string | null
  installmentScheduleId?: string | null
  // Scenario 32 item 2 — the financing scheme this account was sold under
  // (WIP, CR-BR, SSC, TONIK, SKYRO, etc.). Null for hand-entered/imported
  // accounts (POS-only per developer decision, 2026-08-18).
  priceUseType?: { id: string; name: string } | null
  // Scenario 32 item 3 — the selling agent (manager/salesperson on the
  // paper card) this account was sold under. Same POS-only scoping.
  sellingAgent?: { id: string; name: string } | null
  // The commission on this sale — what accounting encoded in Expenses
  // (Commissions - Sales, recorded entries only). Zero until it is encoded.
  // Shown only to users who can read agents.
  salesCommission?: number | string
  // The SMI on this sale — what accounting encoded in Expenses (Commissions -
  // SMI, recorded entries only), shown beside the commission to the same
  // users. Zero until it is encoded.
  salesSmi?: number | string
  // The sale's receipt: when it was rung up, by whom, and how it was paid
  // for at the register. Null for hand-entered/imported accounts (POS-only).
  saleReceipt?: {
    occurredAt: string
    cashier: string | null
    // The SI or DR the customer holds; null when neither was entered.
    documentNumber: string | null
    // The delivery fee's own CR; null when the sale had no fee.
    deliveryFeeReferenceNumber: string | null
    tenders: {
      id: string
      method: string
      option: string | null
      amount: number
      // The cashier's CR booklet number for this tender.
      referenceNumber: string | null
    }[]
  } | null
  // Scenario 32 item 4 — running totals, same for both POS-originated and
  // hand-entered accounts (unlike items 1/2/3/5 above, which are POS-only).
  totalPayments: number | string
  totalRebates: number | string
  totalBilling: number | string
  // Scenario 32 item 6 — IC on the paper card. A plain financing-terms
  // value, editable for either origin (not tied to POS checkout).
  insuranceCharge?: number | string | null
  // Scenario 32 item 6 — TMI on the paper card. Read-only copy of the
  // linked CreditApplication's totalMonthlyIncome, taken at creation time.
  // Null for hand-entered/imported accounts (same POS-only reasoning as
  // items 1/2/3/5 — a CreditApplication only ever exists for a POS sale).
  totalMonthlyIncome?: number | string | null
  // Scenario 32 item 5 — per-installment billing history, moved here from
  // Customer360's schedule-detail modal. Empty for hand-entered/imported
  // accounts (POS-only per developer decision, 2026-08-18).
  billingHistory: {
    lineNumber: number
    dueDate: string
    arInvoiceId: string
    invoiceNumber: string
    // THIS due's own amount and what has been collected on it — one row is one
    // month, not the whole contract (the invoice they hang off is shared).
    totalAmount: number | string
    amountPaid: number | string
    // This due's own status (PAID / PARTIAL / OVERDUE / SENT=due), not the
    // shared invoice's.
    status: string
    // Most recent non-cancelled collection applied to this due, or null if
    // nothing has been collected on it yet.
    paidOn: string | null
    // Whether this month has been billed yet (its date has arrived, or it was
    // paid ahead). Total Billing is the sum of the billed rows.
    billed: boolean
  }[]
  // Scenario 32 item 1 — resolved via the linked InstallmentSchedule's
  // PosTransactionLines (mirrors Customer360's InstallmentScheduleDetailModal
  // pattern); always empty for hand-entered/imported accounts, which have no
  // linked schedule (POS-only per developer decision, 2026-08-18).
  unitItems: {
    id: string
    itemName: string | null
    // The paper ledger's "Type" field (e.g. "WASHING MACHINE") — distinct
    // from itemName/brand/modelNumber, the item's category.
    itemType: string | null
    modelNumber: string | null
    brand: string | null
    serialNumber: string | null
    secondarySerialNumber: string | null
  }[]
  listedCashPrice: number | string
  downPayment: number | string
  amountFinanced: number | string
  termMonths: number
  miFactor: number | string
  monthlyInstallment: number | string
  pnv: number | string
  totalPrice: number | string
  interestDifferential: number | string
  ppd: number | string
  openingBalance: number | string
  dpBalance: number | string
  nextDueDate?: string | null
  // Carried-forward partial payment toward the next not-yet-fully-covered
  // due — a lump sum can settle several months at once (recordPayment()),
  // so anything under one monthlyInstallment sits here until topped up.
  partialPaymentOnNextDue: number | string
  lastOrNumber?: string | null
  lastOrDate?: string | null
  lastOrAmount?: number | string | null
  notYetDue: number | string
  totalDue: number | string
  miDue: number | string
  uncollected: number | string
  arrears: number | string
  penalty: number | string
  monthsRun: number
  points: number
  noArsSince?: string | null
  notMovingSince?: string | null
  closedAt?: string | null
  updatedAt: string
  customer: AccountingCustomerLite
  branch?: { id: string; name: string; code: string } | null
  collector?: { id: string; stubNumber: string; name: string } | null
  arInvoice?: { id: string; invoiceNumber: string; status: string } | null
}

// Chronological ledger row (Date/Ref/Inst./Description/Debit/Credit/Due/
// Outstanding) — format-matched to a legacy paper customer ledger, see
// InstallmentAccountService.getLedger()'s doc comment for the row scheme
// and which paper-form fields/rows aren't reproducible from this schema.
export interface InstallmentLedgerRow {
  date: string
  ref: string
  /** Installment line number this row belongs to; 0 for non-bill rows. */
  inst: number
  /** How the Inst. column reads where a bare number won't do — "1–7 of 12" on
   * the Billing row that stands for seven installments at once. Omitted: show
   * `inst`. */
  instLabel?: string
  description: string
  debit: number
  credit: number
  /** What is demandable as at this row. Never carries a penalty (Docket
   * NIG #116). */
  due: number
  /** The whole receivable still unpaid as at this row. Never carries a
   * penalty (Docket NIG #116). */
  outstanding: number
  /** Docket NIG #116 — the late penalty this row charged (a "Late Penalty" or
   * "Sheet penalty" row): the Penalty column. */
  penaltyCharge?: number
  /** Docket NIG #116 — the part of this row's credit that paid penalty: a
   * minus in the Penalty column. */
  penaltyPaid?: number
  /** Docket NIG #116 — the late penalty still owing as at this row: the
   * Penalty Balance column. Optional only for a backend that predates it. */
  penaltyBalance?: number
  /** True for a due's own "Bill" marker row — its debit is shown for
   * legibility but was never added into `outstanding`, since that amount is
   * already recognized via the schedule's upfront lump Sale debit. Any
   * footer/summary that sums `debit`/`credit` across rows must skip these,
   * or it double-counts. Omitted (falsy) for every real money-moving row. */
  displayOnly?: boolean
  /** On a Sale row only: the sale's Scheme — the Price Use it was priced under
   * (WIP, SSC, …), or "Price Override" when its price was manually overridden.
   * Omitted everywhere else (and by a backend that predates it). */
  scheme?: string
  /** What the entry came from, called out on the ledger: a repair (a unit
   * taken in for repair) or a return (a unit handed back, on its customer
   * RR), a repossession (₱0, on its RR), or one of the credit memos that
   * repossession or return closes the account with ('cm'), or a bill or
   * penalty not charged while the unit is in repair ('paused'). Omitted on
   * every other row. */
  note?: LedgerNote
  /** The document behind `ref`, so the Ref opens it in a new tab — set only
   * where the app has a page for it. Omitted: the Ref is plain text. */
  refLink?: LedgerRefLink
}

/** See InstallmentLedgerRow.note. */
export type LedgerNote = 'repair' | 'return' | 'repossess' | 'cm' | 'paused'

/** See InstallmentLedgerRow.refLink. */
export interface LedgerRefLink {
  kind: 'sale' | 'invoice' | 'customerReturn' | 'goodsReceipt' | 'deliveryReceipt'
  id: string
}

/** Docket NIG #38 — what the "Existing customer" ledger (an account loaded
 * from the aging sheet, or a POS plan — Docket #44, one layout for every
 * account) draws beside its rows. Worked out by the server from the same rows,
 * so no figure here can disagree with the table. */
export interface ExistingLedgerSummary {
  /** The beginning-balance cut-off (the end of that Manila day) — or, on a POS
   * plan with no cut-off (`hasCutoff` false), simply now. */
  asOf: string
  /** False on a POS plan, whose balance is live from the sale: no cut-off
   * marker in the ledger and no "were running at the cut-off" note. Absent
   * (an older backend) reads as true. */
  hasCutoff?: boolean
  /** False on an account with no contract to lay out (hand-entered, or loaded
   * with no FMI date): there is no billing history to count months from, so the
   * page shows "—" for months running rather than a made-up 0 of N. Absent reads
   * as true. */
  hasBilling?: boolean
  term: number
  monthlyInstallment: number
  /** Installments billed at the cut-off — the sheet's MOS RUN. */
  billedAtCutoff: number
  /** Installments billed as of today: those at the cut-off plus the Bills since. */
  billed: number
  /** The Bill rows posted since the cut-off. */
  billsSince: { date: string; inst: number }[]
  /** How many installments still carry a balance (with billed, unpaid MIs). */
  installmentsWithBalance: number
  /** Due, less any penalty counted inside it. */
  miDue: number
  /** The sheet's late penalty — or, on a POS plan, everything charged plus
   * what is pending. */
  penalty: number
  /** The part of `penalty` still owing. Absent: the same as `penalty` (a
   * loaded account's sheet carries one running figure). */
  penaltyBalance?: number
  /** Whether that penalty is counted inside Due and Outstanding. */
  penaltyInDue: boolean
  totalDue: number
  outstanding: number
  totalPayments: number
  totalRebates: number
  /** Billed so far — the Billing row plus the Bills posted since. */
  totalBilling: number
  paidPercent: number
  contract: {
    listedCashPrice: number
    downPayment: number
    dpBalance: number
    pnv: number
    totalPrice: number
    rebate: number
    unitDescription: string | null
    unitType: string | null
    /** One entry per item a POS sale carries, each drawn as its own Unit box.
     * Absent on a loaded account, which has the one unit above. */
    units?: { description: string | null; type: string | null; serialNumber: string | null }[]
    agent: string | null
    address: string | null
  }
}

export interface InstallmentLedger {
  account: InstallmentAccountDetail
  saleReference: string | null
  saleDate: string | null
  firstInstallmentDate: string | null
  rows: InstallmentLedgerRow[]
  /** Present whenever the account's installments can be laid out — an account
   * loaded from the aging sheet, a POS plan, and (with `hasBilling` false) an
   * account with no contract to lay out — Docket #44. Absent only on a backend
   * older than that, which keeps the paper-form layout. */
  existing?: ExistingLedgerSummary
}

// Unified per-customer ledger — merges installment, charge, and cash sales
// into one chronological table instead of separate per-source views. Rows
// use the same shape as InstallmentLedgerRow; totals summarize across all
// sources instead of one installment account's specific paper-form fields.
/** Which purchases a customer-ledger request covers. 'installments' keeps the
 * financed ones only — in-house plans plus TPF (which the customer likewise
 * pays monthly) — and drops charge invoices and cash sales. */
export type CustomerLedgerScope = 'all' | 'installments'

/** One selectable purchase in the ledger's transaction picker — every kind of
 * sale the customer has made, not only the financed ones. `id` is prefixed by
 * kind because the four come from different tables: an in-house plan is an
 * InstallmentAccount, a TPF plan has no account and is identified by its
 * PosTransaction, a cash sale produces no invoice and is likewise its
 * PosTransaction, and a charge sale is its ARInvoice. */
export interface CustomerLedgerTransaction {
  id: string
  kind: 'inhouse' | 'tpf' | 'cash' | 'charge'
  ref: string
  label: string
  termMonths: number | null
  status: string | null
  date: string
  /** The POS sale behind this purchase — what the Business Owner's Edit and
   * Delete act on (Docket #46). Null for a transaction with no sale of its own
   * (an account loaded from the aging sheet, a hand-entered one): not "live",
   * so it offers neither. Optional for a backend without it. */
  saleId?: string | null
}

export interface CustomerLedger {
  customer: {
    id: string
    customerCode: string
    employeeNumber?: string | null
    name: string
    email: string | null
    phone: string | null
  }
  // What was bought, per purchase — shown above the ledger table (like the
  // paper form's own Brand/Type/Model/Serial box), one entry per Sale-type
  // row rather than folded into that row's description text.
  items: { date: string; ref: string; itemLabel: string; refLink?: LedgerRefLink }[]
  /** Every purchase this ledger can be narrowed to — the picker's options.
   * Always the full list, even when the rows themselves are narrowed to one
   * of them, so the picker can switch between purchases. */
  transactions: CustomerLedgerTransaction[]
  rows: InstallmentLedgerRow[]
  totals: {
    totalBilled: number
    totalPaid: number
    totalRebates: number
    /** Docket NIG #123 — settled by VIP coupons, not paid by the customer.
     * Optional for a backend without it. */
    totalVipCoupons?: number
    /** Billed amounts settled by a TPF partner rather than by the customer.
     * Kept out of totalPaid so that stays "money this customer paid", but
     * still deducted from outstanding — the customer owes nothing on a TPF
     * purchase, the receivable is the partner's. */
    totalFinanced: number
    /** A repossession's credit memos — kept out of Total Paid. Optional for a
     * backend without it. */
    totalCreditMemos?: number
    /** Never carries a penalty (Docket NIG #116). */
    outstanding: number
    /** Docket NIG #116 — the late penalty still owing (the last row's Penalty
     * Balance). Optional for a backend without it. */
    penaltyBalance?: number
    /** Oct 29 UAT CL-03 — what is demandable now across these plans (the Due
     * column's rule as at today). Optional for a backend without it. */
    totalDue?: number
  }
  /** Docket #88 — set only when the ledger is narrowed to one cash sale: what
   * its printout needs to read like an installment account's paper form.
   * Absent on any other ledger, and on a backend without it. */
  cashSale?: CashSaleCard | null
}

/** Docket #88 — a cash sale's own figures for the installment-format printout
 * (the paper form's boxes). What only an installment account has — down
 * payment, term, MI, collector… — is not here; the printout shows "—". */
export interface CashSaleCard {
  saleId: string
  /** The SI number (or the sale's own number), as the Cash Sale row shows it. */
  salesInvoiceNumber: string
  saleDate: string
  customerName: { lastName: string | null; firstName: string | null; middleName: string | null }
  branch: string | null
  agent: string | null
  /** WIP / SSC / … or "Price Override", as the ledger's Scheme column reads. */
  scheme: string | null
  /** The sale's total — a cash sale's LCP and Total Price. */
  listedCashPrice: number
  units: {
    brand: string | null
    itemType: string | null
    modelNumber: string | null
    serialNumber: string | null
  }[]
  /** Null when the viewer may not read agents. */
  salesCommission: number | null
  salesSmi: number | null
}

// AR Aging Report — replicates a legacy "AGING OF ACCOUNTS RECEIVABLE" sheet,
// grouped Branch -> Collector. A row is either an installment account
// (installment-specific fields populated) or a standalone AR invoice with no
// linked installment account (those fields null — term/mi/fmiDate/dp/dpBal/
// miDue/pnlty/lcp/type). `over` (OVER-30 amount) is always null — no
// penalty/days-overdue rule exists yet to compute it from (deferred, not
// guessed). `noArs` is null, not 0, when an installment account's
// nextDueDate hasn't been backfilled yet — render as "needs review", not a
// fabricated value; for a standalone invoice row it's always computed from
// the invoice's own dueDate, never null.
export interface AgingSheetExtras {
  unit: string | null
  itemGroup: string | null
  serialNumber: string | null
  agentName: string | null
  coMakerName: string | null
  rebate: number | null
  statusLabel: string
  penp: number | null
  miPay: number | null
  tna: number | null
  tnac: number | null
  acctClassOfficial: string | null
  acctClassArrears: string | null
  acctClassNotMoving: string | null
}

export interface AgingReportRow {
  accountId: string
  accountNumber: string
  branchId: string | null
  branchName: string
  /** Short branch code (the sheet's "br" column). */
  branchCode: string
  /** Branch region ("Panay" / "Negros") — the raw sheet's Operation column. */
  operation: string | null
  collectorId: string | null
  collectorLabel: string
  /** The account's own (barangay-level) area; null for invoice rows or accounts imported without one. */
  accountArea?: string | null
  /** The collector's own coverage area — same value the legacy sheet
   * labels "AREA:". One per collector, so it's a display label on the
   * collector group, not a separate nesting level. */
  area: string | null
  /** Null for a standalone-invoice row (no installment account to read a
   * category from) or a not-yet-categorized account. */
  category: InstallmentAccountCategory | null
  siNo: string
  siDate: string
  customerName: string
  address: string | null
  type: string | null
  term: number | null
  mi: number | null
  fmiDate: string | null
  dp: number | null
  dpBal: number | null
  ob: number
  miDue: number | null
  pnlty: number | null
  noArs: number | null
  mosRun: number
  totalPayt: number
  totalPrice: number
  totPricePercent: number
  lcp: number | null
  notMvg: number
  lastOrDate: string | null
  lastOrLastnum: string | null
  lastOrAmt: number | null
  over: number | null
  pnv?: number | null
  notYetDue?: number | null
  totalDue?: number | null
  uncollected?: number | null
  /** The raw sheet's remaining columns; null on an invoice-sourced row. */
  sheet?: AgingSheetExtras | null
  /** Scenario 47 — which kind of receivable this row is. */
  source: 'installment' | 'invoice'
  /** Scenario 47 — days past due as of the report date, and its bucket.
   * Null means no due date on record: reported as unknown, never as current. */
  daysOverdue: number | null
  bucket: AgingBucket | null
  /** NIG #40 — the part of `ob` that sits in this row's bucket. An overdue row
   * keeps all of it; a row that is not overdue shows only what it owes for the
   * report's month under Current (0 once the month is paid). */
  bucketAmount?: number
}

export const AGING_BUCKETS = ['current', '1_30', '31_60', '61_90', '90_plus'] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]

export const AGING_BUCKET_LABELS: Record<AgingBucket, string> = {
  current: 'Current',
  '1_30': '1-30 days',
  '31_60': '31-60 days',
  '61_90': '61-90 days',
  '90_plus': '90+ days',
}

/** Outstanding split by bucket, present at every subtotal level. `later` is
 * what falls due after the report's month — outstanding, but in no bucket
 * (Current is only the month's due, NIG #40) — so the entries add up to `ob`. */
export type AgingBucketTotals = Record<AgingBucket, number> & { unknown: number; later: number }

export interface AgingReportSubtotal {
  count: number
  dp: number
  ob: number
  miDue: number
  pnlty: number
  totalPayt: number
  totalPrice: number
  lcp: number
  /** Scenario 47 — the branch x bucket matrix, at every subtotal level. */
  buckets: AgingBucketTotals
}

/** A collector group's rows, split by InstallmentAccountCategory — mirrors
 * the legacy sheet's "CATEGORY A" banner under each collector. Additive
 * alongside AgingReportCollectorGroup.rows (the flat list), not a
 * replacement — anything reading `rows` directly still works. */
export interface AgingReportCategoryGroup {
  category: InstallmentAccountCategory | null
  rows: AgingReportRow[]
  subtotal: AgingReportSubtotal
}

export interface AgingReportCollectorGroup {
  collectorId: string | null
  collectorLabel: string
  area: string | null
  /** The client's short area code (e.g. "AJUY") — collectors sort by it. */
  areaCode: string | null
  supervisorName: string | null
  rows: AgingReportRow[]
  categories: AgingReportCategoryGroup[]
  subtotal: AgingReportSubtotal
}

export interface AgingReportBranchGroup {
  branchId: string | null
  branchName: string
  collectors: AgingReportCollectorGroup[]
  subtotal: AgingReportSubtotal
}

export interface AgingReportResponse {
  asOf: string
  branches: AgingReportBranchGroup[]
  grandTotal: AgingReportSubtotal
}

/**
 * `?view=summary` / `?view=grouped`: the same tree with account rows left out
 * (summary: all of them; grouped: the flat duplicate `collector.rows` only —
 * the rows the page renders stay in `categories[].rows`). Subtotals and counts
 * are intact. `hasInstallmentRows` says whether any row of the *whole* filtered
 * report is an installment, since a single branch's rows cannot tell.
 */
export interface AgingReportLeanResponse extends AgingReportResponse {
  hasInstallmentRows: boolean
}

export const CategoryGraduationStatusEnum = z.enum(['pending', 'approved', 'rejected'])
export type CategoryGraduationStatus = z.infer<typeof CategoryGraduationStatusEnum>

export interface CategoryGraduationRequest {
  id: string
  installmentAccountId: string
  fromCategory?: InstallmentAccountCategory | null
  toCategory: InstallmentAccountCategory
  status: CategoryGraduationStatus
  requestedById?: string | null
  decidedById?: string | null
  decidedAt?: string | null
  notes?: string | null
  createdAt: string
  installmentAccount?: { id: string; accountNumber: string } | null
  requestedBy?: { id: string; name: string } | null
  decidedBy?: { id: string; name: string } | null
}

export const DamEscalationStatusEnum = z.enum(['pending', 'approved', 'rejected'])
export type DamEscalationStatus = z.infer<typeof DamEscalationStatusEnum>

export interface DamEscalationRequest {
  id: string
  installmentAccountId: string
  status: DamEscalationStatus
  requestedById?: string | null
  decidedById?: string | null
  decidedAt?: string | null
  reason?: string | null
  createdAt: string
  installmentAccount?: { id: string; accountNumber: string } | null
  requestedBy?: { id: string; name: string } | null
  decidedBy?: { id: string; name: string } | null
}

export interface CollectionIncentive {
  id: string
  collectorId: string
  branchId?: string | null
  installmentAccountId?: string | null
  category: InstallmentAccountCategory
  period: string
  amount: number | string
  status: CollectionIncentiveStatus
  approvedById?: string | null
  approvedAt?: string | null
  notes?: string | null
  isAutoGenerated?: boolean
  createdAt: string
  updatedAt: string
  collector?: { id: string; stubNumber: string; name: string } | null
  branch?: { id: string; name: string } | null
  installmentAccount?: { id: string; accountNumber: string } | null
  approvedBy?: { id: string; name: string; email?: string | null } | null
}

export interface PipelineColumn {
  stageId: string
  stageName: string
  isWonStage?: boolean
  isLostStage?: boolean
  leadCount: number
  totalValue: number
  leads: Lead[]
}

// Collections Calendar — day-grouped view of installment dues + reminders.
// Only dues bridged from a real POS InstallmentSchedule have a per-day due
// date (see backend CollectionsCalendarService) — hand-entered/imported
// InstallmentAccounts never appear in `payments`.
export interface CollectionsCalendarPayment {
  id: string
  dueDate: string
  amount: number
  arInvoiceId: string
  arInvoiceStatus: string
  outstanding: number
  customerId: string
  customerName: string
  installmentAccountId?: string | null
  accountNumber?: string | null
  branchId?: string | null
  branchName?: string | null
  collectorId?: string | null
  collectorName?: string | null
}

export interface CollectionsCalendarReminder {
  id: string
  dueAt: string
  reminderType: ReminderType
  status: ReminderStatus
  note?: string | null
  isOverdue: boolean
  customerId?: string | null
  customerName?: string | null
  leadId?: string | null
  leadName?: string | null
  installmentAccountId?: string | null
  accountNumber?: string | null
  collectorId?: string | null
  collectorName?: string | null
  assignedTo: string
}

export interface CollectionsCalendarResponse {
  range: { startDate: string; endDate: string }
  payments: CollectionsCalendarPayment[]
  reminders: CollectionsCalendarReminder[]
  meta: {
    totalPaymentsDue: number
    totalPaymentsAmount: number
    totalReminders: number
    totalOverdueReminders: number
  }
}

export interface PaginatedResponse<T> {
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    lastPage: number
  }
}
