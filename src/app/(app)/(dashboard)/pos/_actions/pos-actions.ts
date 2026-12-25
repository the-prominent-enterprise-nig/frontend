'use server'

import { api, ApiResponse } from '@/src/libs/api/client'
import { revalidateTag } from 'next/cache'
import { branchDisplayName } from '@/src/libs/format/locationLabel'
import { getSessionIfAvailable } from '@/src/libs/auth/actions/get-session'
import type {
  PosCustomer,
  PosEmployeeResult,
  CollectionsCustomer,
  CreateWalkInCustomerInput,
  PosTerminal,
  CashierTerminalAccess,
  PaymentMethodConfig,
  PaymentMethodOption,
  CreateCustomPaymentMethodInput,
  CreateTerminalInput,
  UpdateTerminalInput,
  PosSession,
  OpenSessionInput,
  CloseSessionInput,
  SessionReconciliation,
  SessionTenderSummary,
  SalesSummary,
  PosTransaction,
  CustomerHistoryItem,
  CreateTransactionInput,
  AddPaymentInput,
  PromoCode,
  CreatePromoCodeInput,
  UpdatePromoCodeInput,
  ValidatePromoCodeInput,
  PromoValidationResult,
  GiftCard,
  IssueGiftCardInput,
  LoyaltyAccount,
  LoyaltyTransaction,
  EarnPointsInput,
  RedeemPointsInput,
  CreateLoyaltyAccountInput,
  LoyaltyProgram,
  CreateLoyaltyProgramInput,
  UpdateLoyaltyProgramInput,
  PosConfig,
  CreatePosConfigInput,
  UpdatePosConfigInput,
  CashDrawerEvent,
  CreateCashDrawerEventInput,
  FinancingTerm,
  CreateFinancingTermInput,
  UpdateFinancingTermInput,
  TpfProvider,
  CreateTpfProviderInput,
  UpdateTpfProviderInput,
  ComputeInstallmentPreviewInput,
  InstallmentPreview,
  InstallmentSchedule,
  ParkedSale,
  ParkSaleInput,
  HandoverSessionInput,
  HandoverSessionResult,
  SendReceiptInput,
  SendReceiptResult,
  SyncTransactionsInput,
  SyncTransactionsResult,
  CrossBranchStockResult,
  GiftCardHistoryEntry,
  SessionDisplay,
  PosVoidRequest,
  SubmitVoidRequestInput,
  ReviewVoidRequestInput,
  PosCancellationRequest,
  SubmitCancellationInput,
  ReviewCancellationInput,
  CreateTransactionResult,
  PosReleaseFormRequest,
  ReleaseFormStatusResult,
  ReviewReleaseFormInput,
  PosReturnRefundRequest,
  ReturnRefundStatusResult,
  ReviewReturnRefundInput,
  SkuReservation,
  CreateSkuReservationInput,
  SkuReservationFilters,
  FulfilSkuReservationInput,
  CustomerAdvance,
  CreateCustomerAdvanceInput,
  CustomerAdvanceFilters,
  PriceOverrideLog,
} from '@/src/schema/pos'
import { isPendingApproval } from '@/src/schema/pos'
import type { BranchPaymentMethod, PosPaymentMethod } from '@/src/schema/pos'

const TAGS = {
  terminals: 'pos-terminals',
  terminal: (id: string) => `pos-terminal-${id}`,
  sessions: 'pos-sessions',
  session: (id: string) => `pos-session-${id}`,
  transactions: 'pos-transactions',
  transaction: (id: string) => `pos-transaction-${id}`,
  promoCodes: 'pos-promo-codes',
  promoCode: (id: string) => `pos-promo-code-${id}`,
  giftCards: 'pos-gift-cards',
  loyalty: (customerId: string) => `pos-loyalty-${customerId}`,
  loyaltyProgram: 'pos-loyalty-program',
  cashDrawer: (sessionId: string) => `pos-cash-drawer-${sessionId}`,
  financingTerms: 'pos-financing-terms',
  tpfProviders: 'pos-tpf-providers',
  parkedSales: 'pos-parked-sales',
  posConfig: 'pos-config',
  receiptBranding: 'pos-receipt-branding',
  voidRequests: 'pos-void-requests',
  voidRequest: (txId: string) => `pos-void-requests-${txId}`,
  cancellationRequests: 'pos-cancellation-requests',
  cancellationRequest: (id: string) => `pos-cancellation-request-${id}`,
  releaseFormRequests: 'pos-release-form-requests',
  releaseFormRequest: (id: string) => `pos-release-form-request-${id}`,
  returnRefundRequests: 'pos-return-refund-requests',
  returnRefundRequest: (id: string) => `pos-return-refund-request-${id}`,
  cashInTransit: 'pos-cash-in-transit',
  skuReservations: 'inventory-sku-reservations',
  skuReservation: (id: string) => `inventory-sku-reservation-${id}`,
}

export async function getTerminals(filters?: {
  branchId?: string
}): Promise<ApiResponse<PosTerminal[]>> {
  try {
    const result = await api.get<PosTerminal[]>('/pos/terminals', filters as Record<string, string>)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch terminals' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch terminals' }
  }
}

