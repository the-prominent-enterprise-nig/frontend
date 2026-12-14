'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import Tooltip from '@/src/components/ui/Tooltip'
import { formatManilaDate } from '@/src/libs/format/manila-date'
import { getActivePastDates, type PastDateEntry } from '../../past-date/_actions/past-date'

const DATE = { year: 'numeric', month: 'short', day: 'numeric' } as const

export function pastDateLabel(entry: PastDateEntry): string {
  return formatManilaDate(entry.businessDate.slice(0, 10), DATE)
}

export interface PastDateMode {
  /** The branch's open Head Office permissions, one per date. */
  entries: PastDateEntry[]
  /** The one this sale is encoded for; null until the cashier picks, when
   * several are ON. */
  entry: PastDateEntry | null
  /** Past date mode is on. The sale must not be saved without an `entry`. */
  active: boolean
  choose: (entry: PastDateEntry) => void
  /** Back to picking, when several are ON. */
  change: () => void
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

/** A permission at the date the cashier saw: if Head Office moves the date, it
 * has to be picked again and its remarks start blank. */
function keyOf(entry: PastDateEntry): string {
  return `${entry.id}:${entry.businessDate.slice(0, 10)}`
}

/** Throws on a failed check, so permissions already read are kept: a blip
 * must not drop the cashier out of past date mode mid-sale and date the sale
 * today. The server checks the permission again when the sale is saved. */
async function readActivePastDates(branchId: string): Promise<PastDateEntry[]> {
  const res = await getActivePastDates(branchId)
  if (!res.success) throw new Error(res.message || res.error || 'Could not check Past date')
  return res.data ?? []
}

/** Which date the sale is for. The only one ON needs no picking; with several,
 * none is assumed, so a sale never lands on a date nobody chose. */
function useChosenPastDate(
  entries: PastDateEntry[]
): Pick<PastDateMode, 'entry' | 'choose' | 'change'> {
  const [chosen, setChosen] = useState<string | null>(null)
  const only = entries.length === 1 ? entries[0] : null
  return {
    entry: only ?? entries.find((e) => keyOf(e) === chosen) ?? null,
    choose: (entry) => setChosen(keyOf(entry)),
    change: () => setChosen(null),
  }
}

/**
 * Past date mode at checkout (NIG, 2026-12-01). On by default while Head
 * Office has any date ON for the session's branch. "Exit past date mode" only
 * goes back to the normal sale screen; the permissions stay ON.
 */
export function usePastDateMode(branchId: string | null | undefined): PastDateMode {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['pos-past-date-active', branchId],
    queryFn: () => readActivePastDates(branchId as string),
    enabled: !!branchId,
    staleTime: 30_000,
  })
  const entries = data ?? []
  const picked = useChosenPastDate(entries)
  // Exited for the dates ON at the time: one turned ON later shows itself.
  const [exited, setExited] = useState<string[]>([])
  const [typed, setTyped] = useState<{ key: string | null; text: string }>({ key: null, text: '' })
  const key = picked.entry ? keyOf(picked.entry) : null
  return {
    ...picked,
    entries,
    active: entries.some((e) => !exited.includes(keyOf(e))),
    remarks: key && typed.key === key ? typed.text : '',
    setRemarks: (text) => setTyped({ key, text }),
    enter: () => setExited([]),
    exit: () => setExited(entries.map(keyOf)),
    checking: isLoading,
    failed: isError && entries.length === 0,
    retrying: isFetching,
    retry: () => void refetch(),
  }
}

/** Why the sale can't be saved yet in past date mode, or null. */
export function pastDateIssue(mode: PastDateMode): string | null {
  if (!mode.active) return null
  if (!mode.entry) return 'Choose which past date this sale is for, or exit past date mode.'
  if (mode.remarks.trim().length < 3) return 'Enter the remarks for this past date entry.'
  return null
}

const BANNER_BUTTON =
  'shrink-0 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-orange-800 hover:bg-orange-50'

/** The orange Past Date Mode banner under the top bar. */
export function PastDateBanner({ mode }: { mode: PastDateMode }): React.JSX.Element | null {
  if (!mode.active) return null
  return (
    <div className="flex items-center justify-between gap-4 border-b border-orange-800 bg-orange-700 px-5 py-3 text-sm text-white">
      {mode.entry ? (
        <p>
          <span className="font-semibold">PAST DATE MODE:</span> adding a transaction for{' '}
          <span className="font-bold">Business Date {pastDateLabel(mode.entry)}</span>. Allowed by
          Head Office. Reason: {mode.entry.remarks}
        </p>
      ) : (
        <PastDateChoices mode={mode} />
      )}
      <div className="flex shrink-0 gap-2">
        {mode.entry && mode.entries.length > 1 && (
          <button type="button" onClick={mode.change} className={BANNER_BUTTON}>
            Change date
          </button>
        )}
        <button type="button" onClick={mode.exit} className={BANNER_BUTTON}>
          Exit past date mode
        </button>
      </div>
    </div>
  )
}

/** More dates than this go in a dropdown, so the banner keeps its height. */
const MAX_DATE_BUTTONS = 4

/** Several dates are ON: pick one, shown with Head Office's reason. */
function PastDateChoices({ mode }: { mode: PastDateMode }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <p>
        <span className="font-semibold">PAST DATE MODE:</span> Head Office allowed{' '}
        {mode.entries.length} past dates. Choose the one this sale is for.
      </p>
      {mode.entries.length > MAX_DATE_BUTTONS ? (
        <PastDateSelect mode={mode} />
      ) : (
        <PastDateButtons mode={mode} />
      )}
    </div>
  )
}

function PastDateButtons({ mode }: { mode: PastDateMode }): React.JSX.Element {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {mode.entries.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => mode.choose(e)}
          className="max-w-64 rounded-md bg-white px-3 py-1.5 text-left text-orange-800 hover:bg-orange-50"
        >
          <span className="block font-semibold">{pastDateLabel(e)}</span>
          <span className="block truncate text-xs">{e.remarks}</span>
        </button>
      ))}
    </div>
  )
}

function PastDateSelect({ mode }: { mode: PastDateMode }): React.JSX.Element {
  return (
    // Its own text colour: the box is white, and the banner's text is too.
    <div className="mt-2 w-96 max-w-full text-gray-900">
      <SearchableSelect
        portal
        ariaLabel="Past date"
        placeholder="Choose a past date"
        value=""
        options={mode.entries.map((e) => ({
          value: e.id,
          label: `${pastDateLabel(e)} · ${e.remarks}`,
        }))}
        onChange={(id) => {
          const entry = mode.entries.find((e) => e.id === id)
          if (entry) mode.choose(entry)
        }}
      />
    </div>
  )
}

/** Top-bar control: re-enter the mode, retry a failed check, or say to ask Head
 * Office while it is OFF. */
export function PastDateTopBarButton({ mode }: { mode: PastDateMode }): React.JSX.Element | null {
  if (mode.active || mode.checking) return null
  if (mode.failed) return <PastDateCheckFailed mode={mode} />
  if (mode.entries.length > 0) {
    return (
      <button
        type="button"
        onClick={mode.enter}
        className="flex items-center gap-1.5 rounded-lg border border-orange-300 px-3 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-50"
      >
        <CalendarClock size={13} /> Past date:{' '}
        {mode.entries.length === 1
          ? pastDateLabel(mode.entries[0])
          : `${mode.entries.length} dates`}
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
