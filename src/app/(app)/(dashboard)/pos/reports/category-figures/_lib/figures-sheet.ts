import type { FigureBranch, FigureCategory } from '@/src/schema/pos/category-per-branch'
import { CATEGORY_COLUMNS } from '../../_components/category/category-columns'

/**
 * Docket #125 — reads rows laid out like the clerk's report, whether pasted
 * from Excel or read from a file: a branch name, then the report's columns.
 * Computed columns (3E / Non-3E, the totals) are skipped, and so are the
 * summary rows under the branches.
 */

export type SheetCell = string | number | null | undefined

export interface SheetFigure {
  branchId: string
  category: FigureCategory
  /** The plain number, e.g. '-5000'. */
  value: string
}

export interface SheetResult {
  figures: SheetFigure[]
  /** Names in the branch column that match no branch. */
  unmatched: string[]
  /** 'Ajuy, Cellphone: #REF!' */
  unreadable: string[]
  /** Columns or branches that appear twice; the first is the one read. */
  repeated: string[]
  /** Headings of columns with amounts in them that match none of ours. */
  unknownColumns: string[]
  /** No headings came, so the report's column order was used. */
  assumedColumns?: boolean
  /** Rows of amounts below the last branch. */
  extraRows?: number
}

/** Letters and digits only: case, spacing, hyphens and accents all vary. */
function squash(text: string): string {
  return text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * An amount as Excel shows it. '' when the cell is empty, null when it isn't
 * an amount. "(5,000)" is −5,000, and a dash is how Excel's accounting format
 * writes zero. The peso sign may stand outside either: "₱ (5,000.00)", "₱ -",
 * "₱-5,000.00".
 */
export function parseAmount(cell: SheetCell): string | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? round(cell) : null
  const text = (cell ?? '')
    .replace(/[₱,\s]/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/^([-(]?)p(hp)?/i, '$1')
  if (!asText(cell)) return ''
  if (text === '-') return '0'
  const inParentheses = /^\((.+)\)$/.exec(text)
  const digits = inParentheses?.[1] ?? text
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(digits)) return null
  return round(inParentheses ? -Math.abs(Number(digits)) : Number(digits))
}

/**
 * A single cell the amount box would get wrong on its own: it keeps only the
 * digits and a leading minus, so "(5,000)" and "₱-5,000" would lose their sign
 * and a dash would be blank.
 */
