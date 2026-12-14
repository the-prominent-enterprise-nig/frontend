'use client'

import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import {
  getTerminals,
  createTerminal,
  updateTerminal,
  deleteTerminal,
  getTerminalCashiers,
  assignCashierToTerminal,
  removeCashierFromTerminal,
  getPaymentMethods,
  updatePaymentMethod,
  createCustomPaymentMethod,
  deletePaymentMethod,
  reorderPaymentMethods,
  getSessions,
  openSession,
  closeSession,
  handoverSession,
  getTransactions,
  getTransactionsPage,
  getSalesByBranch,
  createTransaction,
  voidTransaction,
  sendReceipt,
  getReceipt,
  getCrossBranchStock,
  getCustomerTransactions,
  syncTransactions,
  getPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  getGiftCards,
  issueGiftCard,
  voidGiftCard,
  getGiftCardHistory,
  getSessionDisplay,
  getSessionReconciliation,
  getCashDrawerEvents,
  createCashDrawerEvent,
  getSalesSummary,
  getBranches,
  getBranchesIncludingEnded,
  createLoyaltyAccount,
  getLoyaltyProgram,
  createLoyaltyProgram,
  updateLoyaltyProgram,
  getPosConfig,
  createPosConfig,
  updatePosConfig,
  getParkedSales,
  resumeParkedSale,
  cancelParkedSale,
  getSkuReservations,
  fulfilSkuReservation,
  requestCancelSkuReservation,
  approveCancelSkuReservation,
  rejectCancelSkuReservation,
  getCustomerAdvances,
  submitVoidRequest,
  getVoidRequests,
  getPendingVoidRequests,
  approveVoidRequest,
  rejectVoidRequest,
  getPendingCancellationRequests,
  getPendingRefundRequests,
  getPendingReleaseFormRequests,
  getFinancingTerms,
  getActiveFinancingTerms,
  createFinancingTerm,
  updateFinancingTerm,
  deleteFinancingTerm,
  getTpfProviders,
  createTpfProvider,
  updateTpfProvider,
  deleteTpfProvider,
  previewInstallment,
  getCustomerInstallmentSchedules,
  listCollectionsCustomers,
} from '../_actions/pos-actions'
import type {
  CreateTerminalInput,
  UpdateTerminalInput,
  OpenSessionInput,
  CloseSessionInput,
  HandoverSessionInput,
  CreateTransactionInput,
  SendReceiptInput,
  SyncTransactionsInput,
  CreateLoyaltyAccountInput,
  CreateLoyaltyProgramInput,
  UpdateLoyaltyProgramInput,
  CreatePosConfigInput,
  UpdatePosConfigInput,
  CreatePromoCodeInput,
  UpdatePromoCodeInput,
  IssueGiftCardInput,
  CreateCashDrawerEventInput,
  SubmitVoidRequestInput,
  ReviewVoidRequestInput,
  CreateFinancingTermInput,
  UpdateFinancingTermInput,
  CreateTpfProviderInput,
  UpdateTpfProviderInput,
  ComputeInstallmentPreviewInput,
  SkuReservationFilters,
  FulfilSkuReservationInput,
  CustomerAdvanceFilters,
} from '@/src/schema/pos'

// ─── Terminals ────────────────────────────────────────────────────────────────

export function useTerminals(
  filters?: Parameters<typeof getTerminals>[0],
  options?: { refetchInterval?: number; refetchOnWindowFocus?: boolean }
) {
  return useQuery({
    queryKey: ['pos-terminals', filters],
    queryFn: () => getTerminals(filters),
    staleTime: 2 * 60 * 1000,
    placeholderData: keepPreviousData,
    ...options,
  })
}

export function useCreateTerminal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTerminalInput) => createTerminal(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-terminals'] }),
  })
}

export function useUpdateTerminal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTerminalInput }) =>
      updateTerminal(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-terminals'] }),
  })
}

export function useDeleteTerminal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTerminal(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-terminals'] }),
  })
}

export function useTerminalCashiers(terminalId: string) {
  return useQuery({
    queryKey: ['pos-terminal-cashiers', terminalId],
    queryFn: () => getTerminalCashiers(terminalId),
    enabled: !!terminalId,
    staleTime: 60 * 1000,
  })
}

