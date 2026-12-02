'use client'

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, RefreshCw } from 'lucide-react'
import { getAccountOptions } from '@/src/libs/data/AccountingData'
import { createSupplier } from '../_actions/create-supplier'
import { updateSupplier } from '../_actions/update-supplier'
import { hasPermission } from '@/src/hooks/usePermission'
import { PROCUREMENT_PERMISSIONS } from '@/src/libs/guards/procurement-permissions'
import { isHeadOffice, type SessionUser } from '@/src/libs/guards/permission'
import { showToast } from '@/src/components/ui/toast'
import { PLEX } from '@/src/libs/design/plex'
import type { CreateSupplierFormValues, SupplierDetail } from '@/src/schema/inventory/suppliers'
import {
  useSuppliers,
  SUPPLIER_PAGE_SIZES,
  type StatusFilter,
  type TierFilter,
} from '../_hooks/useSuppliers'
import SupplierList from './SupplierList'
import SupplierDetailPanel from './SupplierDetailPanel'
import { SupplierFormModal } from './SupplierFormModal'
import { SUPPLIER_ACCESS } from '@/src/libs/guards/shared-ownership'

/**
 * The Suppliers screen: who we buy from, the terms we buy on, and the items
 * they carry.
 *
 * Master/detail rather than a table, because a supplier is read one at a time —
 * the questions asked here ("are they cleared to use", "what do they carry",
 * "where do we pay them") are all about one row, and none of them fit a column.
 */
