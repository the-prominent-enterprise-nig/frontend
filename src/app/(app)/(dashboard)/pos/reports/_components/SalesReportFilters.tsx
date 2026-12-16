'use client'

import ReportDateRange, { type DateRange } from '@/src/components/common/ReportDateRange'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import {
  SALES_AGENT_CATEGORY_OPTIONS,
  type SalesFilterOptions,
} from '@/src/schema/pos/sales-reports'
import type { CompareMode } from '@/src/schema/pos/category-per-branch'
import { SALES_REPORT_INVOICE_TYPE_OPTIONS } from '@/src/libs/pos/invoice-type-options'
import {
  activeRange,
  appliesInvoiceType,
  appliesItemFilters,
  branchShown,
  type SalesFilterKey,
  type SalesReportFilters,
} from '../_hooks/useSalesReportFilters'

interface Props {
  filters: SalesReportFilters
  options: SalesFilterOptions | undefined
  loading: boolean
  onRange: (range: DateRange) => void
  onFilter: (key: SalesFilterKey, value: string) => void
  onRegion: (region: string, branchStillValid: boolean) => void
  onCompare: (changes: { compare?: CompareMode; compareRange?: DateRange }) => void
  onClear: () => void
  hasFilters: boolean
}

type Option = { id: string; name: string }

const COMPARE_OPTIONS: { value: CompareMode; label: string }[] = [
  { value: 'last_year', label: 'Same period last year' },
  { value: 'previous', label: 'Previous period' },
  { value: 'custom', label: 'Custom period' },
  { value: 'none', label: 'No comparison' },
]

function toOptions(list: Option[] | undefined): { value: string; label: string }[] {
  return (list ?? []).map((o) => ({ value: o.id, label: o.name }))
}

/** Scenario 85 — the filter bar every Sales Reports tab shares. */
export default function SalesReportFilters({
  filters,
  options,
  loading,
  onRange,
  onFilter,
  onRegion,
  onCompare,
  onClear,
  hasFilters,
}: Props): React.JSX.Element {
  const onCategory = filters.tab === 'category'
  // A caravan has no row of its own on Category per Branch (see branchShown).
  const branches = (options?.branches ?? []).filter(
    (b) => (!filters.region || b.region === filters.region) && !(onCategory && b.hostBranchId)
  )
  const branchValue = branchShown(filters, options)

  function changeRegion(region: string): void {
    const branch = options?.branches.find((b) => b.id === filters.branch)
    onRegion(region, !filters.branch || !region || branch?.region === region)
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        {/* Sales per Branch keeps its own dates (this month to date by
            default), so switching tabs never drags a twelve-month range
            onto the scorecard. */}
        <ReportDateRange value={activeRange(filters)} onChange={onRange} showPresets={false} />
        {/* A branch-tied user (Branch Manager) only ever sees their own
            branch, so Region and Branch would do nothing — name the branch
            instead of offering filters that can't change the figures. */}
        {options?.branchLocked ? (
          <div className="flex flex-col gap-1 text-xs text-zinc-600">
            Branch
            <span className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-medium text-zinc-900">
              {options.branches[0]?.name ?? 'Your branch'}
            </span>
          </div>
        ) : (
          <>
            <Filter label="Region">
              <SearchableSelect
                value={filters.region}
                onChange={changeRegion}
                options={toOptions(options?.regions)}
                placeholder="All regions"
                loading={loading}
                clearable
                portal
              />
            </Filter>
            <Filter label="Branch">
              <SearchableSelect
                value={branchValue}
                onChange={(v) => onFilter('branch', v)}
                options={toOptions(branches)}
                placeholder="All branches"
                loading={loading}
                clearable
                portal
              />
            </Filter>
          </>
        )}
        {appliesItemFilters(filters) && (
          <ItemFilters filters={filters} options={options} loading={loading} onFilter={onFilter} />
        )}
        {onCategory && <CompareFilter filters={filters} onCompare={onCompare} />}
        {/* Docket #106 — cash or installment, for reconciling the Sales
            Report. The other tabs stay on every sale. */}
        {appliesInvoiceType(filters) && (
          <Filter label="Invoice Type">
            <SearchableSelect
              value={filters.invoiceType}
              onChange={(v) => onFilter('invoiceType', v)}
              options={SALES_REPORT_INVOICE_TYPE_OPTIONS}
              placeholder="All invoice types"
              ariaLabel="Invoice Type"
              clearable
              portal
            />
          </Filter>
        )}
        {hasFilters && (
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg px-2.5 py-2 text-xs font-medium text-prominent-purple-700 hover:bg-prominent-purple-50"
          >
            Clear filters
          </button>
        )}
      </div>
    </section>
  )
}

function Filter({
  label,
  width = 'w-40',
  children,
}: {
  label: string
  width?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <label className={`flex ${width} flex-col gap-1 text-xs text-zinc-600`}>
      {label}
      {children}
    </label>
  )
}

function ItemFilters({
  filters,
  options,
  loading,
  onFilter,
}: Pick<Props, 'filters' | 'options' | 'loading' | 'onFilter'>): React.JSX.Element {
  return (
    <>
      <Filter label="Type">
        <SearchableSelect
          value={filters.type}
          onChange={(v) => onFilter('type', v)}
          options={toOptions(options?.types)}
          placeholder="All types"
          loading={loading}
          clearable
          portal
        />
      </Filter>
      <Filter label="Group">
        <SearchableSelect
          value={filters.group}
          onChange={(v) => onFilter('group', v)}
          options={toOptions(options?.groups)}
          placeholder="All groups"
          loading={loading}
          clearable
          portal
        />
      </Filter>
      <Filter label="Brand">
        <SearchableSelect
          value={filters.brand}
          onChange={(v) => onFilter('brand', v)}
          options={toOptions(options?.brands)}
          placeholder="All brands"
          loading={loading}
          clearable
          portal
        />
      </Filter>
      {/* Docket NIG #130 — the selling agent's category. Office sales have
          none, so any choice leaves them out. */}
      <Filter label="Agent Category">
        <SearchableSelect
          value={filters.agentCategory}
          onChange={(v) => onFilter('agentCategory', v)}
          options={SALES_AGENT_CATEGORY_OPTIONS}
          placeholder="All categories"
          ariaLabel="Agent Category"
          clearable
          portal
        />
      </Filter>
    </>
  )
}

/** Docket #125 — what Category per Branch is compared with. */
function CompareFilter({
  filters,
  onCompare,
}: Pick<Props, 'filters' | 'onCompare'>): React.JSX.Element {
  return (
    <>
      <Filter label="Compare with" width="w-52">
        <SearchableSelect
          value={filters.compare}
          onChange={(v) => v && onCompare({ compare: v as CompareMode })}
          options={COMPARE_OPTIONS}
          placeholder="Compare with"
          ariaLabel="Compare with"
          portal
        />
      </Filter>
      {filters.compare === 'custom' && (
        <fieldset aria-label="Comparison dates">
          <ReportDateRange
            value={filters.compareRange}
            onChange={(compareRange) => onCompare({ compareRange })}
            showPresets={false}
          />
        </fieldset>
      )}
    </>
  )
}
