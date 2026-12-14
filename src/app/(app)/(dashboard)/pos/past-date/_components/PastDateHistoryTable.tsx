'use client'

import Tooltip from '@/src/components/ui/Tooltip'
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
  onEdit,
  onTurnOff,
}: {
  rows: PastDateEntry[]
  busyId: string | null
  onEdit: (entry: PastDateEntry) => void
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
              <HistoryRow
                key={r.id}
                row={r}
                busy={busyId === r.id}
                onEdit={onEdit}
                onTurnOff={onTurnOff}
              />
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
  onEdit,
  onTurnOff,
}: {
  row: PastDateEntry
  busy: boolean
  onEdit: (entry: PastDateEntry) => void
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
          <div className="flex justify-end gap-2">
            <EditButton row={row} busy={busy} onEdit={onEdit} />
            <button
              type="button"
              disabled={busy}
              onClick={() => onTurnOff(row)}
              className="btn-secondary whitespace-nowrap py-1 text-xs"
            >
              {busy ? 'Turning OFF…' : 'Turn OFF'}
            </button>
          </div>
        )}
      </td>
    </tr>
  )
}

/** Only while no sale was added: the server refuses it after that. */
function EditButton({
  row,
  busy,
  onEdit,
}: {
  row: PastDateEntry
  busy: boolean
  onEdit: (entry: PastDateEntry) => void
}): React.JSX.Element {
  const used = row._count.transactions > 0
  const button = (
    <button
      type="button"
      disabled={busy || used}
      onClick={() => onEdit(row)}
      className="btn-secondary py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50"
    >
      Edit
    </button>
  )
  if (!used) return button
  return (
    <Tooltip label="Sales were already added, so it can’t be edited" align="end">
      {button}
    </Tooltip>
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
