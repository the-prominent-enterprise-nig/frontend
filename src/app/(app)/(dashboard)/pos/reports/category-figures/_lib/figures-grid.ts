import {
  FIGURE_CATEGORIES,
  type CategoryFigureYear,
  type FigureCategory,
  type FigureEntry,
  type FiguresForm,
} from '@/src/schema/pos/category-per-branch'

/** Docket #125 — the past-figures grid's cells, and what changed in them. */

export type Cells = FiguresForm['cells']

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function cellKey(branchId: string, month: number, category: FigureCategory): string {
  return `${branchId}:${month}:${category}`
}

function parseKey(key: string): { branchId: string; month: number; category: FigureCategory } {
  const [branchId, month, category] = key.split(':')
  return { branchId, month: Number(month), category: category as FigureCategory }
}

/** The whole year as the form holds it, so changing month keeps what was
 * typed: a plain-number string per cell, '' where nothing is entered. */
export function toCells(data: CategoryFigureYear): Cells {
  const cells: Cells = {}
  for (const branch of data.branches)
    for (let month = 1; month <= 12; month++)
      for (const category of FIGURE_CATEGORIES) cells[cellKey(branch.id, month, category)] = ''
  for (const f of data.figures) cells[cellKey(f.branchId, f.month, f.category)] = String(f.amount)
  return cells
}

/** '1400000.50' and '1400000.5' are the same amount; '' is none. A lone '-'
 * is a minus sign still waiting for its number. */
function normalise(value: string | undefined): string {
  return value && Number.isFinite(Number(value)) ? String(Number(value)) : ''
}

/** Only the cells that differ from what was loaded; a blanked one clears. */
export function changedEntries(loaded: Cells, edited: Cells): FigureEntry[] {
  return Object.entries(edited).flatMap(([key, value]) => {
    const next = normalise(value)
    if (next === normalise(loaded[key])) return []
    return [{ ...parseKey(key), amount: next === '' ? null : Number(next) }]
  })
}

/** Branch-months that would be entered for the first time over sales the
 * system already has: the report would stop reading those sales. */
export function replacedMonths(
  data: CategoryFigureYear,
  entries: FigureEntry[]
): { branch: string; month: number }[] {
  const at = (branchId: string, month: number): string => `${branchId}:${month}`
  const entered = new Set(data.figures.map((f) => at(f.branchId, f.month)))
  const adding = new Set(
    entries.filter((e) => e.amount !== null).map((e) => at(e.branchId, e.month))
  )
  const names = new Map(data.branches.map((b) => [b.id, b.name]))
  return data.systemMonths
    .filter((s) => adding.has(at(s.branchId, s.month)) && !entered.has(at(s.branchId, s.month)))
    .map((s) => ({ branch: names.get(s.branchId) ?? '', month: s.month }))
}

/** A row's eight amounts as numbers, blanks as zero. */
export function rowAmounts(
  cells: Cells,
  branchId: string,
  month: number
): Record<FigureCategory, number> {
  return Object.fromEntries(
    FIGURE_CATEGORIES.map((c) => [c, Number(normalise(cells[cellKey(branchId, month, c)]) || 0)])
  ) as Record<FigureCategory, number>
}

/** Whether a branch has anything entered for a month — 0 counts. */
export function hasFigures(cells: Cells, branchId: string, month: number): boolean {
  return FIGURE_CATEGORIES.some((c) => cells[cellKey(branchId, month, c)] !== '')
}
