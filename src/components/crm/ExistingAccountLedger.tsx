'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useMe } from '@/src/hooks/useMe'
import { hasPermission } from '@/src/hooks/usePermission'
import { fmtDate, fmtMoney } from '@/src/libs/data/AccountingV2Data'
import { MANILA_TZ } from '@/src/libs/format/manila-date'
import { ledgerScheme } from '@/src/libs/format/ledgerScheme'
import { ACCOUNTING_PERMISSIONS } from '@/src/libs/guards/accounting-permissions'
import { canAdjustAccounts, CRM_PERMISSIONS } from '@/src/libs/guards/crm-permissions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { printCustomerLedgerDocument } from '@/src/libs/print/printInventoryDocument'
import { XDealBadge } from '@/src/components/pos/XDealBadge'
import { showToast } from '@/src/components/ui/toast'
import { installmentAccountsApi } from '@/src/libs/api/crm'
import { vipCouponCredits } from '@/src/libs/data/VipCouponData'
import {
  LEDGER_ACTION,
  LEDGER_CARD,
  LedgerEventBanners,
  LedgerNotePill,
  LedgerRef,
  PenaltyBalanceCell,
  PenaltyCell,
} from '@/src/components/crm/LedgerParts'
import type {
  ExistingLedgerSummary,
  InstallmentAccountDetail,
  InstallmentLedger,
  InstallmentLedgerRow,
  WithholdingTaxReceivedMarker,
} from '@/src/schema/crm/types'
import { AR_STATUS_LABELS } from '@/src/schema/crm/account-adjustment'

// Docket NIG #38 — "Interface for Existing customer ledger": the ledger of an
// account carried over from the client's aging sheet. The server works every
// figure out of the very rows the table shows (see ExistingLedgerSummary), so
// the page is layout only: the header with its actions, the months-running
// band, Account info and Totals beside each other, and the ledger with the
// beginning-balance cut-off marked in it.
//
// Docket NIG #44 — the same page for EVERY account, whoever is looking (branch
// manager, cashier, business owner): a POS plan used to keep the paper-form
// layout, so two customers read as two different designs. A POS plan has no
// beginning-balance cut-off (`existing.hasCutoff` false), so it drops the cut-off
// marker and note and is otherwise this very page. It brings its own Record
// payment route (POS Collections), its X-Deal tags and one Unit box per item.
//
// Left off the mockup on purpose: the "Active" badge (an account being active
// is not worth a badge — only a closed/settled state is shown).
//
// The "W/tax received" tick box, first left off because nothing defined it,
// is a marker only: it tells staff the customer's withholding tax has been
// received (lead dev, 2026-11-16). It posts nothing and moves no figure.

/** Who sees the "W/tax received" tick box (ticket: "As a Branch Manager, I
 * should have a withholding tax checkbox"; AR and the Business Owner too). */
const WITHHOLDING_BOX_ROLES = ['Business Owner', 'Branch Manager', 'AR Head', 'AR Clerks']

const NON_ACTIVE_STATUS: Record<string, { label: string; style: string }> = {
  closed: { label: 'Closed', style: 'bg-green-100 text-green-700' },
  early_closed: { label: 'Paid Off Early', style: 'bg-green-100 text-green-700' },
  written_off: { label: 'Written Off', style: 'bg-red-100 text-red-700' },
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    timeZone: MANILA_TZ,
  })

