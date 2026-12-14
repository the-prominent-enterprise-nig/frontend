'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Search,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Plus,
  Users,
} from 'lucide-react'
import {
  useCustomerInstallmentSchedules,
  useCollectionsCustomers,
  useSessions,
  useTerminals,
  useOpenSession,
} from '../../_hooks/usePos'
import { drawerSessions } from '../../_shared/drawer-sessions'
import OpenSessionModal from '../../sessions/_components/OpenSessionModal'
import { terminalPlaceId } from '@/src/libs/format/locationLabel'
import { keepCheckoutSession } from '@/src/libs/pos/checkout-session-memory'
import type { OpenSessionInput } from '@/src/schema/pos'
import {
  getBranches,
  getPaymentMethods,
  getEnabledBranchPaymentMethods,
} from '../../_actions/pos-actions'
import { getSessionIfAvailable } from '@/src/libs/auth/actions/get-session'
import { useMe } from '@/src/hooks/useMe'
import { BranchSearchCombobox } from './BranchSearchCombobox'
import CollectionPaymentBlock from './CollectionPaymentBlock'
import StubOwnerField, { type StubOwner } from './StubOwnerField'
import { nextTender } from '../../checkout/_utils/mixed-payment'
import CopyAmountButton from '../../checkout/_components/CopyAmountButton'
import {
  availableTiles,
  collectionIssues,
  newCollectionPaymentRow,
  resolveCollectionPayment,
  TILE_OPTION_LABEL,
  type CollectionIssueField,
  type CollectionPaymentRow,
  type CollectionsPaymentOption,
} from '../_utils/collection-tenders'
import {
  allocateWithEarnedRebates,
  penaltyOn,
  tendersToPrincipal,
} from '../_utils/collection-allocation'
import VipCouponBox from '@/src/components/pos/VipCouponBox'
import type { VipCouponCheck } from '@/src/libs/data/VipCouponData'
import { ARInvoices, fmtMoney, fmtDate, type PaymentMethod } from '@/src/libs/data/AccountingV2Data'
import type {
  PosCustomer,
  CollectionsCustomer,
  InstallmentSchedule,
  InstallmentScheduleLineWithInvoice,
  PaymentMethodConfig,
} from '@/src/schema/pos'
import {
  DUE_STATUS_LABELS,
  dueOutstanding,
  dueStatus,
  isDueOpen,
} from '@/src/libs/pos/installment-dues'
// Scenario 86 — the payment date is a Manila calendar day, the same "today"
// the backend's future-date block and same-day guard use. installment-dues'
// todayIso() is the UTC date and still drives due status; it is not used here.
import { manilaToday } from '@/src/libs/tax/tax-reports'

const STATUS_STYLES: Record<string, string> = {
  PAID: 'bg-emerald-100 text-emerald-700',
  PARTIAL: 'bg-amber-100 text-amber-700',
  OVERDUE: 'bg-red-100 text-red-700',
  SENT: 'bg-zinc-100 text-zinc-600',
  DRAFT: 'bg-zinc-100 text-zinc-500',
  CANCELLED: 'bg-zinc-100 text-zinc-400',
}

// The backend lists at most this many aging-sheet customers (see
// AGING_COLLECTIONS_LIST_LIMIT in pos-customers.service.ts); a list this long
// has probably been cut, so the screen says how to reach the rest.
const LONG_LIST_AT = 200

