'use client'

import { useState } from 'react'
import Link from 'next/link'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Pencil, Receipt, Zap } from 'lucide-react'
import ExportButton from '@/src/components/common/ExportButton'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { Expenses, fmtDate, fmtMoney } from '@/src/libs/data/AccountingV2Data'
import { manilaToday } from '@/src/libs/format/manila-date'
import type { ElectricityUsageRow } from '@/src/schema/accounting/electricity-usage'
import { getElectricityUsage } from '../_actions/get-electricity-usage'
import { RECURRING_PATH } from './recurringListShared'

const TH = 'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500'
const DATE_INPUT =
  'mt-1 block w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500 sm:w-56'
const SECONDARY =
  'flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100'

/** What a cell shows where there is no bill, as the client draws it. */
const NONE = '-'

const lastDayOf = (month: string): string => {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** "November 2026" for a whole month, else the two dates. */
function periodLabel(from: string, to: string): string {
  const month = from.slice(0, 7)
  if (from === `${month}-01` && to === lastDayOf(month)) {
    return new Date(`${from}T00:00:00Z`).toLocaleDateString('en-PH', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }
  return `${fmtDate(from)} to ${fmtDate(to)}`
}

function Change({ percent }: { percent: number | null }): React.JSX.Element {
  if (percent === null) return <>{NONE}</>
  return (
    <span className={percent < 0 ? 'text-green-700' : 'text-zinc-700'}>
      {percent > 0 ? '+' : ''}
      {percent}%
    </span>
  )
}

function UsageTable({ rows }: { rows: ElectricityUsageRow[] }): React.JSX.Element {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="electricity-usage-table">
        <thead>
          <tr className="border-b border-zinc-200 bg-zinc-50">
            <th className={`${TH} text-left`}>Branch</th>
            <th className={`${TH} text-left`}>Account No.</th>
            <th className={`${TH} text-right`}>
              <span className="normal-case">kWh</span>
            </th>
            <th className={`${TH} text-right`}>
              ₱ / <span className="normal-case">kWh</span>
            </th>
            <th className={`${TH} text-right`}>Total</th>
            <th className={`${TH} text-right`}>vs last month</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((r) => (
            <tr key={r.accountId} data-testid="electricity-usage-row" className="hover:bg-zinc-50">
              <td className="px-4 py-3 text-zinc-800">{r.branchName}</td>
              <td className="px-4 py-3 text-zinc-700">{r.accountNumber}</td>
              <td className="px-4 py-3 text-right tabular-nums">
                {r.kwh === null ? NONE : r.kwh.toLocaleString('en-PH')}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {r.ratePerKwh === null ? NONE : fmtMoney(r.ratePerKwh)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {r.total === null ? NONE : fmtMoney(r.total)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                <Change percent={r.changePercent} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Usage and cost per electric account — what "Electricity bills" opens on the
 * Recurring list. Read-only: the bills themselves are filed on the Expenses tab
 * and listed under "Payments".
 */
export default function ElectricityUsage({
  entryId,
  canEditEntry,
}: {
  entryId: string
  canEditEntry: boolean
}): React.JSX.Element {
  const month = manilaToday().slice(0, 7)
  const [branchId, setBranchId] = useState('')
  const [from, setFrom] = useState(`${month}-01`)
  const [to, setTo] = useState(lastDayOf(month))

  const incomplete = !from || !to
  const rangeInvalid = !incomplete && from > to
  const params = { branchId: branchId || undefined, from, to }

  const usageQuery = useQuery({
    queryKey: ['electricity-usage', params],
    queryFn: () => getElectricityUsage(params),
    enabled: !incomplete && !rangeInvalid,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  })
  const accountsQuery = useQuery({
    queryKey: ['electricity-accounts'],
    queryFn: () => Expenses.electricityAccounts(),
    staleTime: 5 * 60 * 1000,
  })

  const branchOptions = [
    ...new Map((accountsQuery.data?.data ?? []).map((a) => [a.branchId, a.branchName])),
  ].map(([value, label]) => ({ value, label }))
  const rows = usageQuery.data?.data?.data ?? []
  const loadFailed = usageQuery.data ? !usageQuery.data.success : Boolean(usageQuery.error)

  return (
    <div className="space-y-5 px-6 py-5 lg:px-10">
      <Link
        href={RECURRING_PATH}
        className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to recurring expenses
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            data-testid="recurring-entry-name"
            className="text-2xl font-semibold text-prominent-purple-900"
          >
            Electricity
          </h1>
          {!incomplete && !rangeInvalid && (
            <p className="mt-1 text-sm text-gray-500">
              Usage and cost per NIG branch, {periodLabel(from, to)}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`${RECURRING_PATH}/${entryId}?view=payments`} className={SECONDARY}>
            <Receipt className="h-4 w-4" />
            Payments
          </Link>
          {canEditEntry && (
            <Link href={`${RECURRING_PATH}/${entryId}/edit`} className={SECONDARY}>
              <Pencil className="h-4 w-4" />
              Edit entry
            </Link>
          )}
          <ExportButton
            tone="purple"
            endpoint="/expenses/electricity/usage/export"
            params={params}
            fallbackFilename="electricity.xlsx"
            disabled={incomplete || rangeInvalid || rows.length === 0}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-64 flex-1">
          <p className="mb-1 text-[13px] font-medium text-zinc-700">Branch</p>
          <SearchableSelect
            value={branchId}
            onChange={setBranchId}
            options={branchOptions}
            placeholder="All branches"
            ariaLabel="Branch"
            clearable
          />
        </div>
        <label className="block text-[13px] font-medium text-zinc-700">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="From"
            className={DATE_INPUT}
          />
        </label>
        <label className="block text-[13px] font-medium text-zinc-700">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="To"
            className={DATE_INPUT}
          />
        </label>
      </div>
      {rangeInvalid && <p className="text-[12px] text-red-600">From must be on or before To.</p>}
      {incomplete && <p className="text-[12px] text-zinc-500">Pick both dates.</p>}

      {loadFailed && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-medium text-red-800">Failed to load the electricity usage</p>
          <p className="mt-1 text-xs text-red-600">Please try refreshing the page.</p>
        </div>
      )}

      <div
        className={`overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-opacity ${usageQuery.isFetching ? 'opacity-60' : ''}`}
      >
        {usageQuery.isLoading ? (
          <p className="px-6 py-10 text-center text-sm text-zinc-400">Loading...</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <Zap className="mb-3 h-10 w-10 text-zinc-300" />
            <p className="text-sm font-medium text-zinc-500">No electric accounts to show</p>
          </div>
        ) : (
          <UsageTable rows={rows} />
        )}
      </div>
    </div>
  )
}