/** "Oct 2", "Oct 2 and Nov 2", "Oct 2, Nov 2 and Dec 2". */
function listDates(dates: string[]): string {
  const names = dates.map(shortDate)
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export default function ExistingAccountLedger({
  ledger,
  existing,
  accountId,
  showAccountLink = true,
}: {
  ledger: InstallmentLedger
  existing: ExistingLedgerSummary
  accountId: string
  /** False where the CRM installment-account pages aren't reachable (a POS
   * cashier bounces off them) — Edit goes with it. */
  showAccountLink?: boolean
}) {
  const { data: me } = useMe()
  const canViewCommission = !!me && hasPermission(me, CRM_PERMISSIONS.AGENTS_READ)
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const { account } = ledger
  // The "W/tax received" marker, shared by the tick box and the pill beside the
  // SI line. Kept with the account it belongs to, so picking another account in
  // the Transaction list shows that account's marker, not this one's.
  const [wtax, setWtax] = useState(() => ({ accountId, marker: markerOf(account) }))
  const withholding = wtax.accountId === accountId ? wtax.marker : markerOf(account)
  // A closed X-Deal was settled by its memo, not by payments — the memo is the
  // ledger's own credit row, so its number comes from there.
  const xDealMemoRef =
    account.isXDeal && account.status === 'closed'
      ? (ledger.rows.find((r) => r.description === 'X-Deal credit memo')?.ref ?? null)
      : null
  const status = xDealMemoRef
    ? {
        label: `Settled — X-Deal credit memo ${xDealMemoRef}`,
        style: NON_ACTIVE_STATUS.closed.style,
      }
    : NON_ACTIVE_STATUS[account.status]
  const hasBilling = existing.hasBilling !== false
  const matured = hasBilling && existing.billed >= existing.term
  const scheme = ledgerScheme(ledger)

  // Record payment opens POS Collections, on this account. A POS-sale plan is
  // listed there under its schedule's id; an account loaded from the sheet (no
  // schedule) under `aging:<account id>`. Collections is where the open
  // session is attached to the receipt, so the cash counts in the cashier's
  // drawer at Close Session — AR New Receipt takes no session, and a payment
  // recorded there never reached the drawer.
  //
  // Another branch's account opens there too: Collections lists the linked plan
  // whatever its branch, and the payment stays with the branch that takes it.
  //
  // A loaded account goes to AR New Receipt (its one invoice picked, and back
  // here afterwards) only for someone who can pay an AR invoice but not collect
  // in POS (Accounting), who would get a 403 from Collections.
  const here = `${pathname}${searchParams.toString() ? `?${searchParams}` : ''}`
  const canCollectAtPos = !!me && hasPermission(me, POS_PERMISSIONS.COLLECTIONS_MANAGE)
  const canPayArInvoice =
    !!me &&
    hasPermission(me, ACCOUNTING_PERMISSIONS.AR_INVOICES_READ) &&
    hasPermission(me, ACCOUNTING_PERMISSIONS.AR_INVOICES_PAY)
  const collectionsScheduleId =
    account.installmentScheduleId ?? (account.arInvoiceId ? `aging:${accountId}` : null)
  const paymentAtPos =
    !!collectionsScheduleId && (!!account.installmentScheduleId || canCollectAtPos)
  const paymentHref =
    paymentAtPos && collectionsScheduleId
      ? `/pos/collections?${new URLSearchParams({
          customerId: account.customerId,
          customerName: account.customer?.name ?? '',
          scheduleId: collectionsScheduleId,
        })}`
      : account.arInvoiceId
        ? `/accounting/ar-invoices/receipts/new?${new URLSearchParams({
            customerId: account.customerId,
            customerName: account.customer?.name ?? '',
            invoiceId: account.arInvoiceId,
            returnTo: here,
          })}`
        : null
  const canRecordPayment =
    account.status === 'active' &&
    !!paymentHref &&
    !!me &&
    hasPermission(me, CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_RECORD_PAYMENT) &&
    (paymentAtPos ? canCollectAtPos : canPayArInvoice)
  // Editing an installment account is the Business Owner's alone (an
  // explicit-only permission — a CRM wildcard never grants it), so it is read
  // with can(), the check the edit page and the server apply. hasPermission()
  // has no such rule: a Cashier's or Branch Manager's `crm:*:*` passed it, and
  // the Edit button showed on a page that then refused them (Docket NIG #44, QA).
  const canEdit = showAccountLink && !!me && can(me, CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_UPDATE)
  const canAdjust = showAccountLink && !!me && canAdjustAccounts(me)
  const arStatus = account.arStatus ? AR_STATUS_LABELS[account.arStatus] : null
  // The "W/tax received" box shows only to whoever can tick it: the Business
  // Owner, Branch Managers and AR (by role name, as hasPermission reads the
  // Business Owner — no role's grants changed for it), on their own branch's
  // account or an unbranched one, like every change to an account. Nobody gets
  // a greyed-out box — it would read as "not received". The pill beside the SI
  // line tells everyone when it has been.
  const canMarkWithholding =
    !!me &&
    WITHHOLDING_BOX_ROLES.some((r) => me.primaryRole === r || me.roles.includes(r)) &&
    hasPermission(me, CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_RECORD_PAYMENT) &&
    (!me.branchId || !account.branchId || account.branchId === me.branchId)

  return (
    <div data-testid="existing-ledger">
      <header
        className={`${LEDGER_CARD} flex flex-wrap items-start justify-between gap-3 px-5 py-4`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-prominent-purple-900">
              {account.customer?.name}
            </h1>
            {status && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.style}`}
                data-testid="ledger-status"
              >
                {status.label}
              </span>
            )}
            {arStatus && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                {arStatus}
              </span>
            )}
            {account.isXDeal && <XDealBadge reference={account.xDealReference} />}
          </div>
          <p className="mt-1 text-[13px] text-gray-600">
            SI <span className="font-mono">{ledger.saleReference ?? '—'}</span>
            {' · '}
            <span className="font-mono">{account.accountNumber}</span>
            {withholding.withholdingTaxReceived && (
              <span
                className="ml-2 inline-flex rounded-full bg-teal-50 px-2 py-0.5 align-middle text-xs font-medium text-teal-700"
                data-testid="ledger-wtax-pill"
              >
                W/tax received
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRecordPayment && paymentHref && (
            <Link
              href={paymentHref}
              className="inline-flex items-center justify-center rounded-xl bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-prominent-purple-800"
            >
              Record payment
            </Link>
          )}
          {canMarkWithholding && (
            <WithholdingTaxReceivedBox
              accountId={accountId}
              marker={withholding}
              onChange={(marker) => setWtax({ accountId, marker })}
            />
          )}
          <button
            type="button"
            onClick={() =>
              printCustomerLedgerDocument(ledger, { showCommission: canViewCommission })
            }
            className={LEDGER_ACTION}
          >
            Print
          </button>
          {canAdjust && (
            <Link href={`/crm/installment-accounts/${accountId}/adjust`} className={LEDGER_ACTION}>
              Edit
            </Link>
          )}
          {canEdit && (
            <Link href={`/crm/installment-accounts/${accountId}/edit`} className={LEDGER_ACTION}>
              {canAdjust ? 'Financing setup' : 'Edit'}
            </Link>
          )}
        </div>
      </header>

      <LedgerEventBanners rows={ledger.rows} />

      <MonthsRunning existing={existing} matured={matured} />

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <AccountInfo
          ledger={ledger}
          existing={existing}
          matured={matured}
          scheme={scheme}
          showCommission={canViewCommission && !!account.installmentScheduleId}
        />
        <Totals existing={existing} vipCoupons={vipCouponCredits(ledger.rows)} />
      </div>

      <LedgerRows rows={ledger.rows} existing={existing} matured={matured} />
    </div>
  )
}

function markerOf(account: InstallmentAccountDetail): WithholdingTaxReceivedMarker {
  return {
    withholdingTaxReceived: !!account.withholdingTaxReceived,
    withholdingTaxReceivedAt: account.withholdingTaxReceivedAt ?? null,
    withholdingTaxReceivedBy: account.withholdingTaxReceivedBy ?? null,
  }
}

/** The mockup's "W/tax received" tick box, beside Record payment — a marker
 * that the customer's withholding tax has been received; it posts nothing.
 * Rendered only for whoever can tick it. Hovering names who last set it. */
function WithholdingTaxReceivedBox({
  accountId,
  marker,
  onChange,
}: {
  accountId: string
  marker: WithholdingTaxReceivedMarker
  onChange: (marker: WithholdingTaxReceivedMarker) => void
}) {
  const [busy, setBusy] = useState(false)
  const received = marker.withholdingTaxReceived

  async function toggle(next: boolean): Promise<void> {
    // The tick shows at once; a refused save puts the box back as it was.
    const previous = marker
    onChange({ ...marker, withholdingTaxReceived: next })
    setBusy(true)
    const res = await installmentAccountsApi.setWithholdingTaxReceived(accountId, next)
    setBusy(false)
    if (!res.success || !res.data) {
      onChange(previous)
      showToast({
        title: 'Could not save W/tax received',
        description: res.message || res.error || undefined,
        status: 'error',
      })
      return
    }
    onChange(res.data)
    showToast({
      title: next ? 'Marked W/tax received' : 'W/tax received unticked',
      status: 'success',
    })
  }

  const by = marker.withholdingTaxReceivedBy?.name
  const at = marker.withholdingTaxReceivedAt
  const who = by && at ? `${received ? 'Ticked' : 'Unticked'} by ${by} on ${fmtDate(at)}` : null

  return (
    <label
      className={`${LEDGER_ACTION} ${busy ? 'cursor-wait' : 'cursor-pointer'}`}
      title={who ?? undefined}
      data-testid="ledger-wtax-received"
    >
      <input
        type="checkbox"
        checked={received}
        disabled={busy}
        onChange={(e) => void toggle(e.target.checked)}
        className="h-4 w-4 rounded border-gray-300 text-prominent-purple-700 focus:ring-prominent-purple-500"
      />
      <span className="font-medium">W/tax received</span>
    </label>
  )
}

/** "Balance as of (beginning balance upload)" and the term as twelve little
 * segments: dark for the installments billed at the cut-off, light for the
 * ones posted since, grey for what is still to come. */
function MonthsRunning({
  existing,
  matured,
}: {
  existing: ExistingLedgerSummary
  matured: boolean
}) {
  const { term, billed, billedAtCutoff } = existing
  const hasCutoff = existing.hasCutoff !== false
  const hasBilling = existing.hasBilling !== false
  const arrears = existing.installmentsWithBalance
  // Dark for what was billed at the cut-off. With no cut-off every month billed
  // is one the plan itself billed, so there is no lighter "since" shade.
  const darkSegments = hasCutoff ? billedAtCutoff : billed
  return (
    <section
      className={`${LEDGER_CARD} mt-3 flex flex-wrap items-center gap-x-10 gap-y-3 px-5 py-3`}
    >
      <div className="shrink-0">
        <p className="text-[12px] text-gray-600">
          {hasCutoff ? 'Balance as of (beginning balance upload)' : 'Balance as of'}
        </p>
        <p className="mt-0.5 text-[15px] font-semibold text-prominent-purple-900">
          {fmtDate(existing.asOf)}
        </p>
      </div>
      {/* An account with no contract to lay out has no billing history to count
          months from — the figure would be a made-up "0 of N" — so only the
          balance date shows. */}
      {hasBilling && (
        <div className="min-w-[16rem] flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-[12px] text-gray-600">
            <span>Months running</span>
            <span data-testid="months-running-text">
              <strong className="font-semibold text-prominent-purple-900">
                {billed} of {term}
              </strong>
              {matured
                ? ` · fully billed${arrears > 0 ? ` · ${arrears} installment${arrears === 1 ? '' : 's'} in arrears` : ''}`
                : hasCutoff
                  ? ` · ${term - billed} remaining · ${billedAtCutoff} were running at the ${shortDate(existing.asOf)} cut-off`
                  : ` · ${term - billed} remaining`}
            </span>
          </div>
          <div
            className="mt-1.5 flex gap-1"
            role="img"
            aria-label={`${billed} of ${term} months running`}
          >
            {Array.from({ length: term }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 rounded-full ${
                  i < darkSegments
                    ? 'bg-prominent-purple-700'
                    : i < billed
                      ? 'bg-prominent-purple-300'
                      : 'bg-gray-200'
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function Card({
  title,
  className = '',
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`${LEDGER_CARD} p-4 ${className}`}>
      <h2 className="mb-3 text-[14px] font-semibold text-prominent-purple-900">{title}</h2>
      {children}
    </section>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        {title}
      </p>
      <dl className="space-y-1">{children}</dl>
    </div>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[13px]">
      <dt className="text-gray-600">{label}</dt>
      <dd className="text-right font-semibold text-prominent-purple-900">{value}</dd>
    </div>
  )
}

function AccountInfo({
  ledger,
  existing,
  matured,
  scheme,
  showCommission,
}: {
  ledger: InstallmentLedger
  existing: ExistingLedgerSummary
  matured: boolean
  /** The Price Use the sale went under, or '—' when it has none. */
  scheme: string
  /** What an agent earns is agent data: shown only to a viewer who can read
   * agents, and only on a POS sale — the one an agent sold. */
  showCommission: boolean
}) {
  const { account } = ledger
  const c = existing.contract
  const hasBilling = existing.hasBilling !== false
  // One Unit box per item a POS sale carries; a loaded account has the one
  // its sheet names.
  const units =
    c.units && c.units.length > 0
      ? c.units
      : c.unitDescription || c.unitType
        ? [{ description: c.unitDescription, type: c.unitType, serialNumber: null }]
        : []
  return (
    <Card title="Account info" className="lg:col-span-2">
      <div className="grid grid-cols-1 gap-x-10 gap-y-4 sm:grid-cols-2">
        <div className="space-y-4">
          <Group title="Sale">
            <Row label="Invoice no." value={ledger.saleReference ?? '—'} />
            <Row label="SI date" value={fmtDate(ledger.saleDate)} />
            <Row label="FMI" value={fmtDate(ledger.firstInstallmentDate)} />
            {/* The Price Use (WIP, SSC, …) or "Price Override" — shown only
                where the sale has one, which a loaded account does not. */}
            {scheme !== '—' && <Row label="Scheme" value={scheme} />}
            {units.map((unit, i) => (
              <div
                key={i}
                className="mt-2 rounded-lg bg-gray-50 px-3 py-2"
                data-testid="ledger-unit"
              >
                <p className="text-[11px] text-gray-500">Unit</p>
                <p className="text-[13px] font-semibold text-prominent-purple-900">
                  {unit.description ?? '—'}
                </p>
                {unit.type && <p className="text-[12px] text-gray-600">{unit.type}</p>}
                {unit.serialNumber && (
                  <p className="text-[12px] text-gray-600">
                    Serial <span className="font-mono">{unit.serialNumber}</span>
                  </p>
                )}
              </div>
            ))}
          </Group>
          <Group title="Assignment">
            <Row label="Agent" value={c.agent ?? '—'} />
            {showCommission && (
              <>
                <Row
                  label="Sales Commission"
                  value={
                    Number(account.salesCommission ?? 0)
                      ? fmtMoney(account.salesCommission ?? 0)
                      : '—'
                  }
                />
                <Row
                  label="SMI"
                  value={Number(account.salesSmi ?? 0) ? fmtMoney(account.salesSmi ?? 0) : '—'}
                />
              </>
            )}
            <Row label="Collector" value={account.collector?.name ?? '—'} />
            <Row label="Collector code" value={account.collector?.stubNumber ?? '—'} />
          </Group>
          <Group title="Customer">
            <Row label="Contact number" value={account.customer?.phone || '—'} />
            <Row label="Address" value={c.address ?? '—'} />
          </Group>
        </div>
        <div className="space-y-4">
          <Group title="Financing">
            <Row label="LCP" value={fmtMoney(c.listedCashPrice)} />
            <Row label="Down payment" value={fmtMoney(c.downPayment)} />
            <Row label="DP balance" value={fmtMoney(c.dpBalance)} />
            <Row label="MI (monthly installment)" value={fmtMoney(existing.monthlyInstallment)} />
            <Row label="Rebate" value={fmtMoney(c.rebate)} />
            <Row label="Term" value={existing.term > 0 ? `${existing.term} months` : '—'} />
            <Row label="Months running" value={hasBilling ? existing.billed : '—'} />
            {/* C&C asked to drop "Installments with balance"; a matured
                account still shows how many installments are in arrears. */}
            {matured && (
              <Row
                label="Installments in arrears"
                value={hasBilling ? existing.installmentsWithBalance : '—'}
              />
            )}
          </Group>
          <Group title="Financing (cont.)">
            {/* C&C's own formulas: ID = Total price − LCP, AF = LCP − DP. */}
            <Row label="ID (inst. diff.)" value={fmtMoney(c.totalPrice - c.listedCashPrice)} />
            <Row label="AF (amt. financed)" value={fmtMoney(c.listedCashPrice - c.downPayment)} />
            <Row label="PNV (promissory note value)" value={fmtMoney(c.pnv)} />
            <Row label="Total price" value={fmtMoney(c.totalPrice)} />
            <Row label="Paid vs. total price" value={`${existing.paidPercent}%`} />
          </Group>
        </div>
      </div>
    </Card>
  )
}

function Totals({
  existing,
  vipCoupons,
}: {
  existing: ExistingLedgerSummary
  /** Docket NIG #123 — what VIP coupons settled; the row shows only if any. */
  vipCoupons: number
}) {
  const c = existing.contract
  const penalty = existing.penalty
  // The part still owing — what Total amt due leaves out (or has inside it).
  const penaltyOwing = existing.penaltyBalance ?? penalty
  return (
    <Card title="Totals">
      <div
        className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5"
        data-testid="total-amt-due"
      >
        <p className="text-[12px] text-gray-600">Total amt due</p>
        <p
          className={`text-2xl font-semibold tracking-tight ${
            existing.totalDue < 0 ? 'text-red-600' : 'text-prominent-orange-800'
          }`}
        >
          {fmtMoney(existing.totalDue)}
        </p>
        <p className="text-[11px] text-gray-600">
          {existing.penaltyInDue
            ? `MI due ${fmtMoney(existing.miDue)} + penalty ${fmtMoney(penaltyOwing)}`
            : penaltyOwing > 0
              ? `MI due ${fmtMoney(existing.miDue)} · excl. penalty ${fmtMoney(penaltyOwing)}`
              : `MI due ${fmtMoney(existing.miDue)}`}
        </p>
      </div>
      <div
        className="mt-2 rounded-xl border border-prominent-purple-200 bg-prominent-purple-50 px-3.5 py-2.5"
        data-testid="total-amt-outstanding"
      >
        <p className="text-[12px] text-gray-600">Total amt outstanding</p>
        <p className="text-2xl font-semibold tracking-tight text-prominent-purple-800">
          {fmtMoney(existing.outstanding)}
        </p>
      </div>
      <dl className="mt-3 space-y-1">
        <Row label="Total payments" value={fmtMoney(existing.totalPayments)} />
        <Row label="Total penalty" value={fmtMoney(penalty)} />
        <Row label="Penalty balance" value={fmtMoney(penaltyOwing)} />
        <Row label="Total rebates" value={fmtMoney(existing.totalRebates)} />
        {vipCoupons > 0 && <Row label="VIP coupons" value={fmtMoney(vipCoupons)} />}
        <Row label="Total billings" value={fmtMoney(existing.totalBilling)} />
        <Row label="Required DP" value={fmtMoney(c.downPayment)} />
        <Row label="DP balance" value={fmtMoney(c.dpBalance)} />
      </dl>
    </Card>
  )
}

const PILL = {
  blue: 'bg-blue-50 text-blue-700',
  purple: 'bg-prominent-purple-100 text-prominent-purple-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-100 text-amber-800',
} as const

/** The little tag before a row's description, by what kind of event it is. */
function kindOf(description: string): { label: string; style: string } | null {
  if (description === 'Sale') return { label: 'Sale', style: PILL.blue }
  if (description === 'Required DP') return { label: 'Required DP', style: PILL.purple }
  if (description === 'Bill' || description.startsWith('Billing '))
    return { label: 'Bill', style: PILL.blue }
  if (
    description === 'Late Penalty' ||
    description === 'Penalty' ||
    description === 'Sheet penalty'
  )
    return { label: 'Penalty', style: PILL.amber }
  if (description === 'Rebate') return { label: 'Rebate', style: PILL.green }
  if (
    description === 'Down payment' ||
    description.startsWith('Payment') ||
    description.startsWith('Prior payments')
  )
    return { label: 'Payment', style: PILL.green }
  return null
}

const isPenaltyRow = (r: InstallmentLedgerRow) =>
  r.description === 'Late Penalty' ||
  r.description === 'Penalty' ||
  r.description === 'Sheet penalty'

/** The aging sheet's own penalty — a reference row, never charged. Told apart
 * from the "Late Penalty" rows a collection taken here charged. */
const isSheetPenalty = (r: InstallmentLedgerRow) => r.description === 'Sheet penalty'

function LedgerRows({
  rows,
  existing,
  matured,
}: {
  rows: InstallmentLedgerRow[]
  existing: ExistingLedgerSummary
  matured: boolean
}) {
  // A POS plan has no beginning-balance cut-off, so nothing to mark.
  const hasCutoff = existing.hasCutoff !== false
  const cutoff = new Date(existing.asOf).getTime()
  // The cut-off sits before the first row dated after it (or at the foot).
  const firstAfter = rows.findIndex((r) => new Date(r.date).getTime() > cutoff)
  const markerAt = !hasCutoff ? -1 : firstAfter === -1 ? rows.length : firstAfter

  // A display-only row (a Bill, the Billing lump, the penalty memo) is shown
  // but never added in — its amount is already in the Sale row.
  const sum = (pick: (r: InstallmentLedgerRow) => number) =>
    rows.filter((r) => !r.displayOnly).reduce((total, r) => total + pick(r), 0)

  const since = existing.billsSince.map((b) => b.date)
  const markerNote = matured
    ? `${existing.term} of ${existing.term} installments billed · no further bills to post`
    : `${existing.billedAtCutoff} of ${existing.term} installments billed at cut-off · ${
        since.length
          ? `${listDates(since)} billing${since.length === 1 ? '' : 's'} posted since`
          : 'no billings posted since'
      }`

  const marker = (
    <tr key="cutoff" data-testid="cutoff-marker">
      <td colSpan={10} className="px-0 py-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-dashed border-prominent-purple-300 bg-prominent-purple-50 px-3 py-1.5 text-[12px] text-prominent-purple-700">
          <span className="font-semibold">
            Beginning balance cut-off · {fmtDate(existing.asOf)}
          </span>
          <span>{markerNote}</span>
        </div>
      </td>
    </tr>
  )

  const body: ReactNode[] = []
  rows.forEach((row, i) => {
    if (i === markerAt) body.push(marker)
    const kind = kindOf(row.description)
    body.push(
      <tr
        key={i}
        className={isPenaltyRow(row) ? 'bg-amber-50' : 'hover:bg-gray-50'}
        data-testid={isPenaltyRow(row) ? 'penalty-row' : undefined}
      >
        <td className="whitespace-nowrap px-3 py-1.5 text-gray-700">{fmtDate(row.date)}</td>
        <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[13px] text-gray-600">
          <LedgerRef value={row.ref} link={row.refLink} fallback="—" />
        </td>
        <td className="whitespace-nowrap px-3 py-1.5 text-gray-600">
          {row.instLabel ?? (row.inst > 0 ? row.inst : '—')}
        </td>
        <td className="px-3 py-1.5">
          {/* No wrap: the pill stays on the left and a long description wraps
              beside it, rather than dropping under the pill. */}
          <span className="flex items-start gap-2">
            <LedgerNotePill note={row.note} />
            {kind && (
              <span
                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${kind.style}`}
              >
                {kind.label}
              </span>
            )}
            <span className="min-w-0 font-medium text-prominent-purple-900">
              {isSheetPenalty(row)
                ? 'Sheet penalty'
                : isPenaltyRow(row)
                  ? 'Penalty'
                  : row.description}
            </span>
            {isSheetPenalty(row) && (
              <span className="shrink-0 text-[11px] font-normal text-gray-500">reference only</span>
            )}
          </span>
        </td>
        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-gray-800">
          {row.debit > 0 ? fmtMoney(row.debit) : '—'}
        </td>
        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-emerald-700">
          {row.credit > 0 ? fmtMoney(row.credit) : '—'}
        </td>
        <td
          className={`whitespace-nowrap px-3 py-1.5 text-right tabular-nums ${
            row.due < 0
              ? 'text-red-600'
              : row.due > 0
                ? 'font-medium text-prominent-orange-800'
                : 'text-gray-800'
          }`}
        >
          {fmtMoney(row.due)}
        </td>
        <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums text-prominent-purple-900">
          {fmtMoney(row.outstanding)}
        </td>
        <PenaltyCell row={row} />
        <PenaltyBalanceCell row={row} />
      </tr>
    )
  })
  if (hasCutoff && markerAt === rows.length) body.push(marker)

  return (
    <Card title="Ledger" className="mt-3">
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-600">
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Ref</th>
              <th className="px-3 py-2">Inst.</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Debit</th>
              <th className="px-3 py-2 text-right">Credit</th>
              <th className="px-3 py-2 text-right">Due</th>
              <th className="px-3 py-2 text-right">Outstanding</th>
              <th className="px-3 py-2 text-right">Penalty</th>
              <th className="px-3 py-2 text-right">Penalty Bal.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{body}</tbody>
          <tfoot>
            <tr className="border-t-2 border-prominent-purple-100 bg-prominent-purple-50 font-semibold text-prominent-purple-900">
              <td className="px-3 py-2" colSpan={4}>
                Total
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                {fmtMoney(sum((r) => r.debit))}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                {fmtMoney(sum((r) => r.credit))}
              </td>
              <td className="px-3 py-2" />
              <td className="px-3 py-2" />
              <td className="px-3 py-2" />
              <td className="px-3 py-2" />
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  )
}
