'use client'

import { formatManilaDate, formatManilaDateTime } from '@/src/libs/format/manila-date'
import type { PastDateEntry } from '../_actions/past-date'

const DATE = { year: 'numeric', month: 'short', day: 'numeric' } as const

export function businessDateLabel(entry: Pick<PastDateEntry, 'businessDate'>): string {
  return formatManilaDate(entry.businessDate.slice(0, 10), DATE)
}

/** Past date history: every permission given, open first. */
export function PastDateHistoryTable({
  rows,
  busyId,
  onTurnOff,
}: {
  rows: PastDateEntry[]
  busyId: string | null
  onTurnOff: (entry: PastDateEntry) => void
}): React.JSX.Element {
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-ink-subtle">No Past date given yet.</p>
  }
  return (
    <div className="scroll-fade-x">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs font-semibold text-ink-subtle">
              {[
                'Branch',
                'Business date',
                'Remarks',
                'Turned ON by',
                'Turned OFF by',
                'Sales',
                'Status',
                '',
              ].map((h) => (
                <th key={h} className="px-3 py-2 whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <HistoryRow key={r.id} row={r} busy={busyId === r.id} onTurnOff={onTurnOff} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function HistoryRow({
  row,
  busy,
  onTurnOff,
}: {
  row: PastDateEntry
  busy: boolean
  onTurnOff: (entry: PastDateEntry) => void
}): React.JSX.Element {
  const open = row.status === 'open'
  return (
    <tr className="border-b border-gray-100 align-top">
      <td className="px-3 py-2.5 font-medium text-gray-900">{row.branch.name}</td>
      <td className="px-3 py-2.5 whitespace-nowrap">{businessDateLabel(row)}</td>
      <td className="max-w-xs px-3 py-2.5 text-ink-muted">{row.remarks}</td>
      <td className="px-3 py-2.5">
        <Who name={row.turnedOnByName} at={row.turnedOnAt} />
      </td>
      <td className="px-3 py-2.5">
        {row.turnedOffAt ? <Who name={row.turnedOffByName ?? '—'} at={row.turnedOffAt} /> : '—'}
      </td>
      <td className="px-3 py-2.5 tabular-nums">{row._count.transactions}</td>
      <td className="px-3 py-2.5">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            open ? 'bg-orange-50 text-orange-700' : 'bg-gray-100 text-ink-muted'
          }`}
        >
          {open ? 'ON' : 'Closed'}
        </span>
      </td>
      <td className="px-3 py-2.5 text-right">
        {open && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onTurnOff(row)}
            className="btn-secondary whitespace-nowrap py-1 text-xs"
          >
            {busy ? 'Turning OFF…' : 'Turn OFF'}
          </button>
        )}
      </td>
    </tr>
  )
}

function Who({ name, at }: { name: string; at: string }): React.JSX.Element {
  return (
    <div>
      <p className="text-gray-900">{name}</p>
      <p className="text-xs text-ink-subtle">{formatManilaDateTime(at)}</p>
    </div>
  )
}
