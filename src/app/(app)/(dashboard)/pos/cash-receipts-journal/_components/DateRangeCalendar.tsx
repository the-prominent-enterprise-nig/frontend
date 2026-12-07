'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { manilaToday } from '@/src/libs/format/manila-date'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = [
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

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

/** The cells of one month, Monday first: leading blanks, then every day. All
 * date-only maths on UTC, so no clock or timezone is involved. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1))
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => ymd(year, month, i + 1)),
  ]
}

interface Props {
  from: string
  to: string
  /** Called with the finished range: the first click starts it, the second ends
   * it (in either order). */
  onPick: (range: { from: string; to: string }) => void
  onClose: () => void
}

/**
 * A calendar for the Cash Receipts Journal's Custom range (Docket NIG #109):
 * click a first day, then a last day, and the days between are the range. Days
 * are Manila business days; a future day can be picked (a range may end today or
 * later), the journal simply has nothing on it yet.
 */
export default function DateRangeCalendar({ from, to, onPick, onClose }: Props): React.JSX.Element {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : manilaToday()
  const [view, setView] = useState({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)) - 1,
  })
  // The first click of a range in progress; null while none is.
  const [anchor, setAnchor] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  function step(by: number) {
    setView((v) => {
      const d = new Date(Date.UTC(v.year, v.month + by, 1))
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
    })
  }

  function pick(day: string) {
    if (!anchor) {
      setAnchor(day)
      return
    }
    onPick(day < anchor ? { from: day, to: anchor } : { from: anchor, to: day })
    setAnchor(null)
  }

  // What is shaded: the range being drawn, else the one in force.
  const shadeFrom = anchor ? (hover && hover < anchor ? hover : anchor) : from
  const shadeTo = anchor ? (hover && hover > anchor ? hover : anchor) : to

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Choose a date range"
      data-testid="date-range-calendar"
      className="absolute left-0 top-full z-30 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => step(-1)}
          className="rounded-lg p-1.5 text-gray-700 hover:bg-gray-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-semibold text-gray-900" data-testid="calendar-month">
          {MONTHS[view.month]} {view.year}
        </p>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => step(1)}
          className="rounded-lg p-1.5 text-gray-700 hover:bg-gray-100"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-gray-600">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[13px]">
        {monthCells(view.year, view.month).map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />
          const inRange = day >= shadeFrom && day <= shadeTo
          const edge = day === shadeFrom || day === shadeTo
          return (
            <button
              key={day}
              type="button"
              aria-label={day}
              aria-pressed={edge}
              data-testid={`cal-day-${day}`}
              onClick={() => pick(day)}
              onMouseEnter={() => setHover(day)}
              className={`py-1.5 ${
                edge
                  ? 'rounded-lg bg-prominent-purple-700 font-semibold text-white'
                  : inRange
                    ? 'bg-prominent-purple-50 text-prominent-purple-900'
                    : 'rounded-lg text-gray-900 hover:bg-gray-100'
              }`}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-[12px] text-gray-600" data-testid="calendar-hint">
        {anchor ? 'Now choose the last day.' : 'Choose the first day, then the last.'}
      </p>
    </div>
  )
}
