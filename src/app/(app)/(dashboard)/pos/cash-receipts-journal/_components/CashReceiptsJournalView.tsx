'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Download, Pencil } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { Skeleton } from '@/src/components/ui/Skeleton'
import DateRangeCalendar from './DateRangeCalendar'
import { formatManilaDate, manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'
import {
  CashReceiptsJournalApi,
  METHOD_FILTERS,
  SOURCE_FILTERS,
  type JournalMethod,
  type JournalRow,
  type JournalSource,
} from '@/src/libs/data/CashReceiptsJournalData'
import {
  DATE_PRESETS,
  journalCsv,
  presetRange,
  type DatePreset,
} from '@/src/libs/pos/cash-receipts-journal'
import { getBranchesIncludingEnded } from '../../_actions/pos-actions'

const PAGE_SIZE = 100
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

const dayLabel = (iso: string) =>
  formatManilaDate(iso, { year: 'numeric', month: 'short', day: 'numeric' })

interface Props {
  /** Set for a branch-assigned user — their own branch, which the API enforces
   * whatever is asked. Null for Head Office and the owner. */
  sessionBranchId: string | null
  sessionBranchName: string | null
  /** Head Office with the edit permission: a button on every row. */
  canEdit: boolean
}

function Card({
  label,
  amount,
  count,
  testId,
}: {
  label: string
  amount: number
  count: number
  testId: string
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-5 py-4" data-testid={testId}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-700">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-prominent-purple-900">
        {peso(amount)}
      </p>
      <p className="mt-0.5 text-[12px] text-gray-600">
        {count} {count === 1 ? 'receipt' : 'receipts'}
      </p>
    </div>
  )
}

/**
 * Cash & Receipts › Cash Receipts Journal (Docket NIG #109).
 *
 * Every collection of the days chosen, across branches, in one table: the
 * counter's own sales (Cash Invoice, and a financed sale's down payment as a POS
 * sale), credit collections and other receipts. The cards add up exactly the
 * rows the filters leave; each day's total sits under its last row.
 *
 * A branch user sees their own branch (the Branch filter is locked) and no Edit
 * button. Head Office sees every branch and an Edit on every row, kept visible
 * at the right edge while the table scrolls sideways. An edit never moves a line
 * to another day: the Date column is the day the money was taken.
 */
export default function CashReceiptsJournalView({
  sessionBranchId,
  sessionBranchName,
  canEdit,
}: Props): React.JSX.Element {
  const today = manilaToday()
  const [preset, setPreset] = useState<DatePreset>('today')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [branchFilter, setBranchFilter] = useState('')
  const [stub, setStub] = useState('')
  const [method, setMethod] = useState<JournalMethod | ''>('')
  const [source, setSource] = useState<JournalSource | 'all'>('all')
  const [page, setPage] = useState(1)
  const [calendarOpen, setCalendarOpen] = useState(false)

  const scopedBranchId = sessionBranchId ?? (branchFilter || null)
  const validRange = ISO_DAY.test(from) && ISO_DAY.test(to) && from <= to

  const { data: branchList } = useQuery({
    queryKey: ['pos-branches-incl-ended'],
    queryFn: getBranchesIncludingEnded,
    enabled: !sessionBranchId,
    staleTime: 5 * 60_000,
  })
  const branchOptions = (branchList?.success ? (branchList.data ?? []) : []).map((b) => ({
    value: b.id,
    label: b.name,
  }))

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['pos-cash-receipts-journal', from, to, scopedBranchId, stub, method, source],
    enabled: validRange,
    queryFn: () =>
      CashReceiptsJournalApi.list({
        from,
        to,
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        ...(stub ? { stub } : {}),
        ...(method ? { method } : {}),
        ...(source !== 'all' ? { source } : {}),
      }),
    placeholderData: (prev) => prev,
  })
  const journal = data?.success ? data.data : undefined
  const rows = useMemo(() => journal?.rows ?? [], [journal])
  const summary = journal?.summary
  const lastPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Each day's total, over every row the filters leave — not only the rows on
  // this page — so the figure under a day always matches the day.
  const dayTotals = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>()
    for (const r of rows) {
      const day = manilaDateOf(r.date)
      const t = totals.get(day) ?? { amount: 0, count: 0 }
      t.amount = Math.round((t.amount + r.amount) * 100) / 100
      t.count += 1
      totals.set(day, t)
    }
    return totals
  }, [rows])

  const stubOptions = [
    { value: 'office', label: 'Office' },
    ...(journal?.collectors ?? []).map((c) => ({ value: c.id, label: c.name })),
  ]

  function chooseRange(next: { from: string; to: string }, nextPreset: DatePreset) {
    setFrom(next.from)
    setTo(next.to)
    setPreset(nextPreset)
    setPage(1)
  }
  function choosePreset(p: DatePreset) {
    if (p === 'custom') {
      setPreset('custom')
      setCalendarOpen((open) => !open)
      return
    }
    setCalendarOpen(false)
    chooseRange(presetRange(p), p)
  }
  function changeFilter<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v)
      setPage(1)
    }
  }
  function changeBranch(next: string) {
    setBranchFilter(next)
    // A collector belongs to one branch: the old pick no longer applies.
    setStub('')
    setPage(1)
  }

  function exportCsv() {
    const csv = journalCsv(rows, dayLabel)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `cash-receipts-journal-${from}${to !== from ? `_${to}` : ''}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const banner = sessionBranchId
    ? `You're viewing the ${sessionBranchName ?? 'your'} branch. Only receipts created by ${sessionBranchName ?? 'your branch'} are shown.`
    : canEdit
      ? 'Head office access (Accounting, Finance, Owners): all branches are shown, and you can view and edit transactions. Edits are logged.'
      : 'Head office access: all branches are shown, and you can view transactions.'

  return (
    <div className="space-y-4 px-6 py-5" data-testid="cash-receipts-journal">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-prominent-purple-900">Cash Receipts Journal</h1>
          <p className="text-[13px] text-gray-700">
            Every collection of the day, logged in one ledger.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={rows.length === 0}
          data-testid="journal-export"
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          Export
        </button>
      </div>

      <p
        className="rounded-lg bg-prominent-purple-50 px-4 py-2.5 text-[13px] text-prominent-purple-900"
        data-testid="journal-banner"
      >
        {banner}
      </p>

      {/* Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          label="Total collected"
          amount={summary?.total ?? 0}
          count={summary?.totalCount ?? 0}
          testId="card-total"
        />
        <Card
          label="Cash"
          amount={summary?.cash ?? 0}
          count={summary?.cashCount ?? 0}
          testId="card-cash"
        />
        <Card
          label="E-wallet / Bank"
          amount={summary?.ewalletBank ?? 0}
          count={summary?.ewalletBankCount ?? 0}
          testId="card-ewallet"
        />
        <Card
          label="Cheque"
          amount={summary?.cheque ?? 0}
          count={summary?.chequeCount ?? 0}
          testId="card-cheque"
        />
      </div>

      {/* Source tabs and filters */}
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Source">
          {SOURCE_FILTERS.map((s) => (
            <button
              key={s.value}
              type="button"
              role="tab"
              aria-selected={source === s.value}
              data-testid={`source-${s.value}`}
              onClick={() => changeFilter(setSource)(s.value)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
                source === s.value
                  ? 'bg-prominent-purple-100 text-prominent-purple-900'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="flex w-56 flex-col gap-1 text-[12px] font-medium text-gray-700">
            Branch
            {sessionBranchId ? (
              <div
                className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600"
                data-testid="branch-locked"
              >
                {sessionBranchName ?? 'Your branch'}
              </div>
            ) : (
              <SearchableSelect
                ariaLabel="Branch"
                placeholder="All branches"
                clearable
                value={branchFilter}
                onChange={changeBranch}
                options={branchOptions}
              />
            )}
          </div>
          <div className="flex w-56 flex-col gap-1 text-[12px] font-medium text-gray-700">
            Stub
            <SearchableSelect
              ariaLabel="Stub"
              placeholder="All stub owners"
              clearable
              value={stub}
              onChange={changeFilter(setStub)}
              options={stubOptions}
            />
          </div>
          <div className="flex w-56 flex-col gap-1 text-[12px] font-medium text-gray-700">
            Method
            <SearchableSelect
              ariaLabel="Method"
              placeholder="All methods"
              clearable
              value={method}
              onChange={(v) => changeFilter(setMethod)(v as JournalMethod | '')}
              options={METHOD_FILTERS}
            />
          </div>
          <div className="relative flex flex-col gap-1 text-[12px] font-medium text-gray-700">
            Date
            <div className="flex flex-wrap items-center gap-2" data-testid="date-filter">
              {DATE_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={preset === p.value}
                  data-testid={`date-${p.value}`}
                  onClick={() => choosePreset(p.value)}
                  className={`rounded-lg border px-3 py-2 text-[13px] font-semibold ${
                    preset === p.value
                      ? 'border-prominent-purple-500 bg-prominent-purple-50 text-prominent-purple-900'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {calendarOpen && (
              <DateRangeCalendar
                from={from}
                to={to}
                onPick={(range) => {
                  chooseRange(range, 'custom')
                  setCalendarOpen(false)
                }}
                onClose={() => setCalendarOpen(false)}
              />
            )}
          </div>
        </div>
        <p className="text-[12px] text-gray-600" data-testid="date-caption">
          {validRange
            ? from === to
              ? dayLabel(from)
              : `${dayLabel(from)} – ${dayLabel(to)}`
            : 'Choose a start date that is not after the end date.'}
        </p>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-[13px]" data-testid="journal-table">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-700">
              <th className="px-3 py-3">Date</th>
              <th className="px-3 py-3">Receipt no.</th>
              <th className="px-3 py-3">Stub</th>
              <th className="px-3 py-3">Source</th>
              <th className="px-3 py-3">Payor</th>
              <th className="px-3 py-3">Branch</th>
              <th className="px-3 py-3">Cashier</th>
              <th className="px-3 py-3">Method</th>
              <th className="px-3 py-3 text-right">Amount</th>
              {canEdit && (
                <th className="sticky right-0 border-l border-gray-200 bg-gray-50 px-3 py-3">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {isLoading &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-gray-100">
                  <td colSpan={canEdit ? 10 : 9} className="px-3 py-3">
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))}
            {isError && !isLoading && (
              <tr>
                <td colSpan={canEdit ? 10 : 9} className="px-4 py-8 text-center text-red-600">
                  Could not load the Cash Receipts Journal.
                </td>
              </tr>
            )}
            {!isLoading && data && !data.success && (
              <tr>
                <td colSpan={canEdit ? 10 : 9} className="px-4 py-8 text-center text-red-600">
                  {data.message || data.error || 'Could not load the Cash Receipts Journal.'}
                </td>
              </tr>
            )}
            {!isLoading && journal && rows.length === 0 && (
              <tr>
                <td
                  colSpan={canEdit ? 10 : 9}
                  className="px-4 py-10 text-center text-gray-600"
                  data-testid="journal-empty"
                >
                  No collections match.
                </td>
              </tr>
            )}
            {visible.map((r: JournalRow, i) => {
              const day = manilaDateOf(r.date)
              const next = visible[i + 1]
              const endsDay = !next || manilaDateOf(next.date) !== day
              const total = dayTotals.get(day)
              return (
                <RowGroup
                  key={r.key}
                  row={r}
                  canEdit={canEdit}
                  dayTotal={endsDay ? (total ?? null) : null}
                  day={day}
                />
              )
            })}
          </tbody>
        </table>
      </div>

      {truncatedNote(journal?.truncated)}

      {rows.length > PAGE_SIZE && (
        <div className="flex items-center justify-between text-[13px] text-gray-700">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, rows.length)} of{' '}
            {rows.length}
            {isFetching ? ' …' : ''}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= lastPage}
              onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function truncatedNote(truncated: boolean | undefined): React.ReactNode {
  if (!truncated) return null
  return (
    <p className="text-[12px] text-amber-700">
      This range holds more collections than the journal can list. Narrow it by branch or date; the
      cards above still add up every one.
    </p>
  )
}

/** One line, and — under the day's last line — that day's total. */
function RowGroup({
  row,
  canEdit,
  dayTotal,
  day,
}: {
  row: JournalRow
  canEdit: boolean
  dayTotal: { amount: number; count: number } | null
  day: string
}): React.JSX.Element {
  return (
    <>
      <tr
        className="group border-b border-gray-100 align-top"
        data-testid="journal-row"
        data-source={row.source}
        data-record-id={row.recordId}
      >
        <td className="whitespace-nowrap px-3 py-3" data-testid="cell-date">
          {dayLabel(row.date)}
        </td>
        <td className="whitespace-nowrap px-3 py-3 font-medium" data-testid="cell-receipt">
          {row.receiptNo ?? '—'}
        </td>
        <td className="px-3 py-3" data-testid="cell-stub">
          {row.stub}
        </td>
        <td className="whitespace-nowrap px-3 py-3" data-testid="cell-source">
          {row.sourceLabel}
        </td>
        <td className="max-w-[12rem] px-3 py-3" data-testid="cell-payor">
          {row.payor}
        </td>
        <td className="px-3 py-3" data-testid="cell-branch">
          {row.branch}
        </td>
        <td className="px-3 py-3" data-testid="cell-cashier">
          {row.cashier}
        </td>
        <td className="whitespace-nowrap px-3 py-3" data-testid="cell-method">
          <span className="rounded-md bg-gray-100 px-2 py-1 text-[12px] font-medium text-gray-700">
            {row.method}
          </span>
        </td>
        <td
          className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums"
          data-testid="cell-amount"
        >
          {peso(row.amount)}
        </td>
        {canEdit && (
          <td className="sticky right-0 border-l border-gray-100 bg-white px-3 py-3 group-hover:bg-gray-50">
            <Link
              // A sale's own payment has nothing to correct on the journal: its
              // Edit opens the sale, where its own Edit entry lives.
              href={
                row.editableFields.length === 0 && row.transactionId
                  ? `/pos/transactions?id=${row.transactionId}`
                  : `/pos/cash-receipts-journal/${row.source}/${row.recordId}`
              }
              data-testid="journal-edit"
              data-opens={
                row.editableFields.length === 0 && row.transactionId ? 'sale' : 'edit-page'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-gray-900 hover:bg-gray-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Link>
          </td>
        )}
      </tr>
      {dayTotal && (
        <tr
          className="border-b-2 border-gray-200 bg-gray-50 font-semibold text-gray-900"
          data-testid="journal-day-total"
          data-day={day}
        >
          <td className="px-3 py-3" colSpan={8}>
            Day total — {dayLabel(day)} ({dayTotal.count}{' '}
            {dayTotal.count === 1 ? 'receipt' : 'receipts'})
          </td>
          <td
            className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
            data-testid="day-total-amount"
          >
            {peso(dayTotal.amount)}
          </td>
          {canEdit && <td className="sticky right-0 border-l border-gray-200 bg-gray-50" />}
        </tr>
      )}
    </>
  )
}
