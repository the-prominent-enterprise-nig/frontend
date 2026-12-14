'use client'

import { MANILA_TZ, manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  ChevronRight,
  GitMerge,
  Mail,
  MapPin,
  Phone,
  Receipt,
  X,
  type LucideIcon,
} from 'lucide-react'
import { customersApi } from '@/src/libs/api/crm'
import {
  getCustomerPurchases,
  type CustomerPurchasesPage,
} from '@/src/app/(app)/(dashboard)/pos/_actions/pos-actions'
import TablePagination from '@/src/components/common/TablePagination'
import AttachmentsPanel from '@/src/components/common/AttachmentsPanel'
import { TransactionDetail } from '@/src/app/(app)/(dashboard)/pos/_components/TransactionDetail'
import { RowActionsMenu } from '@/src/components/ui/RowActionsMenu'
import ScheduleReminderModal from '@/src/components/crm/ScheduleReminderModal'
import AgingAccountsList from '@/src/components/crm/AgingAccountsList'
import ActiveAccountsCard from '@/src/components/crm/ActiveAccountsCard'
import CustomerDepositsCard from '@/src/components/crm/CustomerDepositsCard'
import { CustomerDeposits, type CustomerDepositSummary } from '@/src/libs/data/AccountingV2Data'
import { REMINDERS_ENABLED } from '@/src/libs/features'
import { getSessionIfAvailable } from '@/src/libs/auth/actions'
import { type SessionUser } from '@/src/libs/guards/permission'
import { customerTypeLine } from '@/src/schema/crm/types'
import { useIncomeSources } from '@/src/hooks/useIncomeSources'
import type { Customer, Lead, Reminder } from '@/src/schema/crm/types'
import type { InstallmentSchedule, PosTransaction, PosInvoiceType } from '@/src/schema/pos'
import {
  DUE_STATUS_LABELS,
  dueOutstanding,
  duePaid,
  dueStatus,
  isDueOpen,
  sumDuesPaid,
} from '@/src/libs/pos/installment-dues'
import CrmLogSection from './CrmLogSection'

// One row per SALE — one Sales Invoice No. — however many items are on it
// (client request, 2026-10-11). The earlier one-row-per-item list split a
// five-item invoice into five rows, so the customer's invoices could not be
// counted or matched against the paper ones. The units stay visible: they are
// listed inside the row. Payments (CollectionReceipt rows) are deliberately not
// here; they live in Installment Plans (In house), Upcoming Payables and the
// Customer Ledger.

/** Server-side page size for the customer's transaction history. */
/** Same colours as the customer list's avatar for each type. */
const TYPE_CHIP_CLASSES: Record<Customer['customerType'], string> = {
  business: 'bg-prominent-orange-50 text-prominent-orange-800 ring-prominent-orange-200',
  employee: 'bg-prominent-purple-50 text-prominent-purple-800 ring-prominent-purple-200',
  individual: 'bg-sky-50 text-sky-800 ring-sky-200',
  self_employed: 'bg-sky-50 text-sky-800 ring-sky-200',
}

/** The customer's type under their name — a small "TYPE" caption beside the
 *  value, so it reads at a glance. */