export function useAssignCashier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ terminalId, userId }: { terminalId: string; userId: string }) =>
      assignCashierToTerminal(terminalId, userId),
    onSuccess: (_, { terminalId }) =>
      qc.invalidateQueries({ queryKey: ['pos-terminal-cashiers', terminalId] }),
  })
}

export function useRemoveCashier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ terminalId, userId }: { terminalId: string; userId: string }) =>
      removeCashierFromTerminal(terminalId, userId),
    onSuccess: (_, { terminalId }) =>
      qc.invalidateQueries({ queryKey: ['pos-terminal-cashiers', terminalId] }),
  })
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export function useSessions(
  filters?: Parameters<typeof getSessions>[0],
  /** `staleTime: 0` asks the server every time the filters change, instead of
   * reusing a list up to a minute old (Checkout: a session opened from another
   * tab or till must show when the branch is switched back). */
  options?: { refetchInterval?: number; refetchOnWindowFocus?: boolean; staleTime?: number }
) {
  return useQuery({
    queryKey: ['pos-sessions', filters],
    queryFn: () => getSessions(filters),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
    ...options,
  })
}

/**
 * Scenario 53 — the cash build-up behind one session, fetched only when a row
 * on the sessions list is actually expanded (`enabled`). The list row itself
 * carries opening/expected/declared/variance, but not the lines that explain
 * them: cash sales, counter collections, drops and petty cash. Without those
 * a shortage and a cash drop nobody logged look identical.
 *
 * Same endpoint the close screen reads, so the two can never disagree. Runs
 * happily against an open session — only its expected-side figures mean
 * anything before close.
 */
export function useSessionReconciliation(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['pos-session-reconciliation', id],
    queryFn: () => getSessionReconciliation(id),
    enabled: enabled && !!id,
    staleTime: 60 * 1000,
  })
}

export function useSalesSummary(filters?: Parameters<typeof getSalesSummary>[0]) {
  return useQuery({
    queryKey: ['pos-sales-summary', filters],
    queryFn: () => getSalesSummary(filters),
    staleTime: 5 * 60 * 1000,
  })
}

export function useOpenSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: OpenSessionInput) => openSession(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-sessions'] }),
  })
}

export function useCloseSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CloseSessionInput }) =>
      closeSession(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-sessions'] }),
  })
}

export function useHandoverSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: HandoverSessionInput }) =>
      handoverSession(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-sessions'] }),
  })
}

// ─── Transactions ─────────────────────────────────────────────────────────────

/** One page of the Transactions list. Keyed under 'pos-transactions', so
 * whatever refreshes the sales refreshes it too. */
export function useTransactionsPage(params: Parameters<typeof getTransactionsPage>[0]) {
  return useQuery({
    queryKey: ['pos-transactions', 'page', params],
    queryFn: () => getTransactionsPage(params),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
  })
}

export function useTransactions(
  filters?: Parameters<typeof getTransactions>[0],
  options?: { refetchInterval?: number; refetchOnWindowFocus?: boolean }
) {
  return useQuery({
    queryKey: ['pos-transactions', filters],
    queryFn: () => getTransactions(filters),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
    ...options,
  })
}

/** Oct 29 UAT POS-01 — sale total and count per branch for a period, from the
 * server (the transaction list's rows carry no branch). Branch-scoped on the
 * server: a branch user only ever gets their own branch. */
export function useSalesByBranch(
  params: { dateFrom: string; dateTo: string },
  enabled: boolean,
  options?: { refetchInterval?: number; refetchOnWindowFocus?: boolean }
) {
  return useQuery({
    queryKey: ['pos-sales-by-branch', params],
    queryFn: () => getSalesByBranch(params),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
    enabled,
    ...options,
  })
}

export function useCreateTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => createTransaction(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pos-transactions'] })
      qc.invalidateQueries({ queryKey: ['pos-sessions'] })
    },
  })
}

export function useVoidTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => voidTransaction(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-transactions'] }),
  })
}

export function useSendReceipt() {
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SendReceiptInput }) => sendReceipt(id, input),
  })
}

