import * as XLSX from 'xlsx'
import type { FigureBranch } from '@/src/schema/pos/category-per-branch'
import { CATEGORY_COLUMNS } from '../../_components/category/category-columns'
import { cellKey, MONTH_NAMES, type Cells } from './figures-grid'
import {
  headingOf,
  readNamedRows,
  type SheetCell,
  type SheetFigure,
  type SheetResult,
} from './figures-sheet'

/**
 * Docket #125 — the Excel file past figures come in from: one sheet per
 * month, a row per branch. Read in the browser; nothing is uploaded, and what
 * is read goes into the grid as unsaved changes.
 */

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024

export interface ImportedMonth extends SheetResult {
  month: number
  sheet: string
}

export interface ImportResult {
  months: ImportedMonth[]
  /** Sheets left out, and why. */
  skipped: string[]
  /** Sheets whose figures an earlier sheet for the same month already gave. */
  overlaps: string[]
  /** The only sheet named no month, so it goes to the month on screen. */
  assumedMonth: boolean
}

const INPUT_COLUMNS = CATEGORY_COLUMNS.flatMap((c) => (c.category ? [c.category] : []))

/** A file to fill in, with what is already entered: the eight columns that
 * are typed, not the computed ones. */
export function downloadTemplate(
  year: number,
  lastMonth: number,
  branches: FigureBranch[],
  cells: Cells
): void {
  const book = XLSX.utils.book_new()
  for (let month = 1; month <= lastMonth; month++) {
    const rows = branches.map((b) => [
      b.name,
      ...INPUT_COLUMNS.map((c) => {
        const value = cells[cellKey(b.id, month, c)]
        return value ? Number(value) : ''
      }),
    ])
    const sheet = XLSX.utils.aoa_to_sheet([['Branch', ...INPUT_COLUMNS.map(headingOf)], ...rows])
    sheet['!cols'] = [{ wch: 26 }, ...INPUT_COLUMNS.map(() => ({ wch: 18 }))]
    XLSX.utils.book_append_sheet(book, sheet, `${MONTH_NAMES[month - 1]} ${year}`)
  }
  XLSX.writeFile(book, `past-sales-figures-${year}.xlsx`)
}

const SHORT_YEAR = new RegExp(
  `(?:${MONTH_NAMES.map((m) => m.slice(0, 3)).join('|')})[a-z]*[\\s'’._-]*(\\d{2})(?![\\d-])`,
  'i'
)

/** The months and year a sheet's name mentions: 'Jan 2025', 'SEPTEMBER',
 * 'Jan 24'. */
function readSheetName(name: string): { months: number[]; year: number | null } {
  const words = name.toLowerCase().match(/[a-z]+/g) ?? []
  const months = words.flatMap((word) => {
    const at = MONTH_NAMES.findIndex((m) => {
      const full = m.toLowerCase()
      return word === full || word === full.slice(0, 3) || (word === 'sept' && full === 'september')
    })
    return at === -1 ? [] : [at + 1]
  })
  const year = /(?:^|\D)(20\d{2})(?:\D|$)/.exec(name)?.[1]
  const short = SHORT_YEAR.exec(name)?.[1]
  return { months: [...new Set(months)], year: Number(year ?? (short ? `20${short}` : 0)) || null }
}

/** A sheet's rows. An Excel error is kept as its text, so that it is reported:
 * sheet_to_json alone gives it as an empty cell. */
function rowsOf(sheet: XLSX.WorkSheet): SheetCell[][] {
  for (const [at, cell] of Object.entries(sheet)) {
    if (!at.startsWith('!') && cell.t === 'e') sheet[at] = { t: 's', v: cell.w ?? '#ERROR!' }
  }
  return XLSX.utils.sheet_to_json<SheetCell[]>(sheet, { header: 1, raw: true, defval: '' })
}

/** Why a sheet can't be read into this year, or null when it can. */
function problemWith(
  name: string,
  target: { year: number; lastMonth: number },
  alone: boolean
): string | null {
  const { months, year } = readSheetName(name)
  if (year && year !== target.year) return `${name}: it is for ${year}, not ${target.year}`
  if (months.length > 1) return `${name}: it covers more than one month`
  if (!months.length && !alone) return `${name}: its name doesn't say which month it is`
  if (months[0] > target.lastMonth) return `${name}: that month hasn't happened yet`
  return null
}

/** Drops the figures an earlier sheet for this month already gave, as a branch
 * found twice in one sheet is read once, and says which sheet that was. */
function withoutEarlier(
  read: SheetResult,
  month: number,
  earlier: ImportedMonth[]
): { figures: SheetFigure[]; overlap: string | null } {
  const cellOf = (f: SheetFigure): string => `${f.branchId}:${f.category}`
  const givenBy = new Map(
    earlier
      .filter((m) => m.month === month)
      .flatMap((m) => m.figures.map((f) => [cellOf(f), m.sheet] as [string, string]))
  )
  const repeated = read.figures.filter((f) => givenBy.has(cellOf(f)))
  if (!repeated.length) return { figures: read.figures, overlap: null }
  const sheets = [...new Set(repeated.map((f) => givenBy.get(cellOf(f))))].join(', ')
  const count = new Set(repeated.map((f) => f.branchId)).size
  return {
    figures: read.figures.filter((f) => !givenBy.has(cellOf(f))),
    overlap: `${MONTH_NAMES[month - 1]} was already read from ${sheets}, so the figures here for ${count} ${
      count === 1 ? 'branch' : 'branches'
    } were left out`,
  }
}

export function readWorkbook(
  data: ArrayBuffer,
  target: { year: number; month: number; lastMonth: number },
  branches: FigureBranch[]
): ImportResult {
  const book = XLSX.read(data, { type: 'array' })
  const alone = book.SheetNames.length === 1
  const result: ImportResult = { months: [], skipped: [], overlaps: [], assumedMonth: false }

  for (const name of book.SheetNames) {
    const problem = problemWith(name, target, alone)
    if (problem) {
      result.skipped.push(problem)
      continue
    }
    const read = readNamedRows(rowsOf(book.Sheets[name]), branches)
    if (!read) {
      result.skipped.push(`${name}: no branch names found`)
      continue
    }
    const [named] = readSheetName(name).months
    if (!named) result.assumedMonth = true
    const month = named ?? target.month
    const { figures, overlap } = withoutEarlier(read, month, result.months)
    if (overlap) result.overlaps.push(`${name}: ${overlap}`)
    result.months.push({ ...read, figures, month, sheet: name })
  }
  return result
}
