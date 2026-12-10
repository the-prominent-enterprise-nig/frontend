'use client'

import { Fragment, useState } from 'react'
import { useRouter } from 'next/navigation'
import { saveStockTransferDraft } from '../../transfers/_components/stockTransferDraft'
import Link from 'next/link'
import { Hash, X, Truck, Search, ArrowRightLeft } from 'lucide-react'
import { useSerialNumbers, type StockClassification } from '../_hooks/useSerialNumbers'
import { hasPermission } from '@/src/hooks/usePermission'
import { INVENTORY_PERMISSIONS } from '@/src/libs/guards/inventory-permissions'
import { hasPrivilegedRole, type SessionUser } from '@/src/libs/guards/permission'
import {
  caravanScopeBranchId,
  isCaravanBranch,
  warehouseLabel,
  type WarehouseSummary,
} from '@/src/schema/inventory/warehouses'
import {
  SERIAL_STATUS_LABELS,
  SERIAL_STATUS_COLORS,
  SERIAL_STATUS_DOT_COLORS,
  SERIAL_STATUS_FILTER_GROUPS,
  type SerialStatus,
} from '@/src/schema/inventory/serial-numbers'
import RegisterSerialsModal from './RegisterSerialsModal'
import ImportSerializedInventoryModal from './ImportSerializedInventoryModal'
import ConsignToCaravanModal from './ConsignToCaravanModal'
import { useSerialSelection, isTransferable } from '../_hooks/useSerialSelection'
import { useConsignToCaravan } from '../_hooks/useConsignToCaravan'
import CaravanItemTable, { type CaravanActions } from './CaravanItemTable'
import EndedCaravansBanner from '@/src/components/inventory/caravan/EndedCaravansBanner'
import { useCaravanAlerts } from '@/src/components/inventory/caravan/useCaravanAlerts'
import CopySerialButton from './CopySerialButton'
import SerialOwnerActions from './SerialOwnerActions'
import { canEditSerialNumbers } from '../_permissions/serial-edit-access'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import Tooltip from '@/src/components/ui/Tooltip'
import { StatusBadge } from '@/src/components/ui/StatusBadge'
import { PLEX, MONO } from '../../purchase-orders/_components/procurementTokens'
import { formatAge, formatShortDate } from '@/src/libs/format/date'
import { originDate, originLabel, originRef } from '@/src/libs/format/serial-provenance'
import {
  DestinationCell,
  LocationNote,
  PastUnitLocation,
  PastUnitPill,
  ServiceCenterLocation,
} from './SerialWhereaboutsCells'
import { displayClassificationLabel } from '@/src/libs/format/text'
import { locationLabel } from '@/src/libs/format/locationLabel'
import { LocationFilters } from '@/src/components/inventory/LocationFilters'
import {
  ListFooterPager,
  STOCK_LEDGER_PAGE_SIZES,
} from '@/src/components/inventory/ListFooterPager'
import SerialLink from '@/src/components/inventory/serial-history/SerialLink'
import SerialHistoryContent from '@/src/components/inventory/serial-history/SerialHistoryContent'

// The actions column stays pinned to the right edge while the wide table
// scrolls sideways, so the ⋮ menu is visible without scrolling.
const STICKY_ACTIONS = 'sticky right-0 z-[1] shadow-[-1px_0_0_#eeeef1]'

// ─── Design tokens ────────────────────────────────────────────────────────────
// Matches Stock Balance's own #5b21b6 palette (same StockHub tab group), so
// the two lists in the Stock hub read as one design language.

const STOCK_CLASSES: { id: StockClassification; label: string }[] = [
  { id: 'brand_new', label: 'Brand New' },
  { id: 'repo', label: 'Repo' },
  // Ticket #27 — Repair and Return are separate.
  { id: 'repair_return', label: 'Repair' },
  { id: 'returned', label: 'Return' },
]

const statusOptions = SERIAL_STATUS_FILTER_GROUPS.flatMap(({ group, statuses }) =>
  statuses.map((s) => ({ value: s, label: SERIAL_STATUS_LABELS[s], group }))
)

const CONTROL_CHROME = {
  idle: 'border-[#d3d3db]',
  focused: 'border-[#5b21b6] shadow-[0_0_0_3px_#f0e9fc]',
}

/** A repossessed unit back on the shelf reads Repossessed, not In Stock. */
function SerialStatusPill({
  status,
  repossessed = false,
}: {
  status: SerialStatus
  repossessed?: boolean
}): React.JSX.Element {
  if (repossessed && status === 'in_stock') {
    return (
      <StatusBadge
        label="Repossessed"
        colorClassName="bg-teal-50 text-teal-700"
        dotClassName="bg-teal-600"
        size="xs"
      />
    )
  }
  return (
    <StatusBadge
      label={SERIAL_STATUS_LABELS[status]}
      colorClassName={SERIAL_STATUS_COLORS[status]}
      dotClassName={SERIAL_STATUS_DOT_COLORS[status]}
      size="xs"
    />
  )
}

