'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import Tooltip from '@/src/components/ui/Tooltip'
import { formatManilaDate } from '@/src/libs/format/manila-date'
import { getActivePastDate, type PastDateEntry } from '../../past-date/_actions/past-date'

const DATE = { year: 'numeric', month: 'short', day: 'numeric' } as const

export function pastDateLabel(entry: PastDateEntry): string {
  return formatManilaDate(entry.businessDate.slice(0, 10), DATE)
}

export interface PastDateMode {
  /** The branch's open Head Office permission, if any. */
  entry: PastDateEntry | null
  /** Past date mode is on: the sale is encoded for entry.businessDate. */
  active: boolean
  remarks: string
  setRemarks: (v: string) => void
  enter: () => void
  exit: () => void
  /** The first check has not answered yet. */
  checking: boolean
  /** The check failed and no permission is known: it may still be ON. */
  failed: boolean
  retrying: boolean
  retry: () => void
}

/** Throws on a failed check, so a permission already read is kept: a blip
 * must not drop the cashier out of past date mode mid-sale and date the sale
 * today. The server checks the permission again when the sale is saved. */
async function readActivePastDate(branchId: string): Promise<PastDateEntry | null> {
  const res = await getActivePastDate(branchId)
  if (!res.success) throw new Error(res.message || res.error || 'Could not check Past date')
  return res.data ?? null
}

/**
 * Past date mode at checkout (NIG, 2026-12-01). On by default while Head
 * Office has it ON for the session's branch. "Exit past date mode" only goes
 * back to the normal sale screen; the permission stays ON.
 */
export function usePastDateMode(branchId: string | null | undefined): PastDateMode {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['pos-past-date-active', branchId],
    queryFn: () => readActivePastDate(branchId as string),
    enabled: !!branchId,
    staleTime: 30_000,
  })
  const entry = data ?? null
  const [exitedFor, setExitedFor] = useState<string | null>(null)
  // Remarks belong to one permission: a new one starts blank.
  const [typed, setTyped] = useState<{ entryId: string | null; text: string }>({
    entryId: null,
    text: '',
  })
  const entryId = entry?.id ?? null
  return {
    entry,
    active: !!entry && exitedFor !== entry.id,
    remarks: typed.entryId === entryId ? typed.text : '',
    setRemarks: (text) => setTyped({ entryId, text }),
    enter: () => setExitedFor(null),
    exit: () => entry && setExitedFor(entry.id),
    checking: isLoading,
    failed: isError && !entry,
    retrying: isFetching,
    retry: () => void refetch(),
  }
}

/** The orange Past Date Mode banner under the top bar. */
export function PastDateBanner({ mode }: { mode: PastDateMode }): React.JSX.Element | null {
  if (!mode.entry || !mode.active) return null
  return (
    <div className="flex items-center justify-between gap-4 border-b border-orange-800 bg-orange-700 px-5 py-3 text-sm text-white">
      <p>
        <span className="font-semibold">PAST DATE MODE:</span> adding a transaction for{' '}
        <span className="font-bold">Business Date {pastDateLabel(mode.entry)}</span>. Allowed by
        Head Office. Reason: {mode.entry.remarks}
      </p>
      <button
        type="button"
        onClick={mode.exit}
        className="shrink-0 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-orange-800 hover:bg-orange-50"
      >
        Exit past date mode
      </button>
    </div>
  )
}

/** Top-bar control: re-enter the mode, retry a failed check, or say to ask Head
 * Office while it is OFF. */
export function PastDateTopBarButton({ mode }: { mode: PastDateMode }): React.JSX.Element | null {
  if (mode.active || mode.checking) return null
  if (mode.failed) return <PastDateCheckFailed mode={mode} />
  if (mode.entry) {
    return (
      <button
        type="button"
        onClick={mode.enter}
        className="flex items-center gap-1.5 rounded-lg border border-orange-300 px-3 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-50"
      >
        <CalendarClock size={13} /> Past date: {pastDateLabel(mode.entry)}
      </button>
    )
  }
  return (
    <Tooltip
      label="Past date is OFF for this branch. Ask Head Office (Accounting) to turn it ON for the date you need."
      side="bottom"
      align="end"
    >
      <span
        aria-label="Past date is OFF"
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-ink-faint"
      >
        <CalendarClock size={13} /> Past date OFF
      </span>
    </Tooltip>
  )
}

/** Not "OFF": the check failed, so Head Office may well have it ON. */
function PastDateCheckFailed({ mode }: { mode: PastDateMode }): React.JSX.Element {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-800"
    >
      <CalendarClock size={13} aria-hidden /> Couldn’t check Past date
      <button
        type="button"
        onClick={mode.retry}
        disabled={mode.retrying}
        className="font-semibold underline hover:no-underline disabled:opacity-60"
      >
        {mode.retrying ? 'Trying again…' : 'Try again'}
      </button>
    </div>
  )
}

/** Fixed business date (read-only) and the cashier's required remarks. */
export function PastDateEntryCard({
  mode,
  showError,
}: {
  mode: PastDateMode
  showError: boolean
}): React.JSX.Element | null {
  if (!mode.entry || !mode.active) return null
  const missing = mode.remarks.trim().length < 3
  return (
    <section className="mx-4 mt-4 rounded-xl border-2 border-orange-700 bg-orange-50/60 p-5">
      <h3 className="text-lg font-semibold text-gray-900">Past date entry</h3>
      <p className="mt-2 mb-1 text-xs font-semibold tracking-wider text-gray-700 uppercase">
        Business date (fixed by Head Office)
      </p>
      <div className="rounded-lg border border-purple-100 bg-purple-50 px-3 py-2 text-sm text-gray-800">
        {pastDateLabel(mode.entry)}
      </div>
      <label
        htmlFor="past-date-remarks"
        className="mt-3 mb-1 block text-xs font-semibold tracking-wider text-gray-700 uppercase"
      >
        Remarks (required) *
      </label>
      <input
        id="past-date-remarks"
        value={mode.remarks}
        maxLength={1000}
        onChange={(e) => mode.setRemarks(e.target.value)}
        placeholder="e.g. Missed encoding during sales event"
        className="input"
      />
      {showError && missing && (
        <p className="mt-1 text-xs text-red-600">Enter the remarks for this past date entry.</p>
      )}
    </section>
  )
}
