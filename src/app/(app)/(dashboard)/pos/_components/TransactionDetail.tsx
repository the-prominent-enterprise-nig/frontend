'use client'

import { MANILA_TZ, formatManilaDate } from '@/src/libs/format/manila-date'
import { useState, useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useVoidRequests, useSubmitVoidRequest, useSessions } from '../_hooks/usePos'
import { drawerSessions } from '../_shared/drawer-sessions'
import Link from 'next/link'
import {
  X,
  Loader2,
  FileText,
  Clock,
  CheckCircle,
  XCircle,
  Undo2,
  Receipt,
  MapPin,
  PencilLine,
} from 'lucide-react'
import { getTransaction, getCustomerById, createTransaction } from '../_actions/pos-actions'
import type {
  PosPayment,
  PosTransaction,
  PosTransactionInvoice,
  PosVoidRequest,
} from '@/src/schema/pos'
import { isRefundPendingApproval } from '@/src/schema/pos'
import { usePosBranchContext } from '@/src/stores/pos-branch-context.store'
import { usePosPendingRefundStore } from '@/src/stores/pos-pending-refund.store'
import { PosDateTime } from './PosDate'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { type SessionUser, can, canAccessModule } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { showToast } from '@/src/components/ui/toast'
import { XDealBadge } from '@/src/components/pos/XDealBadge'
import PosExceptionPanel from '@/src/components/common/PosExceptionPanel'
import { deliveryFeeReceiptTenderLabel, qrTenderLabel } from '../checkout/_utils/delivery'
import { outputVatLabel } from '@/src/libs/tax/output-vat'
import { TaxOverrideSummary } from '@/src/components/accounting/TaxOverride'
import { saleDocNo } from '@/src/libs/format/saleDocNo'
import { saleBranchLabel, saleTerminal } from '@/src/libs/format/locationLabel'
import { useOwnerEdit } from '@/src/components/accounting/EditReasonSection'
import {
  CASH_RECEIPTS_JOURNAL_EDIT,
  RECORDED_SALES_EDIT,
} from '@/src/libs/guards/explicit-only-permissions'
import { useMe } from '@/src/hooks/useMe'
import { isHeadOffice } from '@/src/libs/guards/permission'
import { ClosedInvoiceEditModal } from './accounting-edit/ClosedInvoiceEditModal'
import {
  AgentInput,
  EditEntryBar,
  InvoiceDateInput,
  LineAmountInput,
  LinePriceUseInput,
  useEditEntryForm,
  type AmountField,
  type EditEntryForm,
} from './EditEntry'

function formatCurrency(n: number) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)
}

const voidReqStatusColor: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
}

const voidReqStatusIcon: Record<string, React.ReactNode> = {
  pending: <Clock size={13} />,
  approved: <CheckCircle size={13} />,
  rejected: <XCircle size={13} />,
}