export function needsReading(text: string): boolean {
  return /[(\-−–—]/.test(text)
}

function round(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** What the clerk's report calls a branch when it isn't our name for it. */
const ALIASES: Record<string, string> = {
  gttown: 'gt',
  mabiniasc: 'aircoolmabini',
  aircoolpanay: 'aircoolmabini',
}

/**
 * The branch a name stands for: the same name, the part after a dash
 * ("Buenavista" for "Guimaras - Buenavista"), or a known alias. Never a
 * partial match — "Mabini-ASC" must not land on Mabini. An open branch is
 * meant before a closed one of the same name.
 */
export function matchBranch(name: string, branches: FigureBranch[]): FigureBranch | null {
  return (
    matchAmong(
      name,
      branches.filter((b) => b.isActive)
    ) ??
    matchAmong(
      name,
      branches.filter((b) => !b.isActive)
    )
  )
}

function matchAmong(name: string, branches: FigureBranch[]): FigureBranch | null {
  const wanted = squash(name)
  if (!wanted) return null
  const only = (found: FigureBranch[]): FigureBranch | null =>
    found.length === 1 ? found[0] : null
  const called = (text: string): FigureBranch | null =>
    only(branches.filter((b) => squash(b.name) === text))
  return (
    called(wanted) ??
    only(branches.filter((b) => squash(b.name.split(/\s[-–—]\s/).at(-1) ?? '') === wanted)) ??
    (ALIASES[wanted] ? called(ALIASES[wanted]) : null)
  )
}

/** Rows that head or sum the report rather than name a branch. */
function isSummaryLabel(name: string): boolean {
  return /^(branch|total|grandtotal|contribution|difference|growth|salescategory|salesadmin|panayoperations|negrosoperations|allbranches|january|february|march|april|may|june|july|august|september|october|november|december|note)/.test(
    squash(name)
  )
}

/** A column heading's category; 'computed' for one the report works out;
 * null for a heading that isn't one of the report's. */
function categoryOfHeading(heading: string): FigureCategory | 'computed' | null {
  const text = squash(heading)
  if (/^total|^grandtotal|^3enon3e$|^cont/.test(text)) return 'computed'
  if (/appliance/.test(text)) return 'appliance'
  if (/^(furniture)?3e$/.test(text)) return 'furniture_3e'
  if (/^(furniture)?non3e$/.test(text)) return 'furniture_non_3e'
  if (/smallitem/.test(text)) return 'small_items'
  if (/computer|laptop/.test(text)) return 'it_computer'
  if (/cellphone/.test(text)) return 'it_cellphone'
  if (/^(pac)?units?$/.test(text)) return 'pac_units'
  if (/parts|service/.test(text)) return 'pac_parts_services'
  return null
}

type ColumnMap = Map<number, FigureCategory>

const asText = (cell: SheetCell): string => (cell == null ? '' : String(cell).trim())

/** A row of column headings and no amounts. Part of the report may be copied
 * without its Appliance column. */
function isHeadingRow(row: SheetCell[]): boolean {
  const headings = row.map((cell) => categoryOfHeading(asText(cell)))
  return headings.some((h) => h && h !== 'computed') && !row.some((cell) => parseAmount(cell))
}

interface Headings {
  columns: ColumnMap
  repeated: string[]
  /** The columns whose heading isn't one of the report's, and what it says. */
  unknown: Map<number, string>
  end: number
}

/** The column of each category, read off the heading row and the one under
 * it (3E and Units sit in the second). Null when there is no heading. */
function readHeadings(rows: SheetCell[][]): Headings | null {
  const withAppliance = rows.findIndex((row) =>
    row.some((cell) => categoryOfHeading(asText(cell)) === 'appliance')
  )
  const top = withAppliance === -1 ? rows.findIndex(isHeadingRow) : withAppliance
  if (top === -1) return null
  const columns: ColumnMap = new Map()
  const repeated = new Set<string>()
  const unknown = new Map<number, string>()
  const next = rows[top + 1] ?? []
  const under = next.some((cell) => categoryOfHeading(asText(cell))) ? next : []
  const width = Math.max(rows[top].length, under.length)
  for (let i = 0; i < width; i++) {
    const heading = asText(under[i]) || asText(rows[top][i])
    const category = categoryOfHeading(asText(under[i])) ?? categoryOfHeading(asText(rows[top][i]))
    if (!category && heading) unknown.set(i, heading)
    if (!category || category === 'computed') continue
    if ([...columns.values()].includes(category)) repeated.add(headingOf(category))
    else columns.set(i, category)
  }
  return { columns, repeated: [...repeated], unknown, end: top + (under.length ? 2 : 1) }
}

/** The unknown columns that hold amounts; one of notes is no loss. */
function unknownColumns(headings: Headings | null, body: SheetCell[][]): string[] {
  return [...(headings?.unknown ?? [])]
    .filter(([i]) => body.some((row) => parseAmount(row[i])))
    .map(([, heading]) => heading)
}

export function headingOf(category: FigureCategory): string {
  const column = CATEGORY_COLUMNS.find((c) => c.category === category)
  return column?.group?.startsWith('PAC') ? `PAC ${column.header}` : (column?.header ?? category)
}

/** With no heading row: the report's own order, after the branch name. */
function reportOrder(nameColumn: number): ColumnMap {
  return new Map(
    CATEGORY_COLUMNS.flatMap((c, i) =>
      c.category ? [[nameColumn + 1 + i, c.category] as [number, FigureCategory]] : []
    )
  )
}

/** The first column with a name in it. Null for a block of numbers only; an
 * Excel error ('#REF!') is a bad amount, not a name. */
function findNameColumn(rows: SheetCell[][]): number | null {
  const width = Math.max(0, ...rows.map((r) => r.length))
  for (let i = 0; i < width; i++) {
    if (rows.some((r) => /^[^#]*[a-z]/i.test(asText(r[i])) && parseAmount(r[i]) === null)) return i
  }
  return null
}

/** Reads rows that name their branches. Null when none does. */
export function readNamedRows(rows: SheetCell[][], branches: FigureBranch[]): SheetResult | null {
  const headings = readHeadings(rows)
  const body = headings ? rows.slice(headings.end) : rows
  const nameColumn = findNameColumn(body)
  if (nameColumn === null) return null
  const columns = headings?.columns ?? reportOrder(nameColumn)

  const result: SheetResult = {
    figures: [],
    unmatched: [],
    unreadable: [],
    repeated: headings?.repeated ?? [],
    unknownColumns: unknownColumns(headings, body),
    assumedColumns: !headings,
  }
  const seen = new Set<string>()
  for (const row of body) {
    const name = asText(row[nameColumn])
    const branch = matchBranch(name, branches)
    if (branch && seen.has(branch.id)) result.repeated.push(branch.name)
    else if (branch) readRow(row, branch, columns, result)
    else if (name && !isSummaryLabel(name)) result.unmatched.push(name)
    if (branch) seen.add(branch.id)
  }
  return result
}

function readRow(
  row: SheetCell[],
  branch: FigureBranch,
  columns: ColumnMap,
  result: SheetResult
): void {
  for (const [index, category] of columns) {
    const value = parseAmount(row[index])
    if (value === null) {
      result.unreadable.push(`${branch.name}, ${headingOf(category)}: ${asText(row[index])}`)
    } else if (value !== '') {
      result.figures.push({ branchId: branch.id, category, value })
    }
  }
}

/** A block copied from Excel: rows on newlines, cells on tabs. A cell with a
 * line break of its own comes in quotes, the quotes inside it doubled. */
export function splitBlock(text: string): string[][] {
  const rows: string[][] = [[]]
  const cells = text.replace(/\r/g, '').matchAll(/(?:"((?:[^"]|"")*)"|([^\t\n]*))(\t|\n|$)/g)
  for (const [, quoted, plain, end] of cells) {
    rows.at(-1)!.push(quoted === undefined ? plain : quoted.replace(/""/g, '"').replace(/\n/g, ' '))
    if (end === '') break
    if (end === '\n') rows.push([])
  }
  const isEnd = ([first, ...rest]: string[]): boolean => first === '' && !rest.length
  while (rows.length > 1 && isEnd(rows.at(-1)!)) rows.pop()
  return rows
}

/**
 * A block of numbers with no names, laid on the grid from the cell it was
 * pasted into. `column` counts the report's columns, computed ones included,
 * so a block copied across them lines up and theirs is dropped. A block that
 * never had them (the template's) looks the same, so the result says the order
 * was assumed. Headings copied with the block say which column is which, and
 * take no branch's row.
 */
export function readPositionedBlock(
  block: string[][],
  start: { row: number; column: number },
  branches: FigureBranch[]
): SheetResult & { rows: string[] } {
  const headings = readHeadings(block)
  const body = headings ? block.slice(headings.end) : block
  const width = Math.max(...block.map((cells) => cells.length))
  const covered = CATEGORY_COLUMNS.slice(start.column, start.column + width)
  const result: SheetResult & { rows: string[] } = {
    figures: [],
    unmatched: [],
    unreadable: [],
    repeated: headings?.repeated ?? [],
    unknownColumns: unknownColumns(headings, body),
    assumedColumns: !headings && covered.some((c) => !c.category),
    extraRows: body
      .slice(Math.max(0, branches.length - start.row))
      .filter((cells) => cells.some((cell) => parseAmount(cell))).length,
    rows: [],
  }
  body.forEach((cells, r) => {
    const branch = branches[start.row + r]
    if (!branch) return
    result.rows.push(branch.name)
    cells.forEach((cell, c) => {
      const category = headings
        ? headings.columns.get(c)
        : CATEGORY_COLUMNS[start.column + c]?.category
      if (!category) return
      const value = parseAmount(cell)
      if (value === null)
        result.unreadable.push(`${branch.name}, ${headingOf(category)}: ${cell.trim()}`)
      else result.figures.push({ branchId: branch.id, category, value })
    })
  })
  return result
}