const fieldClass =
  'w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500'

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[status] ?? 'bg-zinc-100 text-zinc-600'}`}
    >
      {DUE_STATUS_LABELS[status] ?? status}
    </span>
  )
}

function isToday(dateIso: string): boolean {
  return dateIso.slice(0, 10) === manilaToday()
}

// Used to show an informational (non-blocking) note when the chosen payment
// date already has a payment recorded — the backend only actually rejects
// this once the due is fully settled (isFullyPaid, handled separately).
// Plan-wide, not per-due: payments hang off the shared invoice.
function hasPaymentOnDate(line: InstallmentScheduleLineWithInvoice, dateIso: string): boolean {
  return line.arInvoice.payments.some(
    (p) => manilaToday(new Date(p.paymentDate)) === dateIso.slice(0, 10)
  )
}

// Debounces the raw input so the collections list doesn't refetch on every keystroke.
function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(t)
  }, [value, delayMs])
  return debounced
}

// Of POS's full configured-method set (cash, card, gcash, maya, gift_card,
// store_credit, loyalty_points, bank_transfer, tpf, qr, custom), only these
// map onto something that makes sense for paying down an AR due — the rest
// are POS-sale-specific tenders (gift card redemption, loyalty points, a
// financier settlement) with nothing equivalent in Collections.
const COLLECTIONS_METHOD_KEYS: Record<string, PaymentMethod> = {
  cash: 'CASH',
  card: 'CARD',
  bank_transfer: 'BANK_TRANSFER',
  qr: 'QR',
}

// 'Check' has no POS equivalent (not a PosPaymentMethod at all) — kept as a
// fixed extra choice alongside the branch's configured methods below, same
// as it's always worked in this form. Its configId is filled in below, from
// the Cash method's.
const CHECK_PAYMENT_OPTION: CollectionsPaymentOption = {
  id: 'CHECK',
  label: 'Check',
  method: 'CHECK',
  configId: undefined,
  options: [],
}

// Same per-branch configured payment methods POS checkout uses (Scenario 37),
// narrowed to the subset that makes sense for Collections — see
// COLLECTIONS_METHOD_KEYS above. Mirrors checkout/page.tsx's own two-call
// composition (tenant-wide configs for metadata/options + branch-scoped
// enabled keys for gating) rather than introducing a third fetch pattern.
// Cash and Card are exempt from the branch-level gate below — a cashier
// should always be able to collect those two regardless of whether a branch
// remembered to explicitly enable them in payment method settings; only
// Bank Transfer/QR stay branch-gated.
function useCollectionsPaymentMethods(branchId: string): CollectionsPaymentOption[] {
  const [configured, setConfigured] = useState<PaymentMethodConfig[]>([])
  const [enabledKeys, setEnabledKeys] = useState<Set<string> | null>(null)

  useEffect(() => {
    let cancelled = false
    getPaymentMethods().then((res) => {
      if (!cancelled && res.success && res.data) setConfigured(res.data.data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const request = branchId ? getEnabledBranchPaymentMethods(branchId) : Promise.resolve(null)
    request.then((res) => {
      if (cancelled) return
      setEnabledKeys(res?.success && res.data ? new Set(res.data) : null)
    })
    return () => {
      cancelled = true
    }
  }, [branchId])

  const configuredOptions = configured
    .filter((m) => m.isEnabled && m.key && m.key in COLLECTIONS_METHOD_KEYS)
    .filter((m) => !enabledKeys || m.key === 'cash' || m.key === 'card' || enabledKeys.has(m.key!))
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map(
      (m): CollectionsPaymentOption => ({
        id: m.id,
        label: m.label,
        method: COLLECTIONS_METHOD_KEYS[m.key!],
        configId: m.id,
        options: m.options.filter((o) => o.isEnabled),
      })
    )

  // A check is cash with its number — POS checkout sends it under the Cash
  // method's own config, and so does this screen. The server will not take a
  // non-cash collection that names neither a bank nor a configured method
  // ("Source of Fund (bankAccountId) is required for CHECK payments"), and a
  // check has no bank to name at collection: it waits for a deposit like cash
  // does and posts to Cash and Cash Equivalents. Without the Cash config here a
  // Check collection on a single due or an aging account could not be saved.
  const cashConfig = configured.find((m) => m.isEnabled && m.key === 'cash')
  const checkOption: CollectionsPaymentOption = {
    ...CHECK_PAYMENT_OPTION,
    configId: cashConfig?.id,
  }

  return [...configuredOptions, checkOption]
}

// A due is eligible for selection (and payment, via "Pay Selected") once its
// contract is past DRAFT (never posted) and not voided, and the due itself
// hasn't been settled yet.
//
// An Employee Appliance Loan is never eligible: it is settled by payroll
// deduction, so Collections lists it but offers no way to pay it here.
const isEligibleForBulkPay = (line: InstallmentScheduleLineWithInvoice) =>
  isDueOpen(line) && !line.arInvoice.isEmployeeApplianceLoan

// Shopee-style early-payment selection: checking a due auto-checks every
// earlier unpaid due on its schedule; unchecking one un-checks everything
// after it. This always resolves to a valid contiguous prefix client-side —
// one click for a K-line selection — matching how the backend's own
// earlierUnpaidLine check (ar-invoices.service.ts recordPaymentCore) is
// independently enforced regardless of what the UI allows.
function toggleLineSelection(
  scheduleLines: InstallmentScheduleLineWithInvoice[],
  line: InstallmentScheduleLineWithInvoice,
  selected: Set<string>
): Set<string> {
  const eligible = scheduleLines.filter(isEligibleForBulkPay)
  // Keyed by the DUE's own id: every due of a plan shares one arInvoice.id,
  // so keying on that made checking any one month check all twelve.
  const idx = eligible.findIndex((l) => l.id === line.id)
  if (idx === -1) return selected
  const next = new Set(selected)
  if (!next.has(line.id)) {
    for (let i = 0; i <= idx; i++) next.add(eligible[i].id)
  } else {
    for (let i = idx; i < eligible.length; i++) next.delete(eligible[i].id)
  }
  return next
}

// A loaded (aging-sheet) account is collected on its own. The bulk-payment
// endpoint only settles installment dues — it walks a plan's schedule, and an
// aging account has none — so an aging account cannot share one collection with
// another account or with a POS plan's dues. Ticking one of its months drops
// whatever was ticked on any other plan (and ticking a POS due drops any aging
// account), so the panel never holds a selection the backend would refuse.
//
// Within the account its months tick in order like any plan's — ticking month 3
// ticks months 1–3 still to pay — and they are collected as one payment against
// the account's one invoice (see onSubmit).
function selectionAfterToggle(
  schedules: InstallmentSchedule[],
  plan: InstallmentSchedule,
  line: InstallmentScheduleLineWithInvoice,
  selected: Set<string>
): Set<string> {
  if (line.isAgingAccount) {
    const planLineIds = new Set(plan.lines.map((l) => l.id))
    const thisPlanOnly = new Set([...selected].filter((id) => planLineIds.has(id)))
    return toggleLineSelection(plan.lines, line, thisPlanOnly)
  }
  const agingIds = new Set(
    schedules.filter((s) => s.isAgingAccount).flatMap((s) => s.lines.map((l) => l.id))
  )
  const withoutAging = new Set([...selected].filter((id) => !agingIds.has(id)))
  return toggleLineSelection(plan.lines, line, withoutAging)
}

// The AR service reports these guards as bare codes, deliberately — they are
// an API contract its own e2e specs assert on. This screen is where a cashier
// reads them, so translate them here rather than leaking "rebate_exceeds_dues"
// into the dialog. Anything unmapped falls through to the server's own text.
const PAYMENT_ERROR_MESSAGES: Record<string, string> = {
  rebate_exceeds_dues:
    'The rebate is more than the dues this payment clears. A rebate is only earned on a due paid in full, and it cannot be more than that due.',
  rebate_requires_installment_account:
    'A rebate can only be given on an installment plan. This invoice has no linked installment account.',
  penalty_exceeds_assessed:
    "The penalty is more than what's actually assessed — 5% of the part of a due being paid, and only for a due at least 15 days past its due date.",
  session_not_at_collection_branch:
    'The open drawer belongs to a different branch from the one picked. Check the Branch — the payment is filed under the branch it was collected at.',
}

// The server names the missing field as "Source of Fund (bankAccountId)" —
// say it as the bank account it is.
const BANK_ACCOUNT_REQUIRED = /^Source of Fund \(bankAccountId\) is required for (\w+) payments\.?$/
const BANK_ACCOUNT_METHOD_NAMES: Record<string, string> = {
  CHECK: 'check',
  BANK_TRANSFER: 'bank transfer',
  CARD: 'card',
  QR: 'QR',
}

function paymentErrorMessage(res: { message?: string; error?: string }): string {
  const raw = res.message || res.error
  if (!raw) return 'Failed to collect payment'
  const bankAccountMethod = BANK_ACCOUNT_REQUIRED.exec(raw)?.[1]
  if (bankAccountMethod) {
    const name = BANK_ACCOUNT_METHOD_NAMES[bankAccountMethod] ?? bankAccountMethod.toLowerCase()
    return `Bank account is required for ${name} payments.`
  }
  return PAYMENT_ERROR_MESSAGES[raw] ?? raw
}

// A due's lateness/rebate/penalty preview, live against whatever payment
// date is actually about to submit — NEVER a snapshot taken when the panel
// opened. Using a stale date here is exactly the bug that let a cashier see
// (and check) a penalty/rebate the backend then rejected: the cashier
// free-edits PaymentPanel's own Payment date field independently of
// whatever date the panel opened with, and the backend recomputes this
// exact same math against the real submitted paymentDate — so the preview
// must track that same live field, not the date the panel was opened with.
function dueSuggestions(
  line: InstallmentScheduleLineWithInvoice,
  ppd: number | null,
  paymentDateIso: string
): { isLate: boolean; suggestedRebate: number | null; penaltyEligible: boolean } {
  // Raw date comparison, not dueStatus() — a PARTIAL due counts as late too,
  // same as a SENT one. Used for the Late badge and to default the rebate
  // checkbox unchecked below — a late due can still have its rebate granted
  // (developer decision, reversing the original forfeit-on-late rule), it
  // just isn't pre-checked the way an on-time due's is. Mirrors
  // ar-invoices.service.ts's applySingleInvoicePayment() cap logic exactly,
  // so this preview can never promise more than the backend will allow.
  const isLate = line.dueDate.slice(0, 10) < paymentDateIso
  // Late-payment penalty — applies once the due is at least 15 days past its
  // own due date (same day-count as applySingleInvoicePayment()'s own penalty
  // cap). HOW MUCH is not a property of the due: the penalty follows the
  // money, so it is 5% of whatever part of the due the payment settles (see
  // penaltyOn / allocateBulkPayment).
  const daysLate = Math.floor(
    (new Date(paymentDateIso).getTime() - new Date(line.dueDate.slice(0, 10)).getTime()) /
      (24 * 60 * 60 * 1000)
  )
  return {
    isLate,
    suggestedRebate: ppd,
    // A loaded (aging-sheet) account's months earn a penalty like any plan's:
    // the backend judges it against the same months (ARInvoicesService
    // loadedAccountOf). The sheet's own penalty is a separate figure, shown
    // beside the dues for reference and never part of this one.
    penaltyEligible: daysLate >= PENALTY_GRACE_DAYS,
  }
}

// Late-payment grace period — mirrors penalty-waiver.util.ts in the backend,
// which enforces it. The 5% rate lives with penaltyOn in collection-allocation.
const PENALTY_GRACE_DAYS = 15

// Splits what the cashier took (the typed Total — CASH, late penalty included)
// across the selected dues, given in due order: one due is settled in full,
// penalty and all, before any leftover flows to the next, and whatever is left
// once every due is covered lands on the last due as an overpayment (matching
// the backend's own per-line overpayment check). Each line comes back as what
// the server records — `amount` settling the due and `penaltyAmount` on top of
// it, never the penalty folded into `amount`, or it would land on the next due
// as principal while also being booked as income. Rebate is not sliced from a
// pool here — each due's is already known from its own checkbox. The penalty is
// 5% of the part of a late due the payment settles (amount + its rebate + any
// tax withheld, never more than what the due still needs), so a due paid in two
// payments is charged on each. See collection-allocation.ts.
function allocateBulkPayment(
  lines: {
    line: InstallmentScheduleLineWithInvoice
    rebateAmount: number
    /** The due is 15+ days late and its penalty checkbox is on. */
    penaltyApplies: boolean
    /** Docket NIG #123 — the VIP coupon, on the one due it comes off. */
    couponAmount: number
  }[],
  totalCash: number,
  withholding = 0
) {
  return allocateWithEarnedRebates(
    lines.map((l) => ({ ...l, outstanding: dueOutstanding(l.line) })),
    totalCash,
    withholding
  )
}

function CollectionsCustomerRow({
  customer,
  onSelect,
}: {
  customer: CollectionsCustomer
  onSelect: () => void
}) {
  return (
    <li>
      <button
        onClick={onSelect}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-zinc-50"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-prominent-purple-50 text-[13px] font-semibold text-prominent-purple-700">
            {customer.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-zinc-900">
              <span className="truncate">{customer.name}</span>
              {customer.isEmployee && (
                <span className="shrink-0 rounded-full bg-prominent-purple-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-prominent-purple-700">
                  Employee
                </span>
              )}
            </span>
            {customer.phone && (
              <span className="block text-[12px] text-zinc-500">{customer.phone}</span>
            )}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[13px] font-semibold text-zinc-900">
            {fmtMoney(customer.outstandingAmount)}
            <span className="ml-1 text-[11px] font-normal text-zinc-400">outstanding</span>
          </span>
          {!!customer.applianceOutstanding && (
            <span className="block text-[12px] text-prominent-purple-700">
              {fmtMoney(customer.applianceOutstanding)} appliance loan
            </span>
          )}
          <span
            className={`block text-[12px] ${customer.dueAmount > 0 ? 'font-medium text-red-600' : 'text-zinc-500'}`}
          >
            {customer.dueAmount > 0 ? `${fmtMoney(customer.dueAmount)} due now` : 'Nothing due yet'}{' '}
            · next {fmtDate(customer.nextDueDate)}
          </span>
        </span>
      </button>
    </li>
  )
}

function CustomerListSkeleton() {
  return (
    <div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 border-b border-zinc-100 px-5 py-3.5 last:border-0"
        >
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-zinc-200" />
          <div className="h-3.5 w-32 animate-pulse rounded bg-zinc-200" />
          <div className="ml-auto h-3.5 w-20 animate-pulse rounded bg-zinc-200" />
        </div>
      ))}
    </div>
  )
}

export default function CollectionsScreen({ canCollect = true }: { canCollect?: boolean }) {
  // A View Only role (pos:customers:read, not pos:collections:manage) sees who
  // owes and which dues are open, but not the controls that record a payment:
  // the backend would refuse them, so they aren't offered.
  const router = useRouter()
  const searchParams = useSearchParams()
  const deepLinkHandled = useRef(false)
  const [query, setQuery] = useState('')
  const [branchId, setBranchId] = useState('')
  const [customer, setCustomer] = useState<PosCustomer | null>(null)
  const [selectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set())
  // Installment plans folded to just their header (an accordion), so a
  // customer with several plans can see the others without scrolling past one's
  // whole schedule. Only the view: a due checked inside a folded plan stays
  // checked and still counts toward the payment.
  const [collapsedPlanIds, setCollapsedPlanIds] = useState<Set<string>>(new Set())
  const [pendingScheduleId, setPendingScheduleId] = useState<string | null>(null)
  // The plan a Record payment link opened. Kept while this customer is open, so
  // another branch's plan stays listed here after a payment reloads the plans.
  const [linkedPlanId, setLinkedPlanId] = useState<string | null>(null)

  const debouncedQuery = useDebounced(query, 300)
  const customersQuery = useCollectionsCustomers(branchId || undefined, debouncedQuery || undefined)
  // Asks for the customer's loaded (aging-sheet) accounts too — each comes back
  // as a plan with a due per month. Without them a customer from the aging upload showed
  // "No installment plans" here, though the ledger and CRM both had them.
  const schedulesQuery = useCustomerInstallmentSchedules(customer?.id, {
    withAgingAccounts: true,
    linkedPlanId: linkedPlanId ?? undefined,
  })

  const customers = customersQuery.data?.success ? (customersQuery.data.data ?? []) : []
  const schedules = schedulesQuery.data?.success ? (schedulesQuery.data.data ?? []) : []
  // A plan whose every due is paid has nothing left to collect, so Collections
  // does not list it (its history lives on the ledger and the AR invoice). A
  // plan with some dues still open keeps its paid ones in view as progress.
  const openSchedules = schedules.filter((s) => s.lines.some((l) => !l.settledAt))
  // Only `ppd` is carried here — NOT a precomputed suggestedRebate/
  // penaltyEligible. PaymentPanel's own Payment date field is freely
  // editable (it opens on today), and the backend recomputes rebate/penalty
  // caps against whatever date actually submits —
  // so PaymentPanel derives its own live preview from dueSuggestions() +
  // its current form.paymentDate, never a value baked in at selection time.
  const selectedPayableLines = schedules.flatMap((s) =>
    s.lines
      .filter((l) => selectedLineIds.has(l.id))
      .map((l) => ({
        line: l,
        ppd: s.installmentAccount?.ppd != null ? Number(s.installmentAccount.ppd) : null,
      }))
  )

  function selectCustomer(next: PosCustomer | null) {
    setCustomer(next)
    setLinkedPlanId(null)
    setSelectedLineIds(new Set())
    setCollapsedPlanIds(new Set())
  }

  function togglePlan(planId: string) {
    setCollapsedPlanIds((prev) => {
      const next = new Set(prev)
      if (next.has(planId)) next.delete(planId)
      else next.add(planId)
      return next
    })
  }

  // Deep link from an installment plan's due row (Customer360 / Installment
  // Account Detail) — arrives as ?customerId&customerName&scheduleId. It
  // pre-selects the customer and, once schedules load, checks that
  // schedule's next open due and opens the pay modal on it, which is the
  // "Pay Selected" equivalent of landing straight on that due.
  useEffect(() => {
    if (deepLinkHandled.current) return
    const dlCustomerId = searchParams.get('customerId')
    if (!dlCustomerId) return
    deepLinkHandled.current = true
    selectCustomer({ id: dlCustomerId, name: searchParams.get('customerName') || 'Customer' })
    setLinkedPlanId(searchParams.get('scheduleId'))
    setPendingScheduleId(searchParams.get('scheduleId') ?? '')
  }, [searchParams])

  // The query string is cleared so a refresh doesn't re-trigger the link, but
  // only once the lists have loaded: a navigation drops the server actions still
  // in flight, which left this screen on "Loading installment plans…" for good.
  const listsLoading = schedulesQuery.isFetching || customersQuery.isFetching
  useEffect(() => {
    if (pendingScheduleId === null || listsLoading) return
    router.replace('/pos/collections')
    const match = schedules.find((s) => s.id === pendingScheduleId)
    const nextDue = match?.lines.filter(isEligibleForBulkPay)[0]
    if (match && nextDue) {
      setSelectedLineIds(toggleLineSelection(match.lines, nextDue, new Set()))
    }
    setPendingScheduleId(null)
  }, [pendingScheduleId, schedules, listsLoading, router])

  return (
    <div className="min-h-full w-full bg-zinc-50 p-4 md:p-6 lg:p-8">
      <div className="w-full space-y-6">
        <h1 className="text-xl font-bold text-prominent-purple-900">Collections</h1>

        {!customer ? (
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by name or phone…"
                  className={`${fieldClass} pl-9`}
                />
              </div>
              <div className="sm:w-64">
                <BranchSearchCombobox
                  value={branchId}
                  onChange={setBranchId}
                  placeholder="All branches"
                />
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
              {customersQuery.isLoading ? (
                <CustomerListSkeleton />
              ) : customers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <Users className="mb-3 h-10 w-10 text-zinc-300" />
                  <p className="text-sm font-medium text-zinc-500">
                    No customers with an outstanding due
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {query || branchId
                      ? 'Try clearing the filter.'
                      : 'Everyone is paid up — nothing to collect right now.'}
                  </p>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-zinc-100">
                    {customers.map((c) => (
                      <CollectionsCustomerRow
                        key={c.id}
                        customer={c}
                        onSelect={() =>
                          selectCustomer({ id: c.id, name: c.name, phone: c.phone ?? undefined })
                        }
                      />
                    ))}
                  </ul>
                  {/* The aging upload has ~12,700 accounts, so the list stops at the
                      most overdue (the backend caps it, then sorts A–Z) — the filter
                      reaches the rest. */}
                  {customers.length >= LONG_LIST_AT && (
                    <p
                      data-testid="collections-long-list-hint"
                      className="border-t border-zinc-100 px-5 py-3 text-center text-[12px] text-zinc-500"
                    >
                      This list shows the most overdue accounts, A–Z, and stops here. Type a name or
                      phone above to find anyone else.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-5 py-4 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-prominent-purple-50 text-[13px] font-semibold text-prominent-purple-700">
                  {(customer.name || customer.firstName || '?').charAt(0).toUpperCase()}
                </span>
                <div>
                  <div className="text-[13px] font-semibold text-zinc-900">
                    {customer.name ||
                      [customer.firstName, customer.lastName].filter(Boolean).join(' ')}
                  </div>
                  {customer.phone && (
                    <div className="text-[12px] text-zinc-500">{customer.phone}</div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-4">
                {/* Opens in a new tab — a cashier mid-collection may have
                    dues checked and a payment in progress on this screen;
                    navigating away in place would lose that selection. */}
                <Link
                  href={`/pos/customers/${customer.id}/ledger`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] font-medium text-prominent-purple-700 hover:underline"
                >
                  View ledger
                </Link>
                <button
                  onClick={() => selectCustomer(null)}
                  className="text-[13px] font-medium text-prominent-purple-700 hover:underline"
                >
                  Change customer
                </button>
              </div>
            </div>

            {/* Left: due list. Right: live payment panel driven by whatever's
                checked on the left — no modal, no "Pay Selected" trigger
                needed, the panel is always here (client feedback). */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_2fr]">
              <div className="space-y-4">
                {schedulesQuery.isLoading && (
                  <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-zinc-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading installment plans…
                  </div>
                )}
                {!schedulesQuery.isLoading && openSchedules.length === 0 && (
                  <div
                    className="flex flex-col items-center justify-center rounded-xl border border-zinc-200 bg-white py-16 shadow-sm"
                    data-testid="no-open-plans"
                  >
                    <Banknote className="mb-3 h-10 w-10 text-zinc-300" />
                    <p className="text-sm font-medium text-zinc-500">
                      {schedules.length === 0
                        ? 'No installment plans for this customer'
                        : 'Every installment plan is fully paid'}
                    </p>
                    {schedules.length > 0 && (
                      <p className="mt-1 text-xs text-zinc-400">Nothing left to collect.</p>
                    )}
                  </div>
                )}
                {openSchedules.some((s) => s.isAgingAccount) && openSchedules.length > 1 && (
                  <p data-testid="aging-collected-alone-note" className="text-[12px] text-zinc-500">
                    An aging account is collected on its own — ticking one clears any other
                    selection.
                  </p>
                )}

                <div className="space-y-4">
                  {openSchedules.map((s) => (
                    <div
                      key={s.id}
                      className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => togglePlan(s.id)}
                        aria-expanded={!collapsedPlanIds.has(s.id)}
                        data-testid={`plan-toggle-${s.id}`}
                        className={`flex w-full flex-wrap items-center justify-between gap-2 border-zinc-100 bg-zinc-50 px-5 py-2.5 text-left text-[13px] text-zinc-500 transition-colors hover:bg-zinc-100 ${
                          collapsedPlanIds.has(s.id) ? '' : 'border-b'
                        }`}
                      >
                        {/* The Sales Invoice / Delivery Receipt No. the customer holds —
                            the internal POS-<epoch> number means nothing outside the
                            system. Only a sale booked before it was required falls
                            back to it. */}
                        <span className="flex items-center gap-2">
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${
                              collapsedPlanIds.has(s.id) ? '-rotate-90' : ''
                            }`}
                          />
                          <span className="font-mono">
                            {s.agingAccount?.siNo ||
                              s.posTransaction?.salesInvoiceNumber?.trim() ||
                              s.posTransaction?.transactionNumber ||
                              s.id}
                          </span>
                        </span>
                        <span>
                          {/* Folded: what is inside, since the dues are not. */}
                          {collapsedPlanIds.has(s.id) && (
                            <span className="mr-2 text-zinc-500" data-testid="plan-summary">
                              {s.lines.filter((l) => l.settledAt).length} of {s.lines.length} paid
                              {s.lines.some((l) => selectedLineIds.has(l.id)) &&
                                ` · ${s.lines.filter((l) => selectedLineIds.has(l.id)).length} selected`}
                              {' · '}
                            </span>
                          )}
                          {s.lines[0]?.arInvoice.isEmployeeApplianceLoan && (
                            <span className="mr-2 rounded-full bg-prominent-purple-50 px-2 py-0.5 text-[11px] font-medium text-prominent-purple-700">
                              Appliance loan · paid by payroll
                            </span>
                          )}
                          {s.isAgingAccount && (
                            <span
                              data-testid="aging-account-badge"
                              className="mr-2 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600"
                            >
                              Aging account
                            </span>
                          )}
                          {s.termMonths} mo · Monthly {fmtMoney(s.monthlyInstallment)}
                        </span>
                      </button>
                      {!collapsedPlanIds.has(s.id) &&
                        (() => {
                          // Dues are settled in order — the earliest unsettled
                          // line is the only one collectible. Backed by a matching
                          // hard block server-side (ar-invoices.service.ts applies
                          // every collection oldest-due-first), so this is UI
                          // convenience, not the only guard.
                          const nextDueLineNumber = s.lines.find((l) =>
                            isEligibleForBulkPay(l)
                          )?.lineNumber
                          return (
                            <ul className="divide-y divide-zinc-100">
                              {s.lines.map((line) => {
                                // Fully paid dues can no longer be collected against
                                // at all through this screen — no more overpayment
                                // entry via a stray click here. A genuine correction
                                // (e.g. reversing a bad payment) goes through
                                // Accounting → AR Invoices instead.
                                const isFullyPaid = !!line.settledAt
                                const isNextDue = line.lineNumber === nextDueLineNumber
                                const isEligible = isEligibleForBulkPay(line)
                                const isSelected = selectedLineIds.has(line.id)
                                return (
                                  <li
                                    key={line.id}
                                    className="flex items-center justify-between gap-3 px-5 py-3"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      {isEligible && canCollect && (
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={() =>
                                            setSelectedLineIds((prev) =>
                                              selectionAfterToggle(schedules, s, line, prev)
                                            )
                                          }
                                          title={
                                            !isNextDue
                                              ? 'Selecting this also selects every earlier unpaid due — dues are settled in order.'
                                              : line.isAgingAccount
                                                ? 'An aging account is collected on its own — ticking it clears any other selection.'
                                                : undefined
                                          }
                                          className="h-4 w-4 shrink-0 rounded border-zinc-300 text-prominent-purple-600 focus:ring-prominent-purple-500"
                                        />
                                      )}
                                      <div className="min-w-0">
                                        <div className="text-[13px] text-zinc-800">
                                          Payment {line.lineNumber} of {s.lines.length} · due{' '}
                                          {fmtDate(line.dueDate)}
                                        </div>
                                        <div className="flex items-center gap-2 text-[12px] text-zinc-500">
                                          <StatusBadge status={dueStatus(line)} />
                                          <span>
                                            {fmtMoney(Number(line.paidAmount))} of{' '}
                                            {fmtMoney(Number(line.amount))} paid
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                    {isFullyPaid && (
                                      <span
                                        title="This due is already fully paid — any additional amount would be an overpayment, and this screen no longer allows recording one. If a correction is needed (e.g. reversing a mistaken payment), use Accounting → AR Invoices."
                                        className="inline-flex shrink-0 cursor-default items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-emerald-700"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Paid
                                      </span>
                                    )}
                                  </li>
                                )
                              })}
                            </ul>
                          )
                        })()}
                      {/* The sheet carries a loaded account's late penalty beside the
                          balance, never inside the dues above — so it is shown for
                          reference and never added. */}
                      {!collapsedPlanIds.has(s.id) &&
                        s.agingAccount &&
                        s.agingAccount.penalty > 0 && (
                          <p
                            data-testid="aging-account-penalty"
                            className="border-t border-zinc-100 px-5 py-2 text-[11px] text-zinc-400"
                          >
                            Sheet penalty {fmtMoney(s.agingAccount.penalty)} — for reference, not
                            added to the dues.
                          </p>
                        )}
                    </div>
                  ))}
                </div>
              </div>

              {canCollect ? (
                <div className="lg:sticky lg:top-6">
                  <PaymentPanel
                    // Remounts fresh whenever the checked dues change — a
                    // stale error/overpayment result or a form field typed for
                    // the previous selection should never carry over, same as
                    // the old "Pay Selected" opened a brand-new modal each
                    // time (see the component's own doc comment).
                    key={Array.from(selectedLineIds).sort().join(',')}
                    lines={selectedPayableLines}
                    payrollOnly={
                      openSchedules.length > 0 &&
                      openSchedules.every((sc) => sc.lines[0]?.arInvoice.isEmployeeApplianceLoan)
                    }
                    customerName={customer?.name}
                    customerId={customer?.id}
                    defaultBranchId={branchId || undefined}
                    onClearSelection={() => setSelectedLineIds(new Set())}
                    onCollected={async () => {
                      await Promise.all([schedulesQuery.refetch(), customersQuery.refetch()])
                      setSelectedLineIds(new Set())
                    }}
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-200 bg-white p-5 text-[13px] text-zinc-600 lg:sticky lg:top-6">
                  <p className="font-semibold text-zinc-800">View only</p>
                  <p className="mt-1">
                    You can see what this customer owes and which dues are open. Recording a payment
                    needs the Collect Payments permission.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Live payment panel, inline beside the due list — not a modal (client
 * feedback). Reflects whichever dues are currently checked on the left, one
 * due or several at once, same shell/field set either way, both defaulting to
 * paying every checked due off in full. Amount/Total is always freely typed;
 * Rebate is a checkbox plus an amount the cashier can change per due — it
 * opens at the account's PPD (7.5% of the monthly), ticked while the due is on
 * time, because an existing account on a ZI price does not fit that figure.
 * Penalty is checkbox-driven per due, defaults checked once a due qualifies
 * (15+ days late), and has no amount override at all — it's auto-calculated
 * only, never typed by a cashier. Whether a due even counts as late — and the
 * penalty — are derived LIVE from the Payment date field
 * (liveLines/dueSuggestions), never the date this panel happened to open
 * with, since a cashier can freely back/post-date that field and the
 * backend recomputes the exact same caps against whatever date actually
 * submits. For a batch,
 * allocateBulkPayment() splits whatever's typed into Amount across the
 * checked dues in due order — settling one in full before any leftover flows
 * to the next, same order the defaults already imply — so a custom partial
 * amount on an earlier due still just means checking only that one. The CR
 * number is required in both modes — every collection cuts a collection
 * receipt, and a payment recorded without one can't be reconciled against
 * the booklet.
 *
 * The parent remounts this component (via a `key` tied to the selected line
 * IDs) whenever the selection changes, so its own local state — the typed
 * form fields, any error, an overpayment result — always starts fresh for
 * the new selection rather than needing to be manually reconciled against it.
 */
function PaymentPanel({
  lines,
  payrollOnly,
  customerName,
  customerId,
  defaultBranchId,
  onClearSelection,
  onCollected,
}: {
  /** Every plan on screen is an Employee Appliance Loan — nothing here can
   * be collected, so the empty state says why instead of asking for a check. */
  payrollOnly?: boolean
  lines: {
    line: InstallmentScheduleLineWithInvoice
    /** The linked InstallmentAccount's PPD, or null with no linked account —
     * raw ingredient only. Rebate/penalty are NOT precomputed here; they're
     * derived live inside this panel via dueSuggestions(), against whatever
     * Payment date is currently in the form (see that field below), so a
     * cashier who back/post-dates a collection always sees exactly what the
     * backend will actually allow for that date — never a stale snapshot of
     * the date this panel happened to open with. */
    ppd: number | null
  }[]
  customerName?: string
  /** Whose VIP coupon may be applied. */
  customerId?: string
  /** Falls back to the Collections list's own branch filter, if the cashier
   * had one set — used only until the session's own branch resolves below. */
  defaultBranchId?: string
  onClearSelection: () => void
  /** Async: resolves only once the parent's post-payment refetch has
   * actually landed, so the caller can keep the submit button's
   * spinner/disabled state up until the parent clears the selection (which
   * remounts this panel fresh) — see the component doc comment above. */
  onCollected: () => Promise<void>
}) {
  // The payments the collection was taken with — one, or several methods
  // (part cash, part GCash, part card). Each Amount received starts blank:
  // the cashier types what was actually handed over, never assumed. Rebate is
  // a ticked amount the cashier may change (rebateChecked/rebateTyped below);
  // Penalty is never typed (penaltyChecked) — it is checkbox-driven per due.
  const [payments, setPayments] = useState<CollectionPaymentRow[]>(() => [
    newCollectionPaymentRow(),
  ])
  // Docket NIG #123 — the VIP coupon applied to this selection. The panel
  // remounts when the ticked dues change, so it never carries to another due.
  const [vipCoupon, setVipCoupon] = useState<VipCouponCheck | null>(null)
  // Set when Collect payment is pressed with something missing, so the list
  // (and the red fields) only appear then, and shrink live as each gap fills.
  const [showIssues, setShowIssues] = useState(false)
  // Collect Payment opens the counter's session in place when cash needs one.
  const [openingSession, setOpeningSession] = useState(false)
  const [openSessionError, setOpenSessionError] = useState('')
  const openSessionMutation = useOpenSession()
  const [form, setForm] = useState({
    withholdingAmount: '0',
    // Opens on today; the penalty/rebate previewed below follow whatever
    // this field holds, same as the backend assesses them.
    paymentDate: manilaToday(),
    // The collection's ONE CR number — every payment's receipt carries it.
    reference: '',
    notes: '',
    branchId: '',
    // Whose booklet the CR came off. A Field stub names the collector, and the
    // Daily Collection Report prints its CR under FIELD instead of OFFICE.
    stubOwner: 'office' as StubOwner,
    collectorId: '',
  })

  // Live per-due preview, recomputed on every render against form.paymentDate
  // — NOT the date this panel opened with. A cashier can freely retype the
  // Payment date field below (backdating/postdating a collection); when they
  // do, whether a due still counts as late, its rebate eligibility, and its
  // penalty all have to move with that field, since the backend recomputes
  // this exact same math against whatever paymentDate actually submits.
  const liveLines = lines.map(({ line, ppd }) => ({
    line,
    ppd,
    ...dueSuggestions(line, ppd, form.paymentDate),
  }))

  // Distinguishes the single-due UI (an "Outstanding" reference row) from
  // the batch UI (an itemized dues list) — both share the same editable
  // Amount/Total + Rebate fields below.
  const single = liveLines.length === 1 ? liveLines[0] : null
  const outstanding = single ? dueOutstanding(single.line) : 0
  // Defense-in-depth: the list view already hides the checkbox entirely for
  // a fully-paid due (see isEligibleForBulkPay), so this should be
  // unreachable in the normal flow — but if it is reached (stale list, race
  // with another cashier), hard-block submit here too instead of only
  // allowing it through as an overpayment.
  const isFullyPaid = !!single?.line.settledAt

  // Sums across every selected due — used for the Total/Rebate fields' initial
  // values (paying each due off in full is the sensible starting point; the
  // cashier can edit either field from there).
  const outstandingSum = liveLines.reduce((sum, { line }) => sum + dueOutstanding(line), 0)
  // What the penalty would come to if every selected due were paid in full —
  // the at-a-glance figure. What a given payment is actually charged follows
  // the amount typed (see bulkAllocated), since the penalty is 5% of the part
  // of each late due being paid.
  const penaltyCapSum = liveLines.reduce(
    (sum, { line, penaltyEligible }) =>
      sum + (penaltyEligible ? penaltyOn(dueOutstanding(line)) : 0),
    0
  )
  const outstandingTotal = single ? outstanding : outstandingSum

  // Rebate defaults checked whenever a due is on-time and has a suggested
  // rebate — it's already been earned, so applying it is the default, not
  // something the cashier has to opt into. A late due can still have its
  // rebate granted (see dueSuggestions — no longer auto-forfeited), but
  // defaults unchecked since it's a cashier exception, not the earned norm.
  // Penalty defaults checked whenever a due qualifies (15+ days late) —
  // developer-confirmed.
  // Both keyed by line.id so a batch's dues can be applied/waived
  // independently of each other. Seeded once at mount, against the Payment
  // date field's own starting value — this panel remounts fresh whenever
  // the selection changes (see the component doc comment above), so this
  // never goes stale against a different set of dues. If the cashier later
  // edits the Payment date, a due's checkbox stays wherever they left it;
  // bulkAllocated (for the penalty) always clamps to the LIVE caps regardless,
  // so a checked-but-no-longer-qualifying due safely contributes ₱0 rather than
  // ever submitting more than the backend will actually allow.
  const [rebateChecked, setRebateChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      lines.map(({ line, ppd }) => {
        const s = dueSuggestions(line, ppd, manilaToday())
        return [line.id, !s.isLate && (s.suggestedRebate ?? 0) > 0]
      })
    )
  )
  // The rebate amount per due, as the cashier sees it in the field: it opens at
  // the account's PPD (blank where the account earns none) and can be typed
  // over — an existing account on a ZI price does not fit the automatic 7.5%.
  const [rebateTyped, setRebateTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      lines.map(({ line, ppd }) => [line.id, ppd != null && ppd > 0 ? ppd.toFixed(2) : ''])
    )
  )
  // Penalty has no amount override at all — auto-calculated only, per the
  // developer's explicit instruction ("should not be inputted by a
  // personel"). Checked = the 5% applies to whatever part of the due this
  // payment settles; unchecked = none.
  const [penaltyChecked, setPenaltyChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      lines.map(({ line, ppd }) => [
        line.id,
        dueSuggestions(line, ppd, manilaToday()).penaltyEligible,
      ])
    )
  )

  // What a ticked due's rebate comes to: the amount typed, never more than the
  // due still owes (the server refuses a rebate above the dues it clears).
  function rebateAmountFor(lineId: string, dueRemaining: number): number {
    if (!rebateChecked[lineId]) return 0
    const typed = Number(rebateTyped[lineId])
    if (!Number.isFinite(typed) || typed <= 0) return 0
    return Math.min(Math.round(typed * 100) / 100, dueRemaining)
  }
  // Typing an amount ticks the due's rebate (a zero or a blank unticks it), so a
  // cashier never types a figure that is then ignored.
  function typeRebate(lineId: string, raw: string) {
    const cleaned = raw.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')
    setRebateTyped((prev) => ({ ...prev, [lineId]: cleaned }))
    setRebateChecked((prev) => ({ ...prev, [lineId]: Number(cleaned) > 0 }))
  }
  // Resolved together (id + name) before ever touching form.branchId, so the
  // combobox's one-shot initialLabel is never stale — see BranchSearchCombobox's
  // key usage below for why this is a separate piece of state from form.branchId.
  const [branchDefault, setBranchDefault] = useState<{ id: string; name: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [overpaymentResult, setOverpaymentResult] = useState<{
    overpaidCount: number
    overpaidAmount: number
    wasClosedAccount: boolean
  } | null>(null)

  // A logged-in Cashier/Branch Manager is almost always collecting at their
  // own assigned branch — takes priority over the Collections list's own
  // branch filter (defaultBranchId), which only applies when the session
  // itself isn't tied to one branch (e.g. Business Owner).
  //
  // Scenario 60 — a caravan defaults to the branch hosting it, the one the
  // combobox offers and the one the receipt is filed against, so the field
  // never shows a caravan the backend would then fold away.
  useEffect(() => {
    let cancelled = false
    Promise.all([getSessionIfAvailable(), getBranches()]).then(([session, branchesRes]) => {
      if (cancelled) return
      const branches = branchesRes.data ?? []
      const targetId = session?.branchId || defaultBranchId
      const target = branches.find((b) => b.id === targetId)
      const match = target?.isTemporary
        ? branches.find((b) => b.id === target.hostBranchId)
        : target
      if (!match) return
      setBranchDefault({ id: match.id, name: match.name })
      setForm((f) => (f.branchId ? f : { ...f, branchId: match.id }))
    })
    return () => {
      cancelled = true
    }
  }, [defaultBranchId])

  const paymentMethods = useCollectionsPaymentMethods(form.branchId)
  // Each payment falls through to Cash (the default this form always had)
  // until the cashier picks something else, or the branch's methods don't
  // include what they'd picked — derived at render rather than synced into
  // state via an effect.
  const tiles = availableTiles(paymentMethods)
  const resolvedPayments = payments.map((row) =>
    resolveCollectionPayment(row, tiles, paymentMethods)
  )
  const several = payments.length > 1
  // What was typed across every payment — what the collection received.
  const typedAmount = Math.round(resolvedPayments.reduce((sum, r) => sum + r.amount, 0) * 100) / 100
  const anyAmountTyped = payments.some((p) => p.amount.trim() !== '')

  function updatePayment(index: number, patch: Partial<CollectionPaymentRow>) {
    setPayments((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  }

  // Rebate resolved per due from the checkbox and typed amount above — this is
  // the single source of truth for both the single-due and batch cases (a
  // single due is just a one-element `lines`). Already capped by construction
  // (rebateAmountFor clamps to what the due still owes), and
  // allocateWithEarnedRebates drops it on a due the payment does not clear, so
  // it can never promise more than the backend will allow. The penalty
  // is NOT resolved here: it is 5% of the part of each late due the payment
  // settles, so it can only be worked out once the typed amount has been
  // allocated across the dues (bulkAllocated below).
  // Docket NIG #123 — "off one due": the first ticked, and only while that due
  // still takes money beside the coupon (the server holds the same line).
  const firstDue = liveLines[0]?.line
  const couponProblem =
    vipCoupon &&
    firstDue &&
    dueOutstanding(firstDue) - rebateAmountFor(firstDue.id, dueOutstanding(firstDue)) <=
      vipCoupon.discountAmount
      ? `The due must still be more than the ${fmtMoney(vipCoupon.discountAmount)} VIP coupon.`
      : null
  const couponTotal = vipCoupon && !couponProblem ? vipCoupon.discountAmount : 0
  const resolvedLines = liveLines.map(({ line, penaltyEligible }, index) => ({
    line,
    rebateAmount: rebateAmountFor(line.id, dueOutstanding(line)),
    penaltyApplies: penaltyEligible && (penaltyChecked[line.id] ?? false),
    couponAmount: index === 0 ? couponTotal : 0,
  }))
  const rebateTotal = resolvedLines.reduce((sum, r) => sum + r.rebateAmount, 0)
  // The penalty on paying every selected due in full — drives the "Total with
  // penalty" at-a-glance figure only.
  const fullPenaltyTotal = resolvedLines.reduce(
    (sum, r) => sum + (r.penaltyApplies ? penaltyOn(dueOutstanding(r.line)) : 0),
    0
  )

  // Capped at real today (Oct 29 UAT DC-02), so "not today" can only mean a
  // prior day.
  const maxPaymentDate = manilaToday()
  // Live per-due split of whatever's currently typed into Total, plus each
  // due's own resolved rebate/penalty — drives both the dues-list preview
  // below and the actual bulk submit payload, so what the cashier sees is
  // exactly what gets recorded.
  //
  // Until an amount is typed the preview assumes paying every selected due off
  // in full (the sensible starting point), so the penalty column reads what a
  // full payment would be charged; the moment one is typed it follows that
  // amount. The submit payload only ever sees a typed amount (the field is
  // required), so what is shown is what is recorded.
  const typedWithholding = single ? Number(form.withholdingAmount) || 0 : 0
  // The typed amount is CASH — what was handed over, late penalty included,
  // which is the "Total with penalty" figure above — so a full payment is the
  // dues' balance plus their penalty.
  const previewAmount = !anyAmountTyped
    ? Math.max(
        Math.round(
          (outstandingSum - rebateTotal - couponTotal - typedWithholding + fullPenaltyTotal) * 100
        ) / 100,
        0
      )
    : typedAmount
  const bulkAllocated = allocateBulkPayment(resolvedLines, previewAmount, typedWithholding)
  // What the cash comes to once the penalty is taken out of it: the part that
  // settles the dues and the part that is penalty income. Only the first ever
  // touches AR, so only it plays any part in "does this settle the due" math.
  const typedPrincipal = anyAmountTyped ? bulkAllocated.reduce((sum, p) => sum + p.amount, 0) : 0
  const typedPenalty = anyAmountTyped
    ? Math.round(bulkAllocated.reduce((sum, p) => sum + p.penaltyAmount, 0) * 100) / 100
    : 0
  // The rebate this payment actually earns: a ticked rebate on a due the
  // typed amount does not clear in full is dropped (see
  // allocateWithEarnedRebates) — the server would refuse it.
  const earnedRebateTotal = bulkAllocated.reduce((sum, p) => sum + p.rebateAmount, 0)
  const rebateDropped = anyAmountTyped && bulkAllocated.some((p) => p.rebateDropped)
  const totalApplied =
    typedPrincipal + (Number(form.withholdingAmount) || 0) + earnedRebateTotal + couponTotal
  const wouldOverpay = totalApplied > outstandingTotal + 0.01

  /**
   * Scenario 53 Part 5b — the open session whose drawer this cash lands in,
   * if any.
   *
   * Cash taken here physically lands in that cashier's drawer, so the session
   * has to be named on the collection or close() cannot count it: the drawer
   * count included the cash while expectedClosingCash did not, and an honest
   * count closed as an unexplainable overage. Null is a legitimate answer (a
   * field collection, or the counter open with no session), and the backend
   * treats it as "not counter cash".
   *
   * Resolved as the SIGNED-IN USER'S own open session first, not simply the
   * branch's first one: a branch running two terminals has two open sessions,
   * and naming the wrong one is worse than naming none — it shorts the real
   * drawer and overs the other cashier's, so two people chase one variance.
   * With no session of their own (an accounting clerk taking a counter
   * payment) a single open session at the branch is still unambiguous, while
   * several is a genuine "which drawer?" that only the cashier can answer, so
   * this leaves it unattributed rather than guessing.
   */
  const { data: me } = useMe()
  const { data: openSessions } = useSessions(
    form.branchId ? { branchId: form.branchId, status: 'open' } : { status: 'open' }
  )
  // Only a drawer AT the picked branch can take this cash. The backend files
  // the receipt under the session's terminal over the picked branch, so a
  // session from elsewhere silently moved the collection onto another
  // branch's Collection Report. Two ways one got here: the query keeps the
  // previous branch's list on screen while the new one loads, and the
  // sessions API pins a branch-assigned caller to their own branch whatever
  // branchId is asked for. A caravan's terminal is stored on its host, the
  // same branch the picker offers.
  const openSessionList = drawerSessions(openSessions?.success ? openSessions.data : []).filter(
    (s) => !form.branchId || s.terminal?.branchId === form.branchId
  )
  const ownOpenSession = me ? openSessionList.find((s) => s.cashierId === me.id) : undefined
  const openSessionId =
    ownOpenSession?.id ?? (openSessionList.length === 1 ? openSessionList[0].id : undefined)

  // Option 1 (2026-11-05): cash taken into an open session is in TODAY's
  // drawer, so its receipt is dated today — a backdated receipt put the money
  // on the earlier day's Collection Report while Close Session counted it
  // today (one day short, the other over). The date picked in the form then
  // only judges rebate/penalty lateness, sent as `assessedAsOf`. With no
  // session to count it (a collection entered after the fact), the picked
  // date is the receipt's own, as before.
  const onSession = Boolean(openSessionId)
  const pickedDate = form.paymentDate.slice(0, 10)
  const receiptDate = onSession ? manilaToday() : pickedDate
  const assessedAsOf = onSession && pickedDate < receiptDate ? pickedDate : undefined
  const isBackdated = receiptDate < manilaToday()
  // A branch with a counter takes today's cash into a drawer, so it needs a
  // session open there first — otherwise the cash is in the drawer but on no
  // session, and Close session comes up short by it. A Field stub (a
  // collector's), a backdated entry made after the fact, a non-cash payment
  // and a branch with no terminal (Head Office) are not drawer cash.
  const { data: branchTerminals } = useTerminals(
    form.branchId ? { branchId: form.branchId } : undefined
  )
  // Matched the way the Open Session dialog lists terminals (a caravan's is
  // its own place), so this never asks for a session that dialog can't open.
  const branchHasCounter = (branchTerminals?.success ? (branchTerminals.data ?? []) : []).some(
    (t) => terminalPlaceId(t) === form.branchId && t.status === 'active'
  )
  // Any session open at the branch, not just the one this receipt would go
  // on: with several open and none the user's own, openSessionId stays unset
  // on purpose (which drawer is the cashier's call) — that is not "no session".
  const cashWithoutSession =
    branchHasCounter &&
    openSessionList.length === 0 &&
    form.stubOwner !== 'field' &&
    !isBackdated &&
    resolvedPayments.some((r) => r.method === 'CASH')
  // Informational only, not blocking — the backend only rejects a repeat
  // same-date payment once the invoice is already fully paid (isFullyPaid,
  // handled separately above). A due that's still open can be topped up
  // again on a date that already has a payment, so this just tells the
  // cashier that's what's about to happen.
  const alreadyPaidOnChosenDate = single ? hasPaymentOnDate(single.line, receiptDate) : false

  // What the collection is still missing. Collect payment is never switched
  // off for these — pressing it lists them (and marks the fields) and sends
  // nothing, so the cashier is told what, not left with a dead button.
  const issues = collectionIssues({
    rows: resolvedPayments.map((r, i) => ({
      amount: r.amount,
      method: r.method,
      bankReferenceNumber: payments[i].bankReferenceNumber,
      methodChosen: r.chosen,
      option:
        r.options.length > 0 && TILE_OPTION_LABEL[r.tile]
          ? { label: TILE_OPTION_LABEL[r.tile]!, chosen: !!r.optionId }
          : null,
    })),
    crNumber: form.reference,
    fieldStubWithoutCollector: form.stubOwner === 'field' && !form.collectorId,
    branchId: form.branchId,
    cashWithoutSession,
  })
  const shownIssues = showIssues ? issues : []
  const crNumberInvalid = shownIssues.some((i) => i.field === 'crNumber')
  const branchInvalid = shownIssues.some((i) => i.field === 'branch')
  const invalidFieldsOf = (row: number): ReadonlySet<CollectionIssueField> =>
    new Set(shownIssues.filter((i) => i.row === row).map((i) => i.field))

  // The first payment describes the collection as a single method always did;
  // several are sent as `tenders` on top of it.
  const firstPayment = resolvedPayments[0]
  // The tenders go to the server in principal terms (what settles the dues),
  // like `amount` — each tender's cash less its share of the penalty.
  const tenderPrincipals = several
    ? tendersToPrincipal(
        resolvedPayments.map((r) => r.amount),
        bulkAllocated
      )
    : []
  const tendersPayload = several
    ? resolvedPayments.map((r, i) => ({
        method: r.method,
        amount: tenderPrincipals[i],
        paymentMethodConfigId: r.option?.configId,
        paymentMethodOptionId: r.optionId,
        bankReferenceNumber: payments[i].bankReferenceNumber || undefined,
      }))
    : undefined

  // The next payment opens on a method none uses yet, with what is still
  // unpaid of the dues already in it (nothing once they are covered).
  const dueTarget = Math.max(
    Math.round(
      (outstandingTotal - rebateTotal - couponTotal - typedWithholding + fullPenaltyTotal) * 100
    ) / 100,
    0
  )
  function addAnotherPayment() {
    // Until the branch's methods have loaded only Check is on offer; leave the
    // method unchosen then, so it resolves to the usual default once they do,
    // rather than locking this payment in to Check.
    const tile =
      tiles.length > 1
        ? nextTender(
            tiles,
            resolvedPayments.map((r) => r.tile)
          )
        : ''
    const left = Math.max(Math.round((dueTarget - typedAmount) * 100) / 100, 0)
    const row = newCollectionPaymentRow(tile, left > 0 && typedAmount > 0 ? String(left) : '')
    setPayments((prev) => [...prev, row])
    // The new block opens under the last one — take the cashier to it.
    window.setTimeout(() => {
      document
        .querySelector(`[data-testid="collection-payment-${payments.length}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 60)
  }

  async function handleOpenSession(input: OpenSessionInput): Promise<void> {
    setOpenSessionError('')
    const res = await openSessionMutation.mutateAsync(input)
    if (!res.success) {
      setOpenSessionError(res.error ?? 'Failed to open session')
      return
    }
    // Checkout keeps this session for them too, as the Sessions page does.
    if (res.data?.id && res.data.cashierId) keepCheckoutSession(res.data.cashierId, res.data.id)
    setOpeningSession(false)
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (issues.length > 0) {
      setShowIssues(true)
      return
    }
    if (couponProblem) {
      setError(couponProblem)
      return
    }
    setSubmitting(true)
    setError(null)

    // A loaded account's months share its one invoice and have no schedule line
    // to settle, which is all the bulk endpoint does — so ticked months go in as
    // ONE payment carrying what the bulk would have: the cash, the rebates and
    // the penalties the months earned. The server walks the same months to
    // judge them (ARInvoicesService loadedAccountOf).
    // Only a Field stub carries a collector; an Office stub sends none.
    const stubCollectorId = form.stubOwner === 'field' ? form.collectorId || undefined : undefined
    const asOnePayment = liveLines.length > 0 && liveLines.every((l) => l.line.isAgingAccount)
    const sumOf = (pick: (a: (typeof bulkAllocated)[number]) => number) =>
      Math.round(bulkAllocated.reduce((n, a) => n + pick(a), 0) * 100) / 100
    if (single || asOnePayment) {
      const res = await ARInvoices.recordPayment(liveLines[0].line.arInvoice.id, {
        amount: bulkAllocated.length > 0 ? sumOf((a) => a.amount) : typedAmount,
        paymentDate: receiptDate,
        assessedAsOf,
        withholdingAmount: typedWithholding,
        rebateAmount: sumOf((a) => a.rebateAmount),
        penaltyAmount: sumOf((a) => a.penaltyAmount),
        vipCouponSerial: vipCoupon?.serial,
        method: firstPayment.method,
        paymentMethodConfigId: firstPayment.option?.configId,
        paymentMethodOptionId: firstPayment.optionId,
        reference: form.reference || undefined,
        bankReferenceNumber: payments[0].bankReferenceNumber || undefined,
        tenders: tendersPayload,
        notes: form.notes || undefined,
        branchId: form.branchId || undefined,
        collectorId: stubCollectorId,
        posSessionId: openSessionId,
      })
      if (!res.success) {
        setSubmitting(false)
        setError(paymentErrorMessage(res))
        return
      }
      if (res.data?.overpayment) {
        setSubmitting(false)
        setOverpaymentResult({
          overpaidCount: 1,
          overpaidAmount: res.data.overpayment.overpaidAmount,
          wasClosedAccount: res.data.overpayment.wasClosedAccount,
        })
        return
      }
    } else {
      const res = await ARInvoices.recordBulkPayment({
        vipCouponSerial: vipCoupon?.serial,
        lines: bulkAllocated.map((p) => ({
          invoiceId: p.line.arInvoice.id,
          amount: p.amount,
          rebateAmount: p.rebateAmount,
          penaltyAmount: p.penaltyAmount,
        })),
        paymentDate: receiptDate,
        assessedAsOf,
        method: firstPayment.method,
        paymentMethodConfigId: firstPayment.option?.configId,
        paymentMethodOptionId: firstPayment.optionId,
        reference: form.reference || undefined,
        bankReferenceNumber: payments[0].bankReferenceNumber || undefined,
        tenders: tendersPayload,
        notes: form.notes || undefined,
        branchId: form.branchId || undefined,
        collectorId: stubCollectorId,
        posSessionId: openSessionId,
      })
      if (!res.success) {
        setSubmitting(false)
        setError(paymentErrorMessage(res))
        return
      }
      const overpaidPayments = (res.data?.payments ?? []).filter((p) => p.overpayment)
      if (overpaidPayments.length > 0) {
        setSubmitting(false)
        setOverpaymentResult({
          overpaidCount: overpaidPayments.length,
          overpaidAmount: overpaidPayments.reduce(
            (sum, p) => sum + (p.overpayment?.overpaidAmount ?? 0),
            0
          ),
          wasClosedAccount: overpaidPayments.some((p) => p.overpayment?.wasClosedAccount),
        })
        return
      }
    }
    // Stays "submitting" (spinner, buttons disabled) until the parent's
    // refetch actually lands — the parent clearing the selection remounts
    // this panel fresh right after, so there's nothing to reset
    // setSubmitting(false) for on the success path.
    await onCollected()
  }

  if (lines.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center shadow-sm">
        <Banknote className="mb-3 h-10 w-10 text-zinc-300" />
        <p className="text-sm font-medium text-zinc-500">
          {payrollOnly ? 'Paid through payroll' : 'No dues selected'}
        </p>
        <p className="mt-1 max-w-55 text-xs text-zinc-400">
          {payrollOnly
            ? 'An employee appliance loan is deducted from payroll, so there is nothing to collect here.'
            : 'Check one or more dues on the left to start collecting a payment.'}
        </p>
      </div>
    )
  }

  if (overpaymentResult) {
    const { overpaidCount, overpaidAmount, wasClosedAccount } = overpaymentResult
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          </div>
          <h3 className="text-lg font-semibold text-zinc-900">
            {single
              ? wasClosedAccount
                ? 'Overpayment on a closed account'
                : 'Payment recorded as an overpayment'
              : `${overpaidCount} payment${overpaidCount !== 1 ? 's' : ''} recorded as an overpayment`}
          </h3>
          <p className="text-sm text-zinc-600">
            {single ? (
              <>
                This payment was <span className="font-semibold">not rejected</span> — it exceeds
                what was owed by <span className="font-semibold">{fmtMoney(overpaidAmount)}</span>.
                {wasClosedAccount &&
                  ' This installment due was already fully paid before this payment.'}{' '}
                A manager can cancel this specific payment from Accounting → AR Invoices if needed.
              </>
            ) : (
              <>
                This batch was <span className="font-semibold">not rejected</span> — {overpaidCount}{' '}
                of the {lines.length} payments exceeded what was owed. A manager can cancel any
                specific payment from Accounting → AR Invoices if needed.
              </>
            )}
          </p>
          <button
            onClick={onCollected}
            className="mt-2 rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800"
          >
            Got it
          </button>
        </div>
      </div>
    )
  }

  return (
    // Beside the list the whole card is capped to the visible area (page
    // scroller height less the sticky offset and a matching bottom gap), so the
    // form scrolls inside it while the header and the Pay button stay put.
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm lg:flex lg:max-h-[calc(100vh-9rem)] lg:flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-prominent-purple-50">
            <Banknote className="h-5 w-5 text-prominent-purple-700" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              {single ? 'Collect Payment' : 'Pay Selected Dues'}
            </h2>
            <p className="text-sm text-zinc-500">
              {customerName ?? 'Customer'} ·{' '}
              {single
                ? `due ${fmtDate(single.line.dueDate)}`
                : `${lines.length} due${lines.length !== 1 ? 's' : ''}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClearSelection}
          className="text-[13px] font-medium text-zinc-500 hover:text-zinc-700 hover:underline"
        >
          Clear selection
        </button>
      </div>

      <form onSubmit={onSubmit} noValidate className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div className="max-h-[calc(100vh-12rem)] space-y-4 overflow-y-auto px-6 py-5 lg:max-h-none lg:min-h-0 lg:flex-1">
          {single && isFullyPaid && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[12px] text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              This due is already fully paid — any additional amount would be an overpayment, and
              this screen no longer allows recording one. If a correction is needed (e.g. reversing
              a mistaken payment), use Accounting → AR Invoices.
            </div>
          )}
          {single && !isFullyPaid && alreadyPaidOnChosenDate && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-[12px] text-blue-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />A payment was already collected
              on this plan on {isToday(receiptDate) ? 'today' : fmtDate(receiptDate)}. This will be
              recorded as an additional payment toward the remaining balance.
            </div>
          )}
          {assessedAsOf && (
            <div
              data-testid="collection-assessed-as-of"
              className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12px] text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                The receipt is dated <strong>today</strong>: the cash goes into today&apos;s drawer
                and today&apos;s Collection Report. Rebate and penalty are judged as of{' '}
                <strong>{fmtDate(assessedAsOf)}</strong>, and the receipt notes say so.
              </span>
            </div>
          )}
          {single && !isFullyPaid && !alreadyPaidOnChosenDate && isBackdated && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-[12px] text-blue-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              This payment will be recorded for {fmtDate(receiptDate)}, not today — make sure
              that&apos;s intentional (e.g. entering a collection from a prior day).
            </div>
          )}

          {/* Reference only — the cashier may not end up giving the
              rebate at all, so this shows both outcomes per due up
              front rather than assuming it's applied. What actually
              gets collected/submitted is whatever's typed into
              Total/Rebate below (see bulkAllocated). Same table for a
              single selected due as for multiple — it just renders one row. */}
          {/* With the coupon column it no longer fits a narrow panel: it scrolls
              sideways rather than breaking figures across lines. */}
          <div className="overflow-x-auto rounded-lg border border-zinc-200">
            <table className={`w-full text-[13px] ${couponTotal > 0 ? 'whitespace-nowrap' : ''}`}>
              <thead>
                <tr className="bg-zinc-50 text-left text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                  <th className="px-3 py-2 font-medium">Due</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Due</th>
                  <th className="px-3 py-2 text-right font-medium">Rebate</th>
                  <th className="px-3 py-2 text-right font-medium">Penalty</th>
                  {couponTotal > 0 && (
                    <th className="px-3 py-2 text-right font-medium text-purple-700">VIP Coupon</th>
                  )}
                  <th className="px-3 py-2 text-right font-medium">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {liveLines.map(({ line, ppd, isLate, penaltyEligible }, rowIndex) => {
                  const remaining = dueOutstanding(line)
                  // A rebate can only go on an account with an installment plan
                  // behind it (the server refuses one otherwise).
                  const canRebate = ppd != null
                  // isLate/penaltyEligible are both live
                  // against form.paymentDate (see liveLines above), so
                  // this badge and the Rebate/Penalty columns beside it
                  // can never disagree with each other or with what the
                  // backend will actually allow for that date.
                  //
                  // Live per-due checkbox state — not just the cap — so
                  // Net reflects exactly what's about to be applied, same
                  // as resolvedLines/bulkAllocated below.
                  // What this due earns at the typed amount, not just what is
                  // ticked: a due left short earns no rebate.
                  const rowRebate =
                    bulkAllocated[rowIndex]?.rebateAmount ?? rebateAmountFor(line.id, remaining)
                  // 5% of the part of this due the typed amount settles.
                  const rowPenalty = bulkAllocated[rowIndex]?.penaltyAmount ?? 0
                  const rowCoupon = rowIndex === 0 ? couponTotal : 0
                  const net = Math.max(
                    Math.round((remaining - rowRebate - rowCoupon) * 100) / 100,
                    0
                  )
                  return (
                    <tr key={line.id}>
                      <td className="px-3 py-2 text-zinc-700">
                        {`Payment ${line.lineNumber} · due ${fmtDate(line.dueDate)}`}
                      </td>
                      <td className="px-3 py-2">
                        {isLate ? (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
                            Late
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                            On-time
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-zinc-500">{fmtMoney(remaining)}</td>
                      <td className="px-3 py-2 text-right">
                        {canRebate ? (
                          <div
                            className={`flex items-center justify-end gap-1.5 ${
                              rebateChecked[line.id] ? 'text-emerald-700' : 'text-zinc-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Apply the rebate to payment ${line.lineNumber}`}
                              checked={rebateChecked[line.id] ?? false}
                              onChange={(e) =>
                                setRebateChecked((prev) => ({
                                  ...prev,
                                  [line.id]: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span aria-hidden="true">−₱</span>
                            {/* The cashier can change the rebate: it opens at the
                                account's PPD, which does not fit an existing
                                account on a ZI price. */}
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Rebate for payment ${line.lineNumber}`}
                              data-testid={`collection-rebate-${line.lineNumber}`}
                              value={rebateTyped[line.id] ?? ''}
                              placeholder="0.00"
                              onChange={(e) => typeRebate(line.id, e.target.value)}
                              className="w-20 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-right text-[13px] tabular-nums text-zinc-900 outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
                            />
                          </div>
                        ) : (
                          <span className="text-zinc-400">{fmtMoney(0)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {penaltyEligible ? (
                          <label className="flex items-center justify-end gap-1.5 text-red-700">
                            <input
                              type="checkbox"
                              checked={penaltyChecked[line.id] ?? false}
                              onChange={(e) =>
                                setPenaltyChecked((prev) => ({
                                  ...prev,
                                  [line.id]: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 rounded border-red-400 text-red-600 focus:ring-red-500"
                            />
                            +{fmtMoney(rowPenalty)}
                          </label>
                        ) : (
                          <span className="text-zinc-400">{fmtMoney(0)}</span>
                        )}
                      </td>
                      {couponTotal > 0 && (
                        <td
                          className="px-3 py-2 text-right font-medium text-emerald-700"
                          data-testid={`collection-coupon-${line.lineNumber}`}
                        >
                          {rowCoupon > 0 ? `−${fmtMoney(rowCoupon)}` : '–'}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right font-medium text-zinc-900">
                        {fmtMoney(net)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {rebateTotal > 0 && outstandingSum > 0 && (
            <p className="text-[12px] text-zinc-400">
              Rebate is about {((rebateTotal / outstandingSum) * 100).toFixed(1)}% of the amount
              due. You can change it for each due.
            </p>
          )}
          {rebateDropped && (
            <p
              data-testid="collection-rebate-not-earned"
              className="flex items-center gap-1.5 text-[12px] text-amber-700"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              The rebate is only earned on a due paid in full. This amount leaves a due short, so no
              rebate is applied to it.
            </p>
          )}
          {penaltyCapSum > 0 && (
            <p className="flex items-center gap-1.5 text-[12px] text-red-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Dues 15+ days late are charged 5% on the part being paid
              {penaltyCapSum > 0 ? ` — ${fmtMoney(penaltyCapSum)} if paid in full` : ''}.
            </p>
          )}
          {customerId && firstDue && (
            <VipCouponBox
              customerId={customerId}
              channel="collections"
              applied={vipCoupon}
              appliedTo={`Payment ${firstDue.lineNumber} (monthly installment)`}
              problem={couponProblem}
              onApply={(c) => {
                setVipCoupon(c)
                setError(null)
              }}
              onRemove={() => {
                setVipCoupon(null)
                setError(null)
              }}
            />
          )}
          {/* Always visible, single or multiple dues — one at-a-glance
              figure for what's about to be collected before typing Amount
              received. Net of whatever rebates are currently checked in the
              table above; becomes "Total with penalty" once any checked due
              adds one. */}
          <div
            className={`flex items-center justify-between rounded-lg px-4 py-2 ${
              fullPenaltyTotal > 0 ? 'bg-red-50' : 'bg-zinc-50'
            }`}
          >
            <span
              className={`text-[12px] ${fullPenaltyTotal > 0 ? 'text-red-700' : 'text-zinc-500'}`}
            >
              {fullPenaltyTotal > 0 ? 'Total with penalty' : 'Total'}
            </span>
            {/* Copies the plain number, so it pastes straight into Amount
                received — the same Copy the checkout Total has. */}
            <span className="flex items-center gap-3">
              <CopyAmountButton
                amount={outstandingSum - rebateTotal - couponTotal + fullPenaltyTotal}
                testId="collection-total-copy"
              />
              <span
                className={`text-[13px] font-semibold ${fullPenaltyTotal > 0 ? 'text-red-800' : 'text-zinc-900'}`}
              >
                {fmtMoney(outstandingSum - rebateTotal - couponTotal + fullPenaltyTotal)}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-700">
                {onSession ? 'Rebate / penalty as of' : 'Payment date'}{' '}
                <span className="text-red-500">*</span>
              </label>
              <input
                required
                type="date"
                // Capped at real today — cash is recognized on the day it
                // was received, and a forward-dated receipt would be
                // invisible to the daily collection report (it windows on
                // CollectionReceipt.paymentDate). No exception since the
                // Oct 29 UAT (DC-02).
                max={maxPaymentDate}
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                className={fieldClass}
              />
              {onSession && (
                <p className="mt-1 text-[11px] text-ink-muted">
                  The receipt is dated today. This date only decides on time or late.
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-700">
                Branch <span className="text-red-500">*</span>
              </label>
              <BranchSearchCombobox
                key={branchDefault?.id ?? 'no-default'}
                value={form.branchId}
                // Collectors are per branch, so a new branch clears the pick.
                onChange={(id) => setForm({ ...form, branchId: id, collectorId: '' })}
                initialLabel={branchDefault?.name}
                placeholder="Search branch…"
                error={branchInvalid ? 'Pick the branch this was collected at.' : undefined}
              />
            </div>
          </div>

          {/* Every payment is one block — its method, then the Amount received
              right under it — so a collection can be taken with one method or
              several (part cash, part GCash, part card). */}
          <div className="space-y-5" data-testid="collection-payments">
            {payments.map((row, i) => (
              <div
                key={row.key}
                className={i > 0 ? 'border-t border-dashed border-purple-200 pt-5' : ''}
              >
                <CollectionPaymentBlock
                  index={i}
                  row={row}
                  tiles={tiles}
                  resolved={resolvedPayments[i]}
                  numbered={several}
                  onRemove={
                    i > 0
                      ? () => setPayments((prev) => prev.filter((p) => p.key !== row.key))
                      : undefined
                  }
                  invalid={invalidFieldsOf(i)}
                  onChange={(patch) => updatePayment(i, patch)}
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addAnotherPayment}
            data-testid="add-another-collection-payment"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-purple-300 py-3 text-sm text-zinc-700 transition-colors hover:border-purple-500 hover:bg-purple-50 hover:text-purple-600 active:scale-[0.98]"
          >
            <Plus size={14} /> Add another payment method
          </button>

          {several && (
            <div className="space-y-1.5 text-sm" data-testid="collection-payment-summary">
              <div className="flex justify-between text-zinc-700">
                <span>Paid so far</span>
                <span className="font-mono font-medium" data-testid="collection-paid-so-far">
                  {fmtMoney(typedAmount)}
                </span>
              </div>
              <div
                className={`flex items-center justify-between rounded-lg px-3 py-2 font-bold ${
                  dueTarget - typedAmount > 0.009
                    ? 'bg-red-50 text-red-600'
                    : 'bg-green-50 text-green-700'
                }`}
              >
                <span>Remaining</span>
                <span className="font-mono" data-testid="collection-remaining">
                  {fmtMoney(Math.max(dueTarget - typedAmount, 0))}
                </span>
              </div>
            </div>
          )}

          {/* The amount received is cash, penalty included — say how it splits,
              so what settles the dues and what is penalty income is never a
              guess. */}
          {typedPenalty > 0 && (
            <p className="text-[12px] text-zinc-600" data-testid="collection-penalty-split">
              Of the {fmtMoney(typedAmount)} received, {fmtMoney(typedPenalty)} is the late penalty
              and {fmtMoney(typedPrincipal)} settles the dues.
            </p>
          )}

          {!isFullyPaid && wouldOverpay && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-[12px] text-blue-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              This exceeds the outstanding balance{single
                ? ''
                : ' across the selected dues'} by {fmtMoney(totalApplied - outstandingTotal)}.{' '}
              {lines.every((l) => l.line.isAgingAccount)
                ? 'The extra will go toward this account’s next months, oldest first — or be recorded as a flagged overpayment if the whole balance is already covered. Tick those months to collect them together instead.'
                : 'The extra will automatically apply toward the next unpaid due on this schedule — or be recorded as a flagged overpayment if there isn’t one.'}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-700">
                CR number <span className="text-red-500">*</span>
              </label>
              <input
                data-testid="collection-cr-number"
                value={form.reference}
                onChange={(e) => setForm({ ...form, reference: e.target.value })}
                placeholder="CR number"
                aria-invalid={crNumberInvalid}
                className={`${fieldClass} ${crNumberInvalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500' : ''}`}
              />
              <p className="mt-1 text-[12px] text-zinc-400">
                {several
                  ? 'One CR number for the whole collection — every payment’s receipt carries it.'
                  : 'The CR number on the collection receipt issued for this payment.'}
              </p>
            </div>
            <StubOwnerField
              stubOwner={form.stubOwner}
              collectorId={form.collectorId}
              branchId={form.branchId}
              invalid={shownIssues.some((i) => i.field === 'collector')}
              onChange={(next) => setForm({ ...form, ...next })}
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={fieldClass}
            />
          </div>

          {cashWithoutSession && (
            <div
              data-testid="collection-no-session"
              className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
            >
              <span>
                No session is open at this branch&apos;s counter. Cash goes into a drawer, so open
                one first.
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpenSessionError('')
                  setOpeningSession(true)
                }}
                className="shrink-0 rounded-lg bg-prominent-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-prominent-purple-800"
              >
                Open session
              </button>
            </div>
          )}
          {openingSession && (
            <OpenSessionModal
              branchId={form.branchId}
              note="Cash taken here goes into this counter's drawer, so its session has to be open first. Count the float that's already in the drawer."
              error={openSessionError}
              isLoading={openSessionMutation.isPending}
              onClose={() => setOpeningSession(false)}
              onSubmit={handleOpenSession}
            />
          )}
          {shownIssues.length > 0 && (
            <div
              role="alert"
              data-testid="collection-issues"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              <p className="font-semibold">You&apos;re missing:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {shownIssues.map((issue, i) => (
                  <li key={i}>{issue.message}</li>
                ))}
              </ul>
            </div>
          )}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>

        <div className="flex shrink-0 items-center justify-end border-t border-zinc-200 px-6 py-4">
          <button
            type="submit"
            // Only what can't be acted on stays off. Everything else is
            // clickable so the cashier is told what is missing.
            disabled={submitting || isFullyPaid}
            className="flex items-center gap-2 rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting
              ? 'Collecting…'
              : single
                ? 'Collect payment'
                : `Pay ${fmtMoney(typedAmount)}`}
          </button>
        </div>
      </form>
    </div>
  )
}