export async function getTerminal(id: string): Promise<ApiResponse<PosTerminal>> {
  try {
    const result = await api.get<PosTerminal>(`/pos/terminals/${id}`, undefined, {
      tags: [TAGS.terminal(id)],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Terminal not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch terminal' }
  }
}

export async function createTerminal(
  input: CreateTerminalInput
): Promise<ApiResponse<PosTerminal>> {
  try {
    const result = await api.post<PosTerminal>('/pos/terminals', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create terminal' }
    }
    revalidateTag(TAGS.terminals, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create terminal' }
  }
}

export async function updateTerminal(
  id: string,
  input: UpdateTerminalInput
): Promise<ApiResponse<PosTerminal>> {
  try {
    const result = await api.patch<PosTerminal>(`/pos/terminals/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update terminal' }
    }
    revalidateTag(TAGS.terminals, 'max')
    revalidateTag(TAGS.terminal(id), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update terminal' }
  }
}

export async function deleteTerminal(id: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/terminals/${id}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete terminal' }
    }
    revalidateTag(TAGS.terminals, 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete terminal' }
  }
}

export async function getSessions(filters?: {
  terminalId?: string
  branchId?: string
  cashierId?: string
  status?: string
  dateFrom?: string
  dateTo?: string
}): Promise<ApiResponse<PosSession[]>> {
  try {
    const result = await api.get<PosSession[]>('/pos/sessions', filters as Record<string, string>)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch sessions' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch sessions' }
  }
}

export async function getSession(id: string): Promise<ApiResponse<PosSession>> {
  try {
    const result = await api.get<PosSession>(`/pos/sessions/${id}`, undefined, {
      tags: [TAGS.session(id)],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Session not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch session' }
  }
}

export async function openSession(input: OpenSessionInput): Promise<ApiResponse<PosSession>> {
  try {
    const result = await api.post<PosSession>('/pos/sessions/open', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to open session' }
    }
    revalidateTag(TAGS.sessions, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to open session' }
  }
}

export async function closeSession(
  id: string,
  input: CloseSessionInput
): Promise<ApiResponse<PosSession>> {
  try {
    const result = await api.post<PosSession>(`/pos/sessions/${id}/close`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to close session' }
    }
    revalidateTag(TAGS.sessions, 'max')
    revalidateTag(TAGS.session(id), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to close session' }
  }
}

export async function getSessionTenderSummary(
  id: string
): Promise<ApiResponse<SessionTenderSummary>> {
  try {
    const result = await api.get<SessionTenderSummary>(`/pos/sessions/${id}/tender-summary`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load tender summary' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to load tender summary' }
  }
}

export async function getSessionReconciliation(
  id: string
): Promise<ApiResponse<SessionReconciliation>> {
  try {
    const result = await api.get<SessionReconciliation>(`/pos/sessions/${id}/reconciliation`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch reconciliation' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch reconciliation' }
  }
}

export async function getSalesSummary(filters?: {
  dateFrom?: string
  dateTo?: string
  branchId?: string
  cashierId?: string
  groupBy?: 'daily' | 'weekly'
}): Promise<ApiResponse<SalesSummary[]>> {
  try {
    const result = await api.get<SalesSummary[]>(
      '/pos/sessions/summary',
      filters as Record<string, string>
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch sales summary' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch sales summary' }
  }
}

export interface TransactionFilters {
  sessionId?: string
  branchId?: string
  /** Only one caravan's sales — ended and closed caravans included. */
  caravanId?: string
  /** Without caravanId: 'branch_only' leaves every caravan's sales out,
   * 'caravans' keeps only them; omitted, both. */
  caravanScope?: 'branch_only' | 'caravans'
  transactionType?: string
  /** Ticket #24 follow-up — cash · installment · installment_inhouse ·
   * installment_tpf · charge (see INVOICE_TYPE_FILTER_OPTIONS). */
  invoiceType?: string
  customerId?: string
  transactionNumber?: string
  dateFrom?: string
  dateTo?: string
}

/** One page of the Transactions list, and how many sales match in all. */
export interface TransactionsPage {
  items: PosTransaction[]
  meta: { page: number; limit: number; total: number; pageCount: number }
}

export async function getTransactionsPage(
  params: TransactionFilters & {
    status?: string
    page?: number
    limit?: number
    /** By SI / DR No. over every matching sale; omitted, newest first. */
    docNoSort?: 'asc' | 'desc'
  }
): Promise<ApiResponse<TransactionsPage>> {
  try {
    const result = await api.get<TransactionsPage>('/pos/transactions/page', { ...params })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch transactions' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch transactions' }
  }
}

/** Every matching sale, for screens that add them up. A list to browse reads
 * getTransactionsPage. */
export async function getTransactions(
  filters?: TransactionFilters
): Promise<ApiResponse<PosTransaction[]>> {
  try {
    const result = await api.get<PosTransaction[]>(
      '/pos/transactions',
      filters as Record<string, string>
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch transactions' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch transactions' }
  }
}

export async function getTransaction(id: string): Promise<ApiResponse<PosTransaction>> {
  try {
    const result = await api.get<PosTransaction>(`/pos/transactions/${id}`, undefined, {
      tags: [TAGS.transaction(id)],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Transaction not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch transaction' }
  }
}

export async function createTransaction(
  input: CreateTransactionInput
): Promise<ApiResponse<CreateTransactionResult>> {
  try {
    const result = await api.post<CreateTransactionResult>('/pos/transactions', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create transaction' }
    }
    if (!isPendingApproval(result.data)) {
      // Completed directly (e.g. a self-approving submitter) — no RFD was
      // created, just the transaction itself.
      revalidateTag(TAGS.transactions, 'max')
    } else {
      // Serialized/charge/installment sales that need manager approval
      // create a new PosReleaseFormRequest here — without this, the Release
      // & Application Form Approvals screen (cached under this same tag)
      // can go on showing a stale list that's missing the one just
      // submitted, until something else happens to revalidate it.
      revalidateTag(TAGS.releaseFormRequests, 'max')
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create transaction' }
  }
}

export async function addPayment(
  transactionId: string,
  input: AddPaymentInput
): Promise<ApiResponse<PosTransaction>> {
  try {
    const result = await api.post<PosTransaction>(
      `/pos/transactions/${transactionId}/payments`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to add payment' }
    }
    revalidateTag(TAGS.transaction(transactionId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to add payment' }
  }
}

/** Docket NIG #104 — a customer's unapplied deposits for the Checkout's
 * "Customer deposit available" box, by the branch that received them, oldest
 * first. A branch user gets only their own branch's; Head Office gets every
 * branch's and may choose between them. */
export interface CustomerDepositBalance {
  canChooseBranch: boolean
  branches: {
    branchId: string | null
    branchName: string | null
    available: number
    /** The date of its oldest deposit with some left: the one drawn first. */
    oldestDate: string
  }[]
}

export async function getCustomerDepositBalance(
  customerId: string
): Promise<ApiResponse<CustomerDepositBalance>> {
  try {
    const result = await api.get<CustomerDepositBalance>(
      `/pos/customers/${customerId}/deposit-balance`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load the customer deposit' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to load the customer deposit' }
  }
}

/** Docket NIG #104 — pay part or all of a sale from the customer's deposit:
 * its cash lines, or (with installmentScheduleId) one in-house plan's down
 * payment. The backend caps it at what is due and what the customer has. */
export async function applyCustomerDeposit(
  transactionId: string,
  input: { amount: number; installmentScheduleId?: string; depositBranchId?: string }
): Promise<ApiResponse<unknown>> {
  try {
    const result = await api.post<unknown>(
      `/pos/transactions/${transactionId}/customer-deposit`,
      input
    )
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to apply the customer deposit' }
    }
    revalidateTag(TAGS.transaction(transactionId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to apply the customer deposit' }
  }
}

// Scenario 03, Part 3 — "Reserve" checkout mode never creates a
// PosTransaction; it creates a SkuReservation (+ optional CustomerAdvance
// deposit) instead. Surfaced at /pos/reservations (Part 7).
export async function createSkuReservation(
  input: CreateSkuReservationInput
): Promise<ApiResponse<SkuReservation>> {
  try {
    const result = await api.post<SkuReservation>('/inventory/sku-reservations', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create reservation' }
    }
    revalidateTag(TAGS.skuReservations, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create reservation' }
  }
}

export async function createCustomerAdvance(
  input: CreateCustomerAdvanceInput
): Promise<ApiResponse<CustomerAdvance>> {
  try {
    const result = await api.post<CustomerAdvance>('/accounting/customer-advances', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to record deposit' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to record deposit' }
  }
}

// SkuReservation.depositAmount stays 0 until fulfilment (Part 1's own
// design — see createSkuReservation's comment) — the actual deposit lives
// on a separate CustomerAdvance row, which /pos/reservations (Part 7) needs
// to join in itself to show what was really collected.
export async function getCustomerAdvances(
  filters?: CustomerAdvanceFilters
): Promise<ApiResponse<CustomerAdvance[]>> {
  try {
    const params = filters
      ? Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined))
      : undefined
    const result = await api.get<CustomerAdvance[]>('/accounting/customer-advances', params)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch customer advances' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch customer advances' }
  }
}

// Scenario 03, Part 7 — reservations list/detail + the actions Part 4-6 only
// ever exposed via raw API calls (fulfil, request/approve/reject cancel).
export async function getSkuReservations(
  filters?: SkuReservationFilters
): Promise<ApiResponse<SkuReservation[]>> {
  try {
    const params = filters
      ? Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined))
      : undefined
    const result = await api.get<SkuReservation[]>('/inventory/sku-reservations', params, {
      tags: [TAGS.skuReservations],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch reservations' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch reservations' }
  }
}

export async function fulfilSkuReservation(
  id: string,
  input: FulfilSkuReservationInput
): Promise<ApiResponse<SkuReservation>> {
  try {
    const result = await api.post<SkuReservation>(`/inventory/sku-reservations/${id}/fulfil`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fulfil reservation' }
    }
    revalidateTag(TAGS.skuReservations, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fulfil reservation' }
  }
}

export async function requestCancelSkuReservation(
  id: string,
  reason: string
): Promise<ApiResponse<SkuReservation>> {
  try {
    const result = await api.post<SkuReservation>(
      `/inventory/sku-reservations/${id}/request-cancel`,
      { reason }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to request cancellation' }
    }
    revalidateTag(TAGS.skuReservations, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to request cancellation' }
  }
}

export async function approveCancelSkuReservation(
  id: string
): Promise<ApiResponse<SkuReservation>> {
  try {
    const result = await api.post<SkuReservation>(
      `/inventory/sku-reservations/${id}/approve-cancel`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to approve cancellation' }
    }
    revalidateTag(TAGS.skuReservations, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to approve cancellation' }
  }
}

export async function rejectCancelSkuReservation(
  id: string,
  reason: string
): Promise<ApiResponse<SkuReservation>> {
  try {
    const result = await api.post<SkuReservation>(
      `/inventory/sku-reservations/${id}/reject-cancel`,
      { reason }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to reject cancellation' }
    }
    revalidateTag(TAGS.skuReservations, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to reject cancellation' }
  }
}

export async function voidTransaction(id: string): Promise<ApiResponse<PosTransaction>> {
  try {
    const result = await api.post<PosTransaction>(`/pos/transactions/${id}/void`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to void transaction' }
    }
    revalidateTag(TAGS.transactions, 'max')
    revalidateTag(TAGS.transaction(id), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to void transaction' }
  }
}

export async function itemLookup(
  q?: string,
  branchId?: string,
  limit = 500
): Promise<ApiResponse<unknown[]>> {
  try {
    type CatalogItem = Record<string, unknown>
    type CatalogEnvelope =
      | CatalogItem[]
      | { data: CatalogItem[]; total?: number; page?: number; limit?: number }

    const params: Record<string, string> = {
      limit: String(limit),
      ...(q ? { search: q } : {}),
      ...(branchId ? { branchId } : {}),
    }

    const result = await api.get<CatalogEnvelope>('/pos/catalog', params)

    if (!result.success) return { success: false, error: result.error || 'Item lookup failed' }

    // Endpoint may return a bare array or a paginated { data: [...], total, page, limit } envelope
    const raw = result.data ?? []
    let rows: CatalogItem[] = Array.isArray(raw)
      ? raw
      : ((raw as { data?: CatalogItem[] }).data ?? [])

    // If paginated and there are more pages, fetch them all
    if (!Array.isArray(raw)) {
      const envelope = raw as { data?: CatalogItem[]; total?: number; limit?: number }
      const total = envelope.total ?? rows.length
      const pageSize = envelope.limit ?? limit
      if (total > pageSize) {
        const totalPages = Math.ceil(total / pageSize)
        const rest = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, i) =>
            api.get<CatalogEnvelope>('/pos/catalog', { ...params, page: String(i + 2) })
          )
        )
        for (const r of rest) {
          if (!r.success) continue
          const pageRaw = r.data
          const pageRows = Array.isArray(pageRaw)
            ? pageRaw
            : ((pageRaw as { data?: CatalogItem[] })?.data ?? [])
          rows = rows.concat(pageRows)
        }
      }
    }

    const DECIMAL_UOM_CODES = new Set([
      'kg',
      'g',
      'mg',
      'lb',
      'oz',
      'l',
      'ml',
      'liter',
      'litre',
      'liters',
      'litres',
      'gram',
      'grams',
      'kilogram',
      'kilograms',
      'milligram',
      'milligrams',
    ])

    const items = rows.map((item) => {
      const taxRateObj = item.taxRate as Record<string, unknown> | null | undefined
      const taxRate =
        taxRateObj != null && typeof taxRateObj === 'object'
          ? Number(taxRateObj.ratePercent ?? taxRateObj.rate) || null
          : item.taxRate != null
            ? Number(item.taxRate)
            : null

      // Try every field name the backend might use for the UOM
      const baseUnit = (item.baseUnit ?? item.unit ?? item.uom ?? item.unitOfMeasure) as
        | Record<string, unknown>
        | null
        | undefined
      const uomCode = (baseUnit?.code ??
        baseUnit?.name ??
        item.uomCode ??
        item.baseUnitCode ??
        item.unitCode ??
        item.uomName) as string | undefined
      const allowDecimal =
        baseUnit?.allowDecimal === true ||
        (baseUnit?.allowDecimal !== false &&
          !!uomCode &&
          DECIMAL_UOM_CODES.has(uomCode.toLowerCase()))

      return {
        id: item.id as string,
        name: item.name as string,
        sku: (item.sku as string | undefined) ?? '',
        barcode: (item.barcodes as { barcode: string }[] | undefined)?.[0]?.barcode ?? null,
        price: Number(item.price ?? item.sellingPrice ?? 0),
        stockQty: (item.stockQty ?? item.totalStockQuantity ?? item.stockQuantity) as
          | number
          | undefined,
        taxRateId: (item.taxRateId as string | null) ?? null,
        taxRate,
        baseUnitId: (item.baseUnitId as string | undefined) ?? undefined,
        uomCode,
        allowDecimal,
        isBundle: Boolean(item.isBundle),
        pricingMode: (item.pricingMode as 'inclusive' | 'exclusive' | undefined) ?? undefined,
        isSerialTracked: Boolean(item.isSerialTracked),
        requiresSecondarySerial: Boolean(item.requiresSecondarySerial),
        brand: (item.brand as { id: string; name: string } | null | undefined) ?? null,
        category: (item.category as { id: string; name: string } | null | undefined) ?? null,
        // Docket #28 — a price override names the unit's Type; this mapping
        // is a whitelist, so the field has to be listed here to reach checkout.
        itemType: (item.itemType as { id: string; name: string } | null | undefined) ?? null,
        modelNumber: (item.modelNumber as string | null | undefined) ?? null,
        // Docket NIG #116 — the Price Use a new line on this item starts on
        // (CR-BR, else its lowest in-house price). Listed for the same reason.
        defaultPriceUseTypeId: (item.defaultPriceUseTypeId as string | null | undefined) ?? null,
      }
    })

    return { success: true, data: items }
  } catch {
    return { success: false, error: 'Failed to look up items' }
  }
}

// ─── Promo Codes ──────────────────────────────────────────────────────────────

export async function getPromoCodes(): Promise<ApiResponse<PromoCode[]>> {
  try {
    const result = await api.get<PromoCode[]>('/pos/promo-codes', undefined, {
      tags: [TAGS.promoCodes],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch promo codes' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch promo codes' }
  }
}

export async function createPromoCode(
  input: CreatePromoCodeInput
): Promise<ApiResponse<PromoCode>> {
  try {
    const result = await api.post<PromoCode>('/pos/promo-codes', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create promo code' }
    }
    revalidateTag(TAGS.promoCodes, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create promo code' }
  }
}

export async function updatePromoCode(
  id: string,
  input: UpdatePromoCodeInput
): Promise<ApiResponse<PromoCode>> {
  try {
    const result = await api.patch<PromoCode>(`/pos/promo-codes/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update promo code' }
    }
    revalidateTag(TAGS.promoCodes, 'max')
    revalidateTag(TAGS.promoCode(id), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update promo code' }
  }
}

export async function deletePromoCode(id: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/promo-codes/${id}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete promo code' }
    }
    revalidateTag(TAGS.promoCodes, 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete promo code' }
  }
}

export async function validatePromoCode(
  input: ValidatePromoCodeInput
): Promise<ApiResponse<PromoValidationResult>> {
  try {
    const result = await api.post<PromoValidationResult>('/pos/promo-codes/validate', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to validate promo code' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to validate promo code' }
  }
}

// â”€â”€â”€ Gift Cards â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function getGiftCards(): Promise<ApiResponse<GiftCard[]>> {
  try {
    const result = await api.get<GiftCard[]>('/pos/gift-cards', undefined, {
      tags: [TAGS.giftCards],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch gift cards' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch gift cards' }
  }
}

export async function issueGiftCard(input: IssueGiftCardInput): Promise<ApiResponse<GiftCard>> {
  try {
    const result = await api.post<GiftCard>('/pos/gift-cards', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to issue gift card' }
    }
    revalidateTag(TAGS.giftCards, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to issue gift card' }
  }
}

export async function checkGiftCardBalance(cardNumber: string): Promise<ApiResponse<GiftCard>> {
  try {
    const result = await api.get<GiftCard>(`/pos/gift-cards/check/${cardNumber}`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Gift card not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to check gift card balance' }
  }
}

export async function voidGiftCard(id: string, reason?: string): Promise<ApiResponse<GiftCard>> {
  try {
    const result = await api.post<GiftCard>(
      `/pos/gift-cards/${id}/void`,
      reason ? { reason } : undefined
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to void gift card' }
    }
    revalidateTag(TAGS.giftCards, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to void gift card' }
  }
}

export async function getGiftCardHistory(id: string): Promise<ApiResponse<GiftCardHistoryEntry[]>> {
  try {
    const result = await api.get<GiftCardHistoryEntry[]>(`/pos/gift-cards/${id}/history`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch gift card history' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch gift card history' }
  }
}

export async function getSessionDisplay(id: string): Promise<ApiResponse<SessionDisplay>> {
  try {
    const result = await api.get<SessionDisplay>(`/pos/sessions/${id}/display`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch session display' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch session display' }
  }
}

export async function updateSessionDisplay(
  id: string,
  body: {
    status: 'idle' | 'active'
    lines: { itemName: string; quantity: number; unitPrice: number; lineTotal: number }[]
    subtotal: number
    discountTotal: number
    taxTotal: number
    totalAmount: number
    currency: string
  }
): Promise<ApiResponse<SessionDisplay>> {
  try {
    const result = await api.post<SessionDisplay>(`/pos/sessions/${id}/display`, body)
    if (!result.success)
      return { success: false, error: result.error ?? 'Failed to update display' }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update session display' }
  }
}

// â”€â”€â”€ Loyalty â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function getLoyaltyByCustomer(
  customerId: string
): Promise<ApiResponse<LoyaltyAccount>> {
  try {
    const result = await api.get<LoyaltyAccount>(
      `/pos/loyalty-accounts/customer/${customerId}`,
      undefined,
      { tags: [TAGS.loyalty(customerId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Loyalty account not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch loyalty account' }
  }
}

export async function getLoyaltyHistory(
  accountId: string
): Promise<ApiResponse<LoyaltyTransaction[]>> {
  try {
    const result = await api.get<LoyaltyTransaction[]>(`/pos/loyalty-accounts/${accountId}/history`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch loyalty history' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch loyalty history' }
  }
}

export async function earnPoints(
  accountId: string,
  input: EarnPointsInput
): Promise<ApiResponse<LoyaltyAccount>> {
  try {
    const result = await api.post<LoyaltyAccount>(`/pos/loyalty-accounts/${accountId}/earn`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to earn points' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to earn points' }
  }
}

export async function redeemPoints(
  accountId: string,
  input: RedeemPointsInput
): Promise<ApiResponse<LoyaltyAccount>> {
  try {
    const result = await api.post<LoyaltyAccount>(
      `/pos/loyalty-accounts/${accountId}/redeem`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to redeem points' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to redeem points' }
  }
}

// â”€â”€â”€ Cash Drawer â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function getCashDrawerEvents(
  sessionId: string
): Promise<ApiResponse<CashDrawerEvent[]>> {
  try {
    const result = await api.get<CashDrawerEvent[]>(
      '/pos/cash-drawer-events',
      { sessionId },
      { tags: [TAGS.cashDrawer(sessionId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch cash drawer events' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch cash drawer events' }
  }
}

export async function createCashDrawerEvent(
  input: CreateCashDrawerEventInput
): Promise<ApiResponse<CashDrawerEvent>> {
  try {
    const result = await api.post<CashDrawerEvent>('/pos/cash-drawer-events', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create cash drawer event' }
    }
    revalidateTag(TAGS.cashDrawer(input.sessionId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create cash drawer event' }
  }
}

// ─── Financing Terms (Phase 3 — Installment Financing) ────────────────────────

export async function getFinancingTerms(): Promise<ApiResponse<FinancingTerm[]>> {
  try {
    const result = await api.get<FinancingTerm[]>('/pos/financing-terms', undefined, {
      tags: [TAGS.financingTerms],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch financing terms' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch financing terms' }
  }
}

export async function getActiveFinancingTerms(
  branchId?: string
): Promise<ApiResponse<FinancingTerm[]>> {
  try {
    const result = await api.get<FinancingTerm[]>(
      '/pos/financing-terms/active',
      branchId ? { branchId } : undefined
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch active financing terms' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch active financing terms' }
  }
}

export async function createFinancingTerm(
  input: CreateFinancingTermInput
): Promise<ApiResponse<FinancingTerm>> {
  try {
    const result = await api.post<FinancingTerm>('/pos/financing-terms', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create financing term' }
    }
    revalidateTag(TAGS.financingTerms, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create financing term' }
  }
}

export async function updateFinancingTerm(
  id: string,
  input: UpdateFinancingTermInput
): Promise<ApiResponse<FinancingTerm>> {
  try {
    const result = await api.patch<FinancingTerm>(`/pos/financing-terms/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update financing term' }
    }
    revalidateTag(TAGS.financingTerms, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update financing term' }
  }
}

export async function deleteFinancingTerm(id: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/financing-terms/${id}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete financing term' }
    }
    revalidateTag(TAGS.financingTerms, 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete financing term' }
  }
}

// ─── TPF (third-party financing) Providers ─────────────────────────────────

export async function getTpfProviders(): Promise<ApiResponse<TpfProvider[]>> {
  try {
    const result = await api.get<TpfProvider[]>('/pos/tpf-providers', undefined, {
      tags: [TAGS.tpfProviders],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch TPF providers' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch TPF providers' }
  }
}

export async function getActiveTpfProviders(): Promise<ApiResponse<TpfProvider[]>> {
  try {
    const result = await api.get<TpfProvider[]>('/pos/tpf-providers/active')
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch active TPF providers' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch active TPF providers' }
  }
}

export async function createTpfProvider(
  input: CreateTpfProviderInput
): Promise<ApiResponse<TpfProvider>> {
  try {
    const result = await api.post<TpfProvider>('/pos/tpf-providers', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create TPF provider' }
    }
    revalidateTag(TAGS.tpfProviders, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create TPF provider' }
  }
}

export async function updateTpfProvider(
  id: string,
  input: UpdateTpfProviderInput
): Promise<ApiResponse<TpfProvider>> {
  try {
    const result = await api.patch<TpfProvider>(`/pos/tpf-providers/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update TPF provider' }
    }
    revalidateTag(TAGS.tpfProviders, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update TPF provider' }
  }
}

export async function deleteTpfProvider(id: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/tpf-providers/${id}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete TPF provider' }
    }
    revalidateTag(TAGS.tpfProviders, 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete TPF provider' }
  }
}

export async function previewInstallment(
  input: ComputeInstallmentPreviewInput
): Promise<ApiResponse<InstallmentPreview>> {
  try {
    const result = await api.post<InstallmentPreview>('/pos/financing-terms/preview', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to compute installment preview' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to compute installment preview' }
  }
}

export async function listCollectionsCustomers(
  opts: { branchId?: string; search?: string } = {}
): Promise<ApiResponse<CollectionsCustomer[]>> {
  try {
    const result = await api.get<CollectionsCustomer[]>('/pos/customers/collections', {
      ...(opts.branchId ? { branchId: opts.branchId } : {}),
      ...(opts.search ? { search: opts.search } : {}),
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch collections customers' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch collections customers' }
  }
}

export async function getCustomerInstallmentSchedules(
  customerId: string,
  /** POS Collections only — also returns the customer's loaded (aging-sheet)
   * accounts, each as a plan, so they can be collected there. `linkedPlanId`
   * adds the plan a Record payment link opened, whatever its branch. */
  options: { withAgingAccounts?: boolean; linkedPlanId?: string } = {}
): Promise<ApiResponse<InstallmentSchedule[]>> {
  try {
    const params = new URLSearchParams()
    if (options.withAgingAccounts) params.set('withAgingAccounts', 'true')
    if (options.linkedPlanId) params.set('linkedPlanId', options.linkedPlanId)
    const result = await api.get<InstallmentSchedule[]>(
      `/pos/customers/${customerId}/installment-schedules${params.size ? `?${params}` : ''}`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch installment schedules' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch installment schedules' }
  }
}

// â”€â”€â”€ Parked Sales â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function getParkedSales(
  terminalId?: string,
  branchId?: string
): Promise<ApiResponse<ParkedSale[]>> {
  try {
    const params = {
      ...(terminalId && { terminalId }),
      ...(branchId && { branchId }),
    }
    const result = await api.get<ParkedSale[]>(
      '/pos/parked-sales',
      Object.keys(params).length ? params : undefined,
      { tags: [TAGS.parkedSales] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch parked sales' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch parked sales' }
  }
}

export async function parkSale(input: ParkSaleInput): Promise<ApiResponse<ParkedSale>> {
  try {
    const result = await api.post<ParkedSale>('/pos/parked-sales', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to park sale' }
    }
    revalidateTag(TAGS.parkedSales, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to park sale' }
  }
}

export async function resumeParkedSale(id: string): Promise<ApiResponse<ParkedSale>> {
  try {
    const result = await api.post<ParkedSale>(`/pos/parked-sales/${id}/resume`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to resume parked sale' }
    }
    revalidateTag(TAGS.parkedSales, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to resume parked sale' }
  }
}

export async function handoverSession(
  id: string,
  input: HandoverSessionInput
): Promise<ApiResponse<HandoverSessionResult>> {
  try {
    const result = await api.post<HandoverSessionResult>(`/pos/sessions/${id}/handover`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to handover session' }
    }
    revalidateTag(TAGS.sessions, 'max')
    revalidateTag(TAGS.session(id), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to handover session' }
  }
}

export async function sendReceipt(
  transactionId: string,
  input: SendReceiptInput
): Promise<ApiResponse<SendReceiptResult>> {
  try {
    const result = await api.post<SendReceiptResult>(
      `/pos/transactions/${transactionId}/send-receipt`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to send receipt' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to send receipt' }
  }
}

export async function getReceipt(transactionId: string): Promise<ApiResponse<PosTransaction>> {
  try {
    const result = await api.get<PosTransaction>(`/pos/transactions/${transactionId}/receipt`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch receipt' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch receipt' }
  }
}

export async function logReprintEvent(transactionId: string): Promise<ApiResponse<void>> {
  try {
    await api.post(`/pos/transactions/${transactionId}/reprint`, {})
    return { success: true }
  } catch {
    return { success: true } // never block the reprint on a logging failure
  }
}

export async function getActiveLoyaltyProgram(): Promise<ApiResponse<LoyaltyProgram>> {
  try {
    const result = await api.get<LoyaltyProgram>('/pos/loyalty-program/active', undefined, {
      tags: [TAGS.loyaltyProgram],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'No active loyalty program' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch loyalty program' }
  }
}

export async function getCrossBranchStock(
  itemId: string
): Promise<ApiResponse<CrossBranchStockResult>> {
  try {
    const result = await api.get<CrossBranchStockResult>(
      `/pos/transactions/items/cross-branch-stock/${itemId}`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch cross-branch stock' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch cross-branch stock' }
  }
}

export async function getCustomerTransactions(
  customerId: string
): Promise<ApiResponse<PosTransaction[]>> {
  try {
    const result = await api.get<PosTransaction[]>(`/pos/transactions/customer/${customerId}`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch customer transactions' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch customer transactions' }
  }
}

export interface CustomerHistoryPage {
  items: CustomerHistoryItem[]
  meta: { page: number; limit: number; total: number; pageCount: number }
}

/** One page of a customer's purchases — one row per sale (Sales Invoice No.),
 * plus the total of everything in the requested SI Date range, not just this
 * page. Refunds are already netted off `totalPurchases`. */
export interface CustomerPurchasesPage {
  items: PosTransaction[]
  meta: { page: number; limit: number; total: number; pageCount: number }
  totals: { purchaseCount: number; totalPurchases: number }
}

export async function getCustomerPurchases(
  customerId: string,
  params: { page?: number; limit?: number; from?: string; to?: string } = {}
): Promise<ApiResponse<CustomerPurchasesPage>> {
  try {
    const result = await api.get<CustomerPurchasesPage>(
      `/pos/transactions/customer/${customerId}/purchases`,
      { ...params }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch customer purchases' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch customer purchases' }
  }
}

export async function getCustomerHistoryWithPayments(
  customerId: string,
  page = 1,
  limit = 20
): Promise<ApiResponse<CustomerHistoryPage>> {
  try {
    const result = await api.get<CustomerHistoryPage>(
      `/pos/transactions/customer/${customerId}/history-with-payments`,
      { page, limit }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch customer history' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch customer history' }
  }
}

export async function syncTransactions(
  input: SyncTransactionsInput
): Promise<ApiResponse<SyncTransactionsResult>> {
  try {
    const result = await api.post<SyncTransactionsResult>('/pos/transactions/sync', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to sync transactions' }
    }
    revalidateTag(TAGS.transactions, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to sync transactions' }
  }
}

export async function createLoyaltyAccount(
  input: CreateLoyaltyAccountInput
): Promise<ApiResponse<LoyaltyAccount>> {
  try {
    const result = await api.post<LoyaltyAccount>('/pos/loyalty-accounts', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create loyalty account' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create loyalty account' }
  }
}

export async function cancelParkedSale(id: string): Promise<ApiResponse<ParkedSale>> {
  try {
    const result = await api.post<ParkedSale>(`/pos/parked-sales/${id}/cancel`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to cancel parked sale' }
    }
    revalidateTag(TAGS.parkedSales, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to cancel parked sale' }
  }
}

// â”€â”€â”€ Branches â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface Branch {
  id: string
  name: string
  code?: string | null
  isMainBranch?: boolean
  isTemporary?: boolean
  /** Scenario 60 — the branch hosting a caravan; null for an ordinary branch. */
  hostBranchId?: string | null
  eventName?: string | null
  addressLine1?: string | null
  /** A caravan's first and last day (YYYY-MM-DD…) and when head office closed it. */
  startDate?: string | null
  endDate?: string | null
  closedAt?: string | null
}

export async function getBranches(): Promise<ApiResponse<Branch[]>> {
  return fetchBranches(false)
}

/**
 * Every branch, plus caravans whose end date has passed or that head office
 * has closed — the plain list drops those. For a picker over history: the
 * Transactions list, where a clerk checks a caravan's late paper invoices.
 */
export async function getBranchesIncludingEnded(): Promise<ApiResponse<Branch[]>> {
  return fetchBranches(true)
}

async function fetchBranches(includeEnded: boolean): Promise<ApiResponse<Branch[]>> {
  try {
    const result = await api.get<{ data: Branch[] } | Branch[]>(
      '/branches',
      { limit: '200', ...(includeEnded && { includeEnded: 'true' }) },
      {
        tags: ['branches'],
      }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch branches' }
    }
    const branches = Array.isArray(result.data) ? result.data : result.data.data
    // A caravan reads by its place ("Caravan · Lemery") in every POS picker,
    // not by its event name.
    return { success: true, data: branches.map((b) => ({ ...b, name: branchDisplayName(b) })) }
  } catch {
    return { success: false, error: 'Failed to fetch branches' }
  }
}

// â”€â”€â”€ Customers (CRM bridge) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function searchCustomers(q: string): Promise<ApiResponse<PosCustomer[]>> {
  try {
    // POS-scoped search (name-or-phone, minimal fields) — not /crm/customers,
    // which needs crm:customers:read that a Cashier role isn't granted and
    // returns a much wider (billing/credit/tax) shape than checkout needs.
    const result = await api.get<PosCustomer[] | { data: PosCustomer[] }>('/pos/customers/search', {
      q,
    } as Record<string, string>)
    if (!result.success) return { success: false, error: result.error || 'Search failed' }
    const raw = result.data ?? []
    const rows: PosCustomer[] = Array.isArray(raw)
      ? raw
      : ((raw as { data: PosCustomer[] }).data ?? [])
    return { success: true, data: rows }
  } catch {
    return { success: false, error: 'Failed to search customers' }
  }
}

export async function searchCustomersAndEmployees(
  q: string
): Promise<ApiResponse<{ customers: PosCustomer[]; employees: PosEmployeeResult[] }>> {
  try {
    // Checkout's buyer picker — customers and not-yet-linked employees side
    // by side, so an employee can be picked directly rather than someone
    // pre-creating a Customer for them first.
    const result = await api.get<{ customers: PosCustomer[]; employees: PosEmployeeResult[] }>(
      '/pos/customers/search-with-employees',
      { q } as Record<string, string>
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Search failed' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to search customers and employees' }
  }
}

/** Resolves an Employee pick to their Customer record — reuses it if they've
 * already bought before, get-or-creates it (tagged customerType 'employee')
 * the first time. The returned customer is then just picked normally. */
export async function createCustomerFromEmployee(
  employeeId: string
): Promise<ApiResponse<PosCustomer>> {
  try {
    const result = await api.post<PosCustomer>('/pos/customers/from-employee', { employeeId })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to resolve this employee' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to resolve this employee' }
  }
}

export async function getCustomerById(id: string): Promise<ApiResponse<PosCustomer>> {
  try {
    // POS's own route, not /crm/customers/:id — a cashier holds no crm:*
    // permission, so the CRM path 403s for them. Same record either way:
    // both resolve through CustomerService against the one Customer table.
    const result = await api.get<PosCustomer>(`/pos/customers/${id}`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch customer' }
  }
}

export async function createWalkInCustomer(
  input: CreateWalkInCustomerInput
): Promise<ApiResponse<PosCustomer>> {
  try {
    const result = await api.post<PosCustomer>('/pos/customers', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create customer' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create customer' }
  }
}

// â”€â”€â”€ Loyalty Program â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function getLoyaltyProgram(tenantId: string): Promise<ApiResponse<LoyaltyProgram>> {
  try {
    const result = await api.get<LoyaltyProgram>(
      `/pos/loyalty-program/tenant/${tenantId}`,
      undefined,
      { tags: [TAGS.loyaltyProgram] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Loyalty program not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch loyalty program' }
  }
}

export async function createLoyaltyProgram(
  input: CreateLoyaltyProgramInput
): Promise<ApiResponse<LoyaltyProgram>> {
  try {
    const result = await api.post<LoyaltyProgram>('/pos/loyalty-program', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create loyalty program' }
    }
    revalidateTag(TAGS.loyaltyProgram, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create loyalty program' }
  }
}

export async function updateLoyaltyProgram(
  id: string,
  input: UpdateLoyaltyProgramInput
): Promise<ApiResponse<LoyaltyProgram>> {
  try {
    const result = await api.patch<LoyaltyProgram>(`/pos/loyalty-program/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update loyalty program' }
    }
    revalidateTag(TAGS.loyaltyProgram, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update loyalty program' }
  }
}

export async function getPosConfig(tenantId: string): Promise<ApiResponse<PosConfig>> {
  try {
    const result = await api.get<PosConfig>(`/pos/config/tenant/${tenantId}`, undefined, {
      tags: [TAGS.posConfig],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'POS config not found' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch POS config' }
  }
}

export async function createPosConfig(
  input: CreatePosConfigInput
): Promise<ApiResponse<PosConfig>> {
  try {
    const result = await api.post<PosConfig>('/pos/config', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create POS config' }
    }
    revalidateTag(TAGS.posConfig, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create POS config' }
  }
}

/** Upsert: updates existing config if it exists, creates one with defaults if not. */
export async function upsertPosConfig(
  input: UpdatePosConfigInput & { existingId?: string }
): Promise<ApiResponse<PosConfig>> {
  try {
    const { existingId, ...fields } = input
    console.log('[upsertPosConfig] existingId:', existingId, '| fields:', JSON.stringify(fields))

    if (existingId) {
      const result = await api.patch<PosConfig>(`/pos/config/${existingId}`, fields)
      console.log('[upsertPosConfig] PATCH result:', JSON.stringify(result))
      if (!result.success || !result.data) {
        return { success: false, error: result.error || 'Failed to update POS config' }
      }
      revalidateTag(TAGS.posConfig, 'max')
      return { success: true, data: result.data }
    }

    // No existing config — create one. Backend reads tenantId from the JWT.
    const createResult = await api.post<PosConfig>('/pos/config', {
      discountOverrideThreshold: fields.discountOverrideThreshold ?? 20,
      ...(fields.priceOverrideFlagPct !== undefined
        ? { priceOverrideFlagPct: fields.priceOverrideFlagPct }
        : {}),
      receiptlessReturnDays: fields.receiptlessReturnDays ?? 7,
      allowNegativeStock: fields.allowNegativeStock ?? false,
    })
    console.log('[upsertPosConfig] POST create result:', JSON.stringify(createResult))
    if (!createResult.success || !createResult.data) {
      return { success: false, error: createResult.error || 'Failed to create POS config' }
    }
    revalidateTag(TAGS.posConfig, 'max')
    return { success: true, data: createResult.data }
  } catch (e) {
    console.error('[upsertPosConfig] threw:', e)
    return { success: false, error: 'Failed to save POS config' }
  }
}

export async function updatePosConfig(
  id: string,
  input: UpdatePosConfigInput
): Promise<ApiResponse<PosConfig>> {
  try {
    const result = await api.patch<PosConfig>(`/pos/config/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update POS config' }
    }
    revalidateTag(TAGS.posConfig, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update POS config' }
  }
}

export async function getActivePosConfig(): Promise<ApiResponse<PosConfig | null>> {
  try {
    const result = await api.get<PosConfig | null>('/pos/config/active', undefined, {
      tags: [TAGS.posConfig],
    })
    console.log('[getActivePosConfig] /active result:', JSON.stringify(result))
    if (result.success && result.data) {
      return { success: true, data: result.data }
    }

    // /pos/config/active returned nothing — fall back to tenant lookup
    const session = await getSessionIfAvailable()
    if (!session) return { success: true, data: null }

    const tenantId = session.enterpriseOwnerId ?? session.id
    console.log('[getActivePosConfig] falling back to /tenant/', tenantId)
    const tenantResult = await api.get<PosConfig>(`/pos/config/tenant/${tenantId}`, undefined, {
      tags: [TAGS.posConfig],
    })
    console.log('[getActivePosConfig] /tenant result:', JSON.stringify(tenantResult))
    return { success: true, data: tenantResult.data ?? null }
  } catch (e) {
    console.error('[getActivePosConfig] threw:', e)
    return { success: true, data: null }
  }
}

// ─── Cashier PIN ──────────────────────────────────────────────────────────────

export async function getCashierPinStatus(): Promise<ApiResponse<{ hasPin: boolean }>> {
  try {
    const result = await api.get<{ hasPin: boolean }>('/pos/cashier/pin/status')
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch PIN status' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch PIN status' }
  }
}

export async function registerCashierPin(pin: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.post('/pos/cashier/pin/register', { pin })
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to set PIN' }
    }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: 'Failed to set PIN' }
  }
}

export async function changeCashierPin(
  currentPin: string,
  newPin: string
): Promise<ApiResponse<void>> {
  try {
    const result = await api.post('/pos/cashier/pin/change', { currentPin, newPin })
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to change PIN' }
    }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: 'Failed to change PIN' }
  }
}

export async function getUsers(filters?: {
  role?: string
  branchId?: string
}): Promise<ApiResponse<{ id: string; name: string; email: string }[]>> {
  try {
    type UserRow = { id: string; name: string; email: string }
    const result = await api.get<UserRow[] | { data: UserRow[] }>(
      '/users',
      filters as Record<string, string>
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch users' }
    }
    const users = Array.isArray(result.data)
      ? result.data
      : ((result.data as { data: UserRow[] }).data ?? [])
    return { success: true, data: users }
  } catch {
    return { success: false, error: 'Failed to fetch users' }
  }
}

export async function searchUsers(
  q: string,
  branchId?: string,
  role?: string
): Promise<ApiResponse<{ id: string; name: string; email: string }[]>> {
  try {
    type UserRow = { id: string; name: string; email: string }
    const result = await api.get<UserRow[] | { data: UserRow[] }>('/users/search', {
      q,
      ...(branchId ? { branchId } : {}),
      ...(role ? { role } : {}),
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to search users' }
    }
    const users = Array.isArray(result.data)
      ? result.data
      : ((result.data as { data: UserRow[] }).data ?? [])
    return { success: true, data: users }
  } catch {
    return { success: false, error: 'Failed to search users' }
  }
}

/** Ticket #24 follow-up — "Edit entry" on a recorded sale (Business Owner
 * only). Send only what changes. */
/** Docket #49: for the POS Sales Report only. Null takes an edit back off. */
export interface EditRecordedSaleLineInput {
  lineId: string
  /** The Price Used the report shows for this row; null goes back to recorded. */
  priceUseTypeId?: string | null
  credit?: number | null
  commission?: number | null
  smi?: number | null
}

/** Docket #49 (Nov 16): the agent and invoice date, and each item row's Price
 * Used, Credit, CM and SMI. */
export interface EditRecordedSaleInput {
  sellingAgentId?: string | null
  invoiceDate?: string | null
  lines?: EditRecordedSaleLineInput[]
}

export async function editRecordedSale(
  id: string,
  input: EditRecordedSaleInput
): Promise<ApiResponse<PosTransaction>> {
  try {
    const result = await api.patch<PosTransaction>(`/pos/transactions/${id}/recorded`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to save the changes' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to save the changes' }
  }
}

export async function getSellingAgents(
  search?: string
): Promise<
  ApiResponse<{ id: string; name: string; phone?: string | null; email?: string | null }[]>
> {
  try {
    type AgentRow = { id: string; name: string; phone?: string | null; email?: string | null }
    // POS's own door onto the same AgentService (pos-agents.controller.ts).
    // The CRM route needs crm:agents:read, which only Business Owner holds —
    // pointing checkout at it rendered an empty picker for every cashier,
    // which is why the agent field was dropped in 1b82138 rather than fixed.
    // Status is forced to active server-side, so it is not sent here.
    // The list is capped at 100 by name, so the checkout picker searches
    // server-side as the cashier types — an agent past the first 100 is only
    // ever reachable that way.
    const result = await api.get<{ data: AgentRow[] }>('/pos/agents', {
      search: search?.trim() || undefined,
      limit: 100,
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch sales agents' }
    }
    return { success: true, data: result.data.data ?? [] }
  } catch {
    return { success: false, error: 'Failed to fetch sales agents' }
  }
}

export async function getCurrentSessionUser(): Promise<
  ApiResponse<{ id: string; name: string; email: string }>
> {
  try {
    const session = await getSessionIfAvailable()
    if (!session) {
      return { success: false, error: 'Not authenticated' }
    }
    // toSessionUser() never populates `name` for DB-backed accounts — only
    // fullName/firstName/lastName. Mirror the fallback chain used elsewhere
    // (e.g. EmployeeProfileView) instead of trusting `name` alone.
    const name =
      session.fullName ||
      [session.firstName, session.lastName].filter(Boolean).join(' ') ||
      session.name ||
      session.email
    return { success: true, data: { id: session.id, name, email: session.email } }
  } catch {
    return { success: false, error: 'Failed to load current user' }
  }
}

export async function verifyCashierPin(
  userId: string,
  pin: string
): Promise<ApiResponse<{ id: string; name: string; email: string }>> {
  try {
    const result = await api.post<{ id: string; name: string; email: string }>(
      '/pos/cashier/pin/login',
      { userId, pin }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Invalid PIN or user ID' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to verify cashier PIN' }
  }
}

export async function validateManagerOverride(
  managerId: string,
  pin: string
): Promise<ApiResponse<{ valid: boolean; managerId: string; managerName: string }>> {
  try {
    const result = await api.post<{ valid: boolean; managerId: string; managerName: string }>(
      '/pos/cashier/manager-override/validate-pin',
      { managerId, pin }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Manager override failed' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to validate manager override' }
  }
}

export async function validateManagerByPin(
  pin: string
): Promise<ApiResponse<{ valid: boolean; managerId: string; managerName: string }>> {
  try {
    const result = await api.post<{ valid: boolean; managerId: string; managerName: string }>(
      '/pos/cashier/manager-override/validate-pin-only',
      { pin }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Invalid PIN' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to validate PIN' }
  }
}

// ─── Override reasons (Scenario 71) ────────────────────────────────────────────

export interface PosOverrideReason {
  id: string
  name: string
  isActive: boolean
  displayOrder: number
}

/** activeOnly feeds the checkout dropdown; POS Settings asks for every reason,
 * switched-off ones included. Never cached — a reason added or switched off in
 * Settings must reach the next sale at once. */
export async function getPosOverrideReasons(
  opts: { activeOnly?: boolean } = {}
): Promise<ApiResponse<PosOverrideReason[]>> {
  try {
    const result = await api.get<PosOverrideReason[]>(
      '/pos/override-reasons',
      opts.activeOnly ? { activeOnly: 'true' } : undefined
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load override reasons' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to load override reasons' }
  }
}

export async function createPosOverrideReason(
  name: string
): Promise<ApiResponse<PosOverrideReason>> {
  try {
    const result = await api.post<PosOverrideReason>('/pos/override-reasons', { name })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to add the reason' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to add the reason' }
  }
}

export async function updatePosOverrideReason(
  id: string,
  input: { name?: string; isActive?: boolean; displayOrder?: number }
): Promise<ApiResponse<PosOverrideReason>> {
  try {
    const result = await api.patch<PosOverrideReason>(`/pos/override-reasons/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update the reason' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update the reason' }
  }
}

// ─── Price Override Log (Scenario 71 Part 4, was Override Review) ──────────────

export async function getPriceOverrideLog(
  from: string,
  to: string,
  branchId?: string
): Promise<ApiResponse<PriceOverrideLog>> {
  try {
    const result = await api.get<PriceOverrideLog>('/pos/override-review', {
      from,
      to,
      ...(branchId ? { branchId } : {}),
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load the price override log' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to load the price override log' }
  }
}

// ─── Price Use (Price List integration) ────────────────────────────────────────

/** How a sale line is paid, as a price use limits it (Docket #92). `inhouse` is
 * NIG's own installment; `tpf` is an outside financier paying NIG at the sale. */
export type PriceUsePaymentType = 'cash' | 'inhouse' | 'tpf'

export interface PosPriceUseType {
  id: string
  name: string
  /** Docket #92 — the payment types a sale on this price use may take. Empty =
   * no restriction. */
  allowedPaymentTypes: PriceUsePaymentType[]
  /** The terms (months) an in-house installment may take. Empty = any active term. */
  allowedTermMonths: number[]
  /** Cap on the term in months; null = no cap. */
  maxTermMonths: number | null
  /** A 0% in-house installment on this price use needs a reason and a note. */
  zeroPercentNeedsReason: boolean
}

export async function getPosPriceUseTypes(): Promise<ApiResponse<PosPriceUseType[]>> {
  try {
    const result = await api.get<PosPriceUseType[]>('/pos/catalog/price-use-types')
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load price use types' }
    }
    // Docket #92 — a backend that predates the rule columns sends none of them:
    // fill in "no limits" so a price use without rules never restricts a sale
    // (and nothing downstream reads a missing array).
    const data = result.data.map((use) => ({
      ...use,
      allowedPaymentTypes: use.allowedPaymentTypes ?? [],
      allowedTermMonths: use.allowedTermMonths ?? [],
      maxTermMonths: use.maxTermMonths ?? null,
      zeroPercentNeedsReason: use.zeroPercentNeedsReason ?? false,
    }))
    return { success: true, data }
  } catch {
    return { success: false, error: 'Failed to load price use types' }
  }
}

export interface ResolvedPosPrice {
  priceListId: string
  priceListItemId: string
  priceListName: string
  price: number
  minQty: number | null
  /** Scenario 15, Part 5 — curated per-SKU down payment from the real NIG
   * rate card, when one exists for this item's price list. */
  downPayment: number | null
  /** The terms (in months) the rate card quotes a monthly for. With
   * downPayment, decides whether the down payment is fixed for a term — see
   * isCardTerm() in libs/constants/financing. */
  cardTermMonths?: number[]
}

/** Bulk-resolves every itemId's price under one Price Use in a single call —
 * the map has an entry (possibly null) for every id passed in. */
export async function resolvePosPrices(
  priceUseTypeId: string,
  itemIds: string[],
  branchId?: string
): Promise<ApiResponse<Record<string, ResolvedPosPrice | null>>> {
  try {
    const result = await api.post<Record<string, ResolvedPosPrice | null>>(
      '/pos/catalog/resolve-prices',
      { priceUseTypeId, itemIds },
      { params: branchId ? { branchId } : undefined }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to resolve prices' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to resolve prices' }
  }
}

/** Docket NIG #116 — the one Price Use a credit application's items default
 * to together: CR-BR when it prices them all, else the in-house Price Use that
 * prices them all at the lowest total; null when none does. */
export async function getDefaultPriceUse(
  itemIds: string[],
  branchId?: string
): Promise<ApiResponse<{ priceUseTypeId: string; priceUseName: string } | null>> {
  try {
    const result = await api.post<{
      forAll: { priceUseTypeId: string; priceUseName: string } | null
    }>(
      '/pos/catalog/default-price-use',
      { itemIds },
      { params: branchId ? { branchId } : undefined }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to resolve the default Price Use' }
    }
    return { success: true, data: result.data.forAll ?? null }
  } catch {
    return { success: false, error: 'Failed to resolve the default Price Use' }
  }
}

// ─── Cashier Terminal Access ──────────────────────────────────────────────────

export async function getTerminalCashiers(
  terminalId: string
): Promise<ApiResponse<CashierTerminalAccess[]>> {
  try {
    const result = await api.get<CashierTerminalAccess[]>(`/pos/terminals/${terminalId}/cashiers`)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch cashiers' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch cashiers' }
  }
}

export async function assignCashierToTerminal(
  terminalId: string,
  userId: string
): Promise<ApiResponse<CashierTerminalAccess>> {
  try {
    const result = await api.post<CashierTerminalAccess>(`/pos/terminals/${terminalId}/cashiers`, {
      userId,
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to assign cashier' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to assign cashier' }
  }
}

export async function removeCashierFromTerminal(
  terminalId: string,
  userId: string
): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/terminals/${terminalId}/cashiers/${userId}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to remove cashier' }
    }
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to remove cashier' }
  }
}

// ─── Payment Methods ──────────────────────────────────────────────────────────

export async function getPaymentMethods(): Promise<
  ApiResponse<{ data: PaymentMethodConfig[]; meta: { total: number } }>
> {
  try {
    const result = await api.get<{ data: PaymentMethodConfig[]; meta: { total: number } }>(
      '/pos/payment-method-configs',
      undefined,
      { tags: ['pos-payment-methods'] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch payment methods' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch payment methods' }
  }
}

export async function updatePaymentMethod(
  id: string,
  input: Partial<{ isEnabled: boolean; name: string; glAccountId: string | null }>
): Promise<ApiResponse<PaymentMethodConfig>> {
  try {
    const result = await api.patch<PaymentMethodConfig>(`/pos/payment-method-configs/${id}`, input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update payment method' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to update payment method' }
  }
}

export async function createCustomPaymentMethod(
  input: CreateCustomPaymentMethodInput
): Promise<ApiResponse<PaymentMethodConfig>> {
  try {
    const result = await api.post<PaymentMethodConfig>('/pos/payment-method-configs/custom', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create payment method' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to create payment method' }
  }
}

export async function deletePaymentMethod(id: string): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/payment-method-configs/${id}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete payment method' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete payment method' }
  }
}

export async function reorderPaymentMethods(orderedIds: string[]): Promise<ApiResponse<void>> {
  try {
    const result = await api.patch('/pos/payment-method-configs/reorder', { orderedIds })
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to save order' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to save order' }
  }
}

// ─── Payment Method Options (Scenario 37) ──────────────────────────────────────

export async function createPaymentMethodOption(
  configId: string,
  name: string
): Promise<ApiResponse<PaymentMethodOption>> {
  try {
    // Backend wraps every response as { data, meta } — api.post() returns
    // that raw parsed body as-is (no auto-unwrapping), so the generic here
    // must be the wrapper shape, not the flat option (see client.ts).
    const result = await api.post<{ data: PaymentMethodOption; meta: unknown }>(
      `/pos/payment-method-configs/${configId}/options`,
      { name }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to create option' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true, data: result.data.data }
  } catch {
    return { success: false, error: 'Failed to create option' }
  }
}

export async function updatePaymentMethodOption(
  configId: string,
  optionId: string,
  input: Partial<{
    name: string
    isEnabled: boolean
    displayOrder: number
    glAccountId: string | null
  }>
): Promise<ApiResponse<PaymentMethodOption>> {
  try {
    const result = await api.patch<{ data: PaymentMethodOption; meta: unknown }>(
      `/pos/payment-method-configs/${configId}/options/${optionId}`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update option' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true, data: result.data.data }
  } catch {
    return { success: false, error: 'Failed to update option' }
  }
}

export async function deletePaymentMethodOption(
  configId: string,
  optionId: string
): Promise<ApiResponse<void>> {
  try {
    const result = await api.delete(`/pos/payment-method-configs/${configId}/options/${optionId}`)
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to delete option' }
    }
    revalidateTag('pos-payment-methods', 'max')
    return { success: true }
  } catch {
    return { success: false, error: 'Failed to delete option' }
  }
}

// ─── Account Mapping ──────────────────────────────────────────────────────────

export interface AccountMapping {
  id: string
  key: string
  label: string
  description: string | null
  accountId: string | null
}

export interface GLAccount {
  id: string
  code: string
  number?: string
  name: string
  accountType: string
}

export async function getAccountMappings(): Promise<ApiResponse<AccountMapping[]>> {
  try {
    const result = await api.get<AccountMapping[]>('/account-mapping', undefined, {
      tags: ['account-mappings'],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch account mappings' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch account mappings' }
  }
}

export async function bulkUpdateAccountMappings(
  mappings: { key: string; accountId: string | null }[]
): Promise<ApiResponse<void>> {
  try {
    const result = await api.post('/account-mapping/bulk', { mappings })
    if (!result.success) {
      return { success: false, error: result.error || 'Failed to save account mappings' }
    }
    revalidateTag('account-mappings', 'max')
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: 'Failed to save account mappings' }
  }
}

export async function getGLAccounts(): Promise<ApiResponse<GLAccount[]>> {
  try {
    // The picker list: accounts without balances or transactions.
    const result = await api.get<GLAccount[]>('/accounts/options', undefined, {
      tags: ['gl-accounts'],
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch accounts' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch accounts' }
  }
}

export async function getEnabledBranchPaymentMethods(
  branchId: string
): Promise<ApiResponse<PosPaymentMethod[]>> {
  try {
    const result = await api.get<{ data: BranchPaymentMethod[] }>(
      `/pos/branches/${branchId}/payment-method-configs`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch payment methods' }
    }
    // Standard configs map to their own enum key; any enabled custom config
    // maps to the single 'custom' key (individual custom methods are then
    // distinguished by configId, not by this enum list).
    const enabled = new Set(
      result.data.data
        .filter((m) => m.isEnabled)
        .map((m) => (m.key ?? 'custom') as PosPaymentMethod)
    )
    return { success: true, data: [...enabled] }
  } catch {
    return { success: false, error: 'Failed to fetch payment methods' }
  }
}

// ─── Receipt Branding ────────────────────────────────────────────────────────

export interface ReceiptBranding {
  receiptLogoUrl: string | null
  receiptHeaderText: string | null
  receiptFooterText: string | null
}

export async function getReceiptBranding(): Promise<ApiResponse<ReceiptBranding>> {
  try {
    const result = await api.get<{ data: ReceiptBranding }>(
      '/pos/receipt-config/branding',
      undefined,
      { tags: [TAGS.receiptBranding] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch branding' }
    }
    return { success: true, data: result.data.data }
  } catch {
    return { success: false, error: 'Failed to fetch branding' }
  }
}

export async function uploadReceiptLogo(
  formData: FormData
): Promise<ApiResponse<{ logoUrl: string }>> {
  try {
    const { cookies } = await import('next/headers')
    const cookieStore = await cookies()
    const authToken = cookieStore.get('authToken')?.value
    const apiBase = (process.env.API_URL || 'http://localhost:3001').replace(/\/$/, '')

    const response = await fetch(`${apiBase}/pos/receipt-config/branding/logo`, {
      method: 'POST',
      headers: { ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
      body: formData,
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      return {
        success: false,
        error: err.errorCode ?? err.message ?? `Upload failed (${response.status})`,
      }
    }

    const json = await response.json()
    revalidateTag(TAGS.receiptBranding, 'max')
    return { success: true, data: json.data }
  } catch {
    return { success: false, error: 'Upload failed' }
  }
}

export async function updateReceiptBranding(input: {
  logoUrl?: string | null
  headerText?: string
  footerText?: string | null
}): Promise<ApiResponse<ReceiptBranding>> {
  try {
    const result = await api.patch<{ data: ReceiptBranding }>('/pos/receipt-config/branding', input)
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to update branding' }
    }
    revalidateTag(TAGS.receiptBranding, 'max')
    return { success: true, data: result.data.data }
  } catch {
    return { success: false, error: 'Failed to update branding' }
  }
}

// ─── Void Requests ────────────────────────────────────────────────────────────

/**
 * Returns & Refunds Unification (Stage 1): this endpoint's submission now
 * writes a ReturnRefundRequest, not a PosVoidRequest — the URL/route is
 * unchanged, only what it creates. The returned id must be resolved via
 * approveReturnRefundRequest/rejectReturnRefundRequest, NOT the old
 * approveVoidRequest/rejectVoidRequest (those only ever resolve rows that
 * already existed in the old, now-frozen PosVoidRequest table).
 */
export async function submitVoidRequest(
  transactionId: string,
  input: SubmitVoidRequestInput
): Promise<ApiResponse<PosReturnRefundRequest>> {
  try {
    const result = await api.post<PosReturnRefundRequest>(
      `/pos/transactions/${transactionId}/void-request`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to submit void request' }
    }
    revalidateTag(TAGS.voidRequest(transactionId), 'max')
    revalidateTag(TAGS.voidRequests, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to submit void request' }
  }
}

export async function getVoidRequests(
  transactionId: string
): Promise<ApiResponse<PosVoidRequest[]>> {
  try {
    const result = await api.get<PosVoidRequest[]>(
      `/pos/transactions/${transactionId}/void-requests`,
      undefined,
      { tags: [TAGS.voidRequest(transactionId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch void requests' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch void requests' }
  }
}

/**
 * Returns & Refunds Unification (Stage 2): void and cancellation requests are
 * now sourced from the shared ReturnRefundRequestsController (filtered by
 * `type`). These mappers reshape the new PosReturnRefundRequest wire shape
 * back into the legacy PosVoidRequest / PosCancellationRequest shapes so the
 * existing void-requests and cancellation-requests pages keep working
 * unchanged.
 */
function toVoidRequest(row: PosReturnRefundRequest): PosVoidRequest {
  return {
    id: row.id,
    tenantId: row.tenantId,
    transactionId: row.transactionId ?? '',
    requestType: 'void',
    requestedById: row.requestedById,
    reason: row.reason ?? '',
    status: row.status as PosVoidRequest['status'],
    reviewedById: row.reviewedById,
    reviewNotes: row.reviewNotes,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
    transaction: row.transaction ?? undefined,
    requestedBy: row.requestedBy,
    reviewedBy: row.reviewedBy,
  }
}

function toCancellationRequest(row: PosReturnRefundRequest): PosCancellationRequest {
  return {
    id: row.id,
    tenantId: row.tenantId,
    sessionId: row.sessionId,
    requestedById: row.requestedById,
    reason: row.reason ?? '',
    // Wire field is `refundCartSnapshot` for both cancellation and refund
    // types — despite its declared shape (PosReleaseFormCartSnapshot), the
    // backend puts the raw cart-items array here for cancellations, matching
    // what PosCancellationRequest.cartSnapshot has always expected.
    cartSnapshot: (row.refundCartSnapshot as unknown as Record<string, unknown>[] | null) ?? null,
    status: row.status as PosCancellationRequest['status'],
    reviewedById: row.reviewedById,
    reviewNotes: row.reviewNotes,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
    session: row.session ?? undefined,
  }
}

export async function getVoidRequestHistory(
  branchId?: string
): Promise<ApiResponse<PosVoidRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>('/pos/return-refund-requests/history', {
      ...(branchId ? { branchId } : {}),
      type: 'void',
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load void request history' }
    }
    return { success: true, data: result.data.map(toVoidRequest) }
  } catch {
    return { success: false, error: 'Failed to load void request history' }
  }
}

export async function getBranchVoidRequests(): Promise<ApiResponse<PosVoidRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>(
      '/pos/return-refund-requests/mine',
      { type: 'void' },
      { tags: [TAGS.voidRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch void requests' }
    }
    return { success: true, data: result.data.map(toVoidRequest) }
  } catch {
    return { success: false, error: 'Failed to fetch void requests' }
  }
}

export async function getPendingVoidRequests(
  branchId?: string
): Promise<ApiResponse<PosVoidRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>(
      '/pos/return-refund-requests/pending',
      { ...(branchId ? { branchId } : {}), type: 'void' },
      { tags: [TAGS.voidRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch pending void requests' }
    }
    return { success: true, data: result.data.map(toVoidRequest) }
  } catch {
    return { success: false, error: 'Failed to fetch pending void requests' }
  }
}

export interface SerialNumberRecord {
  id: string
  serialNumber: string
  currentWarehouseId?: string | null
  currentWarehouse?: {
    id: string
    code: string
    name: string
    /** The warehouse's branch — for a caravan, its event and location. */
    branch?: {
      name: string
      isTemporary?: boolean
      eventName?: string | null
      addressLine1?: string | null
    } | null
  } | null
  /** Only populated by searchSerialsAcrossItems — the item this serial
   * belongs to, since that search doesn't scope to one itemId up front. */
  item?: { id: string; sku: string; name: string } | null
  /** Set when this unit already has an open transfer (requested, awaiting
   * approval, or in transit). The serial stays in_stock until dispatch, so
   * this is the only way the POS picker knows not to offer Request again. */
  openTransfer?: { transferNumber: string | null } | null
  /** Docket #111 — when the company first received the unit (Inbound Age). */
  firstReceivedAt?: string | null
  /** Docket #111 — when the unit arrived where it is now (Store Age). */
  locationSince?: string | null
  /** False when that date is only the historical import's placeholder (the
   * file had no date-in) — show "No date", not an age worked out from it. */
  inboundDateKnown?: boolean
  storeDateKnown?: boolean
}

// `forSale` (Scenario 60): only units sellable at this terminal — a caravan's
// units sell on the caravan's own terminal (branchId = the caravan), never the
// host's, and not at all once its event has ended.
//
// The list endpoint pages at 20 (newest first unless `sort: 'oldest'`, Docket
// #111 — the checkout picker's FIFO order), and an item can have hundreds
// of units in one branch — so a typed search MUST go to the server (`search`)
// rather than be matched in the browser over that first page, or any unit
// older than the 20 newest can never be found (Docket #94). `total` is the
// whole in-stock count, so the picker can say when it is showing only the
// first page.
//
// The server's `search` also matches the item's name, brand and the receiving
// report, so a broad word returns every unit of the item — the cap is raised
// for a search (same 1000 the cross-branch lookup below uses) and the caller
// still narrows to the serial itself.
export async function getAvailableSerialNumbers(
  itemId: string,
  branchId?: string,
  search?: string,
  options: { sort?: 'oldest' } = {}
): Promise<ApiResponse<SerialNumberRecord[]> & { total?: number }> {
  try {
    type Meta = { total?: number }
    type Envelope = SerialNumberRecord[] | { data: SerialNumberRecord[]; meta?: Meta }
    const q = search?.trim()
    const result = await api.get<Envelope>(
      `/inventory/serial-numbers?itemId=${itemId}&status=in_stock&forSale=true${branchId ? `&branchId=${branchId}` : ''}${q ? `&search=${encodeURIComponent(q)}&limit=1000` : ''}${options.sort ? `&sort=${options.sort}` : ''}`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch serial numbers' }
    }
    if (Array.isArray(result.data)) return { success: true, data: result.data }
    const envelope = result.data as { data: SerialNumberRecord[]; meta?: Meta }
    return { success: true, data: envelope.data ?? [], total: envelope.meta?.total }
  } catch {
    return { success: false, error: 'Failed to fetch serial numbers' }
  }
}

/**
 * Serial-number search across the whole catalog, no itemId filter — lets the
 * main checkout search box find an item by scanning/typing its serial
 * directly, not just by name/SKU/brand. Branch-scoped like
 * getAvailableSerialNumbers (only sellable-from-here units), unlike the
 * cross-branch informational lookup below.
 */
export async function searchSerialsAcrossItems(
  query: string,
  branchId?: string
): Promise<ApiResponse<SerialNumberRecord[]>> {
  try {
    type Envelope = SerialNumberRecord[] | { data: SerialNumberRecord[] }
    const result = await api.get<Envelope>(
      `/inventory/serial-numbers?search=${encodeURIComponent(query)}&status=in_stock&forSale=true&limit=10${branchId ? `&branchId=${branchId}` : ''}`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to search serial numbers' }
    }
    const rows = Array.isArray(result.data)
      ? result.data
      : ((result.data as { data: SerialNumberRecord[] }).data ?? [])
    return { success: true, data: rows }
  } catch {
    return { success: false, error: 'Failed to search serial numbers' }
  }
}

/**
 * Read-only, cross-branch visibility for a serial-tracked item — used only to
 * populate an informational "also available elsewhere" section in the POS
 * serial picker. Never use this to let a cashier select/sell a serial; only
 * getAvailableSerialNumbers (branch-forced) can back an actual sale line.
 */
export async function getCompanyWideSerialAvailability(
  itemId: string,
  activeBranchId?: string
): Promise<ApiResponse<SerialNumberRecord[]>> {
  try {
    type Envelope = SerialNumberRecord[] | { data: SerialNumberRecord[] }
    // branchId here means "exclude this branch" (the caller's own — already
    // shown by the sellable branch-scoped fetch), not "restrict to it." A
    // branch-assigned caller's own branch is excluded server-side regardless;
    // this is what lets it also work for a non-branch-assigned caller like
    // Business Owner, whose "own branch" is only known from the active
    // session/terminal, not their user record.
    const branchParam = activeBranchId ? `&branchId=${activeBranchId}` : ''
    const result = await api.get<Envelope>(
      `/inventory/serial-numbers?itemId=${itemId}&status=in_stock&scope=company${branchParam}`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch cross-branch availability' }
    }
    const rows = Array.isArray(result.data)
      ? result.data
      : ((result.data as { data: SerialNumberRecord[] }).data ?? [])
    return { success: true, data: rows }
  } catch {
    return { success: false, error: 'Failed to fetch cross-branch availability' }
  }
}

/**
 * Scenario 04, Part 3 — one-tap request from the "also available elsewhere"
 * row. Raises a real, approvable stock transfer (same entity/workflow as the
 * standalone Transfers module) without the cashier ever leaving the sale.
 * toBranchId only matters for a non-branch-assigned caller (Business Owner);
 * a branch-assigned caller's own branch is resolved server-side regardless.
 */
export async function requestStockFromBranch(input: {
  itemId: string
  serialNumberId: string
  fromWarehouseId: string
  toBranchId?: string
  customerName?: string
}): Promise<ApiResponse<{ id: string }>> {
  try {
    const result = await api.post<{ id: string }>('/inventory/transfers/request-from-pos', input)
    if (!result.success || !result.data) {
      // errorCode passes through so the picker can tell "someone already
      // requested this unit" (SERIAL_ALREADY_REQUESTED) from a real failure.
      return {
        success: false,
        error: result.error || 'Failed to request stock',
        errorCode: result.errorCode,
      }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to request stock' }
  }
}

/**
 * Void requests now resolve through the same approve/reject endpoints as the
 * unified return/refund queue (approveReturnRefundRequest/
 * rejectReturnRefundRequest already hit the correct, working endpoint) — this
 * just delegates and reshapes the result back into PosVoidRequest.
 */
export async function approveVoidRequest(
  requestId: string,
  input: ReviewVoidRequestInput
): Promise<ApiResponse<PosVoidRequest>> {
  const result = await approveReturnRefundRequest(requestId, input)
  if (!result.success || !result.data) {
    return { success: false, error: result.error || 'Failed to approve void request' }
  }
  // approveReturnRefundRequest already revalidates returnRefundRequests/transactions —
  // also revalidate the legacy void-requests tag these pages still read through.
  revalidateTag(TAGS.voidRequests, 'max')
  return { success: true, data: toVoidRequest(result.data) }
}

export async function rejectVoidRequest(
  requestId: string,
  input: ReviewVoidRequestInput
): Promise<ApiResponse<PosVoidRequest>> {
  const result = await rejectReturnRefundRequest(requestId, input)
  if (!result.success || !result.data) {
    return { success: false, error: result.error || 'Failed to reject void request' }
  }
  revalidateTag(TAGS.voidRequests, 'max')
  return { success: true, data: toVoidRequest(result.data) }
}

// ─── Cancellation Requests ────────────────────────────────────────────────────

export async function submitCancellationRequest(
  sessionId: string,
  input: SubmitCancellationInput
): Promise<ApiResponse<PosCancellationRequest>> {
  try {
    const result = await api.post<PosCancellationRequest>(
      `/pos/sessions/${sessionId}/cancellation-requests`,
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to submit cancellation request' }
    }
    revalidateTag(TAGS.cancellationRequests, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to submit cancellation request' }
  }
}

export async function getPendingCancellationRequests(
  branchId?: string
): Promise<ApiResponse<PosCancellationRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>(
      '/pos/return-refund-requests/pending',
      { ...(branchId ? { branchId } : {}), type: 'cancellation' },
      { tags: [TAGS.cancellationRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch cancellation requests' }
    }
    return { success: true, data: result.data.map(toCancellationRequest) }
  } catch {
    return { success: false, error: 'Failed to fetch cancellation requests' }
  }
}

export async function getCancellationRequestStatus(
  requestId: string
): Promise<ApiResponse<PosCancellationRequest>> {
  try {
    const result = await api.get<PosCancellationRequest>(
      `/pos/cancellation-requests/${requestId}/status`,
      undefined,
      { tags: [TAGS.cancellationRequest(requestId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch status' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch status' }
  }
}

/**
 * Cancellation requests resolve through the same approve/reject endpoints as
 * the unified return/refund queue — delegate and reshape back into
 * PosCancellationRequest.
 */
export async function approveCancellationRequest(
  requestId: string,
  input: ReviewCancellationInput
): Promise<ApiResponse<PosCancellationRequest>> {
  const result = await approveReturnRefundRequest(requestId, input)
  if (!result.success || !result.data) {
    return { success: false, error: result.error || 'Failed to approve cancellation request' }
  }
  // approveReturnRefundRequest already revalidates returnRefundRequests/transactions —
  // also revalidate the legacy cancellation-requests tags these pages still read through.
  revalidateTag(TAGS.cancellationRequests, 'max')
  revalidateTag(TAGS.cancellationRequest(requestId), 'max')
  return { success: true, data: toCancellationRequest(result.data) }
}

export async function rejectCancellationRequest(
  requestId: string,
  input: ReviewCancellationInput
): Promise<ApiResponse<PosCancellationRequest>> {
  const result = await rejectReturnRefundRequest(requestId, input)
  if (!result.success || !result.data) {
    return { success: false, error: result.error || 'Failed to reject cancellation request' }
  }
  revalidateTag(TAGS.cancellationRequests, 'max')
  revalidateTag(TAGS.cancellationRequest(requestId), 'max')
  return { success: true, data: toCancellationRequest(result.data) }
}

// ─── Release Form Requests (serial-tracked sale approval) ────────────────────

export async function getReleaseFormStatus(
  requestId: string
): Promise<ApiResponse<ReleaseFormStatusResult>> {
  try {
    const result = await api.get<ReleaseFormStatusResult>(
      `/pos/release-form-requests/${requestId}/status`,
      undefined,
      { tags: [TAGS.releaseFormRequest(requestId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch release form status' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch release form status' }
  }
}

export async function cancelReleaseFormRequest(
  requestId: string
): Promise<ApiResponse<PosReleaseFormRequest>> {
  try {
    const result = await api.post<PosReleaseFormRequest>(
      `/pos/release-form-requests/${requestId}/cancel`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to cancel release form request' }
    }
    revalidateTag(TAGS.releaseFormRequests, 'max')
    revalidateTag(TAGS.releaseFormRequest(requestId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to cancel release form request' }
  }
}

export async function getPendingReleaseFormRequests(
  branchId?: string
): Promise<ApiResponse<PosReleaseFormRequest[]>> {
  try {
    const result = await api.get<PosReleaseFormRequest[]>(
      '/pos/release-form-requests/pending',
      branchId ? { branchId } : undefined,
      { tags: [TAGS.releaseFormRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch pending release requests' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch pending release requests' }
  }
}

export async function getOwnReleaseFormRequests(): Promise<ApiResponse<PosReleaseFormRequest[]>> {
  try {
    const result = await api.get<PosReleaseFormRequest[]>(
      '/pos/release-form-requests/own',
      undefined,
      {
        tags: [TAGS.releaseFormRequests],
      }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch your release requests' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch your release requests' }
  }
}

export async function getReleaseFormHistory(
  branchId?: string
): Promise<ApiResponse<PosReleaseFormRequest[]>> {
  try {
    const result = await api.get<PosReleaseFormRequest[]>(
      '/pos/release-form-requests/history',
      branchId ? { branchId } : undefined
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to load release form history' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to load release form history' }
  }
}

export async function approveReleaseFormRequest(
  requestId: string,
  input?: ReviewReleaseFormInput
): Promise<ApiResponse<PosReleaseFormRequest>> {
  try {
    const result = await api.post<PosReleaseFormRequest>(
      `/pos/release-form-requests/${requestId}/approve`,
      input ?? {}
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to approve release form request' }
    }
    revalidateTag(TAGS.releaseFormRequests, 'max')
    revalidateTag(TAGS.releaseFormRequest(requestId), 'max')
    revalidateTag(TAGS.transactions, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to approve release form request' }
  }
}

export async function rejectReleaseFormRequest(
  requestId: string,
  input?: ReviewReleaseFormInput
): Promise<ApiResponse<PosReleaseFormRequest>> {
  try {
    const result = await api.post<PosReleaseFormRequest>(
      `/pos/release-form-requests/${requestId}/reject`,
      input ?? {}
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to reject release form request' }
    }
    revalidateTag(TAGS.releaseFormRequests, 'max')
    revalidateTag(TAGS.releaseFormRequest(requestId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to reject release form request' }
  }
}

// ─── Return/Refund Requests (unified cancellation/void/refund approval) ──────
// New shared model the backend is unifying cancellation, void, and refund
// approvals onto. Cancellation/void keep their own dedicated pages for
// resolving already-pending old-model rows — this queue is the new surface
// going forward and covers all three types (see `type` on each row).

export async function getReturnRefundStatus(
  requestId: string
): Promise<ApiResponse<ReturnRefundStatusResult>> {
  try {
    const result = await api.get<ReturnRefundStatusResult>(
      `/pos/return-refund-requests/${requestId}/status`,
      undefined,
      { tags: [TAGS.returnRefundRequest(requestId)] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch return/refund status' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch return/refund status' }
  }
}

export async function cancelReturnRefundRequest(
  requestId: string
): Promise<ApiResponse<PosReturnRefundRequest>> {
  try {
    const result = await api.post<PosReturnRefundRequest>(
      `/pos/return-refund-requests/${requestId}/cancel`
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to cancel return/refund request' }
    }
    revalidateTag(TAGS.returnRefundRequests, 'max')
    revalidateTag(TAGS.returnRefundRequest(requestId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to cancel return/refund request' }
  }
}

export async function getPendingReturnRefundRequests(
  branchId?: string
): Promise<ApiResponse<PosReturnRefundRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>(
      '/pos/return-refund-requests/pending',
      branchId ? { branchId } : undefined,
      { tags: [TAGS.returnRefundRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch pending requests' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch pending requests' }
  }
}

// type-filtered, unlike getPendingReturnRefundRequests above — that one
// returns void+cancellation+refund combined, which would double-count
// against the dedicated void/cancellation getters if summed together
// (e.g. for the POS overview's pending-approvals counts).
export async function getPendingRefundRequests(
  branchId?: string
): Promise<ApiResponse<PosReturnRefundRequest[]>> {
  try {
    const result = await api.get<PosReturnRefundRequest[]>(
      '/pos/return-refund-requests/pending',
      { ...(branchId ? { branchId } : {}), type: 'refund' },
      { tags: [TAGS.returnRefundRequests] }
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch pending refund requests' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch pending refund requests' }
  }
}

export async function approveReturnRefundRequest(
  requestId: string,
  input?: ReviewReturnRefundInput
): Promise<ApiResponse<PosReturnRefundRequest>> {
  try {
    const result = await api.post<PosReturnRefundRequest>(
      `/pos/return-refund-requests/${requestId}/approve`,
      input ?? {}
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to approve request' }
    }
    revalidateTag(TAGS.returnRefundRequests, 'max')
    revalidateTag(TAGS.returnRefundRequest(requestId), 'max')
    revalidateTag(TAGS.transactions, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to approve request' }
  }
}

export async function rejectReturnRefundRequest(
  requestId: string,
  input?: ReviewReturnRefundInput
): Promise<ApiResponse<PosReturnRefundRequest>> {
  try {
    const result = await api.post<PosReturnRefundRequest>(
      `/pos/return-refund-requests/${requestId}/reject`,
      input ?? {}
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to reject request' }
    }
    revalidateTag(TAGS.returnRefundRequests, 'max')
    revalidateTag(TAGS.returnRefundRequest(requestId), 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to reject request' }
  }
}

/** One bank slip of a posted deposit: where a session's cash was banked. */
export interface SessionBankSlip {
  depositId: string
  bankName: string
  /** Last four digits of the account number. */
  accountLast4: string | null
  reference: string | null
  amount: number
}

/** Scenario 83 — a session's cash handed to another branch, not a bank. */
export interface SessionTurnover {
  id: string
  depositId: string
  toBranchName: string
  /** The turnover slip number. */
  reference: string | null
  amount: number
  status: 'pending' | 'acknowledged'
}

export interface CashInTransitSessionRow {
  sessionId: string
  branchId: string | null
  branchName: string | null
  /** The caravan whose register this is; its cash posts under the host
   * (`branchId`) but is deposited on its own. Null for a branch's own counter. */
  caravanBranchId?: string | null
  caravanName?: string | null
  terminalCode: string | null
  cashierName: string | null
  closedAt: string
  amount: number
  /** Card and e-wallet money in processors' clearing accounts, banked in the
   * same deposit as `amount`. Absent on an older API. */
  clearingAmount?: number
  /** `clearingAmount` by provider — what a deposit slip can name ("card::BDO") —
   * with the clearing account each provider posts to. Several providers share
   * one account, which is why the slip has to name which one it banks. Absent
   * on an older API. */
  clearingTenders?: { key: string; label: string; accountId: string | null; amount: number }[]
  /** The New Receipts this session's deposit took in — set on one session
   * per deposit, so they are counted once. */
  newReceiptsAmount?: number
  /** What earlier deposits already banked of it — above 0 for a session a
   * short deposit left partly to deposit; `amount` and `clearingAmount` are
   * what is left. Absent on an older API. */
  depositedAmount?: number
  journalEntryId: string | null
  /** Scenario 61 Part 5 — the draft deposit reserving this session, if any:
   * still owed to the bank, but not selectable for another deposit. */
  pendingDeposit?: { id: string; depositDate: string; bankName: string } | null
  /** Every draft holding part of it, with how much it holds — each waits on
   * accounting as its own row. `amount` is then only what is still free to
   * deposit. Absent on an older API. */
  pendingDeposits?: { id: string; depositDate: string; bankName: string; amount: number }[]
  /** The posted deposits that banked part of it, latest first. */
  bankedDeposits?: { id: string; depositDate: string; bankName: string; amount: number }[]
  /** Scenario 83 — what posted deposits turned over to another branch. */
  turnovers?: SessionTurnover[]
  /** The bank slips of the same posted deposits. */
  bankSlips?: SessionBankSlip[]
}

/** A session already banked — Scenario 61's Undeposited Funds table lists
 * these as "Deposited" beside the ones still to bank. */
export interface CashInTransitHistoryRow {
  sessionId: string
  branchId: string | null
  branchName: string | null
  /** The caravan whose register this is; its cash posts under the host
   * (`branchId`) but is deposited on its own. Null for a branch's own counter. */
  caravanBranchId?: string | null
  caravanName?: string | null
  terminalCode: string | null
  cashierName: string | null
  closedAt: string
  amount: number
  /** Card and e-wallet money in processors' clearing accounts, banked in the
   * same deposit as `amount`. Absent on an older API. */
  clearingAmount?: number
  /** The New Receipts this session's deposit took in — set on one session
   * per deposit, so they are counted once. */
  newReceiptsAmount?: number
  citClearedAt: string | null
  depositedTo: string | null
  depositDate: string | null
  /** The deposit record behind it; null for an old direct deposit. */
  posDepositId: string | null
  /** What the deposit's slips banked of it — with, on one session per
   * deposit, what the deposit banked beyond its sessions (New Receipts, an
   * over deposit). Null for a session banked before deposits kept shares;
   * absent on an older API. */
  depositedAmount?: number | null
  /** Whether its deposit has a slip or other proof attached yet. */
  hasProof?: boolean
  /** Scenario 83 — its cash handed to another branch instead of a bank. */
  turnovers?: SessionTurnover[]
  /** The bank slips of the same posted deposits. */
  bankSlips?: SessionBankSlip[]
}

export async function getCashInTransitHistory(filters?: {
  dateFrom?: string
  dateTo?: string
  branchId?: string
}): Promise<ApiResponse<CashInTransitHistoryRow[]>> {
  const result = await api.get<CashInTransitHistoryRow[]>(
    '/pos/sessions/cash-in-transit/history',
    filters
  )
  if (!result.success) {
    return { success: false, error: result.error || 'Failed to fetch deposited sessions' }
  }
  return { success: true, data: result.data ?? [] }
}

export async function getCashInTransitReport(filters?: {
  dateFrom?: string
  dateTo?: string
  branchId?: string
}): Promise<ApiResponse<CashInTransitSessionRow[]>> {
  try {
    const result = await api.get<CashInTransitSessionRow[]>(
      '/pos/sessions/cash-in-transit',
      filters as Record<string, string>
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch collected funds history' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch collected funds history' }
  }
}

export interface CashInTransitBranchSummary {
  branchId: string
  branchName: string
  sessionCount: number
  totalAmount: number
}

export async function getCashInTransitSummary(): Promise<
  ApiResponse<CashInTransitBranchSummary[]>
> {
  try {
    const result = await api.get<CashInTransitBranchSummary[]>(
      '/pos/sessions/cash-in-transit/summary'
    )
    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error || 'Failed to fetch the collected funds summary',
      }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch the collected funds summary' }
  }
}

export interface ClearCashInTransitInput {
  bankAccountId: string
  sessionIds: string[]
  depositDate: string
  reference?: string
}

export interface ClearCashInTransitResult {
  journalEntryId: string
  amount: number
  sessionsCleared: number
}

export async function clearCashInTransit(
  input: ClearCashInTransitInput
): Promise<ApiResponse<ClearCashInTransitResult>> {
  try {
    const result = await api.post<ClearCashInTransitResult>(
      '/bank-accounts/clear-cash-in-transit',
      input
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to record the deposit' }
    }
    revalidateTag(TAGS.cashInTransit, 'max')
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to record the deposit' }
  }
}

export interface MissingCogsSale {
  transactionId: string
  transactionNumber: string
  salesInvoiceNumber?: string | null
  occurredAt: string
  /** `zero_cost` — the item has no costed stock to average, so the cost came
   *  back as ₱0 and there was nothing to post. `no_cost_resolved` — the cost
   *  could not be worked out at all (no warehouse resolved for the branch, or
   *  no cost layers). The first is far more common. */
  reason: 'zero_cost' | 'no_cost_resolved'
}

/** The item behind the gap. A sale cannot be repaired after the fact; the
 *  item can, and one uncosted item is usually behind many sales. */
export interface MissingCogsItem {
  itemId: string
  name: string
  sku: string
  salesAffected: number
}

export interface MissingCogsReport {
  count: number
  sample: MissingCogsSale[]
  items: MissingCogsItem[]
}

// Surfaces completed sales whose lines never got a COGS/Inventory posting —
// the goods left the building and the ledger was never told.
export async function getMissingCogsReport(
  branchId?: string
): Promise<ApiResponse<MissingCogsReport>> {
  try {
    const result = await api.get<MissingCogsReport>(
      '/pos/transactions/reports/missing-cogs',
      branchId ? { branchId } : undefined
    )
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch missing-COGS report' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch missing-COGS report' }
  }
}

export interface SalesByBranch {
  branchId: string
  branchName: string
  totalSales: number
  transactionCount: number
}

export async function getSalesByBranch(params?: {
  dateFrom?: string
  dateTo?: string
}): Promise<ApiResponse<SalesByBranch[]>> {
  try {
    const result = await api.get<SalesByBranch[]>('/pos/transactions/reports/sales-by-branch', {
      dateFrom: params?.dateFrom,
      dateTo: params?.dateTo,
    })
    if (!result.success || !result.data) {
      return { success: false, error: result.error || 'Failed to fetch sales by branch' }
    }
    return { success: true, data: result.data }
  } catch {
    return { success: false, error: 'Failed to fetch sales by branch' }
  }
}
