'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { STALE } from '@/src/libs/query/stale-times'
import { useDebouncedValue } from '@/src/hooks/useDebouncedValue'
import { listSuppliers } from '../_actions/list-suppliers'
import type { SupplierStatus } from '../_lib/supplier-format'

export type StatusFilter = 'all' | SupplierStatus
export type TierFilter = 'all' | 'MAJOR' | 'MINOR'

export type SupplierFilters = {
  query: string
  status: StatusFilter
  tier: TierFilter
}

const EMPTY_FILTERS: SupplierFilters = { query: '', status: 'all', tier: 'all' }

/** Rows per page the directory offers; it opens on the first. */
export const SUPPLIER_PAGE_SIZES = [50, 100, 200] as const

/**
 * The directory's list, a page at a time from the server: A–Z, searched and
 * filtered there too, with the pill counts alongside.
 *
 * It used to fetch one page of 500 (newest first) and filter that in the
 * browser, on the idea that the book was hundreds of suppliers. It is over
 * 4,000 — the minor-supplier import alone added that many — so everything past
 * the newest 500, the 37 Major suppliers included, could neither be seen nor
 * searched here.
 *
 * Selection lives here too. The panel loads the supplier by id, so one just
 * created (which may sort onto a later page) still opens, and turning a page
 * does not close the one being read; a search or filter that leaves it out
 * does.
 */
export function useSuppliers() {
  const [filters, setFiltersState] = useState<SupplierFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSizeState] = useState<number>(SUPPLIER_PAGE_SIZES[0])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Each keystroke would be a request; wait until the typing stops.
  const search = useDebouncedValue(filters.query.trim(), 300)

  const query = useQuery({
    queryKey: ['suppliers-directory', search, filters.status, filters.tier, page, pageSize],
    queryFn: () =>
      listSuppliers({
        search: search || undefined,
        status: filters.status === 'all' ? undefined : filters.status,
        tier: filters.tier === 'all' ? undefined : filters.tier,
        sort: 'name',
        withCounts: true,
        page,
        limit: pageSize,
      }),
    staleTime: STALE.OPERATIONAL,
    // Keep the current rows on screen while the next page or filter loads,
    // rather than flashing "Loading suppliers…" between pages.
    placeholderData: keepPreviousData,
  })

  const result = query.data?.success ? query.data.data : undefined
  const suppliers = useMemo(() => result?.data ?? [], [result])
  const total = result?.meta.total ?? 0
  const pageCount = Math.max(1, result?.meta.lastPage ?? 1)

  const counts = result?.meta.counts
  const stats = {
    total: counts?.status.all ?? 0,
    active: counts?.status.active ?? 0,
    inactive: counts?.status.inactive ?? 0,
    blacklisted: counts?.status.blacklisted ?? 0,
  }
  const tierStats = {
    total: counts?.tier.all ?? 0,
    major: counts?.tier.major ?? 0,
    minor: counts?.tier.minor ?? 0,
  }

  // As the directory always behaved: a search or filter that leaves the open
  // supplier out of the results lets go of it (the panel goes back to "Pick a
  // supplier"); one that still lists it keeps it open. Checked once the new
  // search's own rows are in — not against the previous rows still on screen
  // meanwhile — and only when the search or filter changed, so turning a page,
  // or opening a supplier just created that sorts onto another page, never
  // closes it.
  const filterKey = `${search}|${filters.status}|${filters.tier}`
  const checkedKey = useRef(filterKey)
  useEffect(() => {
    if (query.isPlaceholderData || !result || checkedKey.current === filterKey) return
    checkedKey.current = filterKey
    if (selectedId && !result.data.some((s) => s.id === selectedId)) setSelectedId(null)
  }, [filterKey, result, query.isPlaceholderData, selectedId])

  // A new search or filter starts again from page 1.
  const setFilters = useCallback((patch: Partial<SupplierFilters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }))
    setPage(1)
  }, [])

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size)
    setPage(1)
  }, [])

  const resetFilters = useCallback(() => {
    setFiltersState(EMPTY_FILTERS)
    setPage(1)
  }, [])

  const hasActiveFilters =
    filters.query !== '' || filters.status !== 'all' || filters.tier !== 'all'

  return {
    suppliers,
    total,
    stats,
    tierStats,
    filters,
    setFilters,
    resetFilters,
    hasActiveFilters,
    page,
    pageCount,
    pageSize,
    setPage,
    setPageSize,
    /** The supplier open in the panel, by id; null when none is picked. */
    selectedId,
    select: setSelectedId,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    /** The rows on screen are still the previous search's, kept while the
     * new ones load. */
    isPlaceholderData: query.isPlaceholderData,
    error: query.error ?? (query.data && !query.data.success ? query.data.error : null),
    refetch: query.refetch,
  }
}
