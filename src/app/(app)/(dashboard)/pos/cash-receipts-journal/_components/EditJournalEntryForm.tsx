'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2 } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { showToast } from '@/src/components/ui/toast'
import { formatManilaDate, manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'
import { DatePickerButton } from '../../_components/DatePickerButton'
import {
  PaymentMethodChoicePicker,
  type MethodChoice,
} from '../../_components/accounting-edit/PaymentMethodChoicePicker'
import { UpdatedRecordsList } from '../../_components/accounting-edit/UpdatedRecordsList'
import {
  CashReceiptsJournalApi,
  type EditableField,
  type JournalLine,
  type JournalRow,
  type JournalSource,
} from '@/src/libs/data/CashReceiptsJournalData'

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

const INPUT =
  'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500'

export function Fact({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-700">{label}</p>
      <p className="mt-0.5 break-words text-sm text-gray-900">{value}</p>
    </div>
  )
}

/**
 * Cash Receipts Journal › Edit (Docket NIG #109) — Head Office only.
 *
 * A collection's receipt number, stub owner and payor can be corrected, with a
 * reason that goes to the audit trail with who made the change and when. So can
 * the amount of a New Receipt (its own correction, which posts the difference)
 * and of a credit collection (with its penalty and rebate: the old figures are
 * taken back and the new ones recorded on the same receipt), both while the
 * drawer they were counted in is open. A credit collection's method and date are
 * Accounting's (NIG, 2026-12-01). A cash invoice's Sales Invoice No. is the
 * sale's; the rest of a sale's own payment is changed through the sale.
 */
export default function EditJournalEntryForm({
  source,
  id,
}: {
  source: JournalSource
  id: string
}): React.JSX.Element {
  const router = useRouter()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['pos-cash-receipts-journal-line', source, id],
    queryFn: () => CashReceiptsJournalApi.get(source, id),
    staleTime: 0,
  })
  const line: JournalLine | undefined = data?.success ? data.data : undefined

  if (isLoading) {
    return (
      <div className="space-y-3 px-6 py-5">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (!line) {
    return (
      <div className="space-y-3 px-6 py-5">
        <BackLink />
        <p className="text-red-600" data-testid="edit-error">
          {data && !data.success
            ? data.message || data.error || 'Could not open this collection.'
            : 'Could not open this collection.'}
        </p>
      </div>
    )
  }

  return (
    <EditFields
      // Re-keyed on what is saved, so the fields start from the stored values.
      key={`${line.receiptNo}:${line.stubOwner}:${line.payor}:${line.amount}:${line.date}`}
      line={line}
      onSaved={async () => {
        await qc.invalidateQueries({ queryKey: ['pos-cash-receipts-journal'] })
      }}
      onDone={() => router.push('/pos/cash-receipts-journal')}
    />
  )
}

export function BackLink(): React.JSX.Element {
  return (
    <Link
      href="/pos/cash-receipts-journal"
      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-prominent-purple-700 hover:underline"
    >
      <ArrowLeft className="h-4 w-4" />
      Cash Receipts Journal
    </Link>
  )
}

function storedChoice(line: JournalLine): MethodChoice {
  return {
    paymentMethodConfigId: line.methodChoice?.paymentMethodConfigId ?? '',
    paymentMethodOptionId: line.methodChoice?.paymentMethodOptionId ?? null,
  }
}

function sameChoice(a: MethodChoice, b: MethodChoice): boolean {
  return (
    a.paymentMethodConfigId === b.paymentMethodConfigId &&
    (a.paymentMethodOptionId ?? null) === (b.paymentMethodOptionId ?? null)
  )
}

function EditFields({
  line,
  onSaved,
  onDone,
}: {
  line: JournalLine
  onSaved: () => Promise<void>
  onDone: () => void
}): React.JSX.Element {
  const can = (f: EditableField) => line.editableFields.includes(f)
  const [method, setMethod] = useState<MethodChoice>(() => storedChoice(line))
  const [date, setDate] = useState(() => manilaDateOf(line.date))
  const [updatedRecords, setUpdatedRecords] = useState<string[] | null>(null)
  // What the line reads now, once saved: the summary must not keep the old figures.
  const [saved, setSaved] = useState<JournalRow | null>(null)
  const shown = saved ?? line
  const methodChanged =
    can('method') && !!method.paymentMethodConfigId && !sameChoice(method, storedChoice(line))
  const dateChanged = can('date') && date !== manilaDateOf(line.date)
  const [receiptNo, setReceiptNo] = useState(line.receiptNo ?? '')
  const [stub, setStub] = useState(line.stubOwner)
  const [payor, setPayor] = useState(line.payor)
  // A credit collection's line adds its penalty to the amount, so it is edited
  // in its parts.
  const { money } = line
  const storedAmount = money?.amount ?? line.amount
  const [amount, setAmount] = useState(String(storedAmount))
  const [penalty, setPenalty] = useState(String(money?.penalty ?? 0))
  const [rebate, setRebate] = useState(String(money?.rebate ?? 0))
  const [reason, setReason] = useState('')
  const isCashInvoice = line.source === 'cash_invoice'

  const amountValue = Number(amount)
  const penaltyValue = Number(penalty || 0)
  const rebateValue = Number(rebate || 0)
  const notNegative = (n: number) => Number.isFinite(n) && n >= 0
  const amountValid = Number.isFinite(amountValue) && amountValue > 0
  const partsValid = !money || (notNegative(penaltyValue) && notNegative(rebateValue))
  const amountChanged = can('amount') && amountValid && amountValue !== storedAmount
  const penaltyChanged =
    can('amount') && !!money && notNegative(penaltyValue) && penaltyValue !== money.penalty
  const rebateChanged =
    can('amount') && !!money && notNegative(rebateValue) && rebateValue !== money.rebate
  const toCentavos = (n: number) => Math.round(n * 100) / 100
  const changed =
    (can('receiptNo') && receiptNo.trim() !== (line.receiptNo ?? '')) ||
    (can('stub') && stub !== line.stubOwner) ||
    (can('payor') && payor.trim() !== line.payor) ||
    amountChanged ||
    penaltyChanged ||
    rebateChanged ||
    methodChanged ||
    dateChanged
  const valid = !can('amount') || (amountValid && partsValid)

  const save = useMutation({
    mutationFn: () =>
      CashReceiptsJournalApi.edit(line.source, line.recordId, {
        editReason: reason.trim(),
        ...(can('receiptNo') && receiptNo.trim() !== (line.receiptNo ?? '')
          ? { receiptNo: receiptNo.trim() }
          : {}),
        ...(can('stub') && stub !== line.stubOwner ? { stub } : {}),
        ...(can('payor') && payor.trim() !== line.payor ? { payor: payor.trim() } : {}),
        ...(amountChanged ? { amount: toCentavos(amountValue) } : {}),
        ...(penaltyChanged ? { penaltyAmount: toCentavos(penaltyValue) } : {}),
        ...(rebateChanged ? { rebateAmount: toCentavos(rebateValue) } : {}),
        ...(methodChanged
          ? {
              paymentMethodConfigId: method.paymentMethodConfigId,
              ...(method.paymentMethodOptionId
                ? { paymentMethodOptionId: method.paymentMethodOptionId }
                : {}),
            }
          : {}),
        ...(dateChanged ? { date } : {}),
      }),
    onSuccess: async (res) => {
      if (!res.success) {
        showToast({
          title: 'Could not save the change',
          description: res.message || res.error,
          status: 'error',
        })
        return
      }
      showToast({
        title: isCashInvoice ? 'Invoice number updated' : 'Collection updated',
        status: 'success',
      })
      await onSaved()
      setSaved(res.data ?? null)
      setUpdatedRecords(res.data?.updatedRecords ?? [])
    },
  })

  const readOnly = line.editableFields.length === 0
  const moneyLockedWhy = can('amount') ? null : (money?.lockedWhy ?? null)
  const stubOptions = [
    { value: 'office', label: 'Office' },
    ...line.collectors.map((c) => ({ value: c.id, label: c.name })),
  ]

  return (
    <div className="space-y-5 px-6 py-5" data-testid="journal-edit-page">
      <BackLink />
      <div>
        <h1 className="text-lg font-bold text-prominent-purple-900">
          {isCashInvoice ? 'Edit cash invoice' : 'Edit collection'}
        </h1>
        <p className="text-[13px] text-gray-700">
          {line.sourceLabel} · {line.receiptNo ?? 'no receipt no.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 rounded-xl border border-gray-200 bg-white p-5 md:grid-cols-3 xl:grid-cols-6">
        <Fact
          label="Date"
          value={formatManilaDate(shown.date, { year: 'numeric', month: 'short', day: 'numeric' })}
          testId="fact-date"
        />
        <Fact label="Source" value={shown.sourceLabel} testId="fact-source" />
        <Fact label="Branch" value={shown.branch} testId="fact-branch" />
        <Fact label="Cashier" value={shown.cashier} testId="fact-cashier" />
        <Fact label="Method" value={shown.method} testId="fact-method" />
        <Fact label="Amount" value={peso(shown.amount)} testId="fact-amount" />
      </div>

      {updatedRecords ? (
        <UpdatedRecordsList
          records={updatedRecords}
          onDone={onDone}
          doneLabel="Back to the journal"
        />
      ) : readOnly ? (
        <div
          className="space-y-3 rounded-xl border border-gray-200 bg-white p-5"
          data-testid="edit-readonly"
        >
          <p className="text-sm text-gray-900">
            This is a sale&apos;s own payment, so there is nothing to correct on the journal. Its
            figures change through the sale.
          </p>
          {line.transactionId && (
            <Link
              href={`/pos/transactions?id=${line.transactionId}`}
              className="inline-flex rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
            >
              Open the sale
            </Link>
          )}
        </div>
      ) : (
        <form
          className="space-y-5 rounded-xl border border-gray-200 bg-white p-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (changed && valid && reason.trim().length >= 3 && !save.isPending) save.mutate()
          }}
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {can('receiptNo') && (
              <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                {isCashInvoice ? 'Sales Invoice No.' : 'Receipt no.'}
                <input
                  className={INPUT}
                  value={receiptNo}
                  maxLength={100}
                  data-testid="edit-receipt-no"
                  onChange={(e) => setReceiptNo(e.target.value)}
                />
              </label>
            )}
            {can('stub') && (
              <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                Stub
                <SearchableSelect
                  ariaLabel="Stub"
                  value={stub}
                  onChange={(v) => setStub(v || 'office')}
                  options={stubOptions}
                />
              </div>
            )}
            {can('payor') && (
              <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                Payor
                <input
                  className={INPUT}
                  value={payor}
                  maxLength={255}
                  data-testid="edit-payor"
                  onChange={(e) => setPayor(e.target.value)}
                />
              </label>
            )}
            {can('amount') && (
              <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                {money ? 'Amount (without penalty)' : 'Amount'}
                <input
                  className={INPUT}
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  data-testid="edit-amount"
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            )}
            {can('amount') && money && (
              <>
                <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                  Penalty
                  <input
                    className={INPUT}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={penalty}
                    data-testid="edit-penalty"
                    onChange={(e) => setPenalty(e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                  Rebate
                  <input
                    className={INPUT}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={rebate}
                    data-testid="edit-rebate"
                    onChange={(e) => setRebate(e.target.value)}
                  />
                </label>
              </>
            )}
          </div>

          {(can('method') || can('date')) && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {can('method') && <PaymentMethodChoicePicker value={method} onChange={setMethod} />}
              {can('date') && (
                <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
                  Date
                  <DatePickerButton
                    label="Date"
                    value={date}
                    max={manilaToday()}
                    today={manilaToday()}
                    onChange={setDate}
                  />
                </div>
              )}
            </div>
          )}

          <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
            <span>
              Reason for the change <span className="text-red-500">*</span>
            </span>
            <textarea
              className={`${INPUT} min-h-[5rem]`}
              value={reason}
              maxLength={500}
              data-testid="edit-reason"
              placeholder="Why is this collection being corrected?"
              onChange={(e) => setReason(e.target.value)}
            />
          </label>

          <p className="text-[12px] text-gray-600" data-testid="edit-note">
            {isCashInvoice
              ? 'This changes the Sales Invoice No. on the sale itself. Its date and payment method change on the sale; its amount does not change.'
              : can('date')
                ? 'A new date moves the receipt’s journal entry to that day; the receipt keeps its session. Dates in a locked accounting period are refused. A new method posts a reclassification entry and restates a closed session’s figures; it is refused once the session is in a recorded deposit.'
                : 'The date it was taken stays as recorded, so the line keeps its day.'}
            {can('amount') && money
              ? ' A changed amount takes the old figures back and records the new ones on the same receipt, so the dues, the customer ledger and the books follow. It cannot be changed once the drawer it was counted in has closed.'
              : can('amount')
                ? ' A changed amount posts the difference to today’s books as a correction entry (earlier days stay as they were); a receipt counted in a drawer that has closed cannot be changed.'
                : ''}{' '}
            The change, who made it and when are kept in the audit trail, and the customer&apos;s
            ledger shows the corrected details.
          </p>
          {isCashInvoice && line.transactionId && (
            <Link
              href={`/pos/transactions?id=${line.transactionId}`}
              className="inline-flex text-[13px] font-semibold text-prominent-purple-700 hover:underline"
            >
              Open the sale
            </Link>
          )}
          {moneyLockedWhy && (
            <p
              className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800"
              data-testid="edit-money-locked"
            >
              The amount cannot be changed here. {moneyLockedWhy}
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={!changed || !valid || reason.trim().length < 3 || save.isPending}
              data-testid="edit-save"
              className="inline-flex items-center gap-2 rounded-lg bg-prominent-purple-700 px-5 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save changes
            </button>
            <Link
              href="/pos/cash-receipts-journal"
              className="rounded-lg border border-gray-200 bg-white px-5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
            >
              Cancel
            </Link>
          </div>
        </form>
      )}
    </div>
  )
}