// A unit an open transfer already claims (requested through partially
// received) — says which one, so it's clear why the row can't be consigned.
function OpenTransferChip({
  transfer,
}: {
  transfer: { id?: string; transferNumber: string | null }
}): React.JSX.Element {
  // A request not yet dispatched has no ST number; link it by id.
  const key = transfer.transferNumber ?? transfer.id ?? ''
  const label = transfer.transferNumber ?? 'a stock request'
  return (
    <Tooltip label="Open this transfer">
      <Link
        href={`/inventory/stock-transaction?tab=transfers&transfer=${encodeURIComponent(key)}`}
        onClick={(e) => e.stopPropagation()}
        className={`${MONO} inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#f1ebfb] px-2 py-0.5 text-[11.5px] font-medium text-[#5b21b6] hover:bg-[#e6dcf8]`}
      >
        <ArrowRightLeft className="h-3 w-3" />
        On {label}
      </Link>
    </Tooltip>
  )
}

function MetricCell({
  label,
  value,
  sub,
  amount,
  highlight,
  active,
  onClick,
}: {
  label: string
  value: number
  sub: string
  /** Total amount of these units — shown under the count in place of `sub`
   * for valuation holders. */
  amount?: number
  highlight?: boolean
  /** The status this count stands for is the one filtering the list. */
  active?: boolean
  /** Clicking a count filters the list to it. */
  onClick?: () => void
}) {
  const tone = active
    ? 'bg-[#f1ebfb] shadow-[inset_0_-2px_0_#5b21b6]'
    : highlight
      ? 'bg-[#f4fbf7] hover:bg-[#eaf7f0]'
      : 'hover:bg-[#fbfbfc]'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-col gap-1 px-4 py-3 text-left transition-colors ${tone}`}
    >
      <span className={`${MONO} text-[10px] uppercase tracking-[.08em] text-ink-muted`}>
        {label}
      </span>
      <span
        className={`${MONO} text-[20px] font-semibold tracking-[-.01em] ${
          highlight ? 'text-[#0b6644]' : 'text-[#17171c]'
        }`}
      >
        {value.toLocaleString()}
      </span>
      {amount != null ? (
        <span className={`${MONO} text-[11.5px] font-medium text-[#4b4b5a]`}>
          ₱{formatCost(amount)}
        </span>
      ) : (
        <span className="text-[11px] text-ink-muted">{sub}</span>
      )}
    </button>
  )
}

/** A caravan's name, event or location contains the search — the same
 * fields the backend's Caravan tab search matches. */
function caravanMatches(
  caravan: { name: string; eventName?: string | null; addressLine1?: string | null },
  search: string
): boolean {
  const q = search.trim().toLowerCase()
  return [caravan.name, caravan.eventName, caravan.addressLine1].some((v) =>
    v?.toLowerCase().includes(q)
  )
}

/** Real branches a caravan can be hosted at — only the user's own when
 * they are branch-scoped (the backend enforces the same). */
function hostBranchChoices(
  warehouses: WarehouseSummary[],
  ownBranchId: string | null | undefined
): { value: string; label: string }[] {
  const seen = new Set<string>()
  return warehouses
    .filter((wh) => !!wh.branchId && !isCaravanBranch(wh.branch))
    .filter((wh) => !ownBranchId || wh.branchId === ownBranchId)
    .filter((wh) => !seen.has(wh.branchId as string) && !!seen.add(wh.branchId as string))
    .map((wh) => ({ value: wh.branchId as string, label: warehouseLabel(wh) }))
}

/** Running caravans first, then ended ones, closed ones last. */
function caravanStage(c: { ended: boolean; closedAt?: string | null }): number {
  if (c.closedAt) return 2
  return c.ended ? 1 : 0
}