export function useGetReceipt(transactionId: string) {
  return useQuery({
    queryKey: ['pos-receipt', transactionId],
    queryFn: () => getReceipt(transactionId),
    enabled: false,
  })
}

export function useCrossBranchStock(itemId: string) {
  return useQuery({
    queryKey: ['pos-cross-branch-stock', itemId],
    queryFn: () => getCrossBranchStock(itemId),
    enabled: !!itemId,
    staleTime: 2 * 60 * 1000,
  })
}

export function useCustomerTransactions(customerId: string) {
  return useQuery({
    queryKey: ['pos-customer-transactions', customerId],
    queryFn: () => getCustomerTransactions(customerId),
    enabled: !!customerId,
    staleTime: 60 * 1000,
  })
}

export function useSyncTransactions() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SyncTransactionsInput) => syncTransactions(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pos-transactions'] })
      qc.invalidateQueries({ queryKey: ['pos-sessions'] })
    },
  })
}

export function useCreateLoyaltyAccount() {
  return useMutation({
    mutationFn: (input: CreateLoyaltyAccountInput) => createLoyaltyAccount(input),
  })
}

// ─── Promo Codes ──────────────────────────────────────────────────────────────

export function usePromoCodes() {
  return useQuery({
    queryKey: ['pos-promo-codes'],
    queryFn: getPromoCodes,
    staleTime: 2 * 60 * 1000,
  })
}

export function useCreatePromoCode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreatePromoCodeInput) => createPromoCode(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-promo-codes'] }),
  })
}

export function useUpdatePromoCode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePromoCodeInput }) =>
      updatePromoCode(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-promo-codes'] }),
  })
}

export function useDeletePromoCode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deletePromoCode(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-promo-codes'] }),
  })
}

// ─── Gift Cards ───────────────────────────────────────────────────────────────

export function useGiftCards() {
  return useQuery({
    queryKey: ['pos-gift-cards'],
    queryFn: getGiftCards,
    staleTime: 2 * 60 * 1000,
  })
}

export function useIssueGiftCard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueGiftCardInput) => issueGiftCard(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-gift-cards'] }),
  })
}

export function useVoidGiftCard() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => voidGiftCard(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-gift-cards'] }),
  })
}

export function useGiftCardHistory(id: string) {
  return useQuery({
    queryKey: ['pos-gift-card-history', id],
    queryFn: () => getGiftCardHistory(id),
    enabled: !!id,
    staleTime: 60 * 1000,
  })
}

export function useSessionDisplay(id: string) {
  return useQuery({
    queryKey: ['pos-session-display', id],
    queryFn: () => getSessionDisplay(id),
    enabled: !!id,
    refetchInterval: 3000,
    staleTime: 0,
  })
}

// ─── Cash Drawer ──────────────────────────────────────────────────────────────

export function useCashDrawerEvents(sessionId: string) {
  return useQuery({
    queryKey: ['pos-cash-drawer', sessionId],
    queryFn: () => getCashDrawerEvents(sessionId),
    enabled: !!sessionId,
    staleTime: 60 * 1000,
  })
}

export function useCreateCashDrawerEvent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateCashDrawerEventInput) => createCashDrawerEvent(input),
    onSuccess: (_, input) =>
      qc.invalidateQueries({ queryKey: ['pos-cash-drawer', input.sessionId] }),
  })
}

/** `includeEnded` adds caravans that have ended or been closed — for history
 * screens such as the Transactions list; every other picker leaves it off. */
export function useBranches(opts?: { includeEnded?: boolean }) {
  const includeEnded = opts?.includeEnded ?? false
  return useQuery({
    queryKey: includeEnded ? ['branches', 'include-ended'] : ['branches'],
    queryFn: () => (includeEnded ? getBranchesIncludingEnded() : getBranches()),
    staleTime: 5 * 60 * 1000,
  })
}

// ─── Financing Terms (Phase 3 — Installment Financing) ────────────────────────

export function useFinancingTerms() {
  return useQuery({
    queryKey: ['pos-financing-terms'],
    queryFn: getFinancingTerms,
    staleTime: 2 * 60 * 1000,
  })
}

