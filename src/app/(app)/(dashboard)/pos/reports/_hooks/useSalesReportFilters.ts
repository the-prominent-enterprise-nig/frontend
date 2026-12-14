'use client'

import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { DateRange } from '@/src/components/common/ReportDateRange'
import {
  SALES_AGENT_CATEGORY_OPTIONS,
  type SalesReportsParams,
} from '@/src/schema/pos/sales-reports'
import { SALES_REPORT_INVOICE_TYPE_OPTIONS } from '@/src/libs/pos/invoice-type-options'

/** Scenario 85 — the three Sales Reports tabs. */
export type SalesReportsTab = 'dashboard' | 'branch' | 'report'
const TABS: SalesReportsTab[] = ['dashboard', 'branch', 'report']

export type SalesFilterKey =
  | 'region'
  | 'branch'
  | 'type'
  | 'group'
  | 'brand'
  | 'agentCategory'
  | 'invoiceType'
const FILTER_KEYS: SalesFilterKey[] = [
  'region',
  'branch',
  'type',
  'group',
  'brand',
  'agentCategory',
  'invoiceType',
]

export interface SalesReportFilters {
  tab: SalesReportsTab
  /** Dashboard and Sales Report. */
  range: DateRange
  /** Sales per Branch keeps its own dates: quotas are monthly, so it opens on
   * this month to date rather than the Dashboard's twelve months. */
  branchRange: DateRange
  region: string
  branch: string
  type: string
  group: string
  brand: string
  /** Docket NIG #130 — every tab. */
  agentCategory: string
  /** Docket #106 — Sales Report tab only (see toApiParams). */
  invoiceType: string
}

function iso(d: Date): string {
  // Local-date ISO — toISOString() would shift a PH-local date back a day.
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** Twelve months to date: the first of the month eleven months back, through
 * today — the span the Dashboard's month-by-month panels are built for. */
export function defaultRange(now = new Date()): DateRange {
  return { from: iso(new Date(now.getFullYear(), now.getMonth() - 11, 1)), to: iso(now) }
}

/** This month to date — Sales per Branch's default. */
export function monthToDate(now = new Date()): DateRange {
  return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) }
}

/** A link's Invoice Type, kept only if it is one of the filter's choices: the
 * backend refuses any other value, which would leave the report failing to load
 * under a filter the user cannot see (e.g. "mixed", the Transactions list's). */
function knownInvoiceType(value: string | null): string {
  return SALES_REPORT_INVOICE_TYPE_OPTIONS.some((o) => o.value === value) ? (value ?? '') : ''
}

/** The same for a link's agent category. */
function knownAgentCategory(value: string | null): string {
  return SALES_AGENT_CATEGORY_OPTIONS.some((o) => o.value === value) ? (value ?? '') : ''
}

function readFilters(params: URLSearchParams): SalesReportFilters {
  const tab = params.get('tab') as SalesReportsTab | null
  const fallback = defaultRange()
  const linked = { from: params.get('from'), to: params.get('to') }
  return {
    tab: tab && TABS.includes(tab) ? tab : 'dashboard',
    range: { from: linked.from ?? fallback.from, to: linked.to ?? fallback.to },
    branchRange:
      tab === 'branch' && linked.from && linked.to
        ? { from: linked.from, to: linked.to }
        : monthToDate(),
    region: params.get('region') ?? '',
    branch: params.get('branch') ?? '',
    type: params.get('type') ?? '',
    group: params.get('group') ?? '',
    brand: params.get('brand') ?? '',
    agentCategory: knownAgentCategory(params.get('agentCategory')),
    invoiceType: knownInvoiceType(params.get('invoiceType')),
  }
}

/** Docket #106 — the Invoice Type filter is the Sales Report tab's alone: the
 * Dashboard and Sales per Branch (whose figures are read against quotas) stay
 * on every sale. Kept while switching tabs, applied only on the report tab. */
export function appliesInvoiceType(filters: SalesReportFilters): boolean {
  return filters.tab === 'report'
}

/** The date range the active tab reads. */
export function activeRange(filters: SalesReportFilters): DateRange {
  return filters.tab === 'branch' ? filters.branchRange : filters.range
}

/** The filters as the backend takes them. Empty values are left off. */
export function toApiParams(filters: SalesReportFilters): SalesReportsParams {
  const range = activeRange(filters)
  return {
    startDate: range.from || undefined,
    endDate: range.to || undefined,
    regions: filters.region || undefined,
    branchIds: filters.branch || undefined,
    itemTypeIds: filters.type || undefined,
    groupIds: filters.group || undefined,
    brandIds: filters.brand || undefined,
    agentCategories: filters.agentCategory || undefined,
    invoiceType: (appliesInvoiceType(filters) && filters.invoiceType) || undefined,
  }
}

/** The filters that narrow the active tab — what "Clear filters" is offered for. */
function activeFilterKeys(filters: SalesReportFilters): SalesFilterKey[] {
  return appliesInvoiceType(filters) ? FILTER_KEYS : FILTER_KEYS.filter((k) => k !== 'invoiceType')
}

/**
 * Tab and filters are one piece of React state shared by every tab, so
 * switching tabs keeps them. The URL is read once on load (a link such as
 * `?tab=report&region=negros` opens that view) but never written: the tabs
 * query through server actions, and a server action that settles after a
 * history.replaceState pushes back the URL it started under — observed here
 * wiping a just-chosen date range. Same family as the router.replace hang
 * noted elsewhere in this app.
 */
export function useSalesReportFilters() {
  const searchParams = useSearchParams()
  const [filters, setFilters] = useState(() => readFilters(new URLSearchParams(searchParams)))
  const write = useCallback(
    (changes: Partial<SalesReportFilters>) => setFilters((prev) => ({ ...prev, ...changes })),
    []
  )

  return {
    filters,
    apiParams: useMemo(() => toApiParams(filters), [filters]),
    setTab: (tab: SalesReportsTab) => write({ tab }),
    /** Sets the active tab's dates. */
    setRange: (range: DateRange) =>
      write(filters.tab === 'branch' ? { branchRange: range } : { range }),
    setFilter: (key: SalesFilterKey, value: string) => write({ [key]: value }),
    /** Changing region clears a branch that isn't in it. */
    setRegion: (region: string, branchStillValid: boolean) =>
      write({ region, ...(branchStillValid ? {} : { branch: '' }) }),
    // Clears what narrows the active tab: a hidden Invoice Type choice is kept
    // for the Sales Report tab, as it is when switching tabs (Docket #106).
    clearFilters: () => write(Object.fromEntries(activeFilterKeys(filters).map((k) => [k, '']))),
    hasFilters: activeFilterKeys(filters).some((k) => filters[k]),
  }
}
