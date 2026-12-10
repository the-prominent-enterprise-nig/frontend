'use client'

import { formatManilaDate } from '@/src/libs/format/manila-date'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Ban, CheckCircle, Loader2, Pencil, Printer, Trash2 } from 'lucide-react'
import { Expenses, fmtMoney, type ExpenseDocument } from '@/src/libs/data/AccountingV2Data'
import { RowActionsMenu, type RowMenuItem } from '@/src/components/ui/RowActionsMenu'
import { printExpenseVoucherDocument } from '@/src/libs/print/printInventoryDocument'
import ExpenseAttachmentsPanel from '../../_components/ExpenseAttachmentsPanel'

// Mirrors ExpensesList's own STATUS_STYLES — kept local rather than imported
// so this page doesn't pull in that list's client tree just for a 3-entry map.
const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600',
  RECORDED: 'bg-emerald-50 text-emerald-700',
  VOID: 'bg-red-50 text-red-600',
}

const PAYEE_TYPE_LABELS: Record<string, string> = {
  CUSTOMER: 'Customer',
  SUPPLIER: 'Supplier',
  EMPLOYEE: 'Employee',
  AGENT: 'Sales Agent',
  OTHER: 'Other',
}

const CLEARED_LABELS: Record<string, string> = {
  SAME_DATE: 'On the same date',
  LATER_DATE: 'On a later date',
}

// Matches ExpenseForm's TAX_CODE_OPTIONS — 'VAT' is stored, "Input VAT" is
// shown, since VAT on a purchase is the claimable kind.
const TAX_CODE_LABELS: Record<string, string> = {
  VAT: 'Input VAT',
  NON_VAT: 'Non-VAT',
  EXEMPT: 'Exempt',
  // Scenario 69 Part G — and the tax code master's own names for them.
  'VAT-IN-CAPEX': 'Capital goods',
  'VAT-IN-12': 'Input VAT',
  'VAT-IN-NONVAT': 'Non-VAT',
  'VAT-IN-EXEMPT': 'Exempt',
  'VAT-IN-OOS': 'Out of scope',
}

/** MM/DD/YYYY — the format the form's date inputs and the printed voucher use. */
function fmtDoc(v: string | null | undefined): string {
  return v
    ? formatManilaDate(v, { month: '2-digit', day: '2-digit', year: 'numeric' }, 'en-US')
    : '—'
}

/** A payment's reference, or null when there is none worth showing — blank, or
 *  just "N/A" (Docket #51: that tells the Accountant nothing). */
function shownReference(ref: string | null | undefined): string | null {
  const r = ref?.trim()
  return r && !/^n\/a$/i.test(r) ? r : null
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
      <p className="mt-0.5 text-[13px] text-prominent-purple-900">{children}</p>
    </div>
  )
}