export function useActiveFinancingTerms(branchId?: string) {
  return useQuery({
    queryKey: ['pos-financing-terms-active', branchId],
    queryFn: () => getActiveFinancingTerms(branchId),
    staleTime: 2 * 60 * 1000,
  })
}

export function useCreateFinancingTerm() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateFinancingTermInput) => createFinancingTerm(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-financing-terms'] }),
  })
}

export function useUpdateFinancingTerm() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateFinancingTermInput }) =>
      updateFinancingTerm(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-financing-terms'] }),
  })
}

export function useDeleteFinancingTerm() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteFinancingTerm(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-financing-terms'] }),
  })
}

// ─── TPF (third-party financing) Providers ─────────────────────────────────

export function useTpfProviders() {
  return useQuery({
    queryKey: ['pos-tpf-providers'],
    queryFn: getTpfProviders,
    staleTime: 2 * 60 * 1000,
  })
}

export function useCreateTpfProvider() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTpfProviderInput) => createTpfProvider(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-tpf-providers'] }),
  })
}

export function useUpdateTpfProvider() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTpfProviderInput }) =>
      updateTpfProvider(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-tpf-providers'] }),
  })
}

export function useDeleteTpfProvider() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTpfProvider(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-tpf-providers'] }),
  })
}

export function useInstallmentPreview() {
  return useMutation({
    mutationFn: (input: ComputeInstallmentPreviewInput) => previewInstallment(input),
  })
}

export function useCustomerInstallmentSchedules(
  customerId?: string,
  options: { withAgingAccounts?: boolean; linkedPlanId?: string } = {}
) {
  return useQuery({
    queryKey: [
      'pos-customer-installment-schedules',
      customerId,
      { withAgingAccounts: !!options.withAgingAccounts, linkedPlanId: options.linkedPlanId },
    ],
    queryFn: () => getCustomerInstallmentSchedules(customerId as string, options),
    enabled: !!customerId,
    staleTime: 60 * 1000,
  })
}

export function useCollectionsCustomers(branchId?: string, search?: string) {
  return useQuery({
    queryKey: ['pos-collections-customers', branchId, search],
    queryFn: () => listCollectionsCustomers({ branchId, search }),
    staleTime: 30 * 1000,
  })
}

// ─── Loyalty Program ──────────────────────────────────────────────────────────

export function useLoyaltyProgram(tenantId: string) {
  return useQuery({
    queryKey: ['pos-loyalty-program', tenantId],
    queryFn: () => getLoyaltyProgram(tenantId),
    enabled: !!tenantId,
    staleTime: 5 * 60 * 1000,
  })
}

export function useCreateLoyaltyProgram() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateLoyaltyProgramInput) => createLoyaltyProgram(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-loyalty-program'] }),
  })
}

export function useUpdateLoyaltyProgram() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateLoyaltyProgramInput }) =>
      updateLoyaltyProgram(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-loyalty-program'] }),
  })
}

// ─── Parked Sales ─────────────────────────────────────────────────────────────

export function useParkedSales(terminalId?: string, branchId?: string) {
  return useQuery({
    queryKey: ['pos-parked-sales', terminalId, branchId],
    queryFn: () => getParkedSales(terminalId, branchId),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
  })
}

export function useResumeParkedSale() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => resumeParkedSale(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-parked-sales'] }),
  })
}

export function useCancelParkedSale() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => cancelParkedSale(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-parked-sales'] }),
  })
}

// ─── SKU Reservations (Scenario 03, Part 7) ────────────────────────────────────

export function useSkuReservations(filters?: SkuReservationFilters) {
  return useQuery({
    queryKey: ['inventory-sku-reservations', filters],
    queryFn: () => getSkuReservations(filters),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    // Scenario 26 — same gap found live in credit applications, item
    // master, stock adjustments, and purchase requests: cancel-request/
    // approve-cancel is a handoff across different people's browser tabs,
    // and staleTime alone only refetches on THIS tab's own refocus/remount.
    refetchInterval: 10 * 1000,
  })
}

export function useFulfilSkuReservation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: FulfilSkuReservationInput }) =>
      fulfilSkuReservation(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-sku-reservations'] }),
  })
}

