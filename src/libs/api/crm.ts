import { api } from './client'
import type {
  PipelineStage,
  IncomeSource,
  Lead,
  Customer,
  CoMaker,
  Interaction,
  Reminder,
  CustomerSegment,
  PipelineColumn,
  PaginatedResponse,
  Collector,
  CollectorDetail,
  CollectorRemittance,
  InstallmentAccount,
  InstallmentAccountDetail,
  AccountingCustomerLite,
  Agent,
  CollectionIncentive,
  CategoryGraduationRequest,
  DamEscalationRequest,
  LegalEscalationStatus,
  AgentInvoice,
  DuplicateCheckResult,
  DuplicatePair,
  CollectionsCalendarResponse,
  CustomerSourceChannel,
  CustomerAccountType,
  InteractionType,
  InstallmentLedger,
  WithholdingTaxReceivedMarker,
  CustomerLedger,
  CustomerLedgerScope,
  AgingReportResponse,
  AgingReportLeanResponse,
  CustomerAccountSummary,
} from '@/src/schema/crm/types'
import type { CreateLeadInput, UpdateLeadInput, ConvertLeadInput } from '@/src/schema/crm/lead'
import type {
  CreateCustomerInput,
  UpdateCustomerInput,
  CoMakerFormValues,
} from '@/src/schema/crm/customer'
import type { CreateInteractionInput } from '@/src/schema/crm/interaction'
import type {
  CreateReminderInput,
  UpdateReminderInput,
  CompleteReminderInput,
} from '@/src/schema/crm/reminder'
import type {
  CreateCollectorInput,
  UpdateCollectorInput,
  CreateRemittanceInput,
} from '@/src/schema/crm/collector'
import type {
  CreateInstallmentAccountInput,
  UpdateInstallmentAccountInput,
  EarlyPayoffInput,
} from '@/src/schema/crm/installment-account'
import type {
  AccountAdjustmentContext,
  AccountMemoRecord,
  SaveAccountAdjustmentInput,
} from '@/src/schema/crm/account-adjustment'
import type { CreateAgentInput, UpdateAgentInput } from '@/src/schema/crm/agent'
import type { InstallmentSchedule } from '@/src/schema/pos'
import type {
  CreateCollectionIncentiveInput,
  RejectCollectionIncentiveInput,
} from '@/src/schema/crm/collection-incentive'

// ─── Pipeline Stages ────────────────────────────────────────

export const pipelineStagesApi = {
  list: (tenantId?: string) =>
    api.get<PipelineStage[]>('/crm/pipeline-stages', tenantId ? { tenantId } : undefined, {
      tags: ['crm:pipeline-stages'],
    }),
  get: (id: string) => api.get<PipelineStage>(`/crm/pipeline-stages/${id}`),
  create: (body: Omit<PipelineStage, 'id' | 'createdAt' | 'updatedAt'>) =>
    api.post<PipelineStage>('/crm/pipeline-stages', body),
  update: (id: string, body: Partial<PipelineStage>) =>
    api.patch<PipelineStage>(`/crm/pipeline-stages/${id}`, body),
  remove: (id: string) => api.delete(`/crm/pipeline-stages/${id}`),
}

// ─── Source of Income Tags (Docket #117) ────────────────────

export const incomeSourcesApi = {
  list: () => api.get<IncomeSource[]>('/crm/income-sources'),
  create: (name: string) => api.post<IncomeSource>('/crm/income-sources', { name }),
  update: (id: string, body: { name?: string; isActive?: boolean }) =>
    api.patch<IncomeSource>(`/crm/income-sources/${id}`, body),
}

// ─── Leads ──────────────────────────────────────────────────