export default function ExpenseDetail({ id }: { id: string }) {
  const [doc, setDoc] = useState<ExpenseDocument | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  // The document envelope is a superset of GET /expenses/:id — it resolves
  // the weak cross-module ids (item, supplier invoice, bank) into names and
  // adds the enterprise letterhead — so one fetch backs both this view and
  // the Print button.
  //
  // Split into "fetch" and "apply" so the effect below only ever kicks off a
  // promise: calling a state-setting function straight from an effect is what
  // react-hooks/set-state-in-effect flags.
  const apply = useCallback((res: Awaited<ReturnType<typeof Expenses.getDocument>>) => {
    if (res.success && res.data) setDoc(res.data)
    else setError(res.error ?? 'Expense not found')
    setLoading(false)
  }, [])

  useEffect(() => {
    Expenses.getDocument(id).then(apply)
  }, [id, apply])

  /** Re-reads the expense after an action changes its status. */
  const load = () => Expenses.getDocument(id).then(apply)

  // Record, Void and Delete were reachable only from the list — landing on
  // an expense meant going back to act on it. Same actions, same wording and
  // the same confirmations the list uses.
  const record = async () => {
    const res = await Expenses.record(id)
    if (!res.success)
      alert(res.message || res.error || 'Record failed — check Account Mapping settings')
    await load()
  }
  const voidExpense = async () => {
    if (!confirm('Void this expense? Its journal entry will be reversed.')) return
    const res = await Expenses.void(id)
    if (!res.success) alert(res.message || res.error || 'Void failed')
    await load()
  }
  const del = async () => {
    if (!confirm('Delete expense?')) return
    const res = await Expenses.remove(id)
    if (!res.success) return alert(res.message || res.error || 'Delete failed')
    // Nothing left to show here.
    router.push('/accounting/expenses')
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-6 text-gray-400 sm:px-6 lg:px-8">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading expense…
      </div>
    )
  }

  if (error || !doc) {
    return (
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href="/accounting/expenses"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Expenses
        </Link>
        <p className="text-red-600">{error ?? 'Not found'}</p>
      </div>
    )
  }

  const e = doc.document

  // Mirrors the list row's menu, minus Print (the primary button above) and
  // View (this is it), so the same expense offers the same actions wherever
  // it is looked at.
  const menuItems: RowMenuItem[] = [
    ...(e.status === 'DRAFT'
      ? [
          { label: 'Record', icon: CheckCircle, onClick: record, variant: 'success' as const },
          {
            label: 'Edit',
            icon: Pencil,
            onClick: () => router.push(`/accounting/expenses/${id}/edit`),
          },
          { label: 'Delete', icon: Trash2, onClick: del, variant: 'danger' as const },
        ]
      : []),
    ...(e.status === 'RECORDED'
      ? [
          {
            label: 'Edit',
            icon: Pencil,
            onClick: () => router.push(`/accounting/expenses/${id}/edit`),
          },
          { label: 'Void — reverses JE', icon: Ban, onClick: voidExpense },
        ]
      : []),
  ]
  // Item/Qty/Unit price only ever apply to a Supplier entry (see the form's
  // ITEM_MODE_GRID_COLS) — every other payee type records account + amount
  // alone, so those columns are dropped rather than printed as three dashes.
  const itemMode = e.lines.some((l) => l.item || l.qty != null || l.unitPrice != null)
  // Recipient varies per line only for Other → Special Accounts; every other
  // payee type fixes it at the header, where it's already shown.
  const perLinePayee = e.lines.some((l) => l.lineEmployee || l.linePayee)
  const showTax = e.taxAmount > 0
  // Scenario 69 Part E — what was withheld from the payee (owed to the BIR,
  // not paid out) and the cash that actually left.
  const withheld = e.withholdingAmount ?? 0
  const showWithholding = withheld > 0
  const netPayable = e.netPayable ?? e.totalAmount - withheld
  // A liquidated cash advance can net to zero or below — its payment row is
  // then the change the employee handed back, not money paid out.
  const isLiquidation = e.totalAmount <= 0 && e.lines.some((l) => l.amount < 0)
  const changeReturned = isLiquidation && e.totalAmount < 0

  return (
    <div className="px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/accounting/expenses"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Expenses
        </Link>
        <div className="flex items-center gap-2">
          <button
            onClick={() => printExpenseVoucherDocument(doc)}
            className="inline-flex items-center gap-1.5 rounded-md bg-prominent-orange-600 px-3 py-1.5 text-[13px] font-semibold text-white shadow-sm hover:bg-prominent-orange-700"
          >
            <Printer className="h-4 w-4" /> Print voucher
          </button>
          <RowActionsMenu items={menuItems} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-[19px] font-bold text-prominent-purple-900">
          {e.voucherNumber || e.expenseNumber}
        </h1>
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[e.status] ?? 'bg-purple-50 text-purple-700'}`}
        >
          {e.status}
        </span>
        {e.voucherNumber && (
          <span className="font-mono text-[12px] text-gray-500">{e.expenseNumber}</span>
        )}
      </div>

      <section className="mt-3 rounded-lg border border-gray-200 bg-white p-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Payee">
            {e.payee ?? '—'}
            {e.payeeType && (
              <span className="text-gray-500">
                {' '}
                · {PAYEE_TYPE_LABELS[e.payeeType] ?? e.payeeType}
                {e.otherCategory ? ` / ${e.otherCategory.replace(/_/g, ' ').toLowerCase()}` : ''}
              </span>
            )}
          </Field>
          <Field label="Date">{fmtDoc(e.expenseDate)}</Field>
          <Field label="Cleared">
            {e.clearedType ? (CLEARED_LABELS[e.clearedType] ?? e.clearedType) : '—'}
            {e.clearedDate && <span className="text-gray-500"> · {fmtDoc(e.clearedDate)}</span>}
          </Field>
          <Field label={changeReturned ? 'Change returned' : 'Total'}>
            <span className="font-semibold tabular-nums">
              {fmtMoney(changeReturned ? -e.totalAmount : e.totalAmount)}
            </span>
            {isLiquidation && (
              <span className="block text-[12px] text-gray-500">
                Cash advance liquidation —{' '}
                {changeReturned ? 'the unspent cash came back' : 'the receipts used it exactly'}
              </span>
            )}
          </Field>
          {e.payeeAddress && <Field label="Address">{e.payeeAddress}</Field>}
          {e.payeeTin && <Field label="Payee's TIN">{e.payeeTin}</Field>}
          {e.paidFor.length > 0 && <Field label="Supplier invoices">{e.paidFor.join(', ')}</Field>}
          {e.salesInvoice && <Field label="Sales Invoice">{e.salesInvoice}</Field>}
          {e.costCenter && <Field label="Cost center">{e.costCenter}</Field>}
          {e.description && <Field label="Description">{e.description}</Field>}
          {e.notes && (
            <Field label="Notes">
              <span className="whitespace-pre-line">{e.notes}</span>
            </Field>
          )}
        </div>
      </section>

      {/* One entry can be settled through several methods at once, each with
          its own reference and amount — the list only has room for the first. */}
      <section className="mt-4 rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-3 text-[14px] font-semibold text-prominent-purple-900">
          {changeReturned ? 'Change returned to' : 'Payment'}
        </h2>
        {e.payments.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-gray-400">
            {isLiquidation
              ? 'Nothing to pay or return — the receipts used the advance exactly.'
              : 'No payment methods recorded.'}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {e.payments.map((p, i) => {
              const reference = shownReference(p.reference)
              return (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                  <div>
                    <span className="text-gray-800">
                      {changeReturned ? 'Cash received' : p.paymentMethod.replace(/_/g, ' ')}
                    </span>
                    {p.bankAccount && <span className="text-gray-500"> · {p.bankAccount}</span>}
                    {reference && <span className="text-gray-500"> · {reference}</span>}
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-gray-900">
                    {fmtMoney(p.amount)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {e.journalEntryId && (
          <p className="mt-3 text-[12px] text-gray-500">
            Posted to the GL ·{' '}
            <Link
              href={`/accounting/journal-entries/${e.journalEntryId}`}
              className="text-purple-600 hover:underline"
            >
              view journal entry
            </Link>
          </p>
        )}
      </section>

      <section className="mt-4 rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-3 text-[14px] font-semibold text-prominent-purple-900">Lines</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-100 text-[13px]">
            <thead className="text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                {itemMode && <th className="py-2 pr-4">Item</th>}
                {perLinePayee && <th className="py-2 pr-4">Recipient</th>}
                <th className="py-2 pr-4">Account</th>
                <th className="py-2 pr-4">Description</th>
                {itemMode && <th className="py-2 pr-4">SI</th>}
                {itemMode && <th className="py-2 pr-4 text-right">Qty</th>}
                {itemMode && <th className="py-2 pr-4 text-right">Unit price</th>}
                {showTax && <th className="py-2 pr-4 text-right">VAT incl.</th>}
                {showWithholding && <th className="py-2 pr-4 text-right">Withholding</th>}
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {e.lines.map((l, i) => (
                <tr key={i}>
                  {itemMode && <td className="py-2 pr-4 text-gray-900">{l.item ?? '—'}</td>}
                  {perLinePayee && (
                    <td className="py-2 pr-4 text-gray-900">
                      {l.lineEmployee ?? l.linePayee ?? '—'}
                    </td>
                  )}
                  <td className="py-2 pr-4 text-gray-900">{l.account ?? '—'}</td>
                  <td className="py-2 pr-4 text-gray-600">
                    {l.description || '—'}
                    {/* Fuel / vehicle repair / commission — the plate, litres,
                        kind of job, or the sale the commission was released on. */}
                    {(l.plateNo || l.repairServiceType || l.saleNumber) && (
                      <span className="mt-0.5 block text-[11px] text-gray-400">
                        {[
                          l.plateNo &&
                            `Plate ${l.plateNo}${l.vehicleType ? ` - ${l.vehicleType}` : ''}`,
                          l.liters != null && `${l.liters} L`,
                          l.repairServiceType,
                          l.serviceDetail,
                          l.saleNumber && `Sales Invoice ${l.saleNumber}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                    {/* Electricity — whose bill, its reading and the rate it works out to. */}
                    {l.electricAccountNumber && (
                      <span className="mt-0.5 block text-[11px] text-gray-400">
                        {[
                          `Account No. ${l.electricAccountNumber} - ${l.electricBranchName}`,
                          `Previous reading ${l.previousReading?.toLocaleString('en-PH')}`,
                          `${l.kwhConsumed?.toLocaleString('en-PH')} kWh`,
                          l.kwhConsumed ? `${fmtMoney(l.amount / l.kwhConsumed)} / kWh` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                    {/* Scenario 69 Part G — what a capital purchase is for. */}
                    {l.projectAssetRef && (
                      <span className="mt-0.5 block text-[11px] text-gray-400">
                        Project / asset: {l.projectAssetRef}
                      </span>
                    )}
                  </td>
                  {itemMode && (
                    <td className="py-2 pr-4 font-mono text-[12px] text-gray-600">
                      {l.siNumber ?? '—'}
                    </td>
                  )}
                  {itemMode && (
                    <td className="py-2 pr-4 text-right tabular-nums">{l.qty ?? '—'}</td>
                  )}
                  {itemMode && (
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {l.unitPrice != null ? fmtMoney(l.unitPrice) : '—'}
                    </td>
                  )}
                  {showTax && (
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {fmtMoney(l.taxAmount)}
                      {l.taxCode && (
                        <span className="ml-1 text-[11px] text-gray-400">
                          {TAX_CODE_LABELS[l.taxCode] ?? l.taxCode}
                        </span>
                      )}
                    </td>
                  )}
                  {showWithholding && (
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {l.withholdingTaxCode && (l.withholdingAmount ?? 0) > 0 ? (
                        <>
                          {fmtMoney(l.withholdingAmount ?? 0)}
                          <span className="ml-1 text-[11px] text-gray-400">
                            {l.withholdingTaxCode}
                            {l.withholdingAtc ? ` · ${l.withholdingAtc}` : ''}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                  <td className="py-2 text-right tabular-nums">{fmtMoney(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* The sums, one under another, amounts lined up on the right. Amounts are
            VAT-inclusive, so the Input VAT is the share of the total that posts to Input
            VAT and the subtotal is what is left of it. */}
        <dl className="mt-4 ml-auto w-full max-w-sm space-y-1.5 text-[13px]">
          {showTax && (
            <>
              <div className="flex justify-between gap-6 text-gray-500">
                <dt>Subtotal (net of VAT)</dt>
                <dd className="tabular-nums text-gray-800">
                  {fmtMoney(e.totalAmount - e.taxAmount)}
                </dd>
              </div>
              <div className="flex justify-between gap-6 text-gray-500">
                <dt>Input VAT (included)</dt>
                <dd className="tabular-nums text-gray-800">{fmtMoney(e.taxAmount)}</dd>
              </div>
            </>
          )}
          <div
            className={`flex justify-between gap-6 font-semibold text-prominent-purple-900 ${
              showTax ? 'border-t border-gray-200 pt-1.5' : ''
            }`}
          >
            <dt>Total</dt>
            <dd className="tabular-nums">{fmtMoney(e.totalAmount)}</dd>
          </div>
          {showWithholding && (
            <>
              <div className="flex justify-between gap-6 text-gray-500">
                <dt>Less: withholding tax</dt>
                <dd className="tabular-nums text-gray-800">−{fmtMoney(withheld)}</dd>
              </div>
              <div className="flex justify-between gap-6 border-t border-gray-200 pt-1.5 text-[14px] font-bold text-prominent-purple-900">
                <dt>Net payable</dt>
                <dd className="tabular-nums">{fmtMoney(netPayable)}</dd>
              </div>
            </>
          )}
        </dl>
      </section>

      {/* A receipt often only turns up after the expense is recorded, so
          attaching stays open on a posted entry — same rule the debit memo's
          waybill panel uses, where only a VOID record is frozen. */}
      <div className="mt-4">
        <ExpenseAttachmentsPanel expenseId={id} readOnly={e.status === 'VOID'} />
      </div>
    </div>
  )
}
