'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import ExportButton from '@/src/components/common/ExportButton'
import type { SalesFilterOptions, SalesReportsParams } from '@/src/schema/pos/sales-reports'
import { getSalesFilterOptions, getSalesSummary } from '../_actions/get-sales-reports'
import {
  appliesInvoiceType,
  appliesItemFilters,
  branchShown,
  useSalesReportFilters,
  type SalesReportFilters as Filters,
  type SalesReportsTab,
} from '../_hooks/useSalesReportFilters'
import SalesReportFilters from './SalesReportFilters'
import SalesReportTab from './SalesReportTab'
import DashboardTab from './dashboard/DashboardTab'
import SalesPerBranchTab from './branch/SalesPerBranchTab'
import CategoryPerBranchTab from './category/CategoryPerBranchTab'
import SalesStatCards from './SalesStatCards'
import AgentCategoryPanel from './AgentCategoryPanel'

/**
 * Scenario 85 — Sales Reports: "Units and sales by model and brand, month by
 * month." One filter bar, one row of stat cards and Agent Sales by category
 * (Docket NIG #130) shared by the tabs; Category per Branch (Docket #125) has
 * cards of its own, as entered figures name no agent. Export to Excel
 * follows the active tab: the Dashboard's month tables, the Branch Scorecard
 * with Daily Sales Monitoring, every unit sold, or the category report.
 */

const EXPORT_ENDPOINTS: Record<SalesReportsTab, string> = {
  dashboard: '/pos/reports/sales/by-month/export',
  branch: '/pos/reports/sales/scorecard/export',
  report: '/pos/reports/sales/lines/export',
  category: '/pos/reports/sales/category-per-branch/export',
}

const TABS: { key: SalesReportsTab; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'branch', label: 'Sales per Branch' },
  { key: 'report', label: 'Sales Report' },
  { key: 'category', label: 'Category per Branch' },
]

/** A branch-locked user sees one branch, so "per Branch" would mislead. */
function tabLabel(tab: SalesReportsTab, label: string, branchLocked: boolean): string {
  if (!branchLocked) return label
  return { branch: 'Branch Sales', category: 'Category Sales' }[tab as string] ?? label
}

/** What the Sales per Branch views are scoped to: the caller's own branch,
 * the chosen branch, the chosen region ("Negros Operations"), or all. */
function scopeTitle(filters: Filters, options: SalesFilterOptions | undefined): string {
  const name = (list: { id: string; name: string }[] | undefined, id: string) =>
    list?.find((o) => o.id === id)?.name
  if (options?.branchLocked) return options.branches[0]?.name ?? 'Your branch'
  const shown = branchShown(filters, options)
  const branch = shown && name(options?.branches, shown)
  if (branch) return branch
  const region = filters.region && name(options?.regions, filters.region)
  return region ? `${region} Operations` : 'All Operations'
}

/** Region and Branch are for whoever sees more than one branch: the Business
 * Owner and Head Office staff (NIG UAT 2026-11-09). A branch-tied user is
 * held to their own branch by the API, so theirs are left out of every query
 * and export. */
function withoutScope<T extends Pick<SalesReportsParams, 'regions' | 'branchIds'>>(params: T): T {
  return { ...params, regions: undefined, branchIds: undefined }
}

export default function SalesReportsView({
  canEnterFigures,
  canOpenAgents = false,
}: {
  /** Holds pos:sales-category-figures:manage (Docket #125). */
  canEnterFigures: boolean
  canOpenAgents?: boolean
}): React.JSX.Element {
  const report = useSalesReportFilters()

  const options = useQuery({
    queryKey: ['pos-sales-report-filters'],
    queryFn: async () => {
      const res = await getSalesFilterOptions()
      return res.success ? res.data : undefined
    },
    staleTime: 5 * 60_000,
  })
  const branchLocked = Boolean(options.data?.branchLocked)
  const params = branchLocked ? withoutScope(report.apiParams) : report.apiParams
  const onCategory = report.filters.tab === 'category'
  const categoryParams =
    branchLocked && report.categoryParams
      ? withoutScope(report.categoryParams)
      : report.categoryParams
  const hasFilters = branchLocked
    ? appliesItemFilters(report.filters) &&
      Boolean(
        report.filters.type ||
        report.filters.group ||
        report.filters.brand ||
        report.filters.agentCategory ||
        (appliesInvoiceType(report.filters) && report.filters.invoiceType)
      )
    : report.hasFilters

  const summary = useQuery({
    queryKey: ['pos-sales-report-summary', params],
    queryFn: async () => {
      const res = await getSalesSummary(params)
      if (!res.success || !res.data) throw new Error(res.error ?? 'Could not load sales')
      return res.data
    },
    placeholderData: keepPreviousData,
    enabled: !onCategory,
  })

  return (
    <div className="flex flex-col gap-4 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Sales Reports</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Units and sales by model and brand, month by month.
          </p>
        </div>
        {/* Each tab exports its own workbook, with the same filters. The Sales
            per Branch export is the scorecard month, so it is never empty. */}
        <ExportButton
          endpoint={EXPORT_ENDPOINTS[report.filters.tab]}
          params={onCategory ? (categoryParams ?? {}) : params}
          disabled={
            onCategory
              ? !categoryParams
              : report.filters.tab !== 'branch' && !summary.data?.lineCount
          }
        />
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sales report views">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={report.filters.tab === t.key}
            onClick={() => report.setTab(t.key)}
            className={`rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
              report.filters.tab === t.key
                ? 'border-prominent-purple-700 bg-prominent-purple-700 text-white'
                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            {tabLabel(t.key, t.label, branchLocked)}
          </button>
        ))}
      </div>

      <SalesReportFilters
        filters={report.filters}
        options={options.data}
        loading={options.isLoading}
        onRange={report.setRange}
        onFilter={report.setFilter}
        onRegion={report.setRegion}
        onCompare={report.setCompare}
        onClear={report.clearFilters}
        hasFilters={hasFilters}
      />

      {!onCategory && summary.isError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load sales for these filters. Try again, or widen the date range.
        </p>
      )}

      {!onCategory && (
        <>
          <SalesStatCards summary={summary.data} loading={summary.isLoading} />
          <AgentCategoryPanel params={params} canOpenAgents={canOpenAgents} />
        </>
      )}

      {onCategory ? (
        <CategoryPerBranchTab
          params={categoryParams}
          title={scopeTitle(report.filters, options.data)}
          canEnterFigures={canEnterFigures}
        />
      ) : report.filters.tab === 'report' ? (
        <SalesReportTab params={params} showCost={!branchLocked} />
      ) : report.filters.tab === 'dashboard' ? (
        <DashboardTab params={params} />
      ) : (
        <SalesPerBranchTab params={params} title={scopeTitle(report.filters, options.data)} />
      )}
    </div>
  )
}
