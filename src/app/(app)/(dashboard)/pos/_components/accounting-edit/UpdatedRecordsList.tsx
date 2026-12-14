'use client'

import { CheckCircle2 } from 'lucide-react'

/** What an Accounting edit touched, shown once it is saved. */
export function UpdatedRecordsList({
  records,
  onDone,
  doneLabel = 'Done',
}: {
  records: string[]
  onDone: () => void
  doneLabel?: string
}): React.JSX.Element {
  return (
    <div
      className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5"
      data-testid="updated-records"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
        <CheckCircle2 className="h-4 w-4" /> Saved. These records were updated:
      </p>
      <ul className="list-disc space-y-1 pl-6 text-sm text-emerald-900">
        {records.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <button type="button" onClick={onDone} className="btn-secondary">
        {doneLabel}
      </button>
    </div>
  )
}