export type LeadFilters = {
  search?: string
  status?: string
  stageId?: string
  assignedTo?: string
  branchId?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const leadsApi = {
  list: (filters?: LeadFilters) =>
    api.get<PaginatedResponse<Lead>>('/crm/leads', filters, {
      tags: ['crm:leads'],
    }),
  pipeline: (tenantId?: string) =>
    api.get<PipelineColumn[]>('/crm/leads/pipeline', tenantId ? { tenantId } : undefined, {
      tags: ['crm:pipeline'],
    }),
  // Scenario 29 (CRM dashboard) — real server-side status counts/win rate,
  // not derived from the capped `list()` fetch.
  statusSummary: () =>
    api.get<{ active: number; won: number; lost: number; archived: number; winRate: number }>(
      '/crm/leads/status-summary',
      undefined,
      { tags: ['crm:leads'] }
    ),
  get: (id: string) =>
    api.get<Lead & { stage: PipelineStage; interactions: Interaction[]; reminders: Reminder[] }>(
      `/crm/leads/${id}`
    ),
  create: (body: CreateLeadInput) => api.post<Lead>('/crm/leads', body),
  update: (id: string, body: UpdateLeadInput) => api.patch<Lead>(`/crm/leads/${id}`, body),
  remove: (id: string) => api.delete(`/crm/leads/${id}`),
  assign: (id: string, assignedTo: string) =>
    api.post<Lead>(`/crm/leads/${id}/assign`, { assignedTo }),
  bulkAssign: (leadIds: string[], assignedTo: string) =>
    api.post<{ count: number }>('/crm/leads/bulk-assign', { leadIds, assignedTo }),
  convert: (id: string, body: ConvertLeadInput) =>
    api.post<{ lead: Lead; customer: Customer }>(`/crm/leads/${id}/convert`, body),
}

// ─── Customers ──────────────────────────────────────────────

export type CustomerFilters = {
  search?: string
  // status/sourceChannel are still served — the CRM list dropped both
  // filters at the client's request, but the dashboard summaries and other
  // callers still narrow by them.
  status?: string
  sourceChannel?: string
  groupId?: string
  branchId?: string
  // The normalised town name from `towns()`, and its province (a name like
  // San Jose exists in two).
  town?: string
  province?: string
  accountType?: CustomerAccountType
  /** Only customers registered on/after this date (ISO). With `limit: 1`, `meta.total` is the count. */
  createdFrom?: string
  /** Only these customers — comma-separated ids, at most 200. */
  ids?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const customersApi = {
  list: (filters?: CustomerFilters) =>
    api.get<PaginatedResponse<Customer>>('/crm/customers', filters, {
      tags: ['crm:customers'],
    }),
  // The options of the Customers list's Town filter: every town that has a
  // customer, with how many.
  towns: () =>
    api.get<{ town: string; province?: string; count: number }[]>(
      '/crm/customers/towns',
      undefined,
      { tags: ['crm:customers'] }
    ),
  // Scenario 29 (CRM dashboard) — real server-side counts per source
  // channel, not derived from the capped `list()` fetch.
  sourceSummary: () =>
    api.get<{ sourceChannel: CustomerSourceChannel; count: number }[]>(
      '/crm/customers/source-summary',
      undefined,
      { tags: ['crm:customers'] }
    ),
  // Scenario 29 (CRM dashboard) — real server-side active/inactive/blocked
  // counts, not derived from the capped `list()` fetch.
  statusSummary: () =>
    api.get<{ active: number; inactive: number; blocked: number }>(
      '/crm/customers/status-summary',
      undefined,
      { tags: ['crm:customers'] }
    ),
  get: (id: string) => api.get<Customer>(`/crm/customers/${id}`),
  get360: (id: string) =>
    api.get<
      Customer & {
        leads: Lead[]
        interactions: Interaction[]
        reminders: Reminder[]
      }
    >(`/crm/customers/${id}/360`),
  // scope 'installments' narrows the ledger to financed purchases (in-house
  // plans + TPF); omitted/'all' returns every source.
  // scope 'installments' narrows the ledger to financed purchases (in-house
  // plans + TPF); planId narrows further to one contract. Both omitted from
  // the query when unset so 'all' stays the plain URL.
  /** `transactionId` narrows the ledger to one purchase — an id from the
   * response's own `transactions`, or `txn:<posTransactionId>` for a caller
   * (the POS receipt modal) that holds a sale but not the shape it became. */
  getLedger: (id: string, scope: CustomerLedgerScope = 'all', transactionId?: string) =>
    api.get<CustomerLedger>(`/crm/customers/${id}/ledger`, {
      ...(scope === 'all' ? {} : { scope }),
      ...(transactionId ? { transactionId } : {}),
    }),
  /** Docket #46 — the Business Owner deletes a live transaction from the
   * ledger: the sale is voided, with a required reason. Every rule Void has
   * still applies, and its message comes back in `error`. */
  deleteLedgerTransaction: (saleId: string, reason: string) =>
    api.post<{ id: string; status: string }>(`/pos/transactions/${saleId}/ledger-delete`, {
      reason,
    }),
  /** Scenario 78 Part 3 — the customer's agent-credited sales with their
   * commission and the Commissions - Sales voucher that released it. With the
   * ledger's `transactionId`, only that one purchase's. */
  commissions: (id: string, transactionId?: string) =>
    api.get<AgentInvoice[]>(
      `/crm/customers/${id}/commissions`,
      transactionId ? { transactionId } : undefined
    ),
  /** Every ACTIVE account the customer has (aging-sheet or POS-originated),
   * for the "Active accounts" card and its SOA / Demand Letter prints. */
  getAccounts: (id: string) => api.get<CustomerAccountSummary[]>(`/crm/customers/${id}/accounts`),
  create: (body: CreateCustomerInput) => api.post<Customer>('/crm/customers', body),
  checkDuplicate: (params: {
    email?: string
    phone?: string
    taxId?: string
    companyName?: string
  }) => api.get<DuplicateCheckResult>('/crm/customers/check-duplicate', params),
  update: (id: string, body: UpdateCustomerInput) =>
    api.patch<Customer>(`/crm/customers/${id}`, body),
  getInstallmentSchedules: (id: string, options: { withAgingAccounts?: boolean } = {}) =>
    // The customer pages ask for every branch's loaded (aging-sheet) accounts
    // too ('all'), flagged isAgingAccount, and list them apart from the POS plans.
    api.get<InstallmentSchedule[]>(
      `/pos/customers/${id}/installment-schedules${options.withAgingAccounts ? '?withAgingAccounts=all' : ''}`
    ),
  remove: (id: string) => api.delete(`/crm/customers/${id}`),
  listDuplicates: () => api.get<DuplicatePair[]>('/crm/customers/duplicates'),
  dismissDuplicate: (customerAId: string, customerBId: string) =>
    api.post('/crm/customers/duplicates/dismiss', { customerAId, customerBId }),
  merge: (survivorId: string, duplicateId: string, fieldOverrides?: Partial<UpdateCustomerInput>) =>
    api.post<Customer>(`/crm/customers/${survivorId}/merge`, { duplicateId, fieldOverrides }),
  // Single-row co-maker writes — unlike `update`'s coMakers[] array (which
  // replaces the whole set and reassigns every id), these only ever touch
  // one co-maker, so anything else pointing at it (e.g. a Credit
  // Application's coMakerId) stays linked.
  addCoMaker: (customerId: string, body: CoMakerFormValues) =>
    api.post<CoMaker>(`/crm/customers/${customerId}/co-makers`, body),
  updateCoMaker: (customerId: string, coMakerId: string, body: Partial<CoMakerFormValues>) =>
    api.patch<CoMaker>(`/crm/customers/${customerId}/co-makers/${coMakerId}`, body),
}

// ─── Interactions ───────────────────────────────────────────

export type InteractionFilters = {
  customerId?: string
  leadId?: string
  installmentAccountId?: string
  collectorId?: string
  interactionType?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const interactionsApi = {
  list: (filters?: InteractionFilters) =>
    api.get<PaginatedResponse<Interaction>>('/crm/interactions', filters),
  create: (body: CreateInteractionInput) => api.post<Interaction>('/crm/interactions', body),
  remove: (id: string) => api.delete(`/crm/interactions/${id}`),
  // Scenario 29 (CRM dashboard) follow-up — real server-side counts per
  // interaction type, not derived from the capped `list()` fetch.
  typeSummary: () =>
    api.get<{ interactionType: InteractionType; count: number }[]>(
      '/crm/interactions/type-summary'
    ),
}

// ─── Reminders ──────────────────────────────────────────────

export type ReminderFilters = {
  assignedTo?: string
  status?: string
  customerId?: string
  leadId?: string
  installmentAccountId?: string
  collectorId?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const remindersApi = {
  list: (filters?: ReminderFilters) =>
    api.get<PaginatedResponse<Reminder>>('/crm/reminders', filters),
  mine: (userId: string) => api.get<Reminder[]>('/crm/reminders/mine', { userId }),
  // Scenario 29 follow-up — real server-side Total Pending/Overdue/Due
  // Today counts, not derived from the capped `list()` fetch.
  statusSummary: () =>
    api.get<{ totalPending: number; overdue: number; dueToday: number }>(
      '/crm/reminders/status-summary'
    ),
  create: (body: CreateReminderInput) => api.post<Reminder>('/crm/reminders', body),
  update: (id: string, body: UpdateReminderInput) =>
    api.patch<Reminder>(`/crm/reminders/${id}`, body),
  complete: (id: string, body?: CompleteReminderInput) =>
    api.post<Reminder>(`/crm/reminders/${id}/complete`, body),
  remove: (id: string) => api.delete(`/crm/reminders/${id}`),
}

// ─── Collectors ─────────────────────────────────────────────

export type CollectorFilters = {
  search?: string
  branchId?: string
  /** With branchId: also the collectors assigned to no branch. */
  includeUnassigned?: 'true'
  status?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const collectorsApi = {
  list: (filters?: CollectorFilters) =>
    api.get<PaginatedResponse<Collector>>('/crm/collectors', filters, {
      tags: ['crm:collectors'],
    }),
  get: (id: string) => api.get<CollectorDetail>(`/crm/collectors/${id}`),
  create: (body: CreateCollectorInput) => api.post<Collector>('/crm/collectors', body),
  update: (id: string, body: UpdateCollectorInput) =>
    api.patch<Collector>(`/crm/collectors/${id}`, body),
  remove: (id: string) => api.delete(`/crm/collectors/${id}`),
  remit: (id: string, body: CreateRemittanceInput) =>
    api.post<CollectorRemittance>(`/crm/collectors/${id}/remittances`, body),
}

// ─── Installment Accounts ───────────────────────────────────

export type InstallmentAccountFilters = {
  search?: string
  customerId?: string
  branchId?: string
  collectorId?: string
  category?: string
  classification?: string
  status?: string
  /** Due Date range on the next due date, YYYY-MM-DD, both ends inclusive. */
  dueFrom?: string
  dueTo?: string
  page?: number
  /** At most 20 — the API rejects more. */
  limit?: number
  /** 'dueDate' sorts by the Due Date the list shows; accounts with none come last. */
  sortBy?: 'createdAt' | 'dueDate'
  sortOrder?: 'asc' | 'desc'
} & Record<string, string | number | boolean | undefined>

/**
 * Scenario 79 — the client's Settle Early formula:
 * payoff = ID / Terms × MOS RUN + LCP − Total Paid.
 */
export interface EarlyPayoffQuote {
  installmentAccountId: string
  asOf: string
  interestDifferential: number | string
  termMonths: number
  listedCashPrice: number | string
  /** MOS RUN — months elapsed by asOf (dues whose date has arrived), not months paid. */
  monthsRun: number
  /** Down payment included. */
  totalPaid: number
  /** What the settlement clears off the account. */
  receivable: number
  /** ID / Terms × MOS RUN — the interest the customer still pays. */
  interestCharged: number
  /** The interest forgiven: receivable − payoff. */
  discount: number
  payoffAmount: number
  blockedReason: 'unpaid_down_payment' | 'no_receivable' | 'nothing_outstanding' | null
  /** The earliest payment date it can be settled on (YYYY-MM-DD): the later of the sale and the last payment. */
  earliestDate: string | null
}

export const installmentAccountsApi = {
  list: (filters?: InstallmentAccountFilters) =>
    api.get<PaginatedResponse<InstallmentAccount>>('/crm/installment-accounts', filters, {
      tags: ['crm:installment-accounts'],
    }),
  get: (id: string) => api.get<InstallmentAccountDetail>(`/crm/installment-accounts/${id}`),
  /** `withCustomerReceipts` lays the customer's acknowledgement receipts on the
   * plan's ledger as credit rows (and moves its header figures to match). A
   * receipt is a credit on the customer, not on one plan, so ask for it only
   * where this plan is all the customer has — see CustomerLedgerView's print. */
  getLedger: (id: string, options: { withCustomerReceipts?: boolean } = {}) =>
    api.get<InstallmentLedger>(
      `/crm/installment-accounts/${id}/ledger`,
      options.withCustomerReceipts ? { withCustomerReceipts: true } : undefined
    ),
  create: (body: CreateInstallmentAccountInput) =>
    api.post<InstallmentAccountDetail>('/crm/installment-accounts', body),
  update: (id: string, body: UpdateInstallmentAccountInput) =>
    api.patch<InstallmentAccountDetail>(`/crm/installment-accounts/${id}`, body),
  remove: (id: string) => api.delete(`/crm/installment-accounts/${id}`),
  getAdjustment: (id: string) =>
    api.get<AccountAdjustmentContext>(`/crm/installment-accounts/${id}/ar-edit`),
  adjust: (id: string, body: SaveAccountAdjustmentInput) =>
    api.patch<{ account: InstallmentAccountDetail; memo: AccountMemoRecord | null }>(
      `/crm/installment-accounts/${id}/ar-edit`,
      body
    ),
  suggestCollector: (customerId: string) =>
    api.get<{ collectorId: string | null; reason: string }>(
      '/crm/installment-accounts/suggest-collector',
      { customerId }
    ),
  earlyPayoff: (id: string, body: EarlyPayoffInput) =>
    api.post<InstallmentAccountDetail>(`/crm/installment-accounts/${id}/early-payoff`, body),
  /** Scenario 79 — as of `asOf` (YYYY-MM-DD, the payment date; today if omitted). */
  getEarlyPayoffQuote: (id: string, asOf?: string) =>
    api.get<EarlyPayoffQuote>(
      `/crm/installment-accounts/${id}/early-payoff-quote`,
      asOf ? { asOf } : undefined
    ),
  requestGraduation: (id: string, body: { notes?: string }) =>
    api.post<CategoryGraduationRequest>(
      `/crm/installment-accounts/${id}/graduation-requests`,
      body
    ),
  listGraduationRequests: (id: string) =>
    api.get<CategoryGraduationRequest[]>(`/crm/installment-accounts/${id}/graduation-requests`),
  listAllGraduationRequests: (status?: string) =>
    api.get<CategoryGraduationRequest[]>(
      '/crm/installment-accounts/graduation-requests',
      status ? { status } : undefined
    ),
  approveGraduation: (id: string, requestId: string) =>
    api.post<InstallmentAccountDetail>(
      `/crm/installment-accounts/${id}/graduation-requests/${requestId}/approve`
    ),
  rejectGraduation: (id: string, requestId: string, body: { reason?: string }) =>
    api.post<CategoryGraduationRequest>(
      `/crm/installment-accounts/${id}/graduation-requests/${requestId}/reject`,
      body
    ),
  requestDamEscalation: (id: string, body: { reason?: string }) =>
    api.post<DamEscalationRequest>(`/crm/installment-accounts/${id}/dam-escalation-requests`, body),
  listDamEscalationRequests: (id: string) =>
    api.get<DamEscalationRequest[]>(`/crm/installment-accounts/${id}/dam-escalation-requests`),
  listAllDamEscalationRequests: (status?: string) =>
    api.get<DamEscalationRequest[]>(
      '/crm/installment-accounts/dam-escalation-requests',
      status ? { status } : undefined
    ),
  approveDamEscalation: (id: string, requestId: string) =>
    api.post<InstallmentAccountDetail>(
      `/crm/installment-accounts/${id}/dam-escalation-requests/${requestId}/approve`
    ),
  rejectDamEscalation: (id: string, requestId: string, body: { reason?: string }) =>
    api.post<DamEscalationRequest>(
      `/crm/installment-accounts/${id}/dam-escalation-requests/${requestId}/reject`,
      body
    ),
  updateLegalEscalation: (id: string, body: { status: LegalEscalationStatus; notes?: string }) =>
    api.patch<InstallmentAccountDetail>(`/crm/installment-accounts/${id}/legal-escalation`, body),
  /** The ledger's "W/tax received" tick box — a marker only; posts nothing. */
  setWithholdingTaxReceived: (id: string, received: boolean) =>
    api.patch<WithholdingTaxReceivedMarker>(
      `/crm/installment-accounts/${id}/withholding-tax-received`,
      { received }
    ),
  agingReport: (filters?: {
    asOf?: string
    branchId?: string
    collectorId?: string
    supervisorName?: string
  }) => api.get<AgingReportResponse>('/crm/installment-accounts/reports/aging', filters),
  /**
   * The lean shapes (see AgingReportLeanResponse). `branchId: 'unassigned'`
   * selects the report's "no branch" group, which has no id of its own.
   */
  agingReportLean: (filters: {
    view: 'summary' | 'grouped'
    asOf?: string
    branchId?: string
    collectorId?: string
    supervisorName?: string
  }) => api.get<AgingReportLeanResponse>('/crm/installment-accounts/reports/aging', filters),
}

// ─── Accounting Customers (used to link installment accounts) ──

export const accountingCustomersApi = {
  search: (search?: string) =>
    api.get<AccountingCustomerLite[]>('/customers', search ? { search } : undefined),
}

// ─── Customer Segments ──────────────────────────────────────

export const segmentsApi = {
  list: (tenantId?: string) =>
    api.get<CustomerSegment[]>('/crm/customer-segments', tenantId ? { tenantId } : undefined),
  get: (id: string) => api.get<CustomerSegment>(`/crm/customer-segments/${id}`),
  members: (id: string) => api.get<Customer[]>(`/crm/customer-segments/${id}/members`),
  create: (
    body: Omit<
      CustomerSegment,
      'id' | 'memberCount' | 'lastRefreshedAt' | 'createdAt' | 'updatedAt'
    >
  ) => api.post<CustomerSegment>('/crm/customer-segments', body),
  update: (id: string, body: Partial<CustomerSegment>) =>
    api.patch<CustomerSegment>(`/crm/customer-segments/${id}`, body),
  refresh: (id: string) => api.post<CustomerSegment>(`/crm/customer-segments/${id}/refresh`),
  remove: (id: string) => api.delete(`/crm/customer-segments/${id}`),
}

// ─── Sales Agents ───────────────────────────────────────────

export type AgentFilters = {
  search?: string
  status?: string
  /** Docket NIG #130 — sales_agent, promodiser or employee. */
  category?: string
  branchId?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const agentsApi = {
  list: (filters?: AgentFilters) =>
    api.get<PaginatedResponse<Agent>>('/crm/agents', filters, {
      tags: ['crm:agents'],
    }),
  get: (id: string) => api.get<Agent>(`/crm/agents/${id}`),
  create: (body: CreateAgentInput) => api.post<Agent>('/crm/agents', body),
  update: (id: string, body: UpdateAgentInput) => api.patch<Agent>(`/crm/agents/${id}`, body),
  remove: (id: string) => api.delete(`/crm/agents/${id}`),
  invoices: (id: string) => api.get<AgentInvoice[]>(`/crm/agents/${id}/invoices`),
}

// ─── Collection Incentives ──────────────────────────────────

export type CollectionIncentiveFilters = {
  collectorId?: string
  branchId?: string
  period?: string
  status?: string
  page?: number
  limit?: number
} & Record<string, string | number | boolean | undefined>

export const collectionIncentivesApi = {
  list: (filters?: CollectionIncentiveFilters) =>
    api.get<PaginatedResponse<CollectionIncentive>>('/crm/collection-incentives', filters, {
      tags: ['crm:collection-incentives'],
    }),
  get: (id: string) => api.get<CollectionIncentive>(`/crm/collection-incentives/${id}`),
  create: (body: CreateCollectionIncentiveInput) =>
    api.post<CollectionIncentive>('/crm/collection-incentives', body),
  remove: (id: string) => api.delete(`/crm/collection-incentives/${id}`),
  approve: (id: string) =>
    api.post<CollectionIncentive>(`/crm/collection-incentives/${id}/approve`),
  reject: (id: string, body: RejectCollectionIncentiveInput) =>
    api.post<CollectionIncentive>(`/crm/collection-incentives/${id}/reject`, body),
  generateMonthly: (body: { period: string; ratePercent?: number }) =>
    api.post<{
      period: string
      ratePercent: number
      created: CollectionIncentive[]
      skipped: { collectorId: string; reason: string }[]
    }>('/crm/collection-incentives/generate-monthly', body),
}

// ─── Collections Calendar ───────────────────────────────────

export type CollectionsCalendarFilters = {
  startDate: string
  endDate?: string
  branchId?: string
  collectorId?: string
  customerId?: string
  leadId?: string
} & Record<string, string | number | boolean | undefined>

export const collectionsCalendarApi = {
  get: (filters: CollectionsCalendarFilters) =>
    api.get<CollectionsCalendarResponse>('/crm/collections-calendar', filters),
}
