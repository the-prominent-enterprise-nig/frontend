'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/src/components/ui/Modal'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { showToast } from '@/src/components/ui/toast'
import { listPastDates, turnOffPastDate, type PastDateEntry } from '../_actions/past-date'
import { PastDateSwitch } from './PastDateSwitch'
import { PastDateFormModal } from './PastDateFormModal'
import { PastDateHistoryTable, businessDateLabel } from './PastDateHistoryTable'

const QUERY_KEY = ['pos-past-date'] as const

interface PastDates {
  rows: PastDateEntry[]
  isLoading: boolean
  /** The list could not be read, so whether any branch is ON is not known. */
  failed: boolean
  isFetching: boolean
  retry: () => void
}

function usePastDates(): PastDates {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listPastDates(),
  })
  return {
    rows: data?.success ? (data.data ?? []) : [],
    isLoading,
    failed: isError || (!!data && !data.success),
    isFetching,
    retry: () => void refetch(),
  }
}

/**
 * Approvals & Reviews › Past Date (NIG, 2026-12-01). Accounting at Head Office
 * lets a branch encode sales for a past business date. OFF by default; ON until
 * turned OFF here. Several branches, and several dates of one branch, can be ON
 * at once; each is its own record.
 */
export default function PastDateSettings(): React.JSX.Element {
  const qc = useQueryClient()
  const { rows, isLoading, failed, isFetching, retry } = usePastDates()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<PastDateEntry | null>(null)
  const [confirming, setConfirming] = useState<PastDateEntry | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const openRows = rows.filter((r) => r.status === 'open')

  function refresh(): void {
    qc.invalidateQueries({ queryKey: QUERY_KEY })
  }

  async function turnOff(entry: PastDateEntry): Promise<void> {
    setBusyId(entry.id)
    const res = await turnOffPastDate(entry.id)
    setBusyId(null)
    setConfirming(null)
    if (!res.success)
      showToast({
        title: res.message || res.error || 'Could not turn off Past date',
        status: 'error',
      })
    else
      showToast({
        title: `${businessDateLabel(entry)} is OFF for ${entry.branch.name}`,
        status: 'success',
      })
    refresh()
  }

  /** OFF: open the Turn ON form. One date ON: confirm turning it OFF. */
  function onToggle(): void {
    if (openRows.length === 0) setAdding(true)
    else if (openRows.length === 1) setConfirming(openRows[0])
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      {/* Never the switch before the list is read: it would say OFF for a
          branch that may be ON. */}
      {failed ? (
        <LoadError retrying={isFetching} onRetry={retry} />
      ) : isLoading ? (
        <>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </>
      ) : (
        <>
          <SettingsCard openRows={openRows} onToggle={onToggle} onAdd={() => setAdding(true)} />
          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-subtle uppercase">
              Past date history
            </h2>
            <PastDateHistoryTable
              rows={rows}
              busyId={busyId}
              onEdit={setEditing}
              onTurnOff={setConfirming}
            />
          </section>
        </>
      )}
      <PastDateFormModal
        open={adding}
        onClose={() => setAdding(false)}
        onDone={() => {
          setAdding(false)
          showToast({ title: 'Past date is ON', status: 'success' })
          refresh()
        }}
      />
      {editing && (
        <PastDateFormModal
          key={editing.id}
          open
          entry={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null)
            showToast({ title: 'Past date updated', status: 'success' })
            refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={!!confirming}
        title="Turn OFF Past date?"
        message={
          confirming
            ? `Cashiers at ${confirming.branch.name} will no longer be able to add sales for ${businessDateLabel(confirming)}. The record is kept as Closed.`
            : ''
        }
        confirmLabel="Turn OFF"
        loading={!!busyId}
        onConfirm={() => confirming && turnOff(confirming)}
        onCancel={() => setConfirming(null)}
      />
    </div>
  )
}

function LoadError({
  retrying,
  onRetry,
}: {
  retrying: boolean
  onRetry: () => void
}): React.JSX.Element {
  return (
    <section
      role="alert"
      className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center"
    >
      <p className="font-semibold text-gray-900">Could not load Past date</p>
      <p className="mt-1 text-sm text-ink-muted">
        We can’t tell which branches are ON right now. Try again in a moment.
      </p>
      <button type="button" className="btn-secondary mt-4" disabled={retrying} onClick={onRetry}>
        {retrying ? 'Trying again…' : 'Try again'}
      </button>
    </section>
  )
}

/** Lines, and dates on a line, before the rest becomes "+N more". */
const SUMMARY_LIMIT = 5

/** Open dates per branch, oldest first; branches by name. */
function groupByBranch(rows: PastDateEntry[]): { id: string; name: string; dates: string[] }[] {
  const groups = new Map<string, { id: string; name: string; dates: string[] }>()
  const byDate = [...rows].sort((a, b) => a.businessDate.localeCompare(b.businessDate))
  for (const row of byDate) {
    const group = groups.get(row.branchId) ?? { id: row.branchId, name: row.branch.name, dates: [] }
    group.dates.push(businessDateLabel(row))
    groups.set(row.branchId, group)
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** What is ON, one line per branch. Kept short: the history below lists every
 * open date, with its Edit and Turn OFF. */
function OpenDatesSummary({ rows }: { rows: PastDateEntry[] }): React.JSX.Element {
  const branches = groupByBranch(rows)
  const hidden = branches.length - SUMMARY_LIMIT
  return (
    <ul className="mt-2 space-y-0.5 text-sm text-gray-800">
      {branches.slice(0, SUMMARY_LIMIT).map((b) => (
        <li key={b.id}>
          ON for <span className="font-medium">{b.name}</span> ·{' '}
          {b.dates.slice(0, SUMMARY_LIMIT).join(' · ')}
          {b.dates.length > SUMMARY_LIMIT && (
            <span className="text-ink-subtle"> +{b.dates.length - SUMMARY_LIMIT} more</span>
          )}
        </li>
      ))}
      {hidden > 0 && (
        <li className="text-ink-subtle">
          +{hidden} more {hidden === 1 ? 'branch' : 'branches'}
        </li>
      )}
    </ul>
  )
}

function SettingsCard({
  openRows,
  onToggle,
  onAdd,
}: {
  openRows: PastDateEntry[]
  onToggle: () => void
  onAdd: () => void
}): React.JSX.Element {
  const on = openRows.length > 0
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-subtle uppercase">
        Permission settings
      </h2>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold text-gray-900">Past date</p>
          <p className="text-sm text-ink-muted">
            Allows cashiers to add a transaction for a past business date, for one branch and date.
          </p>
          {on && <OpenDatesSummary rows={openRows} />}
          {on && (
            <button
              type="button"
              onClick={onAdd}
              className="mt-2 text-sm font-medium text-purple-700 hover:underline"
            >
              + Allow another branch or date
            </button>
          )}
        </div>
        <PastDateSwitch on={on} disabled={openRows.length > 1} onToggle={onToggle} />
      </div>
      {openRows.length > 1 && (
        <p className="mt-2 text-xs text-ink-subtle">
          Several past dates are ON. Turn each one OFF from the history below.
        </p>
      )}
    </section>
  )
}
