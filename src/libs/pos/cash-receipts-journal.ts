import { addDaysIso, manilaToday } from '@/src/libs/format/manila-date'
import type { JournalRow } from '@/src/libs/data/CashReceiptsJournalData'

// Docket NIG #109 — the Cash Receipts Journal's date presets and spreadsheet.

export type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'custom'

export const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'custom', label: 'Custom range' },
]

/** The Manila days a preset covers, as yyyy-mm-dd. `custom` has no range of its
 * own: the caller's two date inputs are it. A week starts on Monday, as in the
 * other Philippine business reports. */
export function presetRange(
  preset: Exclude<DatePreset, 'custom'>,
  today: string = manilaToday()
): { from: string; to: string } {
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]
  const firstOfMonth = `${today.slice(0, 7)}-01`
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const day = addDaysIso(today, -1)
      return { from: day, to: day }
    }
    case 'week': {
      // getUTCDay on a date-only value: no clock or timezone is involved.
      const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
      return { from: addDaysIso(today, -weekday), to: today }
    }
    case 'month':
      return { from: firstOfMonth, to: today }
    case 'last_month': {
      const last = addDaysIso(firstOfMonth, -1)
      const py = m === 1 ? y - 1 : y
      const pm = m === 1 ? 12 : m - 1
      return { from: `${py}-${String(pm).padStart(2, '0')}-01`, to: last }
    }
  }
}

/** Which preset a range is, if it is exactly one — so reopening the page on a
 * remembered range lights the right chip. */
export function presetOf(from: string, to: string, today: string = manilaToday()): DatePreset {
  const found = DATE_PRESETS.find((p) => {
    if (p.value === 'custom') return false
    const r = presetRange(p.value, today)
    return r.from === from && r.to === to
  })
  return found ? found.value : 'custom'
}

const csvCell = (value: string | number): string => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** The filtered journal as a spreadsheet: the table's columns, in its order,
 * one line per row, the amount as a plain number. */
export function journalCsv(rows: JournalRow[], dateLabel: (iso: string) => string): string {
  const header = [
    'Date',
    'Receipt no.',
    'Stub',
    'Source',
    'Payor',
    'Branch',
    'Cashier',
    'Method',
    'Amount',
  ]
  const lines = rows.map((r) =>
    [
      dateLabel(r.date),
      r.receiptNo ?? '',
      r.stub,
      r.sourceLabel,
      r.payor,
      r.branch,
      r.cashier,
      r.method,
      r.amount.toFixed(2),
    ]
      .map(csvCell)
      .join(',')
  )
  // A leading BOM so Excel reads the peso-free text as UTF-8.
  return `﻿${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`
}
