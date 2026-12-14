import { X } from 'lucide-react'
import type { SheetResult } from '../_lib/figures-sheet'

/** What a paste or an import could not place. Empty when all of it landed. */
export function sheetProblems(result: SheetResult): string[] {
  const { unmatched, unreadable, repeated, unknownColumns, assumedColumns, extraRows } = result
  return [
    ...(assumedColumns
      ? [
          'No column headings came with it, so the amounts were read in the order of the columns here, the totals included. Check them, or copy the headings too.',
        ]
      : []),
    ...(unknownColumns.length
      ? [`No column here matches ${unknownColumns.join(', ')}, so those amounts were left out.`]
      : []),
    ...(extraRows
      ? [
          `${extraRows} more ${extraRows === 1 ? 'row was' : 'rows were'} left out: there are no more branches below.`,
        ]
      : []),
    ...(unmatched.length
      ? [`No branch is named ${[...new Set(unmatched)].join(', ')}. Those rows were left out.`]
      : []),
    ...(unreadable.length ? [`Not an amount, left out: ${unreadable.join('; ')}.`] : []),
    ...(repeated.length
      ? [`Found more than once, so the first was used: ${repeated.join(', ')}.`]
      : []),
  ]
}

/** Docket #125 — says where a pasted block went and what it left out. */
export default function PasteNotice({
  result,
  filled,
  onClose,
}: {
  result: SheetResult
  filled: string
  onClose: () => void
}): React.JSX.Element {
  const problems = sheetProblems(result)
  const tone = problems.length
    ? 'border-amber-200 bg-amber-50 text-amber-900'
    : 'border-zinc-200 bg-zinc-50 text-zinc-700'
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${tone}`}
    >
      <div>
        <p>{filled}</p>
        {problems.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
