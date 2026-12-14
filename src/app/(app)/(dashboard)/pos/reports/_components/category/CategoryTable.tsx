import type { CategoryPerBranch } from '@/src/schema/pos/category-per-branch'
import { CATEGORY_COLUMNS, headerCells } from './category-columns'
import { changeTone, NO_DATA, percent, pesos, signedPesos } from './category-format'

/**
 * Docket #125 — the report itself, laid out as the clerk's Excel: a row per
 * branch, then the total and its % contribution, the same two for the period
 * compared with, and the difference. The Excel export draws the same rows.
 */

const CONTRIBUTION_LABEL = '% contribution from total sales'

interface Cell {
  text: string
  tone?: string
}

type Tone = 'plain' | 'total' | 'comparison'

const ROW_TONES: Record<Tone, string> = {
  plain: 'bg-white',
  total: 'bg-yellow-100',
  comparison: 'bg-orange-100',
}

export default function CategoryTable({
  report,
}: {
  report: CategoryPerBranch
}): React.JSX.Element {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max text-xs">
        <TableHead />
        <tbody className="divide-y divide-zinc-100">
          {report.rows.map((row) => (
            <Row
              key={row.branchId}
              label={row.name}
              cells={CATEGORY_COLUMNS.map((c) => ({ text: pesos(row.amounts[c.key]) }))}
              share={percent(row.share)}
            />
          ))}
          <SummaryRows report={report} />
        </tbody>
      </table>
    </div>
  )
}

function TableHead(): React.JSX.Element {
  const cell = 'border-l border-prominent-purple-100 px-3 py-2'
  return (
    <thead className="bg-prominent-purple-50 text-[11px] font-semibold text-prominent-purple-900">
      <tr>
        <th
          scope="col"
          rowSpan={2}
          className="sticky left-0 z-10 bg-prominent-purple-50 px-3 py-2 text-left"
        >
          Branch
        </th>
        {headerCells().map((h) => (
          <th
            key={h.label}
            scope={h.colSpan > 1 ? 'colgroup' : 'col'}
            colSpan={h.colSpan}
            rowSpan={h.rowSpan}
            className={`${cell} text-center`}
          >
            {h.label}
          </th>
        ))}
        <th scope="col" rowSpan={2} className={`${cell} text-center`}>
          % Cont. of Branch
        </th>
      </tr>
      <tr>
        {CATEGORY_COLUMNS.filter((c) => c.group).map((c) => (
          <th
            key={c.key}
            scope="col"
            className={`${cell} border-t border-prominent-purple-100 text-center`}
          >
            {c.header}
          </th>
        ))}
      </tr>
    </thead>
  )
}

function SummaryRows({ report }: { report: CategoryPerBranch }): React.JSX.Element {
  const { total, contribution, comparison, comparisonTotal, comparisonContribution } = report
  const { difference } = report
  const cells = (textOf: (key: (typeof CATEGORY_COLUMNS)[number]['key']) => Cell): Cell[] =>
    CATEGORY_COLUMNS.map((c) => textOf(c.key))

  return (
    <>
      <Row
        label={report.period.totalLabel}
        cells={cells((k) => ({ text: pesos(total[k]) }))}
        share={total.grandTotal ? '100%' : ''}
        tone="total"
        strong
      />
      <Row label={CONTRIBUTION_LABEL} cells={cells((k) => ({ text: percent(contribution[k]) }))} />
      {comparison && (
        <>
          <Row
            label={comparison.totalLabel}
            cells={cells((k) => ({ text: comparisonTotal ? pesos(comparisonTotal[k]) : NO_DATA }))}
            tone="comparison"
            strong
          />
          <Row
            label={CONTRIBUTION_LABEL}
            cells={cells((k) => ({
              text: comparisonContribution ? percent(comparisonContribution[k]) : NO_DATA,
            }))}
          />
          <Row
            label="Difference"
            cells={cells((k) =>
              difference
                ? { text: signedPesos(difference[k]), tone: changeTone(difference[k]) }
                : { text: NO_DATA }
            )}
            strong
          />
        </>
      )}
    </>
  )
}

function Row({
  label,
  cells,
  share = '',
  tone = 'plain',
  strong = false,
}: {
  label: string
  cells: Cell[]
  share?: string
  tone?: Tone
  strong?: boolean
}): React.JSX.Element {
  const background = ROW_TONES[tone]
  return (
    <tr className={background}>
      <th
        scope="row"
        className={`sticky left-0 z-10 max-w-44 px-3 py-2 text-left text-zinc-900 ${background} ${strong ? 'font-semibold' : 'font-medium'}`}
      >
        {label}
      </th>
      {cells.map((cell, i) => (
        <td
          key={CATEGORY_COLUMNS[i].key}
          className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${cell.tone ?? 'text-zinc-800'} ${strong || CATEGORY_COLUMNS[i].key === 'grandTotal' ? 'font-semibold' : ''} ${cell.text === NO_DATA ? 'text-zinc-500 italic' : ''}`}
        >
          {cell.text}
        </td>
      ))}
      <td className="px-3 py-2 text-right text-zinc-800 tabular-nums">{share}</td>
    </tr>
  )
}
