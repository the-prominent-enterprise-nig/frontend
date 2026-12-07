'use client'

import type { ReactElement } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { formatAge } from '@/src/libs/format/date'
import type { SerialNumberRecord } from '../../_actions/pos-actions'

/** Docket #111 — the age columns share one width so the header lines up, wide
 * enough for "INBOUND AGE" on one line; a long serial wraps beside them. */
const AGE_CELL = 'w-28 shrink-0 whitespace-nowrap text-sm'

/** One age: "< 1 Mo" / "N Mo(s)", "No date" when the date is only the import's
 * placeholder, "—" when there is none at all. */
export function serialAgeLabel(
  date: string | null | undefined,
  known: boolean | undefined
): string {
  if (!date) return '—'
  if (known === false) return 'No date'
  return formatAge(date)
}

function AgeCell({
  date,
  known,
  testId,
}: {
  date: string | null | undefined
  known: boolean | undefined
  testId: string
}): ReactElement {
  const label = serialAgeLabel(date, known)
  const muted = label === 'No date' || label === '—'
  return (
    <span
      data-testid={testId}
      className={`${AGE_CELL} ${muted ? 'text-gray-400' : 'text-gray-700'}`}
    >
      {label}
    </span>
  )
}

/** The column header over the branch's units: IN THIS BRANCH · INBOUND AGE ·
 * STORE AGE. Rendered as the first item of the scrolling list and kept at its
 * top, so it is always exactly as wide as the rows under it. The transparent
 * border matches the rows' 1px border. */
export function SerialPickerHeader(): ReactElement {
  return (
    <div
      data-testid="serial-picker-header"
      className="sticky top-0 z-10 flex items-center border border-transparent bg-white px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400"
    >
      <span className="min-w-0 flex-1 pr-2">In this branch</span>
      <span className={AGE_CELL}>Inbound age</span>
      <span className={AGE_CELL}>Store age</span>
      {/* Room for the selected tick, so the columns stay over their values. */}
      <span className="w-3.5 shrink-0" />
    </div>
  )
}

/**
 * Docket #111 — one sellable unit in the checkout serial picker: its serial,
 * how long the company has had it (Inbound age — first received) and how long
 * it has been in this branch (Store age). The list comes oldest first, so the
 * custodian can see which unit should go out next.
 */
export function SerialPickerRow({
  serial,
  selected,
  onPick,
}: {
  serial: SerialNumberRecord
  selected: boolean
  onPick: () => void
}): ReactElement {
  return (
    <button
      data-testid="serial-picker-row"
      className={`flex w-full items-center rounded-lg border px-3 py-2.5 text-left transition-colors ${
        selected
          ? 'border-purple-500 bg-purple-50'
          : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50'
      }`}
      onClick={onPick}
    >
      {/* Wraps rather than cuts off: a long serial has to be read in full to
          match it to the box, and two units can differ only at the end. */}
      <span
        title={serial.serialNumber}
        className="min-w-0 flex-1 break-all pr-2 font-mono text-sm font-semibold text-gray-900"
      >
        {serial.serialNumber}
      </span>
      <AgeCell
        date={serial.firstReceivedAt}
        known={serial.inboundDateKnown}
        testId="serial-inbound-age"
      />
      <AgeCell
        date={serial.locationSince}
        known={serial.storeDateKnown}
        testId="serial-store-age"
      />
      <span className="flex w-3.5 shrink-0 justify-end">
        {selected && <CheckCircle2 size={14} className="text-purple-600" />}
      </span>
    </button>
  )
}