function HeaderChip({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className: string
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] ring-1 ring-inset ${className}`}
    >
      <span className="text-[10.5px] font-medium uppercase tracking-wider opacity-70">{label}</span>
      <span className="font-semibold">{value}</span>
    </span>
  )
}

const HISTORY_PAGE_SIZE = 20

/** What a sale line shows as its unit: the item, its quantity when more than
 * one, and the serial(s) — a split-type unit (aircon indoor + outdoor) carries
 * two on one line. Number() because quantity is a Prisma Decimal and arrives
 * as a string despite the `number` type. */
function unitOf(line: NonNullable<PosTransaction['lines']>[number]): {
  name: string
  quantity: number
  serials: string[]
} {
  return {
    name: line.itemName ?? 'Unknown item',
    quantity: Number(line.quantity),
    serials: [line.serialNumber, line.secondarySerialNumber].filter((sn): sn is string =>
      Boolean(sn)
    ),
  }
}

// How the sale was paid for — 'mixed' when its lines differ. 'charge' is a
// retired checkout option kept for historical rows (see PosInvoiceType in
// schema.prisma), so it still needs a label.
const INVOICE_TYPE_LABEL: Record<PosInvoiceType, string> = {
  cash: 'Cash',
  charge: 'Charge',
  installment: 'Installment',
  mixed: 'Mixed',
}

const INVOICE_TYPE_CLASSES: Record<PosInvoiceType, string> = {
  cash: 'bg-emerald-50 text-emerald-700',
  charge: 'bg-amber-50 text-amber-700',
  installment: 'bg-blue-50 text-blue-700',
  mixed: 'bg-gray-100 text-gray-700',
}

type CustomerView = Customer & {
  leads: Lead[]
  reminders: Reminder[]
}

export default function Customer360({
  id,
  canEdit,
  canDelete,
  canScheduleReminder,
  canApplyForCredit,
  canApplyDeposit = false,
  attachments,
  currentUserId,
  tenantId,
  scope = 'crm',
}: {
  id: string
  canEdit: boolean
  canDelete: boolean
  canScheduleReminder: boolean
  canApplyForCredit: boolean
  /** Docket #91 — Head Office AR: may ask to apply the customer's deposit to an
   * aging account. Everyone else sees the deposit and no button. */
  canApplyDeposit?: boolean
  /** Docket #117 — who sees the customer's files, and who may add one. Decided
   * by the page with the rest of these, so the section is there on first paint
   * instead of appearing once the browser has asked. */
  attachments: { view: boolean; add: boolean }
  currentUserId: string
  tenantId: string
  /** Which module this view is mounted under. POS reuses this exact
   * component (client request, 2026-09-21: "POS customer view should match
   * CRM customer view") rather than keeping a narrower parallel screen, the
   * same one-component-two-doors treatment `CustomerForm` already gets.
   *
   * Every endpoint behind this view is reachable by a Cashier — `/crm/
   * customers/:id/360` needs only `crm:customers:read`, the installment
   * schedules and transaction history are POS routes — so the sections
   * themselves need no gating. Only the LINKS differ: a role that holds only
   * POS permissions can't open the `crm` module, so a `/crm/...` href would
   * bounce off /403 even though the underlying data loaded fine. Under
   * `pos`, links to CRM-only destinations (leads, installment account
   * detail) render as plain text instead of being followed. The customer
   * ledger is NOT one of them any more — POS got its own read-only
   * /pos/customers/:id/ledger page (2026-09-21), so that link simply
   * follows `base`. */
  scope?: 'crm' | 'pos'
}) {
  const router = useRouter()
  const { sources } = useIncomeSources()
  // Where this view's own routes live. The Delete/Edit/back links have to
  // return to the module the user came in through, not always CRM.
  const base = scope === 'pos' ? '/pos/customers' : '/crm/customers'
  // CRM-module destinations a POS user cannot open (see `scope` above).
  const isCrm = scope === 'crm'
  const [data, setData] = useState<CustomerView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [installmentSchedules, setInstallmentSchedules] = useState<InstallmentSchedule[]>([])
  // Accounts loaded from the aging sheet — no POS plan behind them, so they are
  // kept out of the plan lists below and shown in their own section.
  const [agingAccounts, setAgingAccounts] = useState<InstallmentSchedule[]>([])
  const [installmentLoading, setInstallmentLoading] = useState(true)
  const [installmentError, setInstallmentError] = useState<string | null>(null)
  // Docket #91 — what the customer has paid ahead of any bill, still unapplied.
  // Read from the CRM profile only: its route is the CRM customers read.
  const [deposits, setDeposits] = useState<CustomerDepositSummary | null>(null)
  // Scenario 23 Gap 2 (developer-requested redesign, 2026-08-09) — each
  // schedule collapses to a summary row (product + term); the full
  // due-date/invoice-number/rebate breakdown lives behind a click, matching
  // the row-click-opens-detail-modal convention already used for POS
  // transactions (TransactionsList.tsx's TransactionDetail).
  const [scheduleDetailTarget, setScheduleDetailTarget] = useState<InstallmentSchedule | null>(null)

  // CRM-01: the customer's sales, one row per Sales Invoice No. (server-paged,
  // GET /pos/transactions/customer/:customerId/purchases) — covers cash/full-
  // payment sales too, unlike Installment Plans (In house) below. Narrowed by
  // an SI Date range; the response's `totals` cover that whole range, not just
  // the page on screen.
  const [purchases, setPurchases] = useState<CustomerPurchasesPage | null>(null)
  const [historyPage, setHistoryPage] = useState(1)
  const [siFrom, setSiFrom] = useState('')
  const [siTo, setSiTo] = useState('')
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  // TransactionDetail (the same receipt modal POS's own pages use) requires
  // a real SessionUser — this page.tsx doesn't pass one down, so fetch it
  // client-side the same way pos/page.tsx does for its Recent Transactions.
  const [posSession, setPosSession] = useState<SessionUser | null>(null)
  const [selectedTransaction, setSelectedTransaction] = useState<PosTransaction | null>(null)
  useEffect(() => {
    getSessionIfAvailable().then((s) => setPosSession(s))
  }, [])

  const upcomingPayables = useMemo(
    () => flattenUpcomingPayables(installmentSchedules),
    [installmentSchedules]
  )

  async function handleDelete() {
    if (!data) return
    if (!confirm(`Delete ${data.name}? This can't be undone from here.`)) return
    setDeleting(true)
    setDeleteError(null)
    const res = await customersApi.remove(id)
    setDeleting(false)
    if (res.success) {
      router.push(base)
      router.refresh()
    } else {
      setDeleteError(res.error ?? 'Failed to delete customer')
    }
  }

  function reload() {
    customersApi.get360(id).then((res) => {
      if (res.success && res.data) setData(res.data)
    })
  }

  useEffect(() => {
    customersApi.get360(id).then((res) => {
      if (res.success && res.data) setData(res.data)
      else setError(res.error ?? 'Customer not found')
      setLoading(false)
    })
  }, [id])

  function loadDeposits() {
    CustomerDeposits.summary(id).then((res) => {
      if (res.success && res.data) setDeposits(res.data)
    })
  }

  useEffect(() => {
    if (!isCrm) return
    loadDeposits()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isCrm])

  useEffect(() => {
    customersApi.getInstallmentSchedules(id, { withAgingAccounts: true }).then((res) => {
      if (res.success && res.data) {
        setInstallmentSchedules(res.data.filter((s) => !s.isAgingAccount))
        setAgingAccounts(res.data.filter((s) => s.isAgingAccount))
      } else setInstallmentError(res.error ?? 'Failed to load installment plans')
      setInstallmentLoading(false)
    })
  }, [id])

  useEffect(() => {
    let cancelled = false
    setHistoryLoading(true)
    getCustomerPurchases(id, {
      page: historyPage,
      limit: HISTORY_PAGE_SIZE,
      from: siFrom || undefined,
      to: siTo || undefined,
    }).then((res) => {
      if (cancelled) return
      if (res.success && res.data) {
        setPurchases(res.data)
        setHistoryError(null)
      } else setHistoryError(res.error ?? 'Failed to load transaction history')
      setHistoryLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [id, historyPage, siFrom, siTo])

  // A new date range starts from its first page.
  function changeSiRange(from: string, to: string) {
    setSiFrom(from)
    setSiTo(to)
    setHistoryPage(1)
  }

  if (loading) {
    return <div className="px-6 py-8 text-gray-400">Loading customer…</div>
  }
  if (error || !data) {
    return (
      <div className="px-6 py-8 lg:px-10">
        <Link href={base} className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500">
          <ArrowLeft className="h-4 w-4" /> Back to customers
        </Link>
        <p className="text-red-600">{error ?? 'Not found'}</p>
      </div>
    )
  }
  const incomeSources = sources
    .filter((o) => data.incomeSources?.includes(o.key))
    .map((o) => o.name)
    .join(' · ')

  return (
    <div className="px-6 py-8 lg:px-10">
      <Link
        href={base}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
      >
        <ArrowLeft className="h-4 w-4" /> Back to customers
      </Link>

      {data.mergedFrom && (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 text-[13px] text-sky-800">
          <GitMerge className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            You were redirected here — customer{' '}
            <span className="font-medium">
              {data.mergedFrom.name} ({data.mergedFrom.customerCode})
            </span>{' '}
            was merged into this record
            {data.mergedFrom.mergedAt
              ? ` on ${new Date(data.mergedFrom.mergedAt).toLocaleDateString(undefined, { timeZone: MANILA_TZ })}`
              : ''}
            . That old profile is no longer active on its own.
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{data.name}</h1>
          {/* The customer's code sits beside the type, labelled, rather than
              bare over the name. An employee buyer's code is their employee
              ID (CustomerService.create), so it's named that; one who also
              has a separate CUS- code keeps both. */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <HeaderChip
              label="Type"
              value={customerTypeLine(data)}
              className={TYPE_CHIP_CLASSES[data.customerType] ?? TYPE_CHIP_CLASSES.individual}
            />
            {data.customerType === 'employee' && data.employeeNumber === data.customerCode ? (
              <HeaderChip
                label="Employee ID"
                value={data.customerCode}
                className={TYPE_CHIP_CLASSES.employee}
              />
            ) : (
              <>
                <HeaderChip
                  label="Customer ID"
                  value={data.customerCode}
                  className="bg-gray-50 text-gray-800 ring-gray-200"
                />
                {data.customerType === 'employee' && data.employeeNumber && (
                  <HeaderChip
                    label="Employee ID"
                    value={data.employeeNumber}
                    className={TYPE_CHIP_CLASSES.employee}
                  />
                )}
              </>
            )}
            {incomeSources && (
              <HeaderChip
                label="Source of income"
                value={incomeSources}
                className="bg-gray-50 text-gray-800 ring-gray-200"
              />
            )}
            {deposits && deposits.received - deposits.applied > 0 && (
              <HeaderChip
                label="Deposit"
                value={formatPeso(deposits.received - deposits.applied)}
                className="bg-prominent-purple-50 text-prominent-purple-800 ring-prominent-purple-200"
              />
            )}
          </div>
          {(() => {
            const details = [
              data.companyName !== data.name ? data.companyName : null,
              data.birthday
                ? `Birthday: ${new Date(data.birthday).toLocaleDateString(undefined, { timeZone: MANILA_TZ })}`
                : null,
            ].filter(Boolean)
            return details.length > 0 ? (
              <div className="mt-1.5 text-sm text-gray-500">{details.join(' · ')}</div>
            ) : null
          })()}
        </div>
        <div className="flex items-center gap-2">
          {/* Developer-requested (2026-08-09): previously the only path to
              this customer's AR invoices was buried inside an Installment
              Plan row's detail modal — which didn't exist at all for a
              charge-only customer with no installment plans. This is a
              direct, always-visible link regardless of purchase history.
              Repointed to the unified customer ledger (installment + charge
              + cash sales merged into one debit/credit table) instead of
              the raw AR invoice list — the AR invoices list itself stays
              reachable from Accounting → AR Invoices. */}
          <Link
            href={`${base}/${id}/ledger`}
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            View Customer Ledger
          </Link>
          {/* 2026-09-18 client request — apply for credit straight from the
              customer's profile, instead of opening the POS credit
              applications page and searching for them again. Carries the
              applicant through so the modal opens with them pre-selected. */}
          {canApplyForCredit && (
            <Link
              href={`/pos/credit-applications/new?applicantCustomerId=${id}&applicantName=${encodeURIComponent(
                data.name ?? ''
              )}`}
              className="inline-flex items-center gap-2 rounded-xl bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800"
            >
              Apply for Credit
            </Link>
          )}
          {(canScheduleReminder || canEdit || canDelete) && (
            <RowActionsMenu
              horizontal
              bordered
              items={[
                ...(canScheduleReminder
                  ? [
                      {
                        label: 'Schedule reminder',
                        onClick: () => setReminderOpen(true),
                      },
                    ]
                  : []),
                ...(canEdit
                  ? [
                      {
                        label: 'Edit',
                        onClick: () => router.push(`${base}/${id}/edit`),
                      },
                    ]
                  : []),
                ...(canDelete
                  ? [
                      {
                        label: deleting ? 'Deleting…' : 'Delete customer',
                        variant: 'danger' as const,
                        onClick: handleDelete,
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
      </header>

      {deleteError && (
        <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-800">{deleteError}</p>
      )}

      <div className="mt-6">
        <ActiveAccountsCard customer={data} />
      </div>

      <div className="mt-6">
        {/* Full width — the Address row wraps to several lines for a real
            PH address, and cramming that into a 1/3-width column read badly
            (developer-flagged, 2026-08-09). */}
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-prominent-purple-900">Contact</h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                data.isTaxExempt ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
              }`}
            >
              <Receipt className="h-3 w-3" aria-hidden />
              {data.isTaxExempt ? 'Tax exempt' : 'Not tax exempt'}
            </span>
          </div>
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            <ContactField
              icon={Mail}
              label="Email"
              value={data.email}
              href={data.email ? `mailto:${data.email}` : undefined}
            />
            <ContactField
              icon={Phone}
              label="Phone"
              value={data.phone}
              href={data.phone ? `tel:${data.phone}` : undefined}
            />
            <ContactField
              icon={MapPin}
              label="Address"
              value={data.address}
              className="sm:col-span-2"
            />
          </dl>
        </section>
      </div>

      {/* Docket #117 — branch staff add files here without being able to edit
          the customer; removing one is the owner's, like any other edit. */}
      {attachments.view && (
        <div className="mt-4" data-testid="customer-attachments">
          <AttachmentsPanel
            entityType="Customer"
            entityId={data.id}
            readOnly={!attachments.add}
            canRemove={canEdit}
            otherFiles={
              data.idDocumentFile
                ? [
                    {
                      fileId: data.idDocumentFile.id,
                      name: `Scanned ID — ${data.idDocumentFile.originalName}`,
                    },
                  ]
                : []
            }
          />
        </div>
      )}

      <div className="mt-4">
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold text-gray-900">Transaction History</h2>
            <SiDateFilter from={siFrom} to={siTo} onChange={changeSiRange} />
          </div>
          {purchases && (
            <div className="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-lg bg-gray-50 px-4 py-3">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-gray-500">
                  Total purchases{siFrom || siTo ? ' in this period' : ''}
                </p>
                <p className="text-lg font-bold text-gray-900" data-testid="purchases-total">
                  {formatPeso(purchases.totals.totalPurchases)}
                </p>
              </div>
              <p className="text-[12px] text-gray-500">
                {purchases.totals.purchaseCount}{' '}
                {purchases.totals.purchaseCount === 1 ? 'transaction' : 'transactions'}
              </p>
            </div>
          )}
          {historyLoading && !purchases ? (
            <p className="py-4 text-center text-[13px] text-gray-400">
              Loading transaction history…
            </p>
          ) : historyError ? (
            <p className="py-4 text-center text-[13px] text-red-600">{historyError}</p>
          ) : !purchases || purchases.items.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-gray-400">
              {siFrom || siTo
                ? 'No purchases by this customer in that period.'
                : 'No items bought by this customer.'}
            </p>
          ) : (
            <>
              <div className={`overflow-x-auto ${historyLoading ? 'opacity-60' : ''}`}>
                <table className="w-full min-w-[720px] border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                      <th className="px-2 py-2">SI #</th>
                      <th className="px-2 py-2">Sales Invoice Date</th>
                      <th className="px-2 py-2">Unit</th>
                      <th className="px-2 py-2">Payment</th>
                      <th className="px-2 py-2 text-right">Deducted</th>
                      <th className="px-2 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {purchases.items.map((tx) => (
                      <PurchaseRow key={tx.id} tx={tx} onOpen={() => setSelectedTransaction(tx)} />
                    ))}
                  </tbody>
                </table>
              </div>
              {purchases.meta.total > 0 && (
                <TablePagination
                  page={purchases.meta.page}
                  pageCount={purchases.meta.pageCount}
                  onPageChange={setHistoryPage}
                  pageStart={(purchases.meta.page - 1) * HISTORY_PAGE_SIZE}
                  pageSize={purchases.items.length}
                  totalItems={purchases.meta.total}
                  noun="transaction"
                />
              )}
            </>
          )}
        </section>
      </div>

      <div className="mt-4">
        <CrmLogSection customerId={id} />
      </div>

      <div className="mt-4">
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-gray-900">
            Installment Plans (In house)
          </h2>
          {installmentLoading ? (
            <p className="py-4 text-center text-[13px] text-gray-400">Loading installment plans…</p>
          ) : installmentError ? (
            <p className="py-4 text-center text-[13px] text-red-600">{installmentError}</p>
          ) : installmentSchedules.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-gray-400">
              No installment plans for this customer.
            </p>
          ) : (
            <div className="space-y-2">
              {installmentSchedules.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScheduleDetailTarget(s)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-100 p-3 text-left text-[13px] transition-colors hover:bg-gray-50"
                >
                  <div>
                    <p className="text-gray-800">{productLabel(s.posTransactionLines)}</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">
                      {s.termMonths} months · Total {formatPeso(s.totalPayable)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s.installmentAccount && (
                      <InstallmentPlanStatusBadge status={s.installmentAccount.status} />
                    )}
                    <ChevronRight size={16} className="text-gray-300" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {isCrm && deposits && (
        <div className="mt-4">
          <CustomerDepositsCard
            customerId={id}
            summary={deposits}
            agingAccounts={agingAccounts}
            canApply={canApplyDeposit}
            onChanged={loadDeposits}
          />
        </div>
      )}

      {agingAccounts.length > 0 && (
        <div className="mt-4">
          <AgingAccountsList
            plans={agingAccounts}
            deposit={
              isCrm && deposits
                ? {
                    unapplied: deposits.received - deposits.applied,
                    pendingByAccount: deposits.pendingByAccount,
                  }
                : undefined
            }
          />
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-gray-900">Originating leads</h2>
          {data.leads.length === 0 && (
            <p className="py-4 text-center text-[13px] text-gray-400">
              This customer didn&apos;t come from a lead.
            </p>
          )}
          <ul className="divide-y divide-gray-100">
            {data.leads.map((l) => (
              <li key={l.id} className="py-2.5 text-[13px]">
                {isCrm ? (
                  <Link
                    href={`/crm/leads/${l.id}`}
                    className="font-medium text-prominent-orange-700 hover:underline"
                  >
                    {[l.firstName, l.lastName].filter(Boolean).join(' ')}
                  </Link>
                ) : (
                  <span className="font-medium text-gray-800">
                    {[l.firstName, l.lastName].filter(Boolean).join(' ')}
                  </span>
                )}
                <span className="ml-2 text-[12px] text-gray-500">{l.status}</span>
              </li>
            ))}
          </ul>
        </section>

        {REMINDERS_ENABLED && (
          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-[14px] font-semibold text-gray-900">Open reminders</h2>
            {data.reminders.length === 0 && (
              <p className="py-4 text-center text-[13px] text-gray-400">No open reminders.</p>
            )}
            <ul className="divide-y divide-gray-100">
              {data.reminders.map((r) => (
                <li key={r.id} className="py-2.5 text-[13px]">
                  <div className="text-gray-800">{r.note ?? r.reminderType}</div>
                  <div className="text-[12px] text-gray-500">
                    Due {new Date(r.dueAt).toLocaleString(undefined, { timeZone: MANILA_TZ })}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="mt-4">
        <section id="upcoming-payables" className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-gray-900">Upcoming Payables</h2>
          {installmentLoading ? (
            <p className="py-4 text-center text-[13px] text-gray-400">Loading upcoming payables…</p>
          ) : installmentError ? (
            <p className="py-4 text-center text-[13px] text-red-600">{installmentError}</p>
          ) : upcomingPayables.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-gray-400">
              No upcoming payables for this customer.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-gray-100">
                {upcomingPayables.slice(0, 10).map((p) => (
                  <li key={p.key} className="py-2.5 text-[13px]">
                    <button
                      type="button"
                      onClick={() => setScheduleDetailTarget(p.schedule)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg -mx-1 px-1 text-left hover:bg-gray-50"
                    >
                      <span className="text-gray-700">
                        <span className="font-mono text-[12px] font-medium text-gray-800">
                          {p.siNumber}
                        </span>
                        {' · '}
                        <span className="font-medium text-gray-800">
                          {productLabel(p.schedule.posTransactionLines)}
                        </span>
                        {' · '}
                        Payment {p.lineNumber} of {p.totalLines} · due{' '}
                        <span className={URGENCY_TEXT_CLASSES[payableUrgency(p.status, p.dueDate)]}>
                          {new Date(p.dueDate).toLocaleDateString(undefined, {
                            timeZone: MANILA_TZ,
                          })}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-medium text-gray-800">{formatPeso(p.amountDue)}</span>
                        <InstallmentStatusBadge status={p.status} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {upcomingPayables.length > 10 && (
                <Link
                  href={`${base}/${id}/ledger`}
                  className="mt-3 inline-block text-[12px] text-prominent-orange-700 hover:underline"
                >
                  +{upcomingPayables.length - 10} more — View full customer ledger →
                </Link>
              )}
            </>
          )}
        </section>
      </div>

      {scheduleDetailTarget && (
        <InstallmentScheduleDetailModal
          schedule={scheduleDetailTarget}
          customerId={id}
          customerName={data.name}
          base={base}
          onClose={() => setScheduleDetailTarget(null)}
        />
      )}

      <ScheduleReminderModal
        open={reminderOpen}
        onClose={() => setReminderOpen(false)}
        onCreated={reload}
        tenantId={tenantId}
        assignedTo={currentUserId}
        target={{ customerId: id }}
      />

      {selectedTransaction && posSession && (
        <TransactionDetail
          transaction={selectedTransaction}
          session={posSession}
          onClose={() => setSelectedTransaction(null)}
        />
      )}
    </div>
  )
}

/** One contact detail: an icon tile, a small label above, the value below.
 * Reads as a card of facts rather than a label/value table — the address is
 * long and wraps, which a right-aligned row pushed to the far edge of the page. */
function ContactField({
  icon: Icon,
  label,
  value,
  href,
  className = '',
}: {
  icon: LucideIcon
  label: string
  value?: string | null
  href?: string
  className?: string
}) {
  return (
    <div className={`flex min-w-0 items-start gap-3 ${className}`}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-prominent-purple-50 text-prominent-purple-700">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{label}</dt>
        <dd className="mt-0.5 break-words text-[13px] font-medium text-prominent-purple-900">
          {value ? (
            href ? (
              <a href={href} className="hover:text-prominent-purple-700 hover:underline">
                {value}
              </a>
            ) : (
              value
            )
          ) : (
            <span className="text-gray-400">—</span>
          )}
        </dd>
      </div>
    </div>
  )
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={bold ? 'font-bold text-gray-900' : 'text-gray-500'}>{label}</dt>
      <dd
        className={
          bold ? 'text-right font-bold text-gray-900' : 'text-right font-medium text-gray-800'
        }
      >
        {value}
      </dd>
    </div>
  )
}

function formatPeso(n: number) {
  return `₱${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** SI Date range — narrows Transaction History (and its total) to the sales
 * rung up between two dates, both ends inclusive. */
function SiDateFilter({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}) {
  const inputClass =
    'rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] text-gray-800'
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-gray-600">
      <span className="font-medium">Sales Invoice Date</span>
      <input
        type="date"
        aria-label="Sales Invoice Date from"
        value={from}
        max={to || undefined}
        onChange={(e) => onChange(e.target.value, to)}
        className={inputClass}
      />
      <span>to</span>
      <input
        type="date"
        aria-label="Sales Invoice Date to"
        value={to}
        min={from || undefined}
        onChange={(e) => onChange(from, e.target.value)}
        className={inputClass}
      />
      {(from || to) && (
        <button
          type="button"
          onClick={() => onChange('', '')}
          className="rounded-lg px-2 py-1.5 text-[12px] font-medium text-prominent-orange-700 hover:bg-gray-50"
        >
          Clear
        </button>
      )}
    </div>
  )
}

/** One sale: its Sales Invoice No., date, every unit on it, how it was paid
 * and what it came to. A refund reads as a negative, like the ledger. */
function PurchaseRow({ tx, onOpen }: { tx: PosTransaction; onOpen: () => void }) {
  const isReturn = tx.transactionType === 'refund'
  const invoiceType = tx.invoiceType ?? 'cash'
  const units = (tx.lines ?? []).map(unitOf)
  return (
    <tr onClick={onOpen} className="cursor-pointer align-top hover:bg-gray-50">
      <td className="px-2 py-2.5 font-mono text-[12px] text-gray-800" data-testid="purchase-si">
        {tx.salesInvoiceNumber ?? tx.transactionNumber}
      </td>
      <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">
        {new Date(tx.occurredAt ?? tx.createdAt).toLocaleDateString('en-PH', {
          timeZone: MANILA_TZ,
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}
      </td>
      <td className="px-2 py-2.5">
        {units.length === 0 ? (
          <span className="text-gray-400">—</span>
        ) : (
          <ul className="space-y-1">
            {units.map((u, i) => (
              <li key={i}>
                <span className="font-medium text-gray-800">{u.name}</span>
                {u.quantity !== 1 && (
                  <span className="text-gray-500"> ×{Math.abs(u.quantity)}</span>
                )}
                {u.serials.length > 0 && (
                  <span className="block font-mono text-[11px] text-gray-400">
                    SN: {u.serials.join(' / ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {isReturn && (
          <span className="mt-1 inline-block rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-medium text-orange-700">
            returned
          </span>
        )}
      </td>
      <td className="px-2 py-2.5">
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${INVOICE_TYPE_CLASSES[invoiceType]}`}
        >
          {INVOICE_TYPE_LABEL[invoiceType]}
        </span>
      </td>
      {/* What came off the sale before tax — PosTransaction.discountTotal,
          the gap between Subtotal and Total. Blank for a return, whose row
          is already the negative of what was sold. */}
      <td
        className="whitespace-nowrap px-2 py-2.5 text-right text-gray-600"
        data-testid="purchase-deducted"
      >
        {!isReturn && Number(tx.discountTotal) > 0
          ? `-${formatPeso(Number(tx.discountTotal))}`
          : '—'}
      </td>
      <td
        className={`whitespace-nowrap px-2 py-2.5 text-right font-medium ${isReturn ? 'text-orange-600' : 'text-gray-800'}`}
      >
        {isReturn ? '-' : ''}
        {formatPeso(Math.abs(Number(tx.totalAmount)))}
      </td>
    </tr>
  )
}

// Scenario 23 Gap 2 — a schedule can now cover several items sharing one
// financing term (Gap 5), so there's no single "the" product anymore.
// Mirrors the "primary item +N more" convention already used for this exact
// shape elsewhere in POS (Release Approvals' Item/Serial column).
function productLabel(
  lines: { item: { name: string; brand: { name: string } | null } | null }[]
): string {
  const [first, ...rest] = lines
  if (!first?.item) return '—'
  const label = first.item.brand ? `${first.item.name} (${first.item.brand.name})` : first.item.name
  return rest.length > 0 ? `${label} +${rest.length} more` : label
}

// "Upcoming Payables" — a flattened, cross-plan view of every unpaid due
// date across ALL of a customer's installment schedules (the existing
// Installment Plans section only shows one schedule's due dates at a time,
// behind a click). Reuses the exact same installmentSchedules fetch — no
// new endpoint — just reshaped client-side: filter out settled/void lines,
// flatten every schedule's lines into one array, sort by due date.
type UpcomingPayable = {
  /** Unique per due. Scenario 47 made one ARInvoice cover a whole installment
   * sale — InstallmentScheduleLine.arInvoiceId lost its @unique — so the
   * invoice id repeats across every due of a plan and can no longer identify
   * one. The schedule plus the line number can. */
  key: string
  schedule: InstallmentSchedule
  invoiceId: string
  /** The sale's Sales Invoice No. — what the customer holds and what the
   * ledger prints as Ref. Not the internal POS transaction number. */
  siNumber: string
  lineNumber: number
  totalLines: number
  dueDate: string
  amountDue: number
  status: string
}

function flattenUpcomingPayables(schedules: InstallmentSchedule[]): UpcomingPayable[] {
  const payables: UpcomingPayable[] = []
  for (const schedule of schedules) {
    for (const line of schedule.lines) {
      // Per DUE, not per invoice. Filtering on the shared invoice's status
      // kept a settled due listed until the WHOLE plan closed, and then
      // dropped all of its dues at once.
      if (!isDueOpen(line)) continue
      payables.push({
        key: `${schedule.id}-${line.lineNumber}`,
        schedule,
        invoiceId: line.arInvoice.id,
        // Same fallback chain as the plan header below: the internal
        // transaction number only stands in for a sale booked before the SI
        // became required at checkout.
        siNumber:
          schedule.posTransaction?.salesInvoiceNumber ??
          schedule.posTransaction?.transactionNumber ??
          line.arInvoice.invoiceNumber,
        lineNumber: line.lineNumber,
        totalLines: schedule.lines.length,
        // The LINE's own due date and amount, not the invoice's. They agreed
        // while every due had its own ARInvoice; since Scenario 47 gave the
        // whole sale one invoice they do not. Reading the invoice showed every
        // due carrying the same date, and each one carrying the entire
        // remaining balance — so a ₱12,000 plan with 10 dues left summed to
        // ₱120,000 in the header above.
        dueDate: line.dueDate,
        // Number() because InstallmentScheduleLine.amount is a Prisma
        // Decimal(15,2), which serializes to JSON as a STRING — the
        // `amount: number` in schema/pos is a lie. formatPeso() coerces
        // internally so single values looked fine, but the header's
        // reduce() was string-concatenating every due into one number
        // ("2140" x12 -> ₱214,021,402,140,214,...).
        amountDue: Number(line.amount),
        // Likewise the badge: the shared invoice sits at PARTIAL from the
        // moment the down payment posts (it opens at downPayment +
        // totalPayable, so amountPaid is never 0 and never the full
        // contract), which showed every due of every plan as "Partially
        // Paid" before a single month had been collected.
        status: dueStatus(line),
      })
    }
  }
  return payables.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
}

// Due-date proximity accent — distinct from InstallmentStatusBadge, which
// already covers OVERDUE in red. The 7-day "due soon" threshold is a
// reasonable default, not a client-confirmed business rule.
type PayableUrgency = 'overdue' | 'dueSoon' | 'upcoming'

function payableUrgency(status: string, dueDate: string): PayableUrgency {
  if (status === 'OVERDUE') return 'overdue'
  // Whole Manila calendar days from today to the due day.
  const daysUntilDue =
    (Date.parse(manilaDateOf(dueDate)) - Date.parse(manilaToday())) / (1000 * 60 * 60 * 24)
  return daysUntilDue <= 7 ? 'dueSoon' : 'upcoming'
}

const URGENCY_TEXT_CLASSES: Record<PayableUrgency, string> = {
  overdue: 'font-semibold text-red-600',
  dueSoon: 'font-semibold text-orange-600',
  upcoming: 'text-gray-700',
}

// The plan's overall finished/ongoing state — distinct from
// InstallmentStatusBadge above, which marks one due-date line's own AR
// status. closed/early_closed/written_off all mean "no longer active", just
// via different paths (paid off on schedule, paid off early, or written off
// as uncollectible).
// The plan's overall finished/ongoing state — distinct from
// InstallmentStatusBadge above, which marks one due-date line's own AR
// status. closed/early_closed/written_off all mean "no longer active", just
// via different paths (paid off on schedule, paid off early, or written off
// as uncollectible).
const INSTALLMENT_PLAN_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  closed: 'Closed',
  early_closed: 'Paid Off Early',
  written_off: 'Written Off',
}

function InstallmentPlanStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: 'bg-blue-100 text-blue-700',
    closed: 'bg-green-100 text-green-700',
    early_closed: 'bg-green-100 text-green-700',
    written_off: 'bg-red-100 text-red-700',
  }
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${styles[status] ?? 'bg-gray-100 text-gray-600'}`}
    >
      {INSTALLMENT_PLAN_STATUS_LABELS[status] ?? status}
    </span>
  )
}

// Customer detail says "To Pay" for a posted, unpaid due; DUE_STATUS_LABELS'
// "Due" stays as-is for POS Collections, which shares it.
const CUSTOMER_DUE_STATUS_LABELS: Record<string, string> = {
  ...DUE_STATUS_LABELS,
  SENT: 'To Pay',
}

function InstallmentStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PAID: 'bg-green-100 text-green-700',
    PARTIAL: 'bg-amber-100 text-amber-700',
    OVERDUE: 'bg-red-100 text-red-700',
    SENT: 'bg-gray-100 text-gray-600',
    DRAFT: 'bg-gray-100 text-gray-500',
    CANCELLED: 'bg-gray-100 text-gray-400',
  }
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${styles[status] ?? 'bg-gray-100 text-gray-600'}`}
    >
      {CUSTOMER_DUE_STATUS_LABELS[status] ?? status}
    </span>
  )
}

/** Where this plan sits in the customer ledger. Keyed by its InstallmentAccount
 * when there is one (the ledger draws in-house plans from the account), and
 * otherwise by the POS sale, which the server resolves to whatever shape that
 * sale became. */
function customerLedgerHref(
  base: string,
  customerId: string,
  schedule: InstallmentSchedule
): string {
  const key = schedule.installmentAccount
    ? `acct:${schedule.installmentAccount.id}`
    : schedule.posTransactionId
      ? `txn:${schedule.posTransactionId}`
      : null
  // `base` is the module's own customers root — POS reaches the same ledger
  // through /pos/customers/:id/ledger (read-only), so this is no longer
  // CRM-only.
  const href = `${base}/${customerId}/ledger`
  // No key to narrow by — the whole ledger is still the right destination.
  return key ? `${href}?transactionId=${encodeURIComponent(key)}` : href
}

/** Scenario 23 Gap 2 (developer-requested redesign) — the full breakdown
 * behind an Installment Plans row's click: invoice numbers, per-due-date
 * status, and the rebate, all previously shown inline. Same modal chrome
 * as TransactionsList.tsx's TransactionDetail, for visual consistency with
 * the equivalent row-click-opens-detail pattern on the POS side. */
function InstallmentScheduleDetailModal({
  schedule,
  customerId,
  customerName,
  base,
  onClose,
}: {
  schedule: InstallmentSchedule
  customerId: string
  customerName: string
  /** The module's customers root — '/crm/customers' or '/pos/customers'. */
  base: string
  onClose: () => void
}) {
  const router = useRouter()
  // Every due of this plan points at the SAME ARInvoice, so summing
  // arInvoice.amountPaid across the lines counted the plan's whole
  // collected-to-date once per due (12x on a 12-month plan) and drove
  // Remaining balance to zero on day one. The dues' own paidAmount is the
  // per-month figure, and it nets against totalPayable because both exclude
  // the down payment — which settles no due and is reported on its own row
  // above.
  const duesPaid = sumDuesPaid(schedule.lines)
  // Scenario 54 — this modal used to report the plan WITHOUT its down
  // payment (Total price = totalPayable, payments = dues only) while the
  // customer ledger it links to counts it, so the same plan read as two
  // different sets of numbers depending on which screen you were on. Both
  // now speak in contract terms: the contract is the down payment plus
  // everything the dues bill, which is also exactly what the plan's single
  // ARInvoice was opened at (see transactions.service.ts's `contractAmount`).
  const contractTotal =
    Math.round((Number(schedule.downPayment) + Number(schedule.totalPayable)) * 100) / 100
  // That same invoice's amountPaid is the whole contract's collected-to-date
  // — cash, withholding and rebate alike — so it already includes the down
  // payment, which settles no due and so never reaches `duesPaid`.
  const contractPaid = Number(schedule.lines[0]?.arInvoice.amountPaid ?? 0)
  const downPaymentPaid = Math.max(0, Math.round((contractPaid - duesPaid) * 100) / 100)
  const remainingBalance = Math.max(0, Math.round((contractTotal - contractPaid) * 100) / 100)
  const hasUnpaidLine = schedule.lines.some(isDueOpen)

  function goToCollections() {
    const params = new URLSearchParams({
      customerId,
      customerName,
      scheduleId: schedule.id,
    })
    router.push(`/pos/collections?${params.toString()}`)
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
          <button
            onClick={onClose}
            className="absolute right-4 top-4 text-gray-400 hover:text-gray-700"
          >
            <X size={18} />
          </button>
          <h2 className="mb-1 pr-8 text-lg font-bold text-gray-900">
            {productLabel(schedule.posTransactionLines)}
          </h2>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {/* The complete Sales Invoice No. — the document the customer
                holds and the Ref every row of this plan's ledger prints.
                Falls back to the internal transaction number only for a
                sale booked before it became required at checkout. */}
            <p className="text-sm text-gray-500">
              {schedule.posTransaction?.salesInvoiceNumber ??
                schedule.posTransaction?.transactionNumber ??
                schedule.id}
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {/* Opens the customer ledger narrowed to this plan — for a plan
                  with an account that is the plan's own paper-form ledger.
                  The separate /installments/<account> link is gone: that view
                  now lives here, at /ledger?transactionId=acct:<id>. */}
              <Link
                href={customerLedgerHref(base, customerId, schedule)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-medium text-prominent-orange-700 hover:bg-gray-50"
              >
                View customer ledger →
              </Link>
            </div>
          </div>

          {/* Developer-requested (2026-08-09): the header's "+1 more" hides
              what the other item(s) actually are, and the combined
              Term/Down/Rebate/Total block below gives no sense of what
              each item cost. This list answers both — full item names and
              their own price, not a second/competing set of financing
              terms (the schedule below stays the single combined
              contract, per Gap 5's confirmed one-contract-per-term
              design). */}
          <div className="mb-4 rounded-xl border border-gray-200 p-3 text-sm">
            <p className="mb-2 text-xs font-semibold uppercase text-gray-500">Items in this plan</p>
            <ul className="divide-y divide-gray-100" data-testid="installment-plan-items">
              {schedule.posTransactionLines.map((line) => (
                <li key={line.id} className="flex items-start justify-between py-1.5">
                  <div className="text-gray-700">
                    {line.item
                      ? line.item.brand
                        ? `${line.item.name} (${line.item.brand.name})`
                        : line.item.name
                      : '—'}
                    {line.quantity !== 1 && (
                      <span className="text-gray-400"> ×{line.quantity}</span>
                    )}
                    {line.serialNumber && (
                      <p className="font-mono text-[10px] text-purple-500">
                        SN: {line.serialNumber.serialNumber}
                        {line.secondarySerialNumber &&
                          ` / ${line.secondarySerialNumber.serialNumber}`}
                      </p>
                    )}
                  </div>
                  <span className="font-medium text-gray-800">{formatPeso(line.lineTotal)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-gray-50 p-4 text-sm space-y-1">
            <Row label="Term" value={`${schedule.termMonths} months`} />
            <Row label="Down payment" value={formatPeso(schedule.downPayment)} />
            {schedule.installmentAccount && (
              <Row label="Rebate" value={formatPeso(schedule.installmentAccount.ppd ?? 0)} />
            )}
            <div className="border-t border-gray-200 pt-2">
              <Row label="Total price (contract)" value={formatPeso(contractTotal)} bold />
              <Row label="Down payment received" value={formatPeso(downPaymentPaid)} />
              <Row label="Installment payments made" value={formatPeso(duesPaid)} />
              <Row label="Total payments received" value={formatPeso(contractPaid)} />
              <Row label="Remaining balance" value={formatPeso(remainingBalance)} bold />
            </div>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold uppercase text-gray-500">Due Dates</p>
            {hasUnpaidLine && (
              <p className="mb-2 text-[12px] text-gray-400">
                Click any due date to collect a payment — it always settles the earliest unpaid due
                first.
              </p>
            )}
            <ul className="divide-y divide-gray-100">
              {schedule.lines.map((line) => {
                // All four of these used to come off line.arInvoice — the
                // contract, shared by every due — so each row showed the
                // same date (the invoice's, which tracks the earliest
                // unpaid due), the same "Partially Paid" badge, and the
                // ENTIRE contract as its amount. They live on the line.
                const paid = duePaid(line)
                const total = Number(line.amount)
                const status = dueStatus(line)
                const isPartial = status === 'PARTIAL'
                const rowContent = (
                  <>
                    <span className="text-gray-700">
                      <span className="font-mono text-[11px] text-gray-400">
                        {line.arInvoice.invoiceNumber}
                      </span>
                      {' · '}
                      Payment {line.lineNumber} of {schedule.lines.length} · due{' '}
                      {new Date(line.dueDate).toLocaleDateString(undefined, {
                        timeZone: MANILA_TZ,
                      })}
                      {isPartial && (
                        <span className="block text-[11px] text-amber-600">
                          {formatPeso(paid)} paid · {formatPeso(dueOutstanding(line))} remaining
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-gray-800">{formatPeso(total)}</span>
                      <InstallmentStatusBadge status={status} />
                    </span>
                  </>
                )
                return (
                  <li key={line.lineNumber} className="py-1.5 text-[13px]">
                    {hasUnpaidLine ? (
                      <button
                        type="button"
                        onClick={goToCollections}
                        className="flex w-full items-center justify-between gap-2 rounded-lg -mx-1 px-1 text-left hover:bg-gray-50"
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div className="flex items-center justify-between gap-2 -mx-1 px-1">
                        {rowContent}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
    </>
  )
}
