import type { CategoryPerBranch, MissingFigures } from '@/src/schema/pos/category-per-branch'

/** Docket #125 — how Category per Branch writes its figures and notes. */

export const NO_DATA = 'No data'

/** Halves round away from zero, as Excel shows them: −500.50 is (501). */
function wholePesos(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value))
}

/** Whole pesos: a dash for zero, a negative in parentheses. */
export function pesos(value: number): string {
  const whole = wholePesos(value)
  if (whole === 0) return '–'
  const text = Math.abs(whole).toLocaleString('en-PH')
  return whole < 0 ? `(${text})` : text
}

/** A difference: '+' when up, parentheses when down. */
export function signedPesos(value: number): string {
  return wholePesos(value) > 0 ? `+${pesos(value)}` : pesos(value)
}

export function percent(value: number | null, digits = 0): string {
  if (value === null) return '–'
  return `${(value * 100).toLocaleString('en-PH', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`
}

export function changeTone(value: number): string {
  if (wholePesos(value) === 0) return 'text-zinc-900'
  return value > 0 ? 'text-emerald-700' : 'text-red-700'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function position(key: string): number {
  return Number(key.slice(0, 4)) * 12 + Number(key.slice(5))
}

/** ['2025-01','2025-02','2025-05'] → 'Jan–Feb, May 2025'. */
export function monthList(keys: string[]): string {
  const sorted = [...new Set(keys)].sort()
  const runs: string[][] = []
  for (const key of sorted) {
    const run = runs.at(-1)
    const follows =
      run && position(key) === position(run.at(-1)!) + 1 && key.slice(0, 4) === run[0].slice(0, 4)
    if (follows) run.push(key)
    else runs.push([key])
  }
  const name = (key: string): string => MONTHS[Number(key.slice(5)) - 1]
  return runs
    .map((run, i) => {
      const span = run.length > 1 ? `${name(run[0])}–${name(run.at(-1)!)}` : name(run[0])
      const year = run[0].slice(0, 4)
      return runs[i + 1]?.[0].slice(0, 4) === year ? span : `${span} ${year}`
    })
    .join(', ')
}

/** 'Ajuy, Passi and Roxas', or 'Ajuy, Passi, Roxas and 14 more'. */
function branchList(names: string[]): string {
  const shown = names.length > 4 ? names.slice(0, 3) : names
  const rest = names.length - shown.length
  if (rest) return `${shown.join(', ')} and ${rest} more`
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0]
}

function missingFor(
  report: CategoryPerBranch,
  scope: MissingFigures['scope'],
  reason: MissingFigures['reason']
): MissingFigures[] {
  return report.missing.filter((m) => m.scope === scope && m.reason === reason)
}

/** Notes shown before the rest are only counted. */
const MAX_GROUPS = 3

/** One note per set of months, so no branch is said to miss a month it has.
 * The months most branches miss come first. */
function blankNotes(
  found: MissingFigures[],
  write: (months: string, branches: string) => string
): string[] {
  const groups = new Map<string, string[]>()
  for (const { months, branch } of found) {
    const key = monthList(months)
    groups.set(key, [...(groups.get(key) ?? []), branch])
  }
  const sorted = [...groups].sort(([, a], [, b]) => b.length - a.length)
  const rest = sorted.slice(MAX_GROUPS).flatMap(([, branches]) => branches)
  return [
    ...sorted.slice(0, MAX_GROUPS).map(([months, names]) => write(months, branchList(names))),
    ...(rest.length ? [`Other months are missing for ${branchList(rest)}.`] : []),
  ]
}

function partialMonths(report: CategoryPerBranch, scope: MissingFigures['scope']): string | null {
  const found = missingFor(report, scope, 'partial_month')
  return found.length ? monthList(found.flatMap((m) => m.months)) : null
}

/** Why the comparison reads "No data" — empty once it is complete. */
export function comparisonNotes(report: CategoryPerBranch): string[] {
  const partial = partialMonths(report, 'comparison')
  return [
    ...blankNotes(
      missingFor(report, 'comparison', 'no_data'),
      (months, branches) => `Figures are missing for ${months}: ${branches}.`
    ),
    ...(partial
      ? [
          `${partial} was entered as whole months, so part of a month can't be compared. Choose From and To dates that cover whole months.`,
        ]
      : []),
  ]
}

/** What to know about the report period's own figures. */
export function periodNotes(report: CategoryPerBranch): string[] {
  const partial = partialMonths(report, 'period')
  return [
    ...(report.enteredMonths.length
      ? [`Includes figures entered by hand for ${monthList(report.enteredMonths)}.`]
      : []),
    ...(partial
      ? [
          `${partial} has entered figures, but only part of it is in this period, so the system's own sales are shown for those days.`,
        ]
      : []),
    ...blankNotes(
      missingFor(report, 'period', 'no_data'),
      (months, branches) => `No sales or entered figures for ${months} in ${branches}.`
    ),
  ]
}
