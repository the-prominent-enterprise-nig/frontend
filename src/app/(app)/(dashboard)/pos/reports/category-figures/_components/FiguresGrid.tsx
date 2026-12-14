import { Controller, type Control } from 'react-hook-form'
import MoneyInput from '@/src/components/ui/MoneyInput'
import {
  FIGURE_CATEGORIES,
  type AmountKey,
  type CategoryFigureYear,
  type FigureBranch,
  type FigureCategory,
  type FiguresForm,
} from '@/src/schema/pos/category-per-branch'
import {
  CATEGORY_COLUMNS,
  headerCells,
  type CategoryColumn,
} from '../../_components/category/category-columns'
import { pesos } from '../../_components/category/category-format'
import { cellKey, hasFigures, rowAmounts, type Cells } from '../_lib/figures-grid'
import { headingOf } from '../_lib/figures-sheet'

/**
 * Docket #125 — one month's figures, a row per branch. The columns are the
 * report's own, with the computed ones (3E / Non-3E, the totals) read-only, so
 * a block copied from the clerk's Excel lines up.
 */

type Amounts = Record<FigureCategory, number>

function totalAtoD(a: Amounts): number {
  return (
    a.appliance +
    a.furniture_3e +
    a.furniture_non_3e +
    a.small_items +
    a.it_computer +
    a.it_cellphone
  )
}

/** The report's computed columns from a row's eight amounts. */
const COMPUTED: Partial<Record<AmountKey, (a: Amounts) => number>> = {
  furniture: (a) => a.furniture_3e + a.furniture_non_3e,
  totalAtoD,
  grandTotal: (a) => totalAtoD(a) + a.pac_units + a.pac_parts_services,
}

function valueOf(column: CategoryColumn, amounts: Amounts): number {
  return column.category ? amounts[column.category] : (COMPUTED[column.key]?.(amounts) ?? 0)
}

interface Props {
  control: Control<FiguresForm>
  cells: Cells
  branches: FigureBranch[]
  month: number
  systemMonths: CategoryFigureYear['systemMonths']
  onPaste: (row: number, column: number, text: string) => boolean
}

export default function FiguresGrid(props: Props): React.JSX.Element {
  const { control, cells, branches, month, systemMonths, onPaste } = props
  const rows = branches.map((b) => rowAmounts(cells, b.id, month))
  const total = Object.fromEntries(
    FIGURE_CATEGORIES.map((c) => [c, rows.reduce((sum, r) => sum + r[c], 0)])
  ) as Amounts
  const inSystem = new Set(systemMonths.filter((s) => s.month === month).map((s) => s.branchId))

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200">
      <table className="min-w-max text-xs">
        <GridHead />
        <tbody className="divide-y divide-zinc-100">
          {branches.map((branch, row) => (
            <tr key={branch.id} className="hover:bg-zinc-50">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-medium whitespace-nowrap text-zinc-900"
              >
                {branch.name}
                {!branch.isActive && (
                  <span className="ml-1.5 text-[11px] font-normal text-zinc-500">closed</span>
                )}
                {inSystem.has(branch.id) && !hasFigures(cells, branch.id, month) && (
                  <span className="ml-1.5 text-[11px] font-normal text-zinc-500">
                    sales in system
                  </span>
                )}
              </th>
              {CATEGORY_COLUMNS.map((column, i) =>
                column.category ? (
                  <td key={column.key} className="px-1 py-1">
                    {/* Keyed by month: a field renamed in place is unregistered,
                        which would drop what was typed for the month before. */}
                    <AmountCell
                      key={month}
                      control={control}
                      name={`cells.${cellKey(branch.id, month, column.category)}`}
                      label={`${branch.name} ${headingOf(column.category)}`}
                      onPaste={(text) => onPaste(row, i, text)}
                    />
                  </td>
                ) : (
                  <ComputedCell key={column.key} value={valueOf(column, rows[row])} />
                )
              )}
            </tr>
          ))}
          <tr className="border-t-2 border-zinc-300 bg-zinc-100">
            <th
              scope="row"
              className="sticky left-0 z-10 bg-zinc-100 px-3 py-2 text-left font-semibold text-zinc-900"
            >
              Total
            </th>
            {CATEGORY_COLUMNS.map((column) => (
              <ComputedCell key={column.key} value={valueOf(column, total)} />
            ))}
          </tr>
        </tbody>
      </table>
      {branches.length === 0 && (
        <p className="px-3 py-6 text-sm text-zinc-500">No branches in this region.</p>
      )}
    </div>
  )
}

function ComputedCell({ value }: { value: number }): React.JSX.Element {
  return (
    <td className="px-3 py-1.5 text-right font-semibold text-zinc-700 tabular-nums">
      {pesos(value)}
    </td>
  )
}

function AmountCell({
  control,
  name,
  label,
  onPaste,
}: {
  control: Control<FiguresForm>
  name: `cells.${string}`
  label: string
  onPaste: (text: string) => boolean
}): React.JSX.Element {
  return (
    <span
      onPasteCapture={(e) => {
        if (onPaste(e.clipboardData.getData('text'))) e.preventDefault()
      }}
    >
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <MoneyInput
            value={field.value ?? ''}
            onChange={field.onChange}
            allowNegative
            aria-label={label}
            className="w-28 rounded-md border border-zinc-200 px-2 py-1.5 text-right text-xs tabular-nums disabled:bg-zinc-50 disabled:text-zinc-400 focus:border-prominent-purple-500 focus:outline-none"
          />
        )}
      />
    </span>
  )
}

function GridHead(): React.JSX.Element {
  return (
    <thead className="bg-zinc-50 text-[11px] text-zinc-500">
      <tr>
        <th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-zinc-50 px-3 py-2 text-left">
          Branch
        </th>
        {headerCells().map((h) => (
          <th
            key={h.label}
            scope={h.colSpan > 1 ? 'colgroup' : 'col'}
            colSpan={h.colSpan}
            rowSpan={h.rowSpan}
            className="border-l border-zinc-200 px-2 py-2 text-center"
          >
            {h.label}
          </th>
        ))}
      </tr>
      <tr>
        {CATEGORY_COLUMNS.filter((c) => c.group).map((c) => (
          <th
            key={c.key}
            scope="col"
            className="border-t border-l border-zinc-200 px-2 py-2 text-center"
          >
            {c.header}
          </th>
        ))}
      </tr>
    </thead>
  )
}