export default function SupplierDirectory({ session }: { session: SessionUser }) {
  const canCreate = SUPPLIER_ACCESS.CREATE.some((p) => hasPermission(session, p))
  const canUpdate = SUPPLIER_ACCESS.UPDATE.some((p) => hasPermission(session, p))
  // Procurement gates its "+ New Purchase" on PR_CREATE, because creating
  // there drafts a purchase request rather than a live PO. The shortcut from
  // here lands on that same form, so it answers to the same permission —
  // and, like there, only Head Office purchases.
  const canBuy = isHeadOffice(session) && hasPermission(session, PROCUREMENT_PERMISSIONS.PR_CREATE)

  const queryClient = useQueryClient()
  const {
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
    selectedId,
    select,
    isLoading,
    isFetching,
    isPlaceholderData,
    error,
    refetch,
  } = useSuppliers()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<SupplierDetail | null>(null)

  // On a wide screen the panel has a column of its own, so leaving it empty
  // wastes it — the first supplier opens itself, on arrival and again after a
  // new search or filter (which lets go of the one that was open). Not while
  // the rows on screen are still the previous results. On a phone the two
  // share the screen, and auto-opening one would hide the list before it was
  // read.
  useEffect(() => {
    if (selectedId || suppliers.length === 0 || isFetching || isPlaceholderData) return
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    select(suppliers[0].id)
  }, [suppliers, selectedId, select, isFetching, isPlaceholderData])

  // Scenario 33 — GL account options for defaultPayableAccountId /
  // defaultExpenseAccountId, on the form and read back on the Profile tab.
  const accountsQuery = useQuery({
    queryKey: ['accounting-accounts-lookup'],
    queryFn: () => getAccountOptions(),
    staleTime: 5 * 60 * 1000,
  })

  const accountOptions = ((accountsQuery.data?.data as { items?: unknown })?.items ??
    accountsQuery.data?.data ??
    []) as { id: string; name: string; number?: string }[]

  const saveMutation = useMutation({
    mutationFn: async (data: CreateSupplierFormValues) =>
      editing ? updateSupplier(editing.id, data) : createSupplier(data),
  })

  async function handleSubmit(data: CreateSupplierFormValues) {
    const wasEditing = editing
    const result = await saveMutation.mutateAsync(data)

    if (!result.success) {
      showToast({
        title: wasEditing ? 'Could not save the supplier' : 'Could not create the supplier',
        description: result.message || result.error,
        status: 'error',
      })
      return
    }

    showToast({
      title: wasEditing ? 'Supplier updated' : 'Supplier created',
      description: wasEditing
        ? 'New purchase orders will use the updated terms.'
        : 'It can be picked on purchase orders and receiving reports now.',
      status: 'success',
    })

    queryClient.invalidateQueries({ queryKey: ['suppliers-directory'] })
    if (wasEditing) {
      queryClient.invalidateQueries({ queryKey: ['supplier', wasEditing.id] })
    } else if (result.data?.id) {
      // Open what was just created — the whole reason for adding it is to work
      // on it next (link its items, add its bank accounts).
      select(result.data.id)
    }

    setFormOpen(false)
    setEditing(null)
  }

  const pills: { value: StatusFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: stats.total },
    { value: 'active', label: 'Active', count: stats.active },
    { value: 'inactive', label: 'Inactive', count: stats.inactive },
    // Only worth a pill once something is actually barred.
    ...(stats.blacklisted > 0
      ? [{ value: 'blacklisted' as StatusFilter, label: 'Blacklisted', count: stats.blacklisted }]
      : []),
  ]

  // Major suppliers sell us stock (PO → Receiving → Supplier Invoice); Minor
  // ones are paid straight from Expenses. A few dozen Major among thousands
  // of Minor, so they need a filter of their own to be found at a glance.
  const tierPills: { value: TierFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All types', count: tierStats.total },
    { value: 'MAJOR', label: 'Major', count: tierStats.major },
    { value: 'MINOR', label: 'Minor', count: tierStats.minor },
  ]

  const pillClass = (isOn: boolean) =>
    `inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
      isOn
        ? 'border-[#5b21b6] bg-[#5b21b6] text-white'
        : 'border-[#e4e4e9] bg-white text-[#3d3d4a] hover:border-[#d3d3db]'
    }`
  const countClass = (isOn: boolean) =>
    `rounded-full px-1.5 py-px text-[10px] font-semibold ${
      isOn ? 'bg-white/20' : 'bg-[#f1f1f4] text-[#4b4b5a]'
    }`

  return (
    <div
      className={`flex w-full flex-1 flex-col bg-zinc-50 p-[14px] min-[1080px]:px-5 min-[1080px]:py-[22px] ${PLEX}`}
    >
      <div className="flex w-full flex-1 flex-col gap-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h1 className="text-[21px] font-semibold tracking-[-0.015em]">Suppliers</h1>
            <p className="mt-1 text-sm text-[#4b4b5a]">
              Who you buy from, the terms you buy on, and the items they carry.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              title="Refresh"
              className="flex items-center gap-2 rounded-lg border border-[#e4e4e9] bg-white px-3 py-2 text-sm font-medium text-[#3d3d4a] hover:border-[#d3d3db] hover:bg-[#fbfbfc] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
                className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-3 py-2 text-sm font-medium text-white hover:bg-[#4a189b] sm:px-4"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New supplier</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Status" className="flex flex-wrap items-center gap-2">
            {pills.map((pill) => {
              const isOn = filters.status === pill.value
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setFilters({ status: pill.value })}
                  aria-pressed={isOn}
                  data-testid={`supplier-status-${pill.value}`}
                  className={pillClass(isOn)}
                >
                  {pill.label}
                  <span className={countClass(isOn)}>{pill.count.toLocaleString()}</span>
                </button>
              )
            })}
          </div>

          <span aria-hidden className="mx-1 hidden h-5 w-px bg-[#e4e4e9] sm:block" />

          <div
            role="group"
            aria-label="Supplier type"
            className="flex flex-wrap items-center gap-2"
          >
            {tierPills.map((pill) => {
              const isOn = filters.tier === pill.value
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setFilters({ tier: pill.value })}
                  aria-pressed={isOn}
                  data-testid={`supplier-tier-${pill.value.toLowerCase()}`}
                  className={pillClass(isOn)}
                >
                  {pill.label}
                  <span className={countClass(isOn)}>{pill.count.toLocaleString()}</span>
                </button>
              )
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg px-3 py-2 text-sm font-medium text-[#3f1490] hover:bg-[#f1ebfb]"
            >
              Clear filters
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-[#f3c9c5] bg-[#fdeceb] p-4">
            <p className="text-sm font-medium text-[#8f1c14]">Failed to load suppliers</p>
          </div>
        )}

        {/* Master / detail */}
        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] lg:items-stretch">
          {/* The grid takes whatever height is left on the page, so the list
              always reaches the bottom of the screen. The column is `relative`
              and the list inside it `absolute`, so the list contributes no
              height of its own: the row is the taller of that remaining space
              and the panel beside it, and the list fills exactly that, however
              many hundred suppliers are on file. Floored so the list stays
              worth scrolling on a very short window. */}
          <div className={`${selectedId ? 'hidden lg:block' : 'block'} relative lg:min-h-[30rem]`}>
            <div className="flex min-h-0 flex-col overflow-hidden lg:absolute lg:inset-0">
              <SupplierList
                suppliers={suppliers}
                total={total}
                hasActiveFilters={hasActiveFilters}
                selectedId={selectedId}
                query={filters.query}
                onQueryChange={(query) => setFilters({ query })}
                onSelect={select}
                isLoading={isLoading}
                onClearFilters={resetFilters}
                page={page}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizes={SUPPLIER_PAGE_SIZES}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </div>

          <div className={selectedId ? 'block' : 'hidden lg:block'}>
            {selectedId ? (
              <SupplierDetailPanel
                key={selectedId}
                supplierId={selectedId}
                accountOptions={accountOptions}
                canUpdate={canUpdate}
                canBuy={canBuy}
                onEdit={(supplier) => {
                  setEditing(supplier)
                  setFormOpen(true)
                }}
                onBack={() => select(null)}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-[#d3d3db] bg-white px-6 py-20 text-center">
                <p className="text-sm font-medium text-[#3d3d4a]">Pick a supplier</p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#4b4b5a]">
                  Their terms, their details and the items they carry all read from here.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <SupplierFormModal
        open={formOpen}
        mode={editing ? 'edit' : 'create'}
        initialData={editing}
        accountOptions={accountOptions}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSubmit}
        isSubmitting={saveMutation.isPending}
      />
    </div>
  )
}