function formatCost(amount: number): string {
  return amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export default function SerialNumberList({
  session,
  initialCaravanId,
  mode = 'stockbook',
}: {
  session: SessionUser
  initialCaravanId?: string
  /** The Locator uses this same layout: it only changes the title, drops the
   * caravan views and transfer actions, and puts a search above the filters. */
  mode?: 'stockbook' | 'locator'
}) {
  const isLocator = mode === 'locator'
  // A unit's movement history opens inline on this page, under the filters,
  // and scrolls into view — not in the side drawer.
  const [inlineSerial, setInlineSerial] = useState<{ id: string; serialNumber: string } | null>(
    null
  )
  // Clicking a row opens its history under that row; clicking it again closes it.
  const openSerialHistory = (serial: { id: string; serialNumber: string }): void =>
    setInlineSerial((prev) => (prev?.id === serial.id ? null : serial))
  const canManage = hasPermission(session, INVENTORY_PERMISSIONS.SERIAL_MANAGE)
  const canTransfer = hasPermission(session, INVENTORY_PERMISSIONS.TRANSFERS_CREATE)
  // Stock Transfer dispatches the ticked units at once for whoever can
  // dispatch; anyone else still raises a request.
  const canDispatch = hasPermission(session, INVENTORY_PERMISSIONS.TRANSFERS_DISPATCH)
  const canManageCaravan = hasPermission(session, INVENTORY_PERMISSIONS.CARAVAN_MANAGE)
  // Unit cost is for Business Owner / Accountant, as on receiving.
  const canViewCost = hasPermission(session, INVENTORY_PERMISSIONS.RECEIVE_COST_VIEW)
  // Correcting or deleting a unit: Business Owner, or the Inventory/EDP Head at Mabini.
  const canEditSerials = canEditSerialNumbers(session)
  // Each count's total amount is aggregate valuation (as on the Valuation
  // report), so it follows that permission or its totals-only one — Stock
  // Controller, Branch Manager and the custodians see it without per-unit cost.
  const canViewAmount =
    hasPermission(session, INVENTORY_PERMISSIONS.REPORTS_VALUATION) ||
    hasPermission(session, INVENTORY_PERMISSIONS.REPORTS_VALUATION_SUMMARY)
  const canConsign = canTransfer && canManageCaravan
  // The overall view across locations is head office's (NIG, 2026-11-09):
  // branch staff see only their own units — the backend enforces it — so the
  // Location filter would do nothing for them.
  const seesAllLocations = !session.branchId
  const [isRegisterOpen, setIsRegisterOpen] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)

  const {
    serials,
    pagination,
    statusCounts,
    statusAmounts,
    registered,
    isLoading,
    error,
    statusFilter,
    classification,
    setClassification,
    categoryFilter: _categoryFilter,
    brandFilter,
    locationFilter,
    search,
    setStatusFilter,
    setBrandFilter,
    setSearch,
    resetFilters,
    page,
    setPage,
    setLimit,
    warehouseOptions,
    brandOptions,
    registerSerials,
    isRegistering,
    caravanView: caravanViewState,
    setCaravanView,
    caravanId,
    setCaravanId,
    caravanOptions,
    caravanHostIds,
    setCaravanHostIds,
    caravanHostOptions,
    caravanReady,
    caravanGroups,
    pickedCaravanKey,
    pickCaravan,
    groupSerials,
  } = useSerialNumbers({
    initialCaravanId,
    viewerBranchId: session.branchId,
    withAmount: canViewAmount,
  })

  // Nothing ticked means every class shows; the last class can't be unticked, so
  // the list never goes blank by accident.
  const ALL_CLASSES = STOCK_CLASSES.map((c) => c.id)
  const effectiveClasses = classification.length ? classification : ALL_CLASSES
  const toggleClass = (id: StockClassification): void => {
    const next = effectiveClasses.includes(id)
      ? effectiveClasses.filter((x) => x !== id)
      : [...effectiveClasses, id]
    if (next.length === 0) return
    setClassification(next.length === ALL_CLASSES.length ? [] : next)
  }

  // The Locator has no Caravan view; the stockbook keeps its own.
  const caravanView = !isLocator && caravanViewState

  // Caravans with nothing on hand — running, ended or already closed — have
  // no item rows, but still get a heading (and their actions) after the
  // stocked ones, on the last page. Closed ones stay listed as closed.
  const { alerts: caravanAlerts } = useCaravanAlerts(undefined, caravanView, true)
  // While searching, only those whose name or location matches.
  const emptyCaravans =
    caravanView && page >= pagination.totalPages
      ? caravanAlerts
          .filter(
            (a) =>
              (!search || caravanMatches(a, search)) &&
              a.unitsHeld === 0 &&
              (!caravanId || a.id === caravanId) &&
              (!caravanHostIds.length || caravanHostIds.includes(a.hostBranch?.id ?? '')) &&
              !caravanGroups.some((g) => g.caravan?.id === a.id)
          )
          .sort((a, b) => caravanStage(a) - caravanStage(b))
      : []
  // Head office (no branch of its own) or the Business Owner closes caravans;
  // the host branch can still edit its own.
  const caravanActions: CaravanActions = {
    canEdit: canManageCaravan,
    canClose: canManageCaravan && (hasPrivilegedRole(session) || !session.branchId),
    hostBranchOptions: hostBranchChoices(
      warehouseOptions,
      caravanScopeBranchId(warehouseOptions, session.branchId)
    ),
    hostLocked: !!session.branchId,
  }

  // Locator: the unit shown is the row picked, or the one an exact serial search
  // matches. Derived here rather than set in an effect. A serial is unique per
  // model, so when two models share it nothing opens on its own — each row
  // shows its model and the user opens the one they mean.
  const exactMatches = search
    ? serials.filter((x) => x.serialNumber.toLowerCase() === search.trim().toLowerCase())
    : []
  const exactSerial = exactMatches.length === 1 ? exactMatches[0] : undefined
  // The unit whose history is open under its row: the one clicked, or on the
  // Locator the one an exact serial search matches. On the stockbook only a
  // unit that has left the branch opens one — its row has nothing else to say.
  const expandedSerial = isLocator ? (inlineSerial ?? exactSerial ?? null) : inlineSerial

  const openCaravan = (id: string): void => {
    setCaravanView(true)
    setCaravanId(id)
  }
  const openAllCaravans = (): void => {
    setCaravanView(true)
    setCaravanId(undefined)
  }

  // A count clicked again goes back to every status.
  const toggleStatus = (status: SerialStatus): void =>
    setStatusFilter(statusFilter === status ? undefined : status)

  const hasFilters =
    statusFilter ||
    locationFilter.locations.length > 0 ||
    locationFilter.region ||
    search ||
    brandFilter

  // Scenario 60 — tick in-stock units, then "Consign to Caravan": a new
  // caravan plus a stock transfer carrying exactly those units.
  const selection = useSerialSelection(serials)
  const [isConsignOpen, setIsConsignOpen] = useState(false)

  // Ticked units go to the Transfers form as lines pinned to those serials.
  const openStockTransfer = (): void => {
    const source = selection.sourceWarehouse
    if (!source) return
    const pinnedLines = selection.selected.flatMap((s) =>
      s.item ? [{ serialNumberId: s.id, itemId: s.item.id, itemLabel: s.item.name }] : []
    )
    saveStockTransferDraft(
      { fromWarehouseId: source.id, pinnedLines, dispatchNow: canDispatch },
      session.id
    )
    router.push('/inventory/stock-transaction?tab=transfers')
  }
  const { consignToCaravan, isConsigning } = useConsignToCaravan(selection.clear)
  const showSelection = !isLocator && canConsign && !caravanView
  // Stock Transfer needs only transfer rights; Consign also needs caravan rights.
  const showTransfer = !isLocator && canTransfer && !caravanView
  const router = useRouter()

  return (
    <div className={`${PLEX} min-h-screen bg-zinc-50 text-[#17171c] antialiased`}>
      <div className="mx-auto flex max-w-[1560px] flex-col gap-[14px] p-[14px] min-[1080px]:px-5 min-[1080px]:py-[22px]">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-[21px] font-semibold tracking-[-0.015em]">
              {isLocator ? 'Serial Number Locator' : 'General Stockbook'}
            </h1>
            <p className="text-[13px] text-[#4b4b5a]">
              {isLocator
                ? 'Find a unit by its serial number and see every movement it has had.'
                : 'Every serialised unit, where it sits and what has happened to it.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <button
                type="button"
                onClick={() => setIsRegisterOpen(true)}
                className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-[9px] text-[13px] font-medium text-white hover:bg-[#4c1a9b]"
              >
                <Hash className="h-3.5 w-3.5" />
                Register serials
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-[9px] border border-[#f3c9c5] bg-[#fdeceb] px-[14px] py-[10px]">
            <p className="text-[12.5px] font-medium text-[#b42318]">
              Failed to load serial numbers
            </p>
          </div>
        )}

        {/* Metric band — totals across every matching record, so it only
            applies to the All Serials tab; Caravan has no equivalent
            aggregate to show. */}
        {!caravanView && !isLoading && (
          <div className="grid grid-cols-2 divide-x divide-y divide-[#eeeef1] overflow-hidden rounded-xl border border-[#e4e4e9] bg-white min-[640px]:grid-cols-3 min-[1080px]:grid-cols-5 min-[1080px]:divide-y-0">
            {/* Each count filters the list to its status; Registered clears it. */}
            <MetricCell
              label="Registered"
              value={registered.count}
              sub="every status"
              amount={registered.amount}
              active={!statusFilter}
              onClick={() => setStatusFilter(undefined)}
            />
            <MetricCell
              label="In Stock"
              value={statusCounts.in_stock}
              amount={statusAmounts.in_stock}
              sub="available to sell"
              highlight
              active={statusFilter === 'in_stock'}
              onClick={() => toggleStatus('in_stock')}
            />
            <MetricCell
              label="Reserved"
              value={statusCounts.held}
              amount={statusAmounts.held}
              sub="claimed for a sale"
              active={statusFilter === 'held'}
              onClick={() => toggleStatus('held')}
            />
            <MetricCell
              label="Pulled Out"
              value={statusCounts.pulled_out}
              amount={statusAmounts.pulled_out}
              sub="repossessed"
              active={statusFilter === 'pulled_out'}
              onClick={() => toggleStatus('pulled_out')}
            />
            <MetricCell
              label="Sold"
              value={statusCounts.sold}
              amount={statusAmounts.sold}
              sub="out of stock"
              active={statusFilter === 'sold'}
              onClick={() => toggleStatus('sold')}
            />
          </div>
        )}

        {/* Scenario 08 (Caravan) Part 2 — tabs; not shown on the Locator */}
        {!isLocator && (
          <div className="flex gap-1 border-b border-[#e4e4e9]">
            <button
              type="button"
              onClick={() => setCaravanView(false)}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-[13px] font-medium ${
                !caravanView
                  ? 'border-[#5b21b6] text-[#5b21b6]'
                  : 'border-transparent text-[#4b4b5a] hover:text-[#17171c]'
              }`}
            >
              All Serials
            </button>
            <button
              type="button"
              onClick={() => setCaravanView(true)}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-[13px] font-medium ${
                caravanView
                  ? 'border-[#5b21b6] text-[#5b21b6]'
                  : 'border-transparent text-[#4b4b5a] hover:text-[#17171c]'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              Caravan
            </button>
          </div>
        )}

        {/* Scenario 60 Part 3 — ended caravans still holding stock. The
            Caravan tab's own cards already show them, so only on All Serials.
            Gated on transfers:create: those are the people who can act. */}
        {!caravanView && !isLocator && (
          <EndedCaravansBanner
            variant="inventory"
            enabled={canTransfer}
            onView={(id) => (id ? openCaravan(id) : openAllCaravans())}
          />
        )}

        {/* Filter bar */}
        {/* Head office also gets the location filters, so the search takes a
            line of its own above them; branch staff keep one row. */}
        <div
          className={`flex flex-wrap items-center gap-[10px] rounded-xl border border-[#e4e4e9] bg-white p-3 ${seesAllLocations ? '' : 'min-[1400px]:flex-nowrap'}`}
        >
          {/* The Locator shares this bar; it opens with the search focused. */}
          <div
            className={`flex h-[38px] min-w-[180px] items-center gap-[9px] rounded-lg border px-3 transition-colors ${seesAllLocations ? 'basis-full' : 'flex-[1_1_180px]'} ${CONTROL_CHROME.idle} focus-within:border-[#5b21b6] focus-within:shadow-[0_0_0_3px_#f0e9fc]`}
          >
            <Search className="h-3.25 w-3.25 shrink-0 text-ink-muted" />
            <input
              autoFocus={isLocator}
              value={search ?? ''}
              onChange={(e) => setSearch(e.target.value || undefined)}
              placeholder={
                caravanView
                  ? 'Search serial, item, RR, supplier, caravan or location…'
                  : 'Search serial, brand, model, category, RR or supplier…'
              }
              className="min-w-0 flex-1 border-none bg-transparent p-0 text-[13px] text-[#17171c] outline-none placeholder:text-ink-faint"
            />
          </div>

          {!caravanView && (
            <div
              role="group"
              aria-label="Stock classification"
              className="flex h-[38px] items-center gap-3 rounded-lg border border-[#e4e4e9] bg-white px-3 text-[12.5px] text-[#3d3d4a]"
            >
              {STOCK_CLASSES.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={effectiveClasses.includes(c.id)}
                    onChange={() => toggleClass(c.id)}
                    className="h-3.5 w-3.5 rounded border-zinc-300 text-[#5b21b6] focus:ring-[#5b21b6]"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          )}

          {/* Status — with the other filters, so Clear resets it too. */}
          <SearchableSelect
            className="min-w-[150px] flex-1"
            value={statusFilter ?? ''}
            onChange={(v) => setStatusFilter((v || undefined) as SerialStatus | undefined)}
            placeholder="All statuses"
            chrome={CONTROL_CHROME}
            clearable
            options={statusOptions}
          />

          {caravanView && (
            <SearchableSelect
              multiple
              className="min-w-[200px] flex-1"
              value={caravanHostIds}
              onChange={setCaravanHostIds}
              placeholder="All host branches"
              summaryNoun="host branches"
              chrome={CONTROL_CHROME}
              clearable
              options={caravanHostOptions}
            />
          )}

          {caravanView ? (
            <SearchableSelect
              className="min-w-[260px] flex-[2]"
              value={caravanId ?? ''}
              onChange={(v) => setCaravanId(v || undefined)}
              placeholder="All caravans"
              chrome={CONTROL_CHROME}
              clearable
              options={caravanOptions}
            />
          ) : seesAllLocations ? (
            <LocationFilters filter={locationFilter} chrome={CONTROL_CHROME} fill />
          ) : null}

          {!caravanView && (
            <SearchableSelect
              className="min-w-[150px] flex-1"
              value={brandFilter ?? ''}
              onChange={(v) => setBrandFilter(v || undefined)}
              placeholder="All brands"
              chrome={CONTROL_CHROME}
              clearable
              options={brandOptions.map((b) => ({ value: b.id, label: b.name }))}
            />
          )}

          {hasFilters && !caravanView && (
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg px-[11px] py-[6px] text-[12.5px] text-[#5b21b6] hover:bg-[#f1ebfb]"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Table card */}
        {(!caravanView || caravanReady) && (
          <>
            {/* Caravan view draws its own card per caravan. */}
            <div
              className={
                caravanView && !isLoading
                  ? ''
                  : 'overflow-hidden rounded-xl border border-[#e4e4e9] bg-white'
              }
            >
              {isLoading ? (
                <div>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-4 border-t border-[#f4f4f6] px-4 py-[14px] first:border-t-0"
                    >
                      <div className="h-4 w-28 animate-pulse rounded bg-[#eeeef1]" />
                      <div className="h-4 w-40 animate-pulse rounded bg-[#eeeef1]" />
                      <div className="ml-auto h-4 w-16 animate-pulse rounded bg-[#eeeef1]" />
                    </div>
                  ))}
                </div>
              ) : caravanView ? (
                <CaravanItemTable
                  groups={caravanGroups}
                  emptyCaravans={emptyCaravans}
                  canTransfer={canTransfer}
                  caravanActions={caravanActions}
                  pickedKey={pickedCaravanKey}
                  onPick={pickCaravan}
                  groupSerials={groupSerials}
                  emptyLabel={
                    caravanId
                      ? 'Nothing currently at this caravan'
                      : 'Nothing currently out on caravan'
                  }
                />
              ) : serials.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 py-11 text-center">
                  <Hash className="h-[30px] w-[30px] text-ink-faint" />
                  {hasFilters ? (
                    <>
                      <div className="mt-1 text-[14px] font-semibold">
                        No serial numbers match your filters
                      </div>
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-2 rounded-lg border border-[#d3d3db] bg-white px-[15px] py-[9px] text-[13px] font-medium text-[#17171c] hover:border-[#a3a3b2]"
                      >
                        Clear filters
                      </button>
                    </>
                  ) : (
                    <div className="mt-1 text-[14px] font-semibold">No serial numbers found</div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr
                        className={`${MONO} border-b border-[#eeeef1] bg-[#fbfbfc] text-[12px] uppercase tracking-[.09em] text-ink-muted`}
                      >
                        {showTransfer && (
                          <th className="w-10 px-4 py-[9px]">
                            <input
                              type="checkbox"
                              aria-label="Select all units you can transfer"
                              checked={selection.allSelected}
                              onChange={selection.toggleAll}
                              className="h-4 w-4 rounded border-zinc-300 text-[#5b21b6] focus:ring-[#5b21b6]"
                            />
                          </th>
                        )}
                        <th className="px-4 py-[9px] text-left">Serial #</th>
                        <th className="px-4 py-[9px] text-left hidden lg:table-cell">Brand</th>
                        <th className="px-4 py-[9px] text-left hidden lg:table-cell">Model</th>
                        {/* UAT 2026-10-29 §6: Origin before Location. */}
                        <th className="px-4 py-[9px] text-left hidden lg:table-cell">
                          Origin / REF# / Date
                        </th>
                        <th className="px-4 py-[9px] text-left hidden sm:table-cell">
                          Location / RR# / Date
                        </th>
                        <th className="px-4 py-[9px] text-left hidden md:table-cell">
                          Destination / REF# / Date
                        </th>
                        <th className="px-4 py-[9px] text-left hidden md:table-cell">
                          Inbound Age
                        </th>
                        <th className="px-4 py-[9px] text-left hidden md:table-cell">Store Age</th>
                        {canViewCost && <th className="px-4 py-[9px] text-right">Cost</th>}
                        <th className="px-4 py-[9px] text-center">Status</th>
                        {canEditSerials && (
                          <th className={`${STICKY_ACTIONS} w-12 bg-[#fbfbfc] px-2 py-[9px]`}>
                            <span className="sr-only">Actions</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f4f4f6]">
                      {serials.map((serial) => (
                        <Fragment key={serial.id}>
                          <tr
                            // On the Locator the whole row opens the unit's
                            // history; on the stock book, only a unit that has
                            // left the branch does (what it saw of it).
                            onClick={
                              isLocator || serial.pastUnit
                                ? () =>
                                    openSerialHistory({
                                      id: serial.id,
                                      serialNumber: serial.serialNumber,
                                    })
                                : undefined
                            }
                            className={`group ${isLocator || serial.pastUnit ? 'cursor-pointer ' : ''}hover:bg-[#fcfcfd] ${
                              selection.isSelected(serial.id) || inlineSerial?.id === serial.id
                                ? 'bg-[#f8f4fd]'
                                : ''
                            }`}
                          >
                            {showTransfer && (
                              <td className="px-4 py-[11px]" onClick={(e) => e.stopPropagation()}>
                                {isTransferable(serial) && (
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${serial.serialNumber}`}
                                    checked={selection.isSelected(serial.id)}
                                    onChange={() => selection.toggle(serial.id)}
                                    className="h-4 w-4 rounded border-zinc-300 text-[#5b21b6] focus:ring-[#5b21b6]"
                                  />
                                )}
                              </td>
                            )}
                            <td className="px-4 py-[11px]">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-1.5">
                                  {isLocator ? (
                                    <SerialLink
                                      serialId={serial.id}
                                      serialNumber={serial.serialNumber}
                                      className={`${MONO} text-[13px] font-semibold text-[#17171c]`}
                                    />
                                  ) : (
                                    <span
                                      className={`${MONO} text-[13px] font-semibold text-[#17171c]`}
                                    >
                                      {serial.serialNumber}
                                    </span>
                                  )}
                                  <CopySerialButton serialNumber={serial.serialNumber} />
                                </div>
                                {displayClassificationLabel(serial.item?.type?.name) && (
                                  <span className="text-[13px] text-ink-muted">
                                    {displayClassificationLabel(serial.item?.type?.name)}
                                  </span>
                                )}
                                {/* Brand/Model columns hide below lg; a serial can
                                    be on two models, so the row still names it. */}
                                <span className="text-[13px] text-ink-muted lg:hidden">
                                  {[serial.item?.brand?.name, serial.item?.modelNumber]
                                    .filter(Boolean)
                                    .join(' ') || serial.item?.name}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-[11px] text-[14px] text-[#4b4b5a] hidden lg:table-cell">
                              {serial.item?.brand?.name ?? '—'}
                            </td>
                            <td className="px-4 py-[11px] text-[14px] font-medium text-[#17171c] hidden lg:table-cell">
                              {serial.item?.modelNumber ?? '—'}
                            </td>
                            <td className="px-4 py-[11px] text-[13.5px] text-[#4b4b5a] hidden lg:table-cell">
                              {serial.pastUnit ? (
                                '—'
                              ) : (
                                <>
                                  <div className="font-medium text-[#17171c]">
                                    {originLabel(serial)}
                                  </div>
                                  <div
                                    className={`${MONO} whitespace-nowrap text-[12.5px] text-[#5b21b6]`}
                                  >
                                    {originRef(serial) ?? '—'}
                                  </div>
                                  <div className="text-[12.5px] text-ink-muted">
                                    {originDate(serial)
                                      ? formatShortDate(originDate(serial)!)
                                      : '—'}
                                  </div>
                                </>
                              )}
                            </td>
                            <td className="px-4 py-[11px] text-[13.5px] text-[#4b4b5a] hidden sm:table-cell">
                              {serial.pastUnit ? (
                                <PastUnitLocation pastUnit={serial.pastUnit} />
                              ) : serial.consignedToSupplier ? (
                                <ServiceCenterLocation serial={serial} />
                              ) : (
                                <>
                                  <div className="font-medium text-[#17171c]">
                                    {serial.consignedToVenue ??
                                      locationLabel(serial.warehouse ?? serial.currentWarehouse)}
                                    <LocationNote serial={serial} />
                                  </div>
                                  <div
                                    className={`${MONO} whitespace-nowrap text-[12.5px] text-[#5b21b6]`}
                                  >
                                    {serial.goodsReceiptLine?.goodsReceipt ? (
                                      <Link
                                        href={`/inventory/stock/reports/${serial.goodsReceiptLine.goodsReceipt.id}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="underline-offset-2 hover:underline"
                                      >
                                        {serial.goodsReceiptLine.goodsReceipt.code}
                                      </Link>
                                    ) : (
                                      (serial.returnOrigin?.receivingReportNumber ?? '—')
                                    )}
                                  </div>
                                  <div className="text-[12.5px] text-ink-muted">
                                    {originDate(serial)
                                      ? formatShortDate(originDate(serial)!)
                                      : '—'}
                                  </div>
                                </>
                              )}
                            </td>
                            <td className="px-4 py-[11px] text-[13.5px] text-[#4b4b5a] hidden md:table-cell">
                              {serial.pastUnit ? '—' : <DestinationCell serial={serial} />}
                            </td>
                            <td className="px-4 py-[11px] text-[13.5px] text-[#4b4b5a] hidden md:table-cell">
                              {serial.firstReceivedAt && !serial.pastUnit
                                ? formatAge(serial.firstReceivedAt)
                                : '—'}
                            </td>
                            <td className="px-4 py-[11px] text-[13.5px] text-[#4b4b5a] hidden md:table-cell">
                              {serial.locationSince ? formatAge(serial.locationSince) : '—'}
                            </td>
                            {canViewCost && (
                              <td
                                className={`${MONO} px-4 py-[11px] text-right text-[13px] text-[#17171c]`}
                              >
                                {serial.unitCost != null ? formatCost(serial.unitCost) : '—'}
                              </td>
                            )}
                            <td className="px-4 py-[11px] text-center">
                              <div className="flex flex-col items-center gap-1">
                                {serial.pastUnit ? (
                                  <PastUnitPill />
                                ) : (
                                  <SerialStatusPill
                                    status={serial.status}
                                    repossessed={serial.receivedAs === 'repo'}
                                  />
                                )}
                                {serial.openTransfer && (
                                  <OpenTransferChip transfer={serial.openTransfer} />
                                )}
                              </div>
                            </td>
                            {canEditSerials && (
                              <td
                                className={`${STICKY_ACTIONS} px-2 py-[11px] text-right ${
                                  selection.isSelected(serial.id) || inlineSerial?.id === serial.id
                                    ? 'bg-[#f8f4fd]'
                                    : 'bg-white group-hover:bg-[#fcfcfd]'
                                }`}
                              >
                                {!serial.pastUnit && <SerialOwnerActions serial={serial} />}
                              </td>
                            )}
                          </tr>
                          {expandedSerial?.id === serial.id && (
                            <tr className="bg-[#fbfbfc]">
                              <td colSpan={13} className="p-0">
                                <div className="flex h-[440px] flex-col overflow-hidden border-t border-[#e4e4e9]">
                                  <SerialHistoryContent
                                    timelineOnly
                                    serialId={serial.id}
                                    serialNumber={serial.serialNumber}
                                    onClose={() => {
                                      setInlineSerial(null)
                                      if (isLocator) setSearch(undefined)
                                    }}
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <ListFooterPager
                page={page}
                pageCount={pagination.totalPages}
                total={pagination.total}
                limit={pagination.limit}
                noun={caravanView ? 'items' : 'units'}
                onPageChange={setPage}
                onLimitChange={setLimit}
                pageSizes={STOCK_LEDGER_PAGE_SIZES}
                showPageNumber={false}
              />
            </div>
          </>
        )}

        {/* Pinned to the bottom while scrolling the list, so the actions stay in reach. */}
        {showTransfer && selection.selected.length > 0 && (
          <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-[9px] bg-[#5b21b6] p-3 shadow-[0_8px_24px_rgba(63,20,144,0.35)]">
            <span className="text-[12.5px] font-medium text-white">
              {selection.selected.length} selected
            </span>
            {showSelection && (
              <button
                type="button"
                onClick={() => setIsConsignOpen(true)}
                disabled={selection.mixedSources || selection.hasRepairUnits}
                className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#5b21b6] hover:bg-[#f1ebfb] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Truck className="h-3.5 w-3.5" />
                Consign to Caravan
              </button>
            )}
            <button
              type="button"
              onClick={openStockTransfer}
              disabled={selection.mixedSources}
              className="flex items-center gap-1.5 rounded-lg border border-white/70 bg-transparent px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Stock Transfer
            </button>
            <button
              type="button"
              onClick={selection.clear}
              className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-white/10"
            >
              Clear
            </button>
            {selection.mixedSources && (
              <span className="text-[12px] text-[#fde68a]">
                Tick units from one branch only — a transfer leaves from a single source.
              </span>
            )}
            {showSelection && !selection.mixedSources && selection.hasRepairUnits && (
              <span className="text-[12px] text-[#fde68a]">
                Units in repair can go on a Stock Transfer.
              </span>
            )}
          </div>
        )}
      </div>

      <RegisterSerialsModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        onSubmit={registerSerials}
        isSubmitting={isRegistering}
        warehouses={warehouseOptions}
      />

      <ImportSerializedInventoryModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        warehouses={warehouseOptions}
      />

      <ConsignToCaravanModal
        isOpen={isConsignOpen}
        onClose={() => setIsConsignOpen(false)}
        onSubmit={consignToCaravan}
        isSubmitting={isConsigning}
        serials={selection.selected}
        sourceId={selection.sourceWarehouse?.id ?? ''}
        sourceLabel={locationLabel(selection.sourceWarehouse)}
        warehouses={warehouseOptions}
        currentUserBranchId={session.branchId}
      />
    </div>
  )
}
