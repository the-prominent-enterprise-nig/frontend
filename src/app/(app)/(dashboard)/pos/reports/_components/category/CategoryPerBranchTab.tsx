'use client'

import Link from 'next/link'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { PencilLine } from 'lucide-react'
import type {
  CategoryPerBranch,
  CategoryPerBranchParams,
} from '@/src/schema/pos/category-per-branch'
import { getCategoryPerBranch } from '../../_actions/get-sales-reports'
import { money, StatCard } from '../SalesStatCards'
import CategoryTable from './CategoryTable'
import { changeTone, comparisonNotes, NO_DATA, percent, periodNotes } from './category-format'

/**
 * Docket #125 — Category per Branch: the Sales Admin Clerk's monthly report.
 * Its cards read this report rather than the shared summary, which is the
 * system's own sales only and would disagree with a month entered by hand.
 */
export default function CategoryPerBranchTab({
  params,
  title,
  canEnterFigures,
}: {
  params: CategoryPerBranchParams | null
  title: string
  canEnterFigures: boolean
}): React.JSX.Element {
  const query = useQuery({
    queryKey: ['pos-category-per-branch', params],
    queryFn: async () => {
      const res = await getCategoryPerBranch(params!)
      if (!res.success || !res.data) throw new Error(res.message ?? 'Could not load the report')
      return res.data
    },
    enabled: params !== null,
    placeholderData: keepPreviousData,
  })

  if (!params) {
    return <Message text="Choose both dates, with From on or before To." />
  }
  if (query.isError) {
    return <Message text={`Could not load Category per Branch. ${query.error.message}`} error />
  }
  if (!query.data) return <Message text="Loading…" />
  return (
    <>
      <Cards report={query.data} />
      <ReportCard report={query.data} title={title} canEnterFigures={canEnterFigures} />
    </>
  )
}

function Message({ text, error = false }: { text: string; error?: boolean }): React.JSX.Element {
  return (
    <p
      className={
        error
          ? 'rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700'
          : 'rounded-xl border border-zinc-200 bg-white px-4 py-12 text-center text-sm text-zinc-500'
      }
    >
      {text}
    </p>
  )
}

function signedMoney(value: number): string {
  return value < 0 ? `(${money(-value)})` : `${value > 0 ? '+' : ''}${money(value)}`
}

function Cards({ report }: { report: CategoryPerBranch }): React.JSX.Element {
  const { comparison, comparisonTotal, difference, growth, topBranch } = report
  const none = comparison ? NO_DATA : '—'
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        label={`Total Sales, ${report.period.label}`}
        value={money(report.total.grandTotal)}
        note={`${report.rows.length} ${report.rows.length === 1 ? 'branch' : 'branches'}`}
      />
      <StatCard
        label={comparison ? `Total Sales, ${comparison.label}` : 'Compared with'}
        value={comparisonTotal ? money(comparisonTotal.grandTotal) : none}
        note={comparison ? undefined : 'No comparison chosen'}
      />
      <StatCard
        label="Difference"
        value={difference ? signedMoney(difference.grandTotal) : none}
        note={growth === null ? undefined : `${growth > 0 ? '+' : ''}${percent(growth, 1)} growth`}
        tone={difference ? changeTone(difference.grandTotal) : undefined}
      />
      <StatCard
        label="Top branch"
        value={topBranch?.name ?? '—'}
        note={
          topBranch ? `${money(topBranch.total)} · ${percent(topBranch.share)} of total` : undefined
        }
      />
    </div>
  )
}

function ReportCard({
  report,
  title,
  canEnterFigures,
}: {
  report: CategoryPerBranch
  title: string
  canEnterFigures: boolean
}): React.JSX.Element {
  const missing = comparisonNotes(report)
  const year = (report.comparison ?? report.period).from.slice(0, 4)
  return (
    <section className="rounded-xl border border-zinc-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Sales Category per Branch</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            {title} · {report.period.label}
          </p>
        </div>
        {canEnterFigures && (
          <Link
            href={`/pos/reports/category-figures?year=${year}`}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <PencilLine className="h-4 w-4" />
            Enter past figures
          </Link>
        )}
      </header>
      {missing.length > 0 && (
        <div className="mx-4 mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {missing.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      <CategoryTable report={report} />
      <footer className="flex flex-col gap-1 border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500">
        {periodNotes(report).map((note) => (
          <p key={note}>{note}</p>
        ))}
        <p>
          Gross sales at LCP, VAT included, with refunds taken off. Percentages under 3E and Non-3E
          are shares of Furniture.
        </p>
      </footer>
    </section>
  )
}