export function useRequestCancelSkuReservation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      requestCancelSkuReservation(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-sku-reservations'] }),
  })
}

export function useApproveCancelSkuReservation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => approveCancelSkuReservation(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-sku-reservations'] }),
  })
}

export function useRejectCancelSkuReservation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rejectCancelSkuReservation(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-sku-reservations'] }),
  })
}

export function useCustomerAdvances(filters?: CustomerAdvanceFilters) {
  return useQuery({
    queryKey: ['accounting-customer-advances', filters],
    queryFn: () => getCustomerAdvances(filters),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
  })
}

// ─── POS Config ───────────────────────────────────────────────────────────────

export function usePosConfig(tenantId: string) {
  return useQuery({
    queryKey: ['pos-config', tenantId],
    queryFn: () => getPosConfig(tenantId),
    enabled: !!tenantId,
    staleTime: 5 * 60 * 1000,
  })
}

export function useCreatePosConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreatePosConfigInput) => createPosConfig(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-config'] }),
  })
}

export function useUpdatePosConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePosConfigInput }) =>
      updatePosConfig(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-config'] }),
  })
}

// ─── Payment Methods ──────────────────────────────────────────────────────────

export function usePaymentMethods() {
  return useQuery({
    queryKey: ['pos-payment-methods'],
    queryFn: getPaymentMethods,
    staleTime: 5 * 60 * 1000,
  })
}

export function useUpdatePaymentMethod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string
      input: Partial<{ isEnabled: boolean; name: string; glAccountId: string | null }>
    }) => updatePaymentMethod(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-payment-methods'] }),
  })
}

export function useCreateCustomPaymentMethod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: import('@/src/schema/pos').CreateCustomPaymentMethodInput) =>
      createCustomPaymentMethod(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-payment-methods'] }),
  })
}

export function useDeletePaymentMethod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deletePaymentMethod(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-payment-methods'] }),
  })
}

export function useReorderPaymentMethods() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (orderedIds: string[]) => reorderPaymentMethods(orderedIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-payment-methods'] }),
  })
}

// ─── Void Requests ────────────────────────────────────────────────────────────

export function useSubmitVoidRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      transactionId,
      input,
    }: {
      transactionId: string
      input: SubmitVoidRequestInput
    }) => submitVoidRequest(transactionId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pos-void-requests'] })
    },
  })
}

export function useVoidRequests(transactionId: string) {
  return useQuery({
    queryKey: ['pos-void-requests', transactionId],
    queryFn: () => getVoidRequests(transactionId),
    enabled: !!transactionId,
    staleTime: 30 * 1000,
  })
}

export function usePendingVoidRequests(branchId?: string, enabled = true) {
  return useQuery({
    queryKey: ['pos-void-requests-pending', branchId],
    queryFn: () => getPendingVoidRequests(branchId),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function usePendingCancellationRequests(branchId?: string, enabled = true) {
  return useQuery({
    queryKey: ['pos-cancellation-requests-pending', branchId],
    queryFn: () => getPendingCancellationRequests(branchId),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function usePendingRefundRequests(branchId?: string, enabled = true) {
  return useQuery({
    queryKey: ['pos-refund-requests-pending', branchId],
    queryFn: () => getPendingRefundRequests(branchId),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function usePendingReleaseFormRequests(branchId?: string, enabled = true) {
  return useQuery({
    queryKey: ['pos-release-form-requests-pending', branchId],
    queryFn: () => getPendingReleaseFormRequests(branchId),
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useApproveVoidRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ requestId, input }: { requestId: string; input: ReviewVoidRequestInput }) =>
      approveVoidRequest(requestId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pos-void-requests'] })
      qc.invalidateQueries({ queryKey: ['pos-void-requests-pending'] })
      qc.invalidateQueries({ queryKey: ['pos-transactions'] })
    },
  })
}

export function useRejectVoidRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ requestId, input }: { requestId: string; input: ReviewVoidRequestInput }) =>
      rejectVoidRequest(requestId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pos-void-requests'] })
      qc.invalidateQueries({ queryKey: ['pos-void-requests-pending'] })
    },
  })
}