export function TransactionDetail({
  transaction: summary,
  session,
  onClose,
  canVoid,
  canRefund,
  onVoid,
  onRefunded,
  variant = 'modal',
}: {
  transaction: PosTransaction
  session: SessionUser
  onClose: () => void
  canVoid?: boolean
  canRefund?: boolean
  onVoid?: () => void
  onRefunded?: () => void
  /** 'full' is the Transactions screen's view of one sale (Ticket #24, NIG's
   * mockup): a wide modal over the list, with the Sale / Account details /
   * Agent and credit cards. 'modal' is the compact overlay Customer 360 and
   * the POS dashboard still open. */
  variant?: 'modal' | 'full'
}) {
  const canRequestVoid = can(session, POS_PERMISSIONS.TRANSACTIONS_VOID)
  const isFull = variant === 'full'
  // In the full view each section is its own bordered card, titled above it
  // (NIG's mockup); in the compact modal they are plain blocks.
  const card = 'rounded-xl border border-gray-200 bg-white px-5 py-4'
  const section = (modalClass: string): string => (isFull ? card : modalClass)

  const { data: detailRes, isLoading: detailLoading } = useQuery({
    queryKey: ['pos-transaction', summary.id],
    queryFn: () => getTransaction(summary.id),
    staleTime: 60 * 1000,
  })
  const tx: PosTransaction = detailRes?.data ?? summary

  const { data: customerRes } = useQuery({
    queryKey: ['pos-transaction-customer', tx.customerId],
    queryFn: () => getCustomerById(tx.customerId!),
    enabled: !!tx.customerId,
    staleTime: 5 * 60 * 1000,
  })
  const customerName = customerRes?.data
    ? customerRes.data.name ||
      `${customerRes.data.firstName ?? ''} ${customerRes.data.lastName ?? ''}`.trim() ||
      null
    : null

  const [activeTab, setActiveTab] = useState<'details' | 'void-requests'>('details')
  const [showRefund, setShowRefund] = useState(false)
  const isRefundable = tx.transactionType === 'sale' && tx.status === 'completed'
  // Docket #49 — "Edit entry" beside Refund, in the Transactions screen's view
  // of a sale: the Business Owner or Sales Admin Clerk (pos:recorded-sales:edit)
  // changes the Invoice Date, Agent, Credit, Commission and SMI for the POS
  // Sales Report only. No reason is asked; the audit log keeps what each field
  // read before and after.
  const canEditEntry = useOwnerEdit(RECORDED_SALES_EDIT) && isFull && tx.transactionType === 'sale'
  const editEntry = useEditEntryForm(tx)
  // NIG 2026-12-01 (Scenario D): Accounting at Head Office edits a closed
  // invoice's number, date and payment method — written through to the books.
  // Beside "Edit entry", which only feeds the Sales Report.
  const { data: me } = useMe()
  const canAccountingEdit =
    isFull &&
    !!me &&
    isHeadOffice(me) &&
    can(me, CASH_RECEIPTS_JOURNAL_EDIT) &&
    tx.transactionType === 'sale' &&
    tx.status === 'completed'
  const [accountingEditOpen, setAccountingEditOpen] = useState(false)
  const editing = canEditEntry && editEntry.editing
  // Price Used, Credit, CM and SMI show on every sale type; only the full view
  // has room. CM and SMI are the agent's pay, so they follow the card's gate.
  const showUnitFigures = isFull
  const canSeeCommission = tx.accountSummary?.commission != null || tx.saleCommission != null
  const showCommissionFigures = showUnitFigures && canSeeCommission
  // What the sale recorded per item row (Docket #49, Nov 16), and what Edit
  // entry put on each row for the Sales Report.
  const lineCredits =
    tx.lineFigures?.credits ??
    tx.accountSummary?.lineCredits ??
    noAccountFigures(tx)?.lineCredits ??
    {}
  const lineCommissions = tx.lineFigures?.commissions ?? tx.accountSummary?.lineCommissions ?? null
  const lineSmis = tx.lineFigures?.smis ?? tx.accountSummary?.lineSmis ?? null
  const lineEdits = tx.reportEdit?.lines ?? {}
  // Escape closes the full view, as the × does — not while Edit entry or the
  // Refund pop-up is open (Cancel / their own close handle those).
  useEffect(() => {
    if (!isFull) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !editing && !showRefund) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFull, editing, showRefund, onClose])
  // Edit entry opens with the modal scrolled up to the first box to edit (the
  // Invoice Date), the cursor in it: Edit entry sits at the very bottom.
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!editing) return
    const first = dialogRef.current?.querySelector<HTMLInputElement>(
      '[data-testid="edit-entry-invoice-date"]'
    )
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    first?.focus({ preventScroll: true })
  }, [editing])

  const { data: voidReqRes, isLoading: voidReqLoading } = useVoidRequests(tx.id)
  const voidRequests: PosVoidRequest[] = voidReqRes?.data ?? []
  const hasPendingRequest = voidRequests.some((r) => r.status === 'pending')

  const submitVoidMutation = useSubmitVoidRequest()
  const [voidReason, setVoidReason] = useState('')
  const [submitErr, setSubmitErr] = useState('')
  const [submitSuccess, setSubmitSuccess] = useState(false)

  async function handleSubmitVoidRequest(): Promise<void> {
    setSubmitErr('')
    const res = await submitVoidMutation.mutateAsync({
      transactionId: tx.id,
      input: { reason: voidReason, requestType: 'void' },
    })
    if (!res.success) {
      setSubmitErr(res.error ?? 'Failed to submit void request')
      return
    }
    setVoidReason('')
    setSubmitSuccess(true)
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/30"
        onClick={() => !(isFull && editing) && onClose()}
      />
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${isFull ? 'pointer-events-none' : ''}`}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`transaction-title-${tx.id}`}
          data-testid={isFull ? 'transaction-modal' : undefined}
          className={
            isFull
              ? 'pointer-events-auto relative w-full max-w-6xl max-h-[92vh] space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl sm:p-8'
              : 'relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl'
          }
        >
          <button
            onClick={onClose}
            aria-label="Close"
            className={`absolute z-10 text-gray-400 hover:text-gray-700 ${isFull ? 'right-6 top-6 sm:right-8 sm:top-8' : 'right-4 top-4'}`}
          >
            <X size={18} />
          </button>
          <div
            className={
              isFull
                ? 'grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-1 pr-10'
                : ''
            }
          >
            {/* Lead with the Sales Invoice No. (or the Delivery Receipt No. on a
              DR sale, which is stored here too and labelled in the rows
              below) — that's the document anyone looking this up actually
              has in hand. Falls back to the internal transaction number for
              rows without one (refunds, and sales predating the
              required-SI rule). */}
            <h2
              id={`transaction-title-${tx.id}`}
              className={
                isFull
                  ? 'col-start-1 row-start-1 text-2xl font-bold text-gray-900'
                  : 'mb-1 text-lg font-bold text-gray-900'
              }
            >
              {tx.salesInvoiceNumber ?? tx.transactionNumber}
            </h2>
            <div
              className={
                isFull ? 'contents' : 'mb-4 flex flex-wrap items-center justify-between gap-3'
              }
            >
              <p
                className={`flex items-center gap-2 text-sm text-gray-500 capitalize ${isFull ? 'col-start-1 row-start-2' : ''}`}
              >
                {tx.transactionType} · {tx.status}
                {tx.isXDeal && <XDealBadge reference={tx.xDealReference} />}
              </p>
              {/* Client-requested: the receipt is where someone notices a
                figure they want to trace, and until now there was no way
                through to the customer's ledger from here at all — for a
                cash sale or an installment one. Narrowed to this sale by
                `txn:`, the one key a receipt can produce: this screen knows
                the transaction but not whether it became an installment
                account, a charge invoice or neither. */}
              {/* Scenario 59 — this hardcoded /crm/ and so bounced a Cashier
                off /403 for a role that can't open the `crm` module,
                even though the ledger DATA is readable
                to them (crm:customers:read). POS has had its own read-only
                /pos/customers/:id/ledger since the customer-view parity
                work; this link never got pointed at it.

                Resolved from the session rather than a scope prop, because
                this modal is opened from CRM (Customer360), the POS
                dashboard and the POS transactions list — sending the viewer
                wherever they can actually open is right in all three, and
                needs no change at any call site. */}
              {tx.customerId && (
                <Link
                  href={`${
                    canAccessModule(session, 'crm') ? '/crm/customers' : '/pos/customers'
                  }/${tx.customerId}/ledger?transactionId=txn:${tx.id}`}
                  className={
                    isFull
                      ? 'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 col-start-2 row-span-2 row-start-1 justify-self-start'
                      : 'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-medium text-prominent-orange-700 hover:bg-gray-50'
                  }
                >
                  {!isFull && <Receipt size={13} />}
                  View customer ledger →
                </Link>
              )}
            </div>
          </div>

          {/* Tab switcher */}
          <div className={`flex gap-1 rounded-lg bg-gray-100 p-1 ${isFull ? '' : 'mb-4'}`}>
            <button
              onClick={() => setActiveTab('details')}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'details'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Details
            </button>
            <button
              onClick={() => setActiveTab('void-requests')}
              className={`relative flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'void-requests'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Void Requests
              {hasPendingRequest && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-yellow-400" />
              )}
            </button>
          </div>

          {/* ── Details tab ── */}
          {activeTab === 'details' && (
            <>
              {isFull && (
                <SaleAccountCards
                  tx={tx}
                  customerName={customerName}
                  card={card}
                  canSeeCommission={canSeeCommission}
                  edit={editing ? editEntry : null}
                />
              )}
              <div className={isFull ? '' : 'mb-4'}>
                <p
                  className={
                    isFull ? sectionTitle : 'mb-2 text-xs font-semibold uppercase text-gray-500'
                  }
                >
                  Items{isFull && tx.lines ? ` (${unitsLabel(tx.lines)})` : ''}
                </p>
                {detailLoading ? (
                  <div className="space-y-2">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="flex animate-pulse gap-3">
                        <div className="h-3.5 w-1/2 rounded bg-gray-200" />
                        <div className="h-3.5 w-8 rounded bg-gray-200" />
                        <div className="ml-auto h-3.5 w-16 rounded bg-gray-200" />
                      </div>
                    ))}
                  </div>
                ) : tx.lines && tx.lines.length > 0 ? (
                  <div className={isFull ? 'overflow-x-auto' : ''}>
                    <table
                      className={`w-full table-fixed text-sm ${
                        isFull ? (showCommissionFigures ? 'min-w-[820px]' : 'min-w-[640px]') : ''
                      }`}
                    >
                      <thead>
                        <tr
                          className={
                            isFull
                              ? 'border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500'
                              : 'border-b text-left text-xs text-gray-500'
                          }
                        >
                          <th className={isFull ? 'w-auto pb-2' : 'w-auto pb-1'}>Item</th>
                          {showUnitFigures && (
                            <th className={`${editing ? 'w-44' : 'w-28'} pb-2 pl-2 text-center`}>
                              <span className={unitFigureHeader}>Price Used</span>
                            </th>
                          )}
                          <th className="w-12 pb-1 pl-2 text-right">Qty</th>
                          <th className="w-28 pb-1 pl-2 text-right">Unit Price</th>
                          <th className="w-28 pb-1 pl-2 text-right">Total</th>
                          {showUnitFigures && (
                            <th className="w-32 pb-2 pl-2 text-right">
                              <span className={`${unitFigureHeader} block`}>Credit</span>
                            </th>
                          )}
                          {showCommissionFigures && (
                            <>
                              <th className="w-28 pb-2 pl-2 text-right">CM</th>
                              <th className="w-28 pb-2 pl-2 text-right">SMI</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {tx.lines.map((l, i) => (
                          <tr key={l.id}>
                            <td
                              className={
                                isFull
                                  ? 'py-3 pr-2 font-medium text-gray-900'
                                  : 'py-1.5 pr-2 text-gray-800'
                              }
                            >
                              {l.itemName}
                              {l.serialNumber && (
                                <p
                                  className={
                                    isFull
                                      ? 'mt-0.5 text-[11px] font-normal text-purple-500'
                                      : 'font-mono text-[10px] text-purple-500'
                                  }
                                >
                                  SN: {l.serialNumber}
                                  {l.secondarySerialNumber && ` / ${l.secondarySerialNumber}`}
                                </p>
                              )}
                            </td>
                            {showUnitFigures && (
                              <td className="py-3 pl-2 text-center">
                                {editing ? (
                                  <LinePriceUseInput form={editEntry} lineId={l.id} row={i + 1} />
                                ) : (
                                  <>
                                    {l.priceUseName && (
                                      <span
                                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${priceUseTone(l.priceUseName)}`}
                                      >
                                        {l.priceUseName}
                                      </span>
                                    )}
                                    {lineEdits[l.id]?.priceUseName && (
                                      <span
                                        data-testid="line-edit-note"
                                        title="In Sales Report"
                                        className={`mt-1 block rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-prominent-purple-300 ${priceUseTone(lineEdits[l.id].priceUseName ?? '')}`}
                                      >
                                        {lineEdits[l.id].priceUseName}
                                      </span>
                                    )}
                                  </>
                                )}
                              </td>
                            )}
                            <td className="py-1.5 pl-2 text-right text-gray-600">{l.quantity}</td>
                            <td className="py-1.5 pl-2 text-right text-gray-600">
                              {formatCurrency(l.unitPrice)}
                            </td>
                            <td
                              className={`py-1.5 pl-2 text-right text-gray-900 ${isFull ? 'font-semibold' : 'font-medium'}`}
                            >
                              {formatCurrency(l.lineTotal)}
                            </td>
                            {showUnitFigures && (
                              <td className="py-1.5 pl-2 text-right text-gray-600">
                                {editing ? (
                                  <LineAmountInput
                                    form={editEntry}
                                    lineId={l.id}
                                    row={i + 1}
                                    field="credit"
                                    label="Credit"
                                  />
                                ) : (
                                  <LineFigure
                                    recorded={lineCredits[l.id]}
                                    edited={lineEdits[l.id]?.credit}
                                  />
                                )}
                              </td>
                            )}
                            {showCommissionFigures && (
                              <>
                                <td className="py-1.5 pl-2 text-right text-gray-600">
                                  {editing ? (
                                    <LineAmountInput
                                      form={editEntry}
                                      lineId={l.id}
                                      row={i + 1}
                                      field="commission"
                                      label="CM"
                                    />
                                  ) : (
                                    <LineFigure
                                      recorded={lineCommissions?.[l.id]}
                                      edited={lineEdits[l.id]?.commission}
                                    />
                                  )}
                                </td>
                                <td className="py-1.5 pl-2 text-right text-gray-600">
                                  {editing ? (
                                    <LineAmountInput
                                      form={editEntry}
                                      lineId={l.id}
                                      row={i + 1}
                                      field="smi"
                                      label="SMI"
                                    />
                                  ) : (
                                    <LineFigure
                                      recorded={lineSmis?.[l.id]}
                                      edited={lineEdits[l.id]?.smi}
                                    />
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">No items found.</p>
                )}
                {!editing && Object.keys(lineEdits).length > 0 && (
                  <p className="mt-2 text-xs text-gray-500">
                    <span className="font-semibold text-prominent-purple-700">Purple</span> figures
                    are what the Sales Report shows for that item.
                  </p>
                )}
              </div>

              {/* Scenario 71 — a price override / typed terms / waived credit
                  application, with its reason and note. */}
              {tx.exception && <PosExceptionPanel exception={tx.exception} />}

              <div
                className={
                  isFull ? 'space-y-1 px-1 text-sm' : 'rounded-xl bg-gray-50 p-4 text-sm space-y-1'
                }
              >
                <Row label="Subtotal" value={formatCurrency(tx.subtotal)} />
                {(() => {
                  const scPwd = tx.scPwdDiscountTotal ?? 0
                  const otherDiscount = tx.discountTotal - scPwd
                  return (
                    <>
                      {otherDiscount > 0 && (
                        <Row label="Discount" value={`-${formatCurrency(otherDiscount)}`} />
                      )}
                      {tx.scPwdDiscountType && scPwd > 0 && (
                        <Row
                          label={`${tx.scPwdDiscountType} Discount (${tx.scPwdName ?? ''} / ${tx.scPwdIdNumber ?? ''})`}
                          value={`-${formatCurrency(scPwd)}`}
                        />
                      )}
                    </>
                  )
                })()}
                {/* BIR CAS: all 4 VAT labels always shown when breakdown exists, even at ₱0.00 */}
                {tx.vatableAmount != null ||
                tx.vatExemptAmount != null ||
                tx.zeroRatedAmount != null ? (
                  <>
                    <Row
                      label="VATable Sales (12%)"
                      value={formatCurrency(tx.vatableAmount ?? 0)}
                      muted
                    />
                    <Row
                      label="VAT-Exempt Sales"
                      value={formatCurrency(tx.vatExemptAmount ?? 0)}
                      muted
                    />
                    <Row
                      label="Zero-Rated Sales"
                      value={formatCurrency(tx.zeroRatedAmount ?? 0)}
                      muted
                    />
                    <Row label="VAT Amount (12%)" value={formatCurrency(tx.taxTotal)} muted />
                  </>
                ) : tx.taxTotal > 0 ? (
                  <Row label="Tax" value={formatCurrency(tx.taxTotal)} />
                ) : null}
                {/* Scenario 69 Part F — how the sale was classified for output VAT,
                    and for a zero-rated or exempt one the document it rests on and
                    who approved it. */}
                {tx.outputVatCode && (
                  <Row label="VAT treatment" value={outputVatLabel(tx.outputVatCode)} muted />
                )}
                {tx.taxExemptionRef && (
                  <Row label="Certificate / reference" value={tx.taxExemptionRef} muted />
                )}
                {tx.outputVatApprovedBy && (
                  <Row
                    label="VAT approved by"
                    value={tx.outputVatApprovedByName ?? 'Manager'}
                    muted
                  />
                )}
                {/* Scenario 69 Part I — the class changed from its default, and why.
                    Held back until the full transaction is in: the list row this
                    opens with has no names, and "Someone" would flash first. */}
                {!detailLoading && tx.taxOverride && tx.taxOverride.length > 0 && (
                  <div className="py-1">
                    <TaxOverrideSummary entries={tx.taxOverride} testId="sale-override-summary" />
                  </div>
                )}
                {/* On the page these three are in the Sale and Agent cards above. */}
                {!isFull && tx.session?.terminal?.branch?.name && (
                  <Row
                    label="Branch"
                    value={saleBranchLabel(saleTerminal(tx)) ?? tx.session.terminal.branch.name}
                  />
                )}
                {!isFull && customerName && <Row label="Customer" value={customerName} />}
                {!isFull && tx.sellingAgent && (
                  <Row label="Selling Agent" value={tx.sellingAgent.name} />
                )}
                {tx.deliveryReceiptNumber && (
                  <Row label="Delivery Receipt No." value={tx.deliveryReceiptNumber} />
                )}
                {tx.isXDeal && tx.xDealReference && (
                  <Row label="X-Deal Reference" value={tx.xDealReference} />
                )}
                {!isFull && (
                  <div className="border-t border-gray-200 pt-2">
                    <Row label="Total" value={formatCurrency(tx.totalAmount)} bold />
                  </div>
                )}
              </div>
              {/* NIG's mockup: the Total on its own grey bar. */}
              {isFull && (
                <div
                  className="flex items-center justify-between rounded-xl bg-gray-50 px-5 py-4 text-base font-bold text-gray-900"
                  data-testid="transaction-total"
                >
                  <span>Total</span>
                  <span>{formatCurrency(tx.totalAmount)}</span>
                </div>
              )}

              {/* Docket NIG #123 — part of the total, but not money received. */}
              {Number(tx.vipCouponAmount ?? 0) > 0 && (
                <div
                  className={`flex justify-between gap-2 text-sm ${isFull ? '' : 'mt-3'}`}
                  data-testid="transaction-vip-coupon"
                >
                  <span className="text-gray-900">
                    VIP Coupon
                    {tx.vipCouponSerial?.serial && (
                      <span className="mt-0.5 block font-mono text-xs text-gray-500">
                        {tx.vipCouponSerial.serial}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-medium text-green-700">
                    −{formatCurrency(Number(tx.vipCouponAmount))}
                  </span>
                </div>
              )}

              {tx.payments && tx.payments.length > 0 && (
                <div className={isFull ? '' : 'mt-4'}>
                  <p
                    className={
                      isFull ? sectionTitle : 'mb-2 text-xs font-semibold uppercase text-gray-500'
                    }
                  >
                    Payments
                  </p>
                  {tx.payments.map((p) => (
                    <div key={p.id} className="flex justify-between gap-2 py-1 text-sm">
                      <span className={isFull ? 'text-gray-900' : 'capitalize text-gray-600'}>
                        {/* An installment sale's payment at the counter is its
                            downpayment (the mockup's "Downpayment · Cash"). */}
                        {isFull && tx.accountSummary && 'Downpayment · '}
                        <span className="capitalize">
                          {p.paymentMethod === 'qr'
                            ? qrTenderLabel(p.paymentMethodOption?.name)
                            : p.paymentMethod.replace('_', ' ')}
                        </span>
                        {p.referenceNumber && (
                          <span
                            className={
                              isFull
                                ? 'mt-0.5 block text-xs normal-case text-gray-500'
                                : 'block font-mono text-[10px] normal-case text-gray-400'
                            }
                          >
                            {isFull ? 'Reference #' : 'CR#'} {p.referenceNumber}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium text-gray-900">
                        {formatCurrency(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Scenario 66 — who and where, and the delivery fee on its own
                  collection receipt: below the Total and the Payments,
                  neither of which ever includes it. */}
              {tx.deliverTo && (
                <div
                  className={`${section('mt-4')} space-y-1 text-sm`}
                  data-testid="transaction-delivery"
                >
                  <p className="mb-2 text-xs font-semibold uppercase text-gray-500">Delivery</p>
                  <Row label="Deliver to" value={tx.deliverTo} />
                  {/* Its own two-line layout: a full address is too long for
                      Row's label-left / value-right line and ran into the label. */}
                  {tx.deliveryAddress && (
                    <div className="text-gray-600">
                      <span>Address</span>
                      <p className="mt-0.5 flex items-start gap-1.5 rounded-lg bg-gray-50 px-2.5 py-1.5 text-[13px] leading-snug text-gray-700">
                        <MapPin size={13} className="mt-0.5 shrink-0 text-gray-400" />
                        <span>{tx.deliveryAddress}</span>
                      </p>
                    </div>
                  )}
                  {Number(tx.deliveryFee ?? 0) > 0 ? (
                    <>
                      <Row label="Delivery fee" value={formatCurrency(Number(tx.deliveryFee))} />
                      {tx.deliveryFeeCollectionReceipt &&
                        deliveryFeeReceiptTenderLabel(tx.deliveryFeeCollectionReceipt) && (
                          <Row
                            label="Paid with"
                            value={deliveryFeeReceiptTenderLabel(tx.deliveryFeeCollectionReceipt)!}
                            muted
                          />
                        )}
                      {tx.deliveryFeeReferenceNumber && (
                        <Row
                          label="Delivery fee CR#"
                          value={
                            tx.deliveryFeeCollectionReceipt?.cancelledAt
                              ? `${tx.deliveryFeeReferenceNumber} (cancelled)`
                              : tx.deliveryFeeReferenceNumber
                          }
                          muted
                        />
                      )}
                    </>
                  ) : (
                    <Row label="Delivery fee" value="Free delivery" muted />
                  )}
                </div>
              )}

              {/* Scenario 23 Gap 1 — invoice(s) this transaction produced,
                  one row per invoice (developer-confirmed UI convention). A
                  charge sale has exactly one; an installment sale has one
                  per financing term used — NOT one per due date. Scenario 47
                  made a whole installment sale one receivable, so the dues
                  are InstallmentScheduleLine rows hanging off it, not
                  invoices of their own. */}
              {tx.invoices && tx.invoices.length > 0 && (
                <div className={section('mt-4')}>
                  <p className="mb-2 text-xs font-semibold uppercase text-gray-500">
                    {tx.invoices.some((inv) => inv.source !== 'charge')
                      ? 'Statement of Account'
                      : 'Invoices'}
                  </p>
                  <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                    {tx.invoices.map((inv) => {
                      const rowClass = 'flex items-center justify-between gap-2 px-3 py-2 text-sm'
                      const content = (
                        <>
                          <div>
                            <p className="font-mono text-xs text-gray-700">{inv.invoiceNumber}</p>
                            <p className="text-[11px] text-gray-400">
                              {inv.source === 'charge'
                                ? 'Charge invoice'
                                : installmentInvoiceLabel(inv)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900">
                              {formatCurrency(inv.totalAmount)}
                            </span>
                            <InvoiceStatusBadge status={inv.status} />
                          </div>
                        </>
                      )
                      // A due opens on the Collections screen (same deep link as
                      // Customer 360's plan modal) so it can be paid from here.
                      return inv.scheduleId && tx.customerId ? (
                        <Link
                          key={inv.id}
                          href={`/pos/collections?${new URLSearchParams({
                            customerId: tx.customerId,
                            customerName: customerName ?? '',
                            scheduleId: inv.scheduleId,
                          }).toString()}`}
                          className={`${rowClass} hover:bg-gray-50`}
                        >
                          {content}
                        </Link>
                      ) : (
                        <div key={inv.id} className={rowClass}>
                          {content}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {editing && <EditEntryBar form={editEntry} card={isFull ? card : ''} />}

              {!editing && ((canRefund && isRefundable) || canEditEntry || canAccountingEdit) && (
                <div className={`flex gap-2 ${isFull ? '' : 'mt-4'}`}>
                  {canRefund && isRefundable && (
                    <button
                      onClick={() => setShowRefund(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-medium text-orange-700 hover:bg-orange-100"
                    >
                      <Undo2 size={12} />
                      Refund
                    </button>
                  )}
                  {canEditEntry && (
                    <button
                      onClick={editEntry.start}
                      className="flex items-center gap-1.5 rounded-lg border border-prominent-purple-200 bg-prominent-purple-50 px-4 py-2 text-sm font-medium text-prominent-purple-700 hover:bg-prominent-purple-100"
                    >
                      <PencilLine size={12} />
                      Edit entry
                    </button>
                  )}
                  {canAccountingEdit && (
                    <button
                      onClick={() => setAccountingEditOpen(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                    >
                      <PencilLine size={12} />
                      Edit invoice (Accounting)
                    </button>
                  )}
                </div>
              )}
              {canAccountingEdit && (
                <ClosedInvoiceEditModal
                  tx={tx}
                  open={accountingEditOpen}
                  onClose={() => setAccountingEditOpen(false)}
                />
              )}
            </>
          )}

          {/* ── Void Requests tab ── */}
          {activeTab === 'void-requests' && (
            <div className={`space-y-3 ${isFull ? card : ''}`}>
              {voidReqLoading ? (
                <div className="space-y-3 py-2">
                  {[...Array(2)].map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-gray-100" />
                  ))}
                </div>
              ) : voidRequests.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-gray-400">
                  <FileText size={32} strokeWidth={1} />
                  <p className="text-sm">No void requests yet.</p>
                </div>
              ) : (
                voidRequests.map((req) => (
                  <div key={req.id} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-800">{req.reason}</p>
                        {req.reviewNotes && (
                          <p className="mt-1 text-xs text-gray-500 italic">
                            Reviewer note: {req.reviewNotes}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-gray-400">
                          Submitted <PosDateTime iso={req.createdAt} />
                        </p>
                      </div>
                      <span
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${voidReqStatusColor[req.status]}`}
                      >
                        {voidReqStatusIcon[req.status]}
                        {req.status}
                      </span>
                    </div>
                  </div>
                ))
              )}

              {/* Submit form — only for completed transactions with no pending request */}
              {canRequestVoid &&
                tx.status === 'completed' &&
                !hasPendingRequest &&
                !submitSuccess && (
                  <div className="rounded-xl border border-gray-200 p-4">
                    <p className="mb-3 text-xs font-semibold uppercase text-gray-500">
                      Request Void
                    </p>
                    <textarea
                      className="input w-full resize-none"
                      placeholder="Reason for void request…"
                      rows={3}
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                    />
                    {submitErr && <p className="mt-2 text-xs text-red-600">{submitErr}</p>}
                    <button
                      onClick={handleSubmitVoidRequest}
                      disabled={submitVoidMutation.isPending || !voidReason.trim()}
                      className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {submitVoidMutation.isPending ? 'Submitting…' : 'Submit Void Request'}
                    </button>
                  </div>
                )}

              {submitSuccess && (
                <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
                  Void request submitted — pending manager review.
                </p>
              )}

              {hasPendingRequest && (
                <p className="rounded-lg bg-yellow-50 px-4 py-3 text-xs text-yellow-700">
                  A void request is already pending manager review.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {showRefund && (
        <RefundModal
          transaction={tx}
          session={session}
          onClose={() => setShowRefund(false)}
          onSubmitted={() => {
            setShowRefund(false)
            onRefunded?.()
            onClose()
          }}
        />
      )}
    </>
  )
}

/** Full-transaction refund — the only refund flow this queue currently
 * supports; per-line/partial refunds are a future enhancement. Posts a
 * `transactionType: 'refund'` transaction against the current cashier's open
 * session, referencing the original sale via `originalTransactionId`. Under
 * the new unified ReturnRefundRequest model this always defers to manager
 * approval instead of completing instantly. */
function RefundModal({
  transaction,
  session,
  onClose,
  onSubmitted,
}: {
  transaction: PosTransaction
  session: SessionUser
  onClose: () => void
  onSubmitted: () => void
}) {
  const { branchId } = usePosBranchContext()
  const { data: openSessionsRes, isLoading: sessionsLoading } = useSessions({
    status: 'open',
    branchId: branchId ?? undefined,
  })
  const openSessions = drawerSessions(openSessionsRes?.data)

  const [sessionId, setSessionId] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  // Docket NIG #104
  const paidByDeposit = (transaction.payments ?? [])
    .filter((p) => p.paymentMethod === 'customer_deposit')
    .reduce((sum, p) => sum + Number(p.amount), 0)

  useEffect(() => {
    if (!sessionId && openSessions.length === 1) setSessionId(openSessions[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSessions.length])

  async function handleSubmit() {
    if (!sessionId) {
      setError('Select an open POS session to post the refund against.')
      return
    }
    if (!reason.trim()) {
      setError('A reason for the refund is required.')
      return
    }
    setSubmitting(true)
    setError('')

    const lines = (transaction.lines ?? []).map((l) => ({
      itemId: l.itemId,
      itemName: l.itemName,
      sku: l.sku ?? undefined,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountAmount: l.discountAmount,
      taxAmount: l.taxAmount,
      notes: l.notes ?? undefined,
    }))

    const res = await createTransaction({
      sessionId,
      transactionType: 'refund',
      originalTransactionId: transaction.id,
      customerId: transaction.customerId ?? undefined,
      subtotal: transaction.subtotal,
      totalAmount: transaction.totalAmount,
      discountAmount: transaction.discountTotal,
      taxAmount: transaction.taxTotal,
      currency: transaction.currency,
      reason: reason.trim(),
      lines,
    })

    if (!res.success || !res.data) {
      setError(res.error ?? 'Failed to submit refund.')
      setSubmitting(false)
      return
    }

    if (isRefundPendingApproval(res.data)) {
      const { returnRefundRequestId, sessionId: refundSessionId } = res.data
      const itemNameSummary =
        transaction.lines && transaction.lines.length === 1
          ? transaction.lines[0].itemName
          : `${saleDocNo(transaction)} (${transaction.lines?.length ?? 0} items)`

      usePosPendingRefundStore.getState().add({
        returnRefundRequestId,
        itemName: itemNameSummary,
        totalAmount: transaction.totalAmount,
        submittedAt: new Date().toISOString(),
        sessionId: refundSessionId,
        submittedByUserId: session.id,
      })

      showToast({
        title: 'Refund submitted',
        description: `${saleDocNo(transaction)} — pending manager approval before funds are released.`,
        status: 'info',
      })
      setSubmitting(false)
      onSubmitted()
      return
    }

    // Defensive fallback — the unified model always defers refunds to
    // approval, but if a completed transaction ever comes back, don't strand
    // the cashier on a stuck "submitting" state.
    showToast({ title: 'Refund completed', status: 'success' })
    setSubmitting(false)
    onSubmitted()
  }

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/30" onClick={() => !submitting && onClose()} />
      <div className="fixed inset-0 z-51 flex items-center justify-center p-4">
        <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-100">
              <Undo2 size={18} className="text-orange-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Refund Transaction</h2>
              <p className="font-mono text-xs text-gray-500">{saleDocNo(transaction)}</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-500">
              Refunds the full amount of this transaction (
              {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(
                transaction.totalAmount
              )}
              ). Submitting creates a return/refund request — funds are released only after a
              manager approves it.
              {Number(transaction.vipCouponAmount ?? 0) > 0 && (
                <p className="mt-1 font-semibold text-amber-700" data-testid="refund-vip-coupon">
                  {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(
                    Number(transaction.vipCouponAmount)
                  )}{' '}
                  of it was a VIP coupon: the coupon goes back to the customer, not cash.
                </p>
              )}
            </div>
            {paidByDeposit > 0 && (
              <p
                className="rounded-xl border border-green-200 bg-green-50 p-3 text-xs font-medium text-green-800"
                data-testid="refund-to-deposit-note"
              >
                {formatCurrency(paidByDeposit)} was paid from the customer&apos;s deposit and goes
                back to it. Don&apos;t hand it out in cash.
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">
                Post refund against session
              </label>
              {sessionsLoading ? (
                <Skeleton className="h-9 w-full rounded-lg" />
              ) : openSessions.length === 0 ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                  No open POS session found for this branch. Open a session before processing a
                  refund.
                </p>
              ) : (
                <select
                  className="select w-full"
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  disabled={submitting}
                >
                  <option value="">Select a session…</option>
                  {openSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {(s.terminal?.name ?? s.terminal?.terminalCode ?? 'Terminal') +
                        (s.cashier?.name ? ` · ${s.cashier.name}` : '')}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">
                Reason <span className="text-red-500">*</span>
              </label>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
                placeholder="e.g. Customer returned item"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
          )}

          <div className="mt-5 flex justify-end gap-3">
            <button
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={submitting || !sessionId}
              className="flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Submitting…
                </>
              ) : (
                'Submit Refund Request'
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/** A Field while Edit entry is open: its label over an input (a block, not a
 * paragraph, so a picker can sit in it). */
function EditField({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-gray-500">{label}</p>
      {children}
    </div>
  )
}

function Field({
  label,
  value,
  reportValue,
  testId,
}: {
  label: string
  value: React.ReactNode
  /** Docket #49: what Edit entry changed this to, for the Sales Report only.
   * Shows as a second figure under the recorded one. */
  reportValue?: string | null
  testId?: string
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 break-words text-base font-semibold text-gray-900" data-testid={testId}>
        {value}
      </p>
      {reportValue && (
        <p
          className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold text-gray-900"
          data-testid="report-edit-note"
        >
          <span className="break-words">{reportValue}</span>
          <span className="rounded-full bg-prominent-purple-50 px-2 py-0.5 text-[11px] font-semibold text-prominent-purple-700">
            In Sales Report
          </span>
        </p>
      )}
    </div>
  )
}

function CardGrid({
  title,
  card,
  children,
}: {
  title: string
  card: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section>
      <p className={sectionTitle}>{title}</p>
      <div className={`${card} grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3`}>{children}</div>
    </section>
  )
}

/** A section's small heading, above its card (NIG's mockup). */
const sectionTitle = 'mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500'

/** An Items-table figure: what the sale recorded ("—" when it has none) and,
 * under it in purple, what Edit entry put there for the Sales Report. */
function LineFigure({
  recorded,
  edited,
}: {
  recorded?: number | null
  edited?: number | null
}): React.JSX.Element {
  return (
    <>
      <span>{recorded ? formatCurrency(recorded) : '—'}</span>
      {edited != null && (
        <span
          data-testid="line-edit-note"
          title="In Sales Report"
          className="mt-0.5 block font-semibold text-prominent-purple-700"
        >
          {formatCurrency(edited)}
        </span>
      )}
    </>
  )
}

/** The Price Used and Credit column headings: tinted, as in the mockup. */
const unitFigureHeader = 'rounded-md bg-prominent-purple-50 px-2 py-1 text-prominent-purple-700'

/** "2 units": the items heading counts units, not lines. */
function unitsLabel(lines: { quantity: number }[]): string {
  const units = lines.reduce((n, l) => n + Number(l.quantity || 0), 0)
  return `${units} unit${units === 1 ? '' : 's'}`
}

/** Each price use keeps one colour wherever it shows (the mockup has WIP in
 * green, CR-BR in blue). */
const PRICE_USE_TONES = [
  'bg-green-50 text-green-700',
  'bg-blue-50 text-blue-700',
  'bg-amber-50 text-amber-700',
  'bg-pink-50 text-pink-700',
  'bg-prominent-purple-50 text-prominent-purple-700',
  'bg-teal-50 text-teal-700',
]
function priceUseTone(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PRICE_USE_TONES[h % PRICE_USE_TONES.length]
}

function termsLabel(months: number[]): string {
  if (months.length === 1) return `${months[0]} month${months[0] === 1 ? '' : 's'}`
  return `${months.join(' & ')} months`
}

/** Docket #49 (client, Nov 13: "no account details under the Cash and TPF
 * transactions"): a sale with no installment account still has figures of its
 * own for the Account details card — what the items add up to at the price
 * used and, for partner financing (TPF), the split the cashier tendered: the
 * partner's share is the credit, what the customer paid at the counter is the
 * down payment (checkout calls it that). Read off the payments because the
 * approved amount is deliberately never stored (Scenario 64). Terms, monthly
 * and rebate belong to an in-house plan this sale never opened, so they stay
 * "—". Null when the sale has an account (its own summary is used) or is not a
 * sale. */
function noAccountFigures(tx: PosTransaction): {
  cartPrice: number
  credit: number | null
  downPayment: number | null
  lineCredits: Record<string, number>
} | null {
  if (tx.accountSummary || tx.transactionType !== 'sale') return null
  const round2 = (n: number): number => Math.round(n * 100) / 100
  const lines = tx.lines ?? []
  const payments = tx.payments ?? []
  const amountOf = (l: { unitPrice: number; quantity: number }): number =>
    Number(l.unitPrice) * Number(l.quantity)
  const sumOf = (rows: PosPayment[]): number => rows.reduce((s, p) => s + Number(p.amount), 0)
  const cartPrice = round2(lines.reduce((s, l) => s + amountOf(l), 0))
  const partnerShare = tx.tpfProviderId
    ? round2(sumOf(payments.filter((p) => p.paymentMethod === 'tpf')))
    : 0
  if (partnerShare <= 0) return { cartPrice, credit: null, downPayment: null, lineCredits: {} }

  // Each partner-financed unit's share of the credit, by price; the last unit
  // takes the rounding remainder so the column adds up to the card.
  const tpfLines = lines.filter((l) => l.installmentProvider === 'tpf')
  const weight = tpfLines.reduce((s, l) => s + amountOf(l), 0)
  const lineCredits: Record<string, number> = {}
  let left = partnerShare
  tpfLines.forEach((l, i) => {
    const share =
      i === tpfLines.length - 1
        ? left
        : round2(
            (partnerShare * (weight > 0 ? amountOf(l) : 1)) /
              (weight > 0 ? weight : tpfLines.length)
          )
    lineCredits[l.id] = share
    left = round2(left - share)
  })
  // Only a cart that is entirely partner-financed: beside a cash line, the
  // other tender is not a down payment.
  const allTpf = lines.length > 0 && tpfLines.length === lines.length
  return {
    cartPrice,
    credit: partnerShare,
    downPayment: allTpf ? round2(sumOf(payments.filter((p) => p.paymentMethod !== 'tpf'))) : null,
    lineCredits,
  }
}

/** Ticket #24 — who bought, where, and (for an installment sale) the account
 * the sale opened: the figures a clerk reconciling branches reads off the
 * receipt, each on the page itself instead of behind the ledger. */
function SaleAccountCards({
  tx,
  customerName,
  card,
  canSeeCommission,
  edit,
}: {
  tx: PosTransaction
  customerName: string | null
  card: string
  canSeeCommission: boolean
  /** Edit entry is open: the fields it changes are inputs, in place. */
  edit: EditEntryForm | null
}): React.JSX.Element {
  const account = tx.accountSummary
  const priceUses = [...new Set((tx.lines ?? []).map((l) => l.priceUseName).filter(Boolean))]
  const agentName = account?.agentName ?? tx.sellingAgent?.name ?? null
  // Every sale type gets the same cards (client, Nov 9: "only In-house
  // installment has this format"); what an installment account alone has
  // reads "—" on a cash, charge or TPF sale.
  const money = (n: number | null | undefined): string => (n == null ? '—' : formatCurrency(n))
  const noAccount = noAccountFigures(tx)
  const commission = account ? account.commission : (tx.saleCommission?.commission ?? null)
  const smi = account ? account.smi : (tx.saleCommission?.smi ?? null)
  const edited = tx.reportEdit
  const editedMoney = (n: number | null | undefined): string | null =>
    n == null ? null : formatCurrency(n)
  // Docket #49 (Nov 16): the card's three figures are the Items table's columns
  // added up. What Edit entry put on the rows reads as their sum, a row with no
  // edit counting at what the sale recorded for it; an older sale-level edit
  // (before the rows were editable) still reads as it was typed.
  const lineEdits = edited?.lines ?? {}
  const rowTotal = (
    field: AmountField,
    recorded: Record<string, number> | null | undefined,
    saleLevel: number | null | undefined
  ): string | null => {
    const rows = tx.lines ?? []
    if (!rows.some((l) => lineEdits[l.id]?.[field] != null)) return editedMoney(saleLevel)
    const sum = rows.reduce((s, l) => s + (lineEdits[l.id]?.[field] ?? recorded?.[l.id] ?? 0), 0)
    return formatCurrency(Math.round(sum * 100) / 100)
  }
  const creditNote = rowTotal(
    'credit',
    tx.lineFigures?.credits ?? account?.lineCredits ?? noAccount?.lineCredits,
    edited?.credit
  )
  const commissionNote = rowTotal(
    'commission',
    tx.lineFigures?.commissions ?? account?.lineCommissions,
    edited?.commission
  )
  const smiNote = rowTotal('smi', tx.lineFigures?.smis ?? account?.lineSmis, edited?.smi)

  return (
    <>
      <CardGrid title="Sale" card={card}>
        <Field
          label={tx.deliveryReceiptNumber ? 'Delivery Receipt No.' : 'Sales Invoice No.'}
          value={saleDocNo(tx)}
        />
        <Field label="Customer" value={customerName ?? '—'} />
        <Field label="Branch" value={saleBranchLabel(saleTerminal(tx)) ?? '—'} />
        {edit ? (
          <EditField label="Invoice Date">
            <InvoiceDateInput form={edit} />
          </EditField>
        ) : (
          <Field
            label="Invoice Date"
            value={formatManilaDate(tx.occurredAt ?? tx.createdAt)}
            reportValue={
              edited?.invoiceDate ? formatManilaDate(`${edited.invoiceDate}T00:00:00.000Z`) : null
            }
          />
        )}
      </CardGrid>

      <CardGrid title="Account details" card={card}>
        <Field
          label="LCP"
          value={money(account ? account.listedCashPrice : noAccount?.cartPrice)}
        />
        <Field
          label="Downpayment"
          value={money(account ? account.downPayment : noAccount?.downPayment)}
        />
        <Field label="Terms" value={account ? termsLabel(account.termMonths) : '—'} />
        <Field label="Monthly installment" value={money(account?.monthlyInstallment)} />
        <Field label="Rebate" value={money(account?.rebate)} />
        <Field label="Price used" value={priceUses.length ? priceUses.join(', ') : '—'} />
      </CardGrid>

      <CardGrid title="Agent and credit" card={card}>
        {edit ? (
          <EditField label="Agent">
            <AgentInput form={edit} />
          </EditField>
        ) : (
          <Field label="Agent" value={agentName ?? '—'} reportValue={edited?.agentName} />
        )}
        {edit ? (
          <Field label="Total Credit" value={money(edit.totals.credit)} testId="total-credit" />
        ) : (
          <Field
            label="Total Credit"
            value={money(account ? account.amountFinanced : noAccount?.credit)}
            reportValue={creditNote}
            testId="total-credit"
          />
        )}
        {canSeeCommission &&
          (edit ? (
            <Field
              label="Total Commission"
              value={money(edit.totals.commission)}
              testId="total-commission"
            />
          ) : (
            <Field
              label="Total Commission"
              value={money(commission ?? 0)}
              reportValue={commissionNote}
              testId="total-commission"
            />
          ))}
        {canSeeCommission &&
          (edit ? (
            <Field label="Total SMI" value={money(edit.totals.smi)} testId="total-smi" />
          ) : (
            <Field
              label="Total SMI"
              value={money(smi ?? 0)}
              reportValue={smiNote}
              testId="total-smi"
            />
          ))}
      </CardGrid>
    </>
  )
}

function Row({
  label,
  value,
  bold,
  muted,
}: {
  label: string
  value: string
  bold?: boolean
  muted?: boolean
}) {
  return (
    <div
      className={`flex justify-between ${bold ? 'font-bold text-gray-900' : muted ? 'text-gray-400 text-xs' : 'text-gray-600'}`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}

// Scenario 23 Gap 1 — same status vocabulary/styling as Customer360's
// InstallmentStatusBadge (crm/customers/[id]/_components/Customer360.tsx),
// kept as a local copy rather than a cross-module import (POS importing
// from a CRM page component would be the wrong dependency direction).
// One row per DUE — the thing the customer actually pays. The receivable
// behind them is the whole contract (down payment + total payable), so
// listing IT here put a ~₱12.6k figure beside a ~₱833 monthly on a screen
// where every other number is a payable amount. Matches Customer 360's plan
// modal exactly, which is the same schedule seen from the customer side.
function installmentInvoiceLabel(inv: PosTransactionInvoice): string {
  const of = inv.totalLines ? ` of ${inv.totalLines}` : ''
  const payment = inv.lineNumber ? `Payment ${inv.lineNumber}${of}` : 'Installment'
  return `${payment} · due ${new Date(inv.dueDate).toLocaleDateString(undefined, { timeZone: MANILA_TZ })}`
}

const INVOICE_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  SENT: 'To pay',
  PARTIAL: 'Partially Paid',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  CANCELLED: 'Cancelled',
}

function InvoiceStatusBadge({ status }: { status: string }) {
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
      {INVOICE_STATUS_LABELS[status] ?? status}
    </span>
  )
}
