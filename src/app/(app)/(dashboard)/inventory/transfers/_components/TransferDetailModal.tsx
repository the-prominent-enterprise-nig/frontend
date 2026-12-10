'use client'

import { Fragment, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  useForm,
  useFieldArray,
  useWatch,
  useFormState,
  Controller,
  type Control,
  type UseFormSetValue,
  type FieldErrors,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  X,
  Loader2,
  ArrowRight,
  CheckCircle,
  Truck,
  Clock,
  XCircle,
  Printer,
  Inbox,
  Hourglass,
  Ban,
  Receipt,
  UserCheck,
  AlertTriangle,
  ExternalLink,
  Lock,
  Repeat,
  Pencil,
} from 'lucide-react'
import {
  DispatchTransferFormSchema,
  DispatchTransferFormValues,
  ReceiveTransferFormSchema,
  ReceiveTransferFormValues,
  RejectHqTransferFormSchema,
  RejectHqTransferFormValues,
  RejectTransferFormSchema,
  RejectTransferFormValues,
  RejectManagerTransferFormSchema,
  RejectManagerTransferFormValues,
  ProposeSubstitutionFormSchema,
  ProposeSubstitutionFormValues,
  ConfirmSubstitutionFormValues,
  TransferSummary,
} from '@/src/schema/inventory/transfers'
import type { ApiResponse } from '@/src/libs/api/client'
import { getTransferDocument } from '../_actions/get-transfer-document'
import { printStockTransferDocument } from '@/src/libs/print/printInventoryDocument'
import { QtyVarianceBadge } from '@/src/components/ui/QtyVarianceBadge'
import { NotDeliveredChoice, NotDeliveredNote, ReceiveTally } from './ReceiveShortfall'
import { StatusBadge } from '@/src/components/ui/StatusBadge'
import { ConfirmDialog, Modal } from '@/src/components/ui/Modal'
import {
  ItemSearchCombobox,
  type ItemSearchMeta,
} from '../../purchase-requests/_components/ItemSearchCombobox'
import {
  advanceOnScan,
  serialScanProps,
} from '../../purchase-orders/_components/receive-po/serialScan'
import { getSerialNumbers } from '../../serial-numbers/_actions/get-serial-numbers'
import { useDebouncedValue } from '@/src/hooks/useDebouncedValue'
import { getSenderSerials, type SenderSerial } from '../_actions/get-sender-serials'
import { getTransfer } from '../_actions/get-transfer'
import { isStaleReceiveError } from '@/src/libs/inventory/stale-receive'
import {
  buildWrongUnitNote,
  hasWrongUnitNote,
  serialCorrectionReason,
  splitUnitLabel,
  wrongUnitBySerial,
  wrongUnitFor,
} from '@/src/libs/inventory/wrong-unit-notes'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { SearchCombobox, type SearchComboboxOption } from '@/src/components/ui/SearchCombobox'
import { MONO, PLEX } from '../../purchase-orders/_components/procurementTokens'
import { VehicleAutocompleteInput, type AutocompleteOption } from './VehicleAutocompleteInput'
import { searchVehicles } from '../_actions/search-vehicles'
import { searchDrivers } from '../_actions/search-drivers'
import { warehouseLabel } from '@/src/schema/inventory/warehouses'
import { LocationName } from './transferStatus'
import SerialLink from '@/src/components/inventory/serial-history/SerialLink'
import { formatAge } from '@/src/libs/format/date'
import { manilaToday, formatManilaDate, formatManilaDateTime } from '@/src/libs/format/manila-date'
import { NO_ST_NUMBER_YET, transferRef } from '@/src/libs/format/transfer-ref'

/** A transfer line's unit, opening its history when the line has one. */
/** Statuses in which a serial-tracked line has no unit yet because the
 * source hasn't dispatched — the only time "Assigned at dispatch" is true. */
const PRE_DISPATCH_STATUSES: string[] = [
  'pending_manager_approval',
  'requested',
  'pending_hq_approval',
  'draft',
]

// Nothing to hand to the warehouse: the request was rejected, or its lines are
// still being renegotiated (a pending substitution). A cancelled transfer
// still prints, so its paper trail can be filed.
const UNPRINTABLE_STATUSES: readonly string[] = ['rejected', 'pending_substitution_confirmation']

function LineSerial({
  line,
}: {
  line: { serialNumberId?: string | null; serialNumber?: { serialNumber: string } | null }
}): React.ReactElement {
  const serialNumber = line.serialNumber?.serialNumber
  if (!serialNumber) return <>—</>
  if (!line.serialNumberId) return <>{serialNumber}</>
  return <SerialLink serialId={line.serialNumberId} serialNumber={serialNumber} />
}

// A serial-tracked item requested with quantity > 1 arrives here as several
// separate quantity-1 StockTransferLine rows (see CreateTransferModal's
// handleFormSubmit) — without this, the dispatch/receive forms would show
// that item's name repeated with no way to tell the rows apart. Suffixes
// "(i of N)" onto the label whenever a key repeats more than once.
function labelWithOccurrence<T>(
  items: T[],
  keyOf: (item: T) => string,
  nameOf: (item: T) => string | undefined
): string[] {
  const totals = new Map<string, number>()
  items.forEach((item) => {
    const key = keyOf(item)
    totals.set(key, (totals.get(key) ?? 0) + 1)
  })
  const seen = new Map<string, number>()
  return items.map((item) => {
    const key = keyOf(item)
    const total = totals.get(key) ?? 1
    const name = nameOf(item)
    if (total <= 1) return name ?? ''
    const index = (seen.get(key) ?? 0) + 1
    seen.set(key, index)
    return `${name ?? ''} (${index} of ${total})`
  })
}

// Same chip palette as TransferList's STATUS_CONFIG — a row and the drawer
// it opens have to read as one record, and the list is the design reference.
const STATUS_CONFIG = {
  pending_manager_approval: {
    label: 'Pending',
    color: 'bg-[#eef0fb] text-[#31409b]',
    icon: UserCheck,
  },
  requested: { label: 'Requested', color: 'bg-[#f1ebfb] text-[#3f1490]', icon: Inbox },
  pending_hq_approval: {
    label: 'Pending HQ Approval',
    color: 'bg-[#fdf3e7] text-[#8a4b06]',
    icon: Hourglass,
  },
  rejected: { label: 'Rejected', color: 'bg-[#fdeceb] text-[#b42318]', icon: Ban },
  draft: { label: 'Accepted', color: 'bg-[#eaf0fb] text-[#1f4b99]', icon: Clock },
  in_transit: { label: 'In Transit', color: 'bg-[#fdf3e7] text-[#8a4b06]', icon: Truck },
  received: { label: 'Received', color: 'bg-[#e7f5ef] text-[#0b6644]', icon: CheckCircle },
  partially_received: {
    label: 'Partially Received',
    color: 'bg-[#fdf3e7] text-[#8a4b06]',
    icon: AlertTriangle,
  },
  cancelled: { label: 'Cancelled', color: 'bg-[#fdeceb] text-[#b42318]', icon: XCircle },
  pending_substitution_confirmation: {
    label: 'Substitution Proposed',
    color: 'bg-[#f1ebfb] text-[#3f1490]',
    icon: Repeat,
  },
}

// A request can be withdrawn any time before physical movement starts
// (dispatch) — whether or not it's still waiting on manager or HQ approval.
const CANCELLABLE_STATUSES = new Set([
  'pending_manager_approval',
  'requested',
  'pending_hq_approval',
  'draft',
])

// Deliberately the same set, and a deliberate alias rather than a second
// literal: the backend gates update() on exactly the statuses cancel()
// accepts, on the principle that a request you can still withdraw is one you
// can still fix instead. If one list moves, both must.
const EDITABLE_STATUSES = CANCELLABLE_STATUSES

/**
 * Why a request the viewer could otherwise edit has no Edit button, and what
 * they can do instead — the same refusals the backend gives, said up front
 * rather than leaving the button silently missing. Null when nothing blocks
 * it (or the viewer couldn't edit it anyway).
 */
function editLockNote(opts: {
  couldEdit: boolean
  isUdsPaired: boolean
  hasPinnedSerial: boolean
  asSource: boolean
  status: string
}): string | null {
  if (!opts.couldEdit) return null
  if (opts.isUdsPaired) {
    return 'This transfer belongs to a Unit Document Sheet, so its lines can’t be edited here. Change it on the UDS instead.'
  }
  if (!opts.hasPinnedSerial) return null
  const lead = 'This request is for a specific unit, so its lines can’t be edited.'
  if (opts.asSource && opts.status === 'requested') {
    return `${lead} Reject it or propose a substitution instead.`
  }
  if (opts.asSource && opts.status === 'draft') {
    return `${lead} Dispatch it as requested, or ask the requesting branch to cancel and raise a new one.`
  }
  return `${lead} Cancel it and raise a new request instead.`
}

/** Units on a line already settled: received, or marked not delivered and
 * sent back to the source. */
function settledQty(line: {
  receivedQuantity?: number | null
  returnedQuantity?: number | null
}): number {
  return Number(line.receivedQuantity ?? 0) + Number(line.returnedQuantity ?? 0)
}

function formatDate(iso?: string | null) {
  if (!iso) return '—'
  return formatManilaDateTime(iso, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDateOnly(iso?: string | null) {
  if (!iso) return '—'
  return formatManilaDate(iso, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// Each branch has exactly one warehouse, so a transfer's fromWarehouse/
// toWarehouse is really a branch — display the branch's own name rather than
// the warehouse's auto-generated "{branch} Warehouse" name.
function branchLabel(wh: Parameters<typeof warehouseLabel>[0], fallback = '—'): string {
  return warehouseLabel(wh, fallback)
}

// One search box per DISTINCT serial-tracked item being dispatched (not one
// per unit) — the person dispatching physically has the stock in front of
// them, so this fetches in-stock serials live, scoped to that item + the
// source warehouse. Each pick turns into a pill next to the box; the box
// stays there so the next pick fills the next unit of that same item, until
// every unit of the group has a pill. Underneath, the data model is
// unchanged — still one `serialAssignments` array entry per StockTransferLine
// (the backend's own per-line invariant) — this only changes how those N
// slots for one item are grouped and filled in the UI. Distinct from
// CreateTransferModal's old (removed) serial picker: that ran at request
// time, before the requester could possibly know what's on the shelf at the
// other branch.
function ItemSerialGroup({
  control,
  setValue,
  itemId,
  itemLabel,
  fromWarehouseId,
  slotIndices,
  pinnedSerials = [],
  canOverride,
  errors,
}: {
  control: Control<DispatchTransferFormValues>
  setValue: UseFormSetValue<DispatchTransferFormValues>
  itemId: string
  itemLabel: string
  fromWarehouseId: string | undefined
  slotIndices: number[]
  /** Units the requester already picked (Scenario 71 item 18) — shown
   * locked, never re-asked; the backend only re-verifies them. */
  pinnedSerials?: string[]
  canOverride: boolean
  errors?: FieldErrors<DispatchTransferFormValues>['serialAssignments']
}) {
  const allAssignments = useWatch({ control, name: 'serialAssignments' }) ?? []
  const filledIndices = slotIndices.filter((i) => !!allAssignments[i]?.serialNumberId)
  const firstEmptyIndex = slotIndices.find((i) => !allAssignments[i]?.serialNumberId)
  const pickedSerialIds = filledIndices
    .map((i) => allAssignments[i]?.serialNumberId)
    .filter((id): id is string => !!id)

  // Local, not form state — override applies to whichever pick happens next,
  // not to an already-placed pill (see handlePick). Reset after every pick
  // so it never silently carries over to the next unit of the same item.
  const [overrideChecked, setOverrideChecked] = useState(false)
  const [overrideReason, setOverrideReason] = useState('')
  const widened = canOverride && overrideChecked

  const serialsQuery = useQuery({
    queryKey: ['inventory-serials-in-stock', fromWarehouseId, itemId],
    queryFn: () =>
      getSerialNumbers({
        warehouseId: fromWarehouseId,
        itemId,
        status: 'in_stock',
        freeForTransfer: true,
        limit: 500,
      }),
    enabled: !widened && !!fromWarehouseId && !!itemId,
    staleTime: 30 * 1000,
  })
  // The list above is capped at 500, and a warehouse can hold more of one item
  // than that — a unit past the cap could never be assigned. What the
  // dispatcher types is asked of the server too, and its matches join the
  // options. (A separate query, so a search that finds nothing never reads as
  // "nothing in stock" — that message is for the base list alone.)
  const [typedSerial, setTypedSerial] = useState('')
  const serialSearch = useDebouncedValue(typedSerial, 300)
  const serialSearchQuery = useQuery({
    queryKey: ['inventory-serials-in-stock-search', fromWarehouseId, itemId, serialSearch],
    queryFn: () =>
      getSerialNumbers({
        warehouseId: fromWarehouseId,
        itemId,
        status: 'in_stock',
        freeForTransfer: true,
        search: serialSearch,
        limit: 200,
      }),
    enabled: !widened && !!fromWarehouseId && !!itemId && !!serialSearch,
    staleTime: 30 * 1000,
  })
  const baseSerials = serialsQuery.data?.data?.data ?? []
  const baseTotal = serialsQuery.data?.data?.total ?? baseSerials.length
  const knownSerialIds = new Set(baseSerials.map((s) => s.id))
  const serialOptions = [
    ...baseSerials,
    ...(serialSearchQuery.data?.data?.data ?? []).filter((s) => !knownSerialIds.has(s.id)),
  ].filter((s) => !pickedSerialIds.includes(s.id))

  function handlePick(option: SearchComboboxOption) {
    if (firstEmptyIndex === undefined) return
    setValue(`serialAssignments.${firstEmptyIndex}.serialNumberId`, option.id, {
      shouldValidate: true,
    })
    setValue(`serialAssignments.${firstEmptyIndex}.serialLabel`, option.primary)
    setValue(`serialAssignments.${firstEmptyIndex}.override`, widened)
    setValue(`serialAssignments.${firstEmptyIndex}.overrideReason`, widened ? overrideReason : '')
    setOverrideChecked(false)
    setOverrideReason('')
  }

  function handleRemove(i: number) {
    setValue(`serialAssignments.${i}.serialNumberId`, '')
    setValue(`serialAssignments.${i}.serialLabel`, '')
    setValue(`serialAssignments.${i}.override`, false)
    setValue(`serialAssignments.${i}.overrideReason`, '')
  }

  // Scenario 50 — lets a dispatcher assign several serials in one open/close
  // of the dropdown instead of repeated single picks (SearchableSelect's
  // multi-select stays open across clicks; see its own `toggle()`). Each
  // click fires exactly one add or remove, so the diff against the
  // currently-picked set is always a single id — reusing handleRemove for
  // the remove half and mirroring handlePick's assignment shape for the add
  // half. Only wired for the normal in-stock path: the override picker is a
  // live cross-branch search with no pre-loaded option list to drive a
  // multi-select from, and stays single-pick.
  function handleMultiSelectChange(newIds: string[]) {
    if (newIds.length > pickedSerialIds.length) {
      const addedId = newIds.find((id) => !pickedSerialIds.includes(id))
      if (addedId && firstEmptyIndex !== undefined) {
        const option = serialOptions.find((s) => s.id === addedId)
        setValue(`serialAssignments.${firstEmptyIndex}.serialNumberId`, addedId, {
          shouldValidate: true,
        })
        setValue(
          `serialAssignments.${firstEmptyIndex}.serialLabel`,
          option?.serialNumber ?? addedId
        )
        setValue(`serialAssignments.${firstEmptyIndex}.override`, false)
        setValue(`serialAssignments.${firstEmptyIndex}.overrideReason`, '')
      }
    } else {
      const removedId = pickedSerialIds.find((id) => !newIds.includes(id))
      if (removedId) {
        const idx = slotIndices.find((i) => allAssignments[i]?.serialNumberId === removedId)
        if (idx !== undefined) handleRemove(idx)
      }
    }
  }

  const activeError =
    firstEmptyIndex !== undefined ? errors?.[firstEmptyIndex]?.serialNumberId?.message : undefined

  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-zinc-600">
        {itemLabel} {slotIndices.length > 0 && <span className="text-red-500">*</span>}{' '}
        <span className="font-normal text-zinc-400">
          {slotIndices.length === 0
            ? `(all ${pinnedSerials.length} picked by the requester)`
            : pinnedSerials.length > 0
              ? `(${pinnedSerials.length} picked by the requester · ${filledIndices.length} of ${slotIndices.length} left to assign)`
              : `(${filledIndices.length} of ${slotIndices.length} assigned)`}
        </span>
      </label>

      {pinnedSerials.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {pinnedSerials.map((sn) => (
            <span
              key={sn}
              title="Picked by the requester — re-verified at dispatch, not chosen again"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-100 py-1 pl-2.5 pr-3 font-mono text-[13.5px] font-semibold text-[#17171c]"
            >
              <Lock className="h-3 w-3 text-zinc-400" aria-hidden />
              {sn}
            </span>
          ))}
        </div>
      )}

      <div>
        {firstEmptyIndex !== undefined && (
          <div>
            {widened ? (
              <SearchCombobox
                key={`override-${itemId}-${filledIndices.length}`}
                value=""
                onChange={() => {}}
                onSelect={handlePick}
                error={activeError}
                queryKey={`dispatch-serial-override-search-${itemId}`}
                placeholder="Search any serial number…"
                typeToSearchMessage="Type a serial number to search across every branch…"
                emptyMessage="No matching serial numbers"
                search={async (query) => {
                  const res = await getSerialNumbers({
                    itemId,
                    search: query || undefined,
                    limit: 25,
                    scope: 'override',
                  })
                  return (res.data?.data ?? []).map((s) => ({
                    id: s.id,
                    primary: s.serialNumber,
                    secondary:
                      [s.currentWarehouse?.name, s.status].filter(Boolean).join(' · ') || undefined,
                  }))
                }}
              />
            ) : serialsQuery.isSuccess && baseSerials.length === 0 ? (
              // Distinct from an empty search result — this is "there is
              // nothing here regardless of what you type," not "haven't
              // searched yet," so say so plainly instead of leaving a
              // dispatcher to guess whether the search box itself is broken.
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                No in-stock serial numbers found at this warehouse for this item.
                {canOverride && ' Use supervisor override below to search other branches.'}
              </p>
            ) : (
              // Scenario 50 — multi-select: stays open across picks so a
              // dispatcher can assign several serials in one interaction,
              // rather than the box closing/remounting after each one.
              <SearchableSelect
                multiple
                value={pickedSerialIds}
                onChange={handleMultiSelectChange}
                options={serialOptions.map((s) => ({
                  value: s.id,
                  label: s.serialNumber,
                  // Scenario 71 item 17 — the inbound age beside the serial
                  // (the Serial Numbers list's "Inbound Age": since its
                  // original RR), so the oldest unit can go out first.
                  description: s.firstReceivedAt
                    ? `Inbound ${formatAge(s.firstReceivedAt)}`
                    : undefined,
                }))}
                loading={serialsQuery.isLoading}
                loadingLabel="Loading serials…"
                placeholder={
                  baseTotal > baseSerials.length && !serialSearch
                    ? `Search serial number… — ${baseTotal} in stock`
                    : 'Search serial number…'
                }
                onQueryChange={setTypedSerial}
                summaryNoun="serials assigned"
                // The dispatcher scans the unit off the shelf: a scan that
                // names one serial is assigned as it lands, no click needed.
                pickOnScan
              />
            )}
            {activeError && <p className="mt-1 text-xs text-red-600">{activeError}</p>}

            {/* Scenario 29 SN-01 — if the next serial fails the in-stock/
                source-warehouse check (stale system record, physically
                correct unit), a supervisor can force it through with a
                reason. Hidden entirely for anyone without the override
                permission. */}
            {canOverride && (
              <div className="mt-1.5">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <input
                    type="checkbox"
                    checked={overrideChecked}
                    onChange={(e) => setOverrideChecked(e.target.checked)}
                  />
                  Supervisor override — force this serial past the in-stock/warehouse check
                </label>
                {overrideChecked && (
                  <input
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    type="text"
                    placeholder="Reason for the override (required)"
                    className="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs outline-none focus:border-amber-400"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {filledIndices.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {filledIndices.map((i) => (
              <span
                key={i}
                // Scenario 71 item 20 — the serial is read off the screen and
                // checked against a physical sticker: near-black, larger, mono.
                className="inline-flex items-center gap-1.5 rounded-full border border-prominent-purple-200 bg-prominent-purple-50 py-1 pl-3 pr-1.5 font-mono text-[13.5px] font-semibold text-[#17171c]"
              >
                {allAssignments[i]?.serialLabel || allAssignments[i]?.serialNumberId}
                {allAssignments[i]?.override && (
                  <AlertTriangle
                    className="h-3 w-3 text-amber-600"
                    aria-label="Assigned via supervisor override"
                  />
                )}
                <button
                  type="button"
                  onClick={() => handleRemove(i)}
                  className="flex h-4 w-4 items-center justify-center rounded-full text-prominent-purple-500 transition hover:bg-prominent-purple-200 hover:text-prominent-purple-800"
                  title="Remove"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Gap 2 fix — an unlisted item that turns out to be serial-tracked (e.g. the
 * wrong model arrived) now captures its actual serial(s) instead of being
 * excluded from the picker outright. One box per unit, scan-friendly;
 * duplicates are checked across every unlisted line on this receipt, since
 * that is the scope the backend itself rejects a repeat within.
 */
function UnlistedSerialInputs({
  control,
  setValue,
  index,
  isDuplicate,
}: {
  control: Control<ReceiveTransferFormValues>
  setValue: UseFormSetValue<ReceiveTransferFormValues>
  index: number
  isDuplicate: (index: number, unitIndex: number, value: string) => boolean
}) {
  const serials = useWatch({ control, name: `extraLines.${index}.serialNumbers` }) ?? []
  const slots = serials.length > 0 ? serials : ['']

  function commit(next: string[]): void {
    setValue(`extraLines.${index}.serialNumbers`, next, { shouldValidate: false })
    setValue(`extraLines.${index}.quantity`, next.filter((s) => s.trim()).length || 0, {
      shouldValidate: false,
    })
  }

  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg border border-zinc-100 bg-zinc-50 p-2">
      {slots.map((value, unitIndex) => {
        const duplicate = !!value.trim() && isDuplicate(index, unitIndex, value)
        return (
          <div key={unitIndex} className="flex items-center gap-1.5">
            <input
              {...serialScanProps}
              value={value}
              onChange={(e) => {
                const next = slots.slice()
                next[unitIndex] = e.target.value
                commit(next)
              }}
              onKeyDown={advanceOnScan}
              type="text"
              autoComplete="off"
              placeholder={`Serial ${unitIndex + 1}`}
              className={`flex-1 rounded-md border px-2 py-1 text-xs outline-none ${
                duplicate
                  ? 'border-red-400 bg-red-50'
                  : 'border-zinc-200 bg-white focus:border-prominent-purple-500'
              }`}
            />
            {slots.length > 1 && (
              <button
                type="button"
                onClick={() => commit(slots.filter((_, i) => i !== unitIndex))}
                className="shrink-0 text-zinc-400 hover:text-red-600"
                aria-label={`Remove serial ${unitIndex + 1}`}
              >
                <X className="h-3 w-3" />
              </button>
            )}
            {duplicate && (
              <span className="shrink-0 text-[11px] text-red-600">Already used above</span>
            )}
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => commit([...slots, ''])}
        className="text-xs font-medium text-prominent-purple-700 hover:text-prominent-purple-800"
      >
        + Add another unit
      </button>
    </div>
  )
}

/** Item name without its spec tail and "(1 of 2)" counter — "SHARP
 * HMDX41PW — 14-Cup Capacity… (1 of 2)" reads as "SHARP HMDX41PW". */
function shortItemName(name: string | undefined): string | undefined {
  return name
    ?.split(' — ')[0]
    .replace(/\s*\(\d+ of \d+\)\s*$/, '')
    .trim()
}

/** "250502400 (SHARP HMDX41PW)" — the serial with a short model tag. */
function unitLabel(serial: string | undefined, itemName: string | undefined): string {
  const model = shortItemName(itemName)
  if (!serial) return model ?? '—'
  return model ? `${serial} (${model})` : serial
}

// Two receive-time exceptions on a serial line, each behind its own link:
//
// "Wrong serial?" — a different unit of the SAME item arrived. The receiver
// picks it from that item's in-stock units — the sender's first, then every
// other branch, since the true unit could be a stray record anywhere; the
// line is repointed at it and the dispatched serial is flagged lost in
// transit. Gated on the serial-override permission — the same class of
// action as a dispatch-time override — and needs a reason.
//
// "Wrong unit?" — the receiver picks the unit that arrived from what the
// sender could have shipped by mistake: anything in stock at the source
// warehouse (any model) plus this transfer's other dispatched units. Nothing
// is repointed — a note naming the picked unit is added to the receipt notes.
// Flagging leaves the line unticked — the dispatched unit never arrived — so
// it stays outstanding for a later receive, where the earlier receipt's note
// shows it again (`flaggedUnit`) and the receiver ticks it themselves. Open
// to every receiver; no override needed.
function SerialReceiveCorrection({
  control,
  setValue,
  index,
  itemId,
  transferId,
  ownSerial,
  lineLabel,
  sourceBranchLabel,
  flaggedUnit,
  canOverrideSerial,
}: {
  control: Control<ReceiveTransferFormValues>
  setValue: UseFormSetValue<ReceiveTransferFormValues>
  index: number
  itemId: string | undefined
  transferId: string
  ownSerial: string | undefined
  lineLabel: string
  /** The dispatching branch — heads its own serials in both pickers. */
  sourceBranchLabel: string
  /** The wrong unit an earlier receipt already flagged on this line. */
  flaggedUnit: string | undefined
  canOverrideSerial: boolean
}) {
  const [mode, setMode] = useState<'serial' | 'unit' | null>(null)
  const [addedNote, setAddedNote] = useState<string | null>(null)
  const [arrivedReceived, setArrivedReceived] = useState(false)
  const replacementSerialNumberId = useWatch({
    control,
    name: `lines.${index}.replacementSerialNumberId`,
  })
  const notes = useWatch({ control, name: 'notes' }) ?? ''
  const quantityReceived = useWatch({ control, name: `lines.${index}.quantityReceived` })
  const activeMode = mode ?? (replacementSerialNumberId ? 'serial' : null)

  function clearSerial(): void {
    setMode(null)
    setValue(`lines.${index}.replacementSerialNumberId`, '')
    setValue(`lines.${index}.replacementSerialLabel`, '')
    setValue(`lines.${index}.correctionReason`, '')
  }

  // Record the discrepancy in the receipt notes and untick the line — a
  // different unit arrived, so the dispatched one hasn't been received yet.
  // A registered in-stock unit is also received in its own right (moved here
  // as an extra line); one of this transfer's own in-transit units isn't —
  // the receiver ticks that unit's own line instead.
  function flagWithNote(note: string, picked: SenderSerial): void {
    setMode(null)
    setAddedNote(note)
    setValue(`lines.${index}.quantityReceived`, 0, { shouldDirty: true })
    const receivable = picked.status === 'in_stock' && !!picked.item?.id
    setValue(`lines.${index}.arrivedSerialNumberId`, receivable ? picked.id : '')
    setValue(`lines.${index}.arrivedItemId`, receivable ? picked.item?.id : '')
    setArrivedReceived(receivable)
    const bullet = `• ${note}`
    if (!notes.includes(bullet)) {
      setValue('notes', notes.trim() ? `${notes.trim()}\n${bullet}` : bullet, {
        shouldDirty: true,
      })
    }
  }

  function undoNote(): void {
    const next = notes
      .split('\n')
      .filter((l) => l.trim() !== `• ${addedNote}`)
      .join('\n')
      .trim()
    setValue('notes', next, { shouldDirty: true })
    setValue(`lines.${index}.arrivedSerialNumberId`, '')
    setValue(`lines.${index}.arrivedItemId`, '')
    setAddedNote(null)
    setArrivedReceived(false)
  }

  const received = quantityReceived === 1
  if (addedNote) {
    return (
      <AddedNoteNotice
        note={addedNote}
        received={received}
        arrivedReceived={arrivedReceived}
        onUndo={undoNote}
      />
    )
  }
  if (activeMode === 'serial') {
    return (
      <WrongSerialPanel
        control={control}
        setValue={setValue}
        index={index}
        itemId={itemId}
        transferId={transferId}
        ownSerial={ownSerial}
        sourceBranchLabel={sourceBranchLabel}
        onCancel={clearSerial}
      />
    )
  }
  if (activeMode === 'unit') {
    return (
      <WrongUnitPanel
        index={index}
        transferId={transferId}
        ownSerial={ownSerial}
        ownItemId={itemId}
        sourceBranchLabel={sourceBranchLabel}
        onPick={(label, picked) => flagWithNote(buildWrongUnitNote(lineLabel, label), picked)}
        onCancel={() => setMode(null)}
      />
    )
  }
  // A line flagged on an earlier receipt is still outstanding, so it can be
  // flagged again here — the notice just reminds the receiver what arrived.
  return (
    <>
      {flaggedUnit && <FlaggedUnitNotice unit={flaggedUnit} received={received} />}
      <SerialCorrectionLinks
        canOverrideSerial={canOverrideSerial}
        onWrongSerial={() => setMode('serial')}
        onWrongUnit={() => setMode('unit')}
      />
    </>
  )
}

function SerialCorrectionLinks({
  canOverrideSerial,
  onWrongSerial,
  onWrongUnit,
}: {
  canOverrideSerial: boolean
  onWrongSerial: () => void
  onWrongUnit: () => void
}): React.JSX.Element {
  return (
    <div className="mt-1 flex items-center gap-3">
      {canOverrideSerial && (
        <button
          type="button"
          onClick={onWrongSerial}
          className="text-[11px] font-medium text-amber-700 hover:text-amber-800"
        >
          Wrong serial?
        </button>
      )}
      <button
        type="button"
        onClick={onWrongUnit}
        className="text-[11px] font-medium text-amber-700 hover:text-amber-800"
      >
        Wrong unit?
      </button>
    </div>
  )
}

function AddedNoteNotice({
  note,
  received,
  arrivedReceived,
  onUndo,
}: {
  note: string
  received: boolean
  /** The unit that arrived will be received (moved here) with this receipt. */
  arrivedReceived: boolean
  onUndo: () => void
}): React.JSX.Element {
  return (
    <div className="mt-1.5 flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
      <p className="text-[11px] text-amber-800">
        {received ? 'Received' : 'Flagged'} — added to receipt notes:{' '}
        <span className="font-medium">{note}</span>
        {arrivedReceived &&
          '. The unit that arrived is received into this branch with this receipt'}
        {!received && '. This line stays outstanding for a later receive.'}
      </p>
      <button
        type="button"
        onClick={onUndo}
        className="shrink-0 text-[11px] font-medium text-amber-700 hover:text-amber-900"
      >
        Undo
      </button>
    </div>
  )
}

/** A wrong unit flagged on an earlier receipt — ticking Received now
 * receives the unit that arrived in its place. */
function FlaggedUnitNotice({
  unit,
  received,
}: {
  unit: string
  received: boolean
}): React.JSX.Element {
  return (
    <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
      Wrong unit flagged earlier — <span className="font-medium">{unit}</span> arrived instead.
      {received ? ' Will be received.' : ' Tick Received to receive it.'}
    </p>
  )
}

/** "Brand Model · Warehouse" under each serial — enough to tell units apart. */
function senderSerialSecondary(s: SenderSerial): string | undefined {
  const model = [s.item?.brand?.name, s.item?.modelNumber || s.item?.name].filter(Boolean).join(' ')
  return [model, s.currentWarehouse?.name].filter(Boolean).join(' · ') || undefined
}

/** With `sourceBranchLabel`, results sit under two headings — the sending
 * branch's own stock first (where a wrong unit most likely came from), then
 * "Other Branches". Sorted stably so each heading is drawn only once. */
function toSenderSerialOptions(
  serials: SenderSerial[],
  own: { serial: string | undefined; itemId: string | undefined },
  sourceBranchLabel: string | undefined
): SearchComboboxOption[] {
  // The line's own unit is serial + model: another model may share the serial.
  const kept = serials.filter((s) => !(s.serialNumber === own.serial && s.item?.id === own.itemId))
  const ordered = sourceBranchLabel
    ? [...kept.filter((s) => s.fromSender), ...kept.filter((s) => !s.fromSender)]
    : kept
  return ordered.map((s) => ({
    id: s.id,
    primary: s.serialNumber,
    secondary: senderSerialSecondary(s),
    group: sourceBranchLabel && (s.fromSender ? sourceBranchLabel : 'Other Branches'),
    meta: s,
  }))
}

/** Sender's units first, then other branches — searchable by serial,
 * brand, model, item name or SKU. `itemId` narrows to one item's stock. */
function SenderSerialSearch({
  queryKey,
  transferId,
  itemId,
  ownSerial,
  ownItemId,
  sourceBranchLabel,
  placeholder,
  onSelect,
}: {
  queryKey: string
  transferId: string
  itemId?: string
  ownSerial: string | undefined
  /** The line's own item, when the search isn't narrowed to it. */
  ownItemId?: string
  sourceBranchLabel?: string
  placeholder: string
  onSelect: (s: SenderSerial) => void
}): React.JSX.Element {
  return (
    <SearchCombobox
      value=""
      onChange={() => {}}
      onSelect={(option) => onSelect(option.meta as SenderSerial)}
      queryKey={queryKey}
      placeholder={placeholder}
      typeToSearchMessage="Search by serial, brand or model"
      emptyMessage="No matching units"
      search={async (query) => {
        const res = await getSenderSerials(transferId, query, itemId)
        return toSenderSerialOptions(
          res.data ?? [],
          { serial: ownSerial, itemId: ownItemId ?? itemId },
          sourceBranchLabel
        )
      }}
    />
  )
}

function CorrectionPanelHeader({
  title,
  onCancel,
}: {
  title: string
  onCancel: () => void
}): React.JSX.Element {
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <p className="text-[11px] font-medium text-amber-900">{title}</p>
      <button
        type="button"
        onClick={onCancel}
        className="text-amber-600 hover:text-amber-800"
        aria-label="Cancel correction"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function WrongUnitPanel({
  index,
  transferId,
  ownSerial,
  ownItemId,
  sourceBranchLabel,
  onPick,
  onCancel,
}: {
  index: number
  transferId: string
  ownSerial: string | undefined
  ownItemId: string | undefined
  sourceBranchLabel: string
  onPick: (label: string, picked: SenderSerial) => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2">
      <CorrectionPanelHeader title="Wrong unit" onCancel={onCancel} />
      <SenderSerialSearch
        queryKey={`receive-wrong-unit-search-${transferId}-${index}`}
        transferId={transferId}
        ownSerial={ownSerial}
        ownItemId={ownItemId}
        sourceBranchLabel={sourceBranchLabel}
        placeholder="Search the unit that actually arrived…"
        onSelect={(s) =>
          onPick(
            unitLabel(
              s.serialNumber,
              s.item?.modelNumber
                ? [s.item.brand?.name, s.item.modelNumber].filter(Boolean).join(' ')
                : s.item?.name
            ),
            s
          )
        }
      />
      <p className="mt-1 text-[11px] text-amber-600">
        The unit you pick is received into this branch and moved off the branch it was counted at.
        This line stays unreceived, and a note is added to the receipt.
      </p>
    </div>
  )
}

function WrongSerialPanel({
  control,
  setValue,
  index,
  itemId,
  transferId,
  ownSerial,
  sourceBranchLabel,
  onCancel,
}: {
  control: Control<ReceiveTransferFormValues>
  setValue: UseFormSetValue<ReceiveTransferFormValues>
  index: number
  itemId: string | undefined
  transferId: string
  ownSerial: string | undefined
  sourceBranchLabel: string
  onCancel: () => void
}): React.JSX.Element {
  const replacementSerialLabel = useWatch({
    control,
    name: `lines.${index}.replacementSerialLabel`,
  })
  const { errors } = useFormState({ control, name: `lines.${index}` })
  const reasonError = errors.lines?.[index]?.correctionReason?.message

  return (
    <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2">
      <CorrectionPanelHeader title="Wrong serial" onCancel={onCancel} />
      <SenderSerialSearch
        queryKey={`receive-serial-swap-search-${transferId}-${itemId}-${index}`}
        transferId={transferId}
        itemId={itemId}
        ownSerial={ownSerial}
        sourceBranchLabel={sourceBranchLabel}
        placeholder="Search the serial that actually arrived…"
        onSelect={(s) => {
          setValue(`lines.${index}.replacementSerialNumberId`, s.id, {
            shouldValidate: true,
          })
          setValue(`lines.${index}.replacementSerialLabel`, s.serialNumber)
          setValue(`lines.${index}.quantityReceived`, 1)
        }}
      />
      {replacementSerialLabel && (
        <p className="mt-1 text-[11px] text-amber-700">Will link to: {replacementSerialLabel}</p>
      )}
      <p className="mt-1 text-[11px] text-amber-600">
        Not registered yet? Add it in the serial numbers module first, then search for it here.
      </p>
      {/* A Controller (not a bare setValue input) so RHF can focus this box
          on a failed submit and revalidate as the user types the reason. */}
      <Controller
        name={`lines.${index}.correctionReason`}
        control={control}
        render={({ field }) => (
          <input
            {...field}
            value={field.value ?? ''}
            type="text"
            placeholder="Reason for the correction (required)"
            aria-invalid={!!reasonError}
            className={`mt-1.5 w-full rounded border bg-white px-2 py-1 text-xs outline-none ${
              reasonError
                ? 'border-red-400 focus:border-red-500'
                : 'border-amber-300 focus:border-amber-500'
            }`}
          />
        )}
      />
      {reasonError && (
        <p className="mt-1 text-[11px] text-red-600">
          Type why the serial is being corrected (e.g. &quot;label misprinted&quot;) before you
          submit. To skip the correction, cancel it with the ✕ above.
        </p>
      )}
    </div>
  )
}

/** Row 2 of a "Wrong unit" line: the unit that actually arrived, marked
 * Received while the dispatched line above stays Not received yet. It counts
 * as one more unit in "N of N units received", on both sides. The receipt note only holds its serial and
 * brand/model — there's no SKU or serial id to link. */
function ArrivedUnitRow({
  label,
  dispatchedSerial,
  showReceived,
}: {
  label: string
  dispatchedSerial: string
  showReceived: boolean
}): React.JSX.Element {
  const { serial, model } = splitUnitLabel(label)
  return (
    <tr>
      <td className="px-3 py-2.5">
        <p className="text-[12.5px] font-medium text-[#17171c]">{model ?? 'Unit received'}</p>
        <p className="mt-0.5 text-[10.5px] text-ink-muted">
          Arrived in place of {dispatchedSerial}
        </p>
      </td>
      <td className="px-3 py-2 font-mono text-[13px] font-semibold text-[#0b0b0f]">{serial}</td>
      <td className="px-3 py-2 text-right font-medium text-zinc-700">1</td>
      {showReceived && (
        <td className="px-3 py-2 text-right">
          <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
            Received
          </span>
        </td>
      )}
    </tr>
  )
}

/** Summary line under the receive lines when a serial correction is missing
 * its reason — names the serial(s) so the user knows exactly which box to
 * fill, instead of the generic "some entries are invalid". */
function missingCorrectionReasonMessage(
  lineErrors: FieldErrors<ReceiveTransferFormValues>['lines']
): string | null {
  if (!Array.isArray(lineErrors)) return null
  const count = lineErrors.filter((e) => e?.correctionReason).length
  if (count === 0) return null
  return count === 1
    ? 'A serial correction is missing its reason. Fill in the highlighted reason box, or cancel the correction, then submit again.'
    : `${count} serial corrections are missing a reason. Fill in each highlighted reason box, or cancel those corrections, then submit again.`
}

/** One label/value cell in the drawer's facts strip. Missing values read as
 * a muted "Not set" rather than an em-dash, so an unfilled field is obviously
 * unfilled rather than looking like a formatting placeholder. */
function Fact({
  label,
  value,
  mono = false,
}: {
  label: string
  value?: string | null
  mono?: boolean
}) {
  return (
    <div className="min-w-0">
      <p className={`${MONO} text-[10px] uppercase tracking-[0.09em] text-ink-muted`}>{label}</p>
      <p
        className={`mt-1 wrap-break-word text-[13px] font-medium ${mono ? MONO : ''} ${
          value ? 'text-[#17171c]' : 'text-ink-muted'
        }`}
      >
        {value || 'Not set'}
      </p>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-zinc-400">{label}</p>
      <p className="mt-0.5 text-zinc-800">{value}</p>
    </div>
  )
}

type Props = {
  transfer: TransferSummary | null
  isLoading: boolean
  isOpen: boolean
  onClose: () => void
  // Raw permission grants — combined with `currentUserBranchId` below into
  // per-transfer scoped flags, since a Branch Manager can hold e.g. the
  // "accept" permission in general but this specific transfer's source
  // warehouse may belong to a different branch than theirs.
  canAccept: boolean
  canReject: boolean
  canProposeSubstitution: boolean
  canConfirmSubstitution: boolean
  canDispatch: boolean
  /** Scenario 29 SN-01 — dispatch a mismatched serial past the normal
   * in-stock/source-warehouse check, with a required reason. */
  canOverrideSerial: boolean
  canReceive: boolean
  canHqApprove: boolean
  canHqReject: boolean
  canManagerApprove: boolean
  canManagerReject: boolean
  currentUserBranchId?: string | null
  // The dispatcher is never the receiver (WH-01) — compared against the
  // transfer's dispatchedById to withhold Receive from whoever shipped it.
  currentUserId?: string
  // The Business Owner and the Branch Manager are exempt from that rule: they
  // may receive a transfer they dispatched themselves.
  currentUserExemptFromDispatcherRule?: boolean
  // The Business Owner may edit a request's lines (keeping its approvals) at
  // any status before dispatch, not only once it reaches the source.
  currentUserIsOwner?: boolean
  // The region of the caller's own warehouse branch — drives whether they can
  // act on a transfer touching a real standalone warehouse (branchId: null,
  // Scenario 27), which exact branch-ownership can never match. null/
  // undefined for an unrestricted caller or anyone on a store branch.
  currentUserRegion?: string | null
  onAccept: (id: string) => Promise<ApiResponse<unknown>>
  onReject: (id: string, data: RejectTransferFormValues) => Promise<ApiResponse<unknown>>
  onProposeSubstitution: (
    id: string,
    lineId: string,
    data: ProposeSubstitutionFormValues
  ) => Promise<ApiResponse<unknown>>
  onConfirmSubstitution: (
    id: string,
    lineId: string,
    data: ConfirmSubstitutionFormValues
  ) => Promise<ApiResponse<unknown>>
  isProposingSubstitution: boolean
  isConfirmingSubstitution: boolean
  onDispatch: (id: string, data?: DispatchTransferFormValues) => Promise<ApiResponse<unknown>>
  onReceive: (id: string, data: ReceiveTransferFormValues) => Promise<ApiResponse<unknown>>
  onCancel: (id: string) => Promise<ApiResponse<unknown>>
  // Editing reopens the request in the full transfer form rather than
  // editing in place here — it is the same complete request shape the create
  // screen builds, so it gets the same screen. This modal only has to close
  // itself and say which transfer to load.
  canEdit?: boolean
  onEdit?: (transfer: TransferSummary) => void
  /** The source custodian edits the lines before dispatch (gated on accept). */
  onSourceEdit?: (transfer: TransferSummary) => void
  onApproveHq: (id: string) => Promise<ApiResponse<unknown>>
  onRejectHq: (id: string, data: RejectHqTransferFormValues) => Promise<ApiResponse<unknown>>
  onApproveManager: (id: string) => Promise<ApiResponse<unknown>>
  onRejectManager: (
    id: string,
    data: RejectManagerTransferFormValues
  ) => Promise<ApiResponse<unknown>>
  isAccepting: boolean
  isRejecting: boolean
  isDispatching: boolean
  isReceiving: boolean
  isCancelling: boolean
  isApprovingHq: boolean
  isRejectingHq: boolean
  isApprovingManager: boolean
  isRejectingManager: boolean
}

export default function TransferDetailModal({
  transfer,
  isLoading,
  isOpen,
  onClose,
  canAccept,
  canReject,
  canProposeSubstitution,
  canConfirmSubstitution,
  canDispatch,
  canOverrideSerial,
  canReceive,
  canHqApprove,
  canHqReject,
  canManagerApprove,
  canManagerReject,
  currentUserBranchId,
  currentUserId,
  currentUserExemptFromDispatcherRule = false,
  currentUserIsOwner = false,
  currentUserRegion,
  onAccept,
  onReject,
  onProposeSubstitution,
  onConfirmSubstitution,
  isProposingSubstitution,
  isConfirmingSubstitution,
  onDispatch,
  onReceive,
  onCancel,
  canEdit = false,
  onEdit,
  onSourceEdit,
  onApproveHq,
  onRejectHq,
  onApproveManager,
  onRejectManager,
  isAccepting,
  isRejecting,
  isDispatching,
  isReceiving,
  isCancelling,
  isApprovingHq,
  isRejectingHq,
  isApprovingManager,
  isRejectingManager,
}: Props) {
  const queryClient = useQueryClient()
  const [showDispatchForm, setShowDispatchForm] = useState(false)
  const [showReceiveForm, setShowReceiveForm] = useState(false)
  const [showRejectHqForm, setShowRejectHqForm] = useState(false)
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [showRejectManagerForm, setShowRejectManagerForm] = useState(false)
  // The dispatch form only validates; the stock moves once the dispatcher
  // confirms in the dispatch modal — a dispatch can't be undone.
  const [pendingDispatch, setPendingDispatch] = useState<DispatchTransferFormValues | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)

  // All optional fields default to '' (not undefined) so their inputs stay
  // controlled from mount — React logs "changing an uncontrolled input to be
  // controlled" the instant a value goes from undefined to a typed string.
  // Normalized back to undefined at submit time in handleDispatchSubmit/
  // handleReceiveSubmit, mirroring CreateTransferModal's own fix for this.
  const dispatchForm = useForm<DispatchTransferFormValues>({
    resolver: zodResolver(DispatchTransferFormSchema),
    defaultValues: {
      expectedArrival: '',
      notes: '',
      serialAssignments: [],
      driverName: '',
      driverPhone: '',
      vehiclePlate: '',
      carrierName: '',
    },
  })
  const { fields: serialAssignmentFields } = useFieldArray({
    control: dispatchForm.control,
    name: 'serialAssignments',
  })
  // itemId/itemLabel are set once in openDispatchForm() and never edited
  // afterward, so grouping off the field-array snapshot (not a live watch)
  // is enough — only which slots are filled changes, and ItemSerialGroup
  // itself watches that.
  const serialGroups = useMemo(() => {
    const order: string[] = []
    const byItemId = new Map<
      string,
      { itemLabel: string; slotIndices: number[]; pinnedSerials: string[] }
    >()
    const groupFor = (key: string, label: string) => {
      let g = byItemId.get(key)
      if (!g) {
        g = { itemLabel: label, slotIndices: [], pinnedSerials: [] }
        byItemId.set(key, g)
        order.push(key)
      }
      return g
    }
    // Units the requester pinned at request time (Scenario 71 item 18) sit
    // in the same item's group, shown locked — so a part-picked line reads
    // as "2 picked, pick 1 more" rather than asking for units again.
    ;(transfer?.lines ?? []).forEach((line) => {
      if (!line.item?.isSerialTracked || !line.serialNumberId) return
      const key = line.itemId ?? line.item?.id ?? ''
      groupFor(key, line.item?.name ?? 'Item').pinnedSerials.push(
        line.serialNumber?.serialNumber ?? line.serialNumberId
      )
    })
    serialAssignmentFields.forEach((f, i) => {
      groupFor(f.itemId ?? '', f.itemLabel ?? 'Item').slotIndices.push(i)
    })
    return order.map((itemId) => ({ itemId, ...byItemId.get(itemId)! }))
  }, [serialAssignmentFields, transfer?.lines])

  const receiveForm = useForm<ReceiveTransferFormValues>({
    resolver: zodResolver(ReceiveTransferFormSchema),
    defaultValues: {
      receivedDate: manilaToday(),
      notes: '',
      lines: [],
      extraLines: [],
    },
  })
  const { fields: receiveLineFields } = useFieldArray({
    control: receiveForm.control,
    name: 'lines',
  })
  const {
    fields: extraLineFields,
    prepend: prependExtraLine,
    remove: removeExtraLine,
  } = useFieldArray({
    control: receiveForm.control,
    name: 'extraLines',
  })
  const watchedExtraLines = useWatch({ control: receiveForm.control, name: 'extraLines' }) ?? []
  /** A repeat on the same model only — the same serial on another model is
   * another unit. */
  function isDuplicateExtraSerial(lineIndex: number, unitIndex: number, value: string): boolean {
    const needle = value.trim()
    const itemId = watchedExtraLines[lineIndex]?.itemId
    let seenSelf = false
    for (let li = 0; li < watchedExtraLines.length; li++) {
      if (watchedExtraLines[li]?.itemId !== itemId) continue
      const serials = watchedExtraLines[li]?.serialNumbers ?? []
      for (let ui = 0; ui < serials.length; ui++) {
        if (serials[ui]?.trim() !== needle) continue
        if (li === lineIndex && ui === unitIndex && !seenSelf) {
          seenSelf = true
          continue
        }
        return true
      }
    }
    return false
  }

  const rejectHqForm = useForm<RejectHqTransferFormValues>({
    resolver: zodResolver(RejectHqTransferFormSchema),
    defaultValues: { reason: '' },
  })

  const rejectForm = useForm<RejectTransferFormValues>({
    resolver: zodResolver(RejectTransferFormSchema),
    defaultValues: { reason: '' },
  })

  const rejectManagerForm = useForm<RejectManagerTransferFormValues>({
    resolver: zodResolver(RejectManagerTransferFormSchema),
    defaultValues: { reason: '' },
  })

  // Gap: the warehouse's only lever used to be rejecting the whole request —
  // this opens a per-line proposal form instead. null = closed.
  const [proposingLineId, setProposingLineId] = useState<string | null>(null)
  const proposeForm = useForm<ProposeSubstitutionFormValues>({
    resolver: zodResolver(ProposeSubstitutionFormSchema),
    defaultValues: { proposedItemId: '', proposedQuantity: 1, reason: '' },
  })

  if (!isOpen) return null

  const status = transfer?.status ?? 'draft'
  const statusCfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.draft
  const StatusIcon = statusCfg.icon

  // A permission like "accept" is granted at the role level, but accept/
  // reject/dispatch are source-branch-only and receive is destination-
  // branch-only on the backend — so the permission alone isn't enough to
  // decide whether THIS transfer is actually theirs to act on. head office /
  // Business Owner (currentUserBranchId null) stays unrestricted.
  // A real standalone warehouse (branchId: null — Scenario 27, ported from
  // Warehouse Request) falls back to region match instead of exact branch
  // ownership, since ownership can never be satisfied for one.
  // A caravan the user's branch hosts counts as theirs too: it has no staff,
  // so the host's people receive into it, send out of it and cancel its
  // requests — the backend's resolveActorBranchIds rule.
  const inScope = (wh: TransferSummary['toWarehouse'] | null | undefined): boolean =>
    !currentUserBranchId ||
    wh?.branchId === currentUserBranchId ||
    (wh?.branchId === null && wh?.region === currentUserRegion) ||
    (!!wh?.branch?.hostBranch && wh.branch.hostBranch.id === currentUserBranchId)
  const canAcceptThis = canAccept && inScope(transfer?.fromWarehouse)
  const canRejectThis = canReject && inScope(transfer?.fromWarehouse)
  const canProposeSubstitutionThis = canProposeSubstitution && inScope(transfer?.fromWarehouse)
  const canConfirmSubstitutionThis = canConfirmSubstitution && inScope(transfer?.toWarehouse)
  const canDispatchThis = canDispatch && inScope(transfer?.fromWarehouse)
  // Mirrors the backend's receive() refusal: whoever dispatched a transfer
  // can't also confirm it arrived, even head office, which inScope lets
  // through. A transfer dispatched before dispatchedById existed has none.
  // The Business Owner and the Branch Manager are exempt, so for them it is
  // never "dispatched by me".
  const dispatchedByMe =
    !currentUserExemptFromDispatcherRule &&
    !!transfer?.dispatchedById &&
    transfer.dispatchedById === currentUserId
  const canReceiveInScope = canReceive && inScope(transfer?.toWarehouse)
  const canReceiveThis = canReceiveInScope && !dispatchedByMe
  const receiveBlockedForDispatcher =
    canReceiveInScope &&
    dispatchedByMe &&
    (status === 'in_transit' || status === 'partially_received')
  // Manager approval is scoped to the TO warehouse's branch too — it's the
  // requester's own branch manager signing off, same direction as receive.
  const canManagerApproveThis = canManagerApprove && inScope(transfer?.toWarehouse)
  const canManagerRejectThis = canManagerReject && inScope(transfer?.toWarehouse)
  // Cancelling withdraws YOUR OWN request — scoped to the requester's own
  // branch (TO warehouse), same direction as manager-approval above. The
  // source branch has its own dedicated decline path (Reject/Reject HQ),
  // which captures a reason, so it doesn't get a "Cancel" button here too.
  // Whoever raised it may withdraw it too, wherever they sit — mirrors the
  // backend (a Warehouse Custodian's caravan consign lands on the host).
  const raisedByMe = !!transfer?.requestedById && transfer.requestedById === currentUserId
  const canCancelThis =
    CANCELLABLE_STATUSES.has(status) && (inScope(transfer?.toWarehouse) || raisedByMe)
  // Two kinds of transfer are refused by the backend's update() and so are
  // never offered here: one the UDS module auto-paired (the UDS owns which
  // unit ships, not this form), and one whose lines are pinned to a specific
  // serial — the POS "request this unit" flow, which also raised a purchase
  // request against that same unit. The edit form carries no serial, so
  // saving either would quietly describe a different request than the one
  // the rest of the system is working from.
  const isUdsPaired = (transfer?.linkedUds?.length ?? 0) > 0
  const hasPinnedSerial = !!transfer?.lines?.some((line) => line.serialNumberId)
  // Same branch direction as cancel — you correct your own request, you
  // don't rewrite someone else's. The extra permission is what separates
  // "withdraw it" from "change it and wipe the approvals it collected".
  const canEditThis =
    canEdit &&
    EDITABLE_STATUSES.has(status) &&
    !isUdsPaired &&
    !hasPinnedSerial &&
    inScope(transfer?.toWarehouse)
  // The source custodian may reshape a request while it is still theirs —
  // waiting on them, or accepted and not yet dispatched — lines only, status
  // and approvals kept, no confirmation from the requester. The Business
  // Owner gets the same window and no wider: the backend's source-lines
  // endpoint refuses a request still pending manager/HQ approval, so offering
  // it there only led to a save that failed. Takes precedence over the
  // requester's edit for someone on both sides (head office), since it
  // doesn't wipe the approvals the request already collected.
  const sourceEditableStatus = status === 'requested' || status === 'draft'
  const canSourceEditThis =
    canAcceptThis && sourceEditableStatus && !isUdsPaired && !hasPinnedSerial
  const sourceCouldEdit = canAcceptThis && sourceEditableStatus
  const lockNote = editLockNote({
    couldEdit:
      sourceCouldEdit ||
      (canEdit && EDITABLE_STATUSES.has(status) && inScope(transfer?.toWarehouse)),
    isUdsPaired,
    hasPinnedSerial,
    asSource: sourceCouldEdit && !currentUserIsOwner,
    status,
  })

  // Only worth a column when at least one line actually carries a serial —
  // otherwise every row just shows a distracting "—".
  // Scenario 71 item 19 — the column shows for any serial-tracked line, not
  // only once a serial is assigned, so a pre-dispatch transfer says which
  // lines will carry one ("Assigned at dispatch") instead of hiding it.
  // Only before dispatch is a missing serial "to come" — afterwards (or on a
  // rejected/cancelled request that never left) it is simply absent.
  const awaitingDispatch = PRE_DISPATCH_STATUSES.includes(status)
  const hasSerialLine = !!transfer?.lines?.some(
    (line) => line.serialNumber?.serialNumber || line.item?.isSerialTracked
  )
  const isReceivedStatus = status === 'received' || status === 'partially_received'
  const totalUnits = (transfer?.lines ?? []).reduce((sum, l) => sum + Number(l.quantity), 0)
  // Receive-time "Wrong unit" notes, keyed by the unit (serial + model) each
  // was logged against.
  const wrongUnits = wrongUnitBySerial(transfer?.goodsReceipts)
  const wrongUnitOf = (serial: string | undefined, itemName: string | undefined) =>
    wrongUnitFor(wrongUnits, serial, shortItemName(itemName))
  // Each unit that arrived in place of a flagged one is its own received row
  // in the items table — count it on both sides of "N of N units received",
  // while the dispatched line it was flagged on still waits to be received.
  const arrivedUnits = (transfer?.lines ?? []).filter(
    (l) => !!wrongUnitOf(l.serialNumber?.serialNumber, l.item?.name)
  ).length
  const receivedUnits =
    (transfer?.lines ?? []).reduce((sum, l) => sum + Number(l.receivedQuantity ?? 0), 0) +
    arrivedUnits

  // A serial-tracked item requested with quantity > 1 is stored as several
  // separate quantity-1 lines (CreateTransferModal splits it so the backend's
  // per-line invariant still holds) — before dispatch, none of those lines
  // has a serial yet, so showing them as 4 identical "qty 1" rows is pure
  // noise. Merge them back into one summary row here. Once dispatched, each
  // line carries its own distinct serial (and, once received, its own
  // received/lost status), so from that point on they're shown individually
  // — this merge only ever applies pre-dispatch, since assignDispatchSerials
  // requires every serial-tracked line to have a serialNumberId before the
  // transfer can leave 'draft'.
  const displayLines: NonNullable<TransferSummary['lines']> = []
  const groupIndexByItemId = new Map<string, number>()
  ;(transfer?.lines ?? []).forEach((line) => {
    if (line.item?.isSerialTracked && !line.serialNumberId) {
      const key = line.itemId ?? line.item?.id ?? ''
      const existingIndex = groupIndexByItemId.get(key)
      if (existingIndex !== undefined) {
        const existing = displayLines[existingIndex]
        displayLines[existingIndex] = {
          ...existing,
          quantity: Number(existing.quantity) + Number(line.quantity),
        }
        return
      }
      groupIndexByItemId.set(key, displayLines.length)
    }
    displayLines.push(line)
  })
  // Unlisted items received alongside the transfer — GoodsReceiptLines with
  // no stockTransferLineId, i.e. not one of the reconciled dispatched lines.
  // A reopened partially_received transfer issues its own separate GRN per
  // receive call, so there can be more than one — aggregate extras across
  // all of them, not just the first.
  const extraLinesReceived = (transfer?.goodsReceipts ?? []).flatMap((grn) => grn.lines ?? [])
  // When the last receipt was actually saved. `receivedDate` is only the date
  // picked on the form (stored as midnight UTC, so it reads 8:00 AM in
  // Manila) — kept as the fallback when no receipt came back.
  const lastReceivedAt =
    (transfer?.goodsReceipts ?? [])
      .map((grn) => grn.receivedAt)
      .filter((v): v is string => !!v)
      .sort()
      .at(-1) ?? transfer?.receivedDate

  // A repair transfer auto-paired by the UDS module tracks its specific
  // serial separately (the UDS's own line) — never require an assignment
  // here for one of those, even for a serial-tracked line.
  const isUdsLinked = (transfer?.linkedUds?.length ?? 0) > 0

  // An inline form (dispatch, receive) takes over the drawer's actions — the
  // footer and the header's Edit step aside while one is open. The cancel
  // confirm and the reject reasons are modals over the drawer, so they
  // aren't among these.
  const inlineFormOpen = showDispatchForm || showReceiveForm

  // The modal starts from the list row, whose lines carry no `item` — so no
  // `isSerialTracked` — until the detail query lands. openDispatchForm builds
  // its serial slots once, from whatever it is handed at the click, so a click
  // in that window built none: no "Assign Serial Numbers" section, and a
  // dispatch the server then refused for missing serials. Only open the form
  // once the lines actually say what they are.
  const lineDetailReady = !isLoading && (transfer?.lines ?? []).every((line) => line.item)

  function openDispatchForm() {
    if (!transfer || !lineDetailReady) return
    // One entry per serial-tracked StockTransferLine (the backend's own
    // per-line invariant), but ItemSerialGroup below groups these by itemId
    // and shows one search box per item — so no per-line "(i of N)" label
    // is needed here, the group header's own "X of N assigned" count covers
    // that instead.
    // A line arriving with a serialNumberId already set (no longer produced
    // by the create form, but possible for an internally-created transfer)
    // is only re-verified by the backend, never re-assigned — asking for it
    // again here would be a pick that assignDispatchSerials then ignores.
    const serialLines = isUdsLinked
      ? []
      : (transfer.lines ?? []).filter((line) => line.item?.isSerialTracked && !line.serialNumberId)
    const serialAssignments = serialLines.map((line) => ({
      lineId: line.id ?? '',
      itemId: line.itemId ?? line.item?.id ?? '',
      itemLabel: line.item?.name,
      serialNumberId: '',
    }))
    dispatchForm.reset({
      expectedArrival: '',
      notes: '',
      serialAssignments,
      driverName: '',
      driverPhone: '',
      vehiclePlate: '',
      carrierName: '',
    })
    setShowDispatchForm(true)
  }

  async function handleDispatchConfirmed() {
    if (!transfer || !pendingDispatch) return
    const data = pendingDispatch
    const result = await onDispatch(transfer.id, {
      expectedArrival: data.expectedArrival,
      notes: data.notes || undefined,
      serialAssignments: data.serialAssignments?.length
        ? data.serialAssignments.map((a) => ({
            lineId: a.lineId,
            serialNumberId: a.serialNumberId,
            ...(a.override && {
              override: true,
              overrideReason: a.overrideReason,
            }),
          }))
        : undefined,
      driverName: data.driverName?.trim() || undefined,
      driverPhone: data.driverPhone?.trim() || undefined,
      vehiclePlate: data.vehiclePlate,
      carrierName: data.carrierName?.trim() || undefined,
    })
    // Closed either way: on a refusal the toast says why and the form is
    // still there to correct.
    setPendingDispatch(null)
    if (result.success) {
      setShowDispatchForm(false)
      dispatchForm.reset()
    }
  }

  async function openReceiveForm() {
    if (!transfer) return
    // Build the form from the server's CURRENT lines, never from the copy the
    // screen has been holding: the backend wants exactly one receipt line per
    // line still outstanding, so a copy that is even one receipt old (someone
    // else at the branch received units meanwhile) is refused with "Receive
    // payload must include exactly one line per outstanding transfer line".
    // fetchQuery also refreshes the cache the table above reads from. If the
    // reload fails, fall back to what is on screen — the server still checks.
    const fresh = await queryClient
      .fetchQuery({
        queryKey: ['inventory-transfer', transfer.id],
        queryFn: () => getTransfer(transfer.id),
        staleTime: 0,
      })
      .catch(() => null)
    const current = fresh?.success && fresh.data ? fresh.data : transfer
    // Only lines not yet at their full dispatched quantity are actionable —
    // on a first receive that's every line; on a reopened partially_received
    // transfer it's just what's still short. Serial lines start unticked
    // (Scenario 71 item 23): ticking each unit is the receiver saying they
    // physically saw it, so a pre-ticked box would let a delivery be
    // confirmed unseen — "Mark all received" keeps a complete one to a
    // click. Quantity lines still default to the full remaining amount;
    // there is no per-unit sighting to confirm there.
    const outstanding = (current.lines ?? []).filter(
      (line) => settledQty(line) < Number(line.quantity)
    )
    // Someone else finished the receipt: nothing left to do here, and the
    // refreshed transfer above now shows it as received.
    if (outstanding.length === 0) {
      setShowReceiveForm(false)
      return
    }
    // Only serial lines get split into several rows for the same item at
    // create time — label just those with "(i of N)" so they're tellable
    // apart; a non-serial line's itemLabel is left as-is.
    const serialOutstanding = outstanding.filter((line) => !!line.serialNumberId)
    const serialLabels = labelWithOccurrence(
      serialOutstanding,
      (line) => line.itemId ?? line.item?.id ?? '',
      (line) => line.item?.name ?? line.itemId ?? undefined
    )
    const labelByLineId = new Map(serialOutstanding.map((line, i) => [line.id, serialLabels[i]]))
    receiveForm.reset({
      receivedDate: manilaToday(),
      notes: '',
      lines: outstanding.map((line) => ({
        stockTransferLineId: line.id ?? '',
        dispatchedQty: Number(line.quantity) - settledQty(line),
        isSerial: !!line.serialNumberId,
        serialLabel: line.serialNumber?.serialNumber,
        itemLabel:
          (line.id && labelByLineId.get(line.id)) || line.item?.name || line.itemId || undefined,
        itemId: line.itemId ?? line.item?.id ?? '',
        quantityReceived: line.serialNumberId ? 0 : Number(line.quantity) - settledQty(line),
        notDelivered: false,
        repairUnit: !!line.repairUnit,
      })),
      extraLines: [],
    })
    setShowReceiveForm(true)
  }

  async function handleReceiveSubmit(data: ReceiveTransferFormValues) {
    if (!transfer) return
    // With serials unticked by default, an untouched form would post a
    // receipt of nothing — refuse it rather than record an empty RR.
    // A Wrong unit flag leaves its line unticked, so a receipt carrying only
    // flags is still worth saving — the note is what keeps the flag.
    const receivedAny =
      data.lines.some((l) => Number(l.quantityReceived) > 0 || l.notDelivered) ||
      (data.extraLines?.length ?? 0) > 0 ||
      hasWrongUnitNote(data.notes)
    if (!receivedAny) {
      receiveForm.setError('root', {
        message:
          'Tick at least one unit (or enter a quantity), or mark units not delivered, to record a receipt.',
      })
      return
    }
    const result = await onReceive(transfer.id, {
      ...data,
      notes: data.notes || undefined,
    })
    if (result.success) {
      setShowReceiveForm(false)
      receiveForm.reset()
    } else if (isStaleReceiveError(result)) {
      // The transfer changed since this form was built. Rebuild it from the
      // server's current lines so the receiver re-checks and confirms again,
      // instead of retrying the same refused receipt.
      await openReceiveForm()
    }
  }

  async function handleCancel() {
    if (!transfer) return
    await onCancel(transfer.id)
    setConfirmCancel(false)
  }

  async function handleApproveHq() {
    if (!transfer) return
    await onApproveHq(transfer.id)
  }

  async function handleAccept() {
    if (!transfer) return
    await onAccept(transfer.id)
  }

  async function handleRejectSubmit(data: RejectTransferFormValues) {
    if (!transfer) return
    const result = await onReject(transfer.id, data)
    if (result.success) {
      setShowRejectForm(false)
      rejectForm.reset()
    }
  }

  async function handleRejectHqSubmit(data: RejectHqTransferFormValues) {
    if (!transfer) return
    const result = await onRejectHq(transfer.id, data)
    if (result.success) {
      setShowRejectHqForm(false)
      rejectHqForm.reset()
    }
  }

  async function handleApproveManager() {
    if (!transfer) return
    await onApproveManager(transfer.id)
  }

  async function handleRejectManagerSubmit(data: RejectManagerTransferFormValues) {
    if (!transfer) return
    const result = await onRejectManager(transfer.id, data)
    if (result.success) {
      setShowRejectManagerForm(false)
      rejectManagerForm.reset()
    }
  }

  async function handleProposeSubmit(data: ProposeSubstitutionFormValues) {
    if (!transfer || !proposingLineId) return
    const result = await onProposeSubstitution(transfer.id, proposingLineId, data)
    if (result.success) {
      setProposingLineId(null)
      proposeForm.reset()
    }
  }

  async function handleConfirmDecision(lineId: string, decision: 'accept' | 'reject') {
    if (!transfer) return
    await onConfirmSubstitution(transfer.id, lineId, { decision })
  }

  const fieldClass =
    'w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500'

  // Fleet roster lookups for the dispatch form. Neither list is scoped to a
  // branch — not the one the stock leaves from, not the caller's own — so
  // whoever dispatches may use any branch's driver and vehicle (a caravan has
  // no fleet of its own, so this also covers stock leaving a caravan).
  // Plates come from the vehicle roster, driver names from the driver roster —
  // two separate lists, neither tied to the other (a driver is not assigned to
  // a plate; who drives what varies per trip). Phone/license/carrier stay
  // manual, they are not on either roster.
  async function searchDispatchVehicles(query: string): Promise<AutocompleteOption[]> {
    const result = await searchVehicles({ q: query })
    if (!result.success || !result.data) return []
    // Vehicles from every branch are offered, so the branch is shown beside
    // the vehicle type to tell whose it is.
    return result.data.map((v) => ({
      id: v.id,
      label: v.plateNo,
      sublabel: [v.tag, v.branch?.name].filter(Boolean).join(' · ') || null,
    }))
  }
  async function searchDispatchDrivers(query: string): Promise<AutocompleteOption[]> {
    const result = await searchDrivers({ q: query })
    if (!result.success || !result.data) return []
    // Drivers from every branch are offered, so the branch is shown to tell
    // two people of the same name apart.
    return result.data.map((d) => ({ id: d.id, label: d.name, sublabel: d.branch?.name }))
  }
  // Scenario 71 item 22 — a pick fills only the field it is for.
  function pickDispatchVehicle(option: AutocompleteOption) {
    dispatchForm.setValue('vehiclePlate', option.label, { shouldValidate: true })
  }
  function pickDispatchDriver(option: AutocompleteOption) {
    dispatchForm.setValue('driverName', option.label, { shouldValidate: true })
  }

  return (
    // Full-bleed panel over the content area, the same shell as an opened
    // Purchase Order (PoDetailModal): header, scrolling body on grey, pinned
    // footer. Every internal form, state and handler below is untouched.
    <div className="absolute inset-0 z-50 flex">
      <div
        className={`${PLEX} flex h-full w-full flex-col bg-[#f2f2f3] text-[#17171c] antialiased`}
      >
        {/* Header — the transfer's own reference is the title, the way the
            design has it; "Request Details" stays as the dialog's accessible
            name (and the anchor e2e opens the drawer on). */}
        <div className="sticky top-0 z-40 flex flex-wrap items-start justify-between gap-4 border-b border-[#e4e4e9] bg-white px-5 py-3">
          <div className="flex min-w-0 flex-col gap-[3px]">
            <h2 className="sr-only">Request Details</h2>
            {/* Before dispatch it is still a request — the ST number comes
                with the dispatch. */}
            <div className={`${MONO} text-[10.5px] uppercase tracking-[.08em] text-ink-subtle`}>
              {transfer && !transfer.transferNumber ? 'Stock Request' : 'Stock Transfer'}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className={`${MONO} wrap-break-word text-[17px] font-semibold tracking-[-.01em]`}>
                {transfer ? transferRef(transfer) : '—'}
              </p>
              {transfer && (
                <StatusBadge
                  label={statusCfg.label}
                  colorClassName={statusCfg.color}
                  icon={<StatusIcon className="h-3.5 w-3.5" />}
                  size="sm"
                  className="shrink-0 px-2.5 py-1"
                />
              )}
            </div>
            {transfer && (
              <p className="text-[11.5px] text-ink-muted">
                Requested {formatDateOnly(transfer.createdAt ?? transfer.transferDate)}
                {transfer.requestedByName ? ` by ${transfer.requestedByName}` : ''}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Edit acts on the request itself (WH-02). Hidden while an
                inline form is open, same as the footer. */}
            {transfer && !inlineFormOpen && canSourceEditThis && onSourceEdit ? (
              <button
                type="button"
                onClick={() => onSourceEdit(transfer)}
                className="flex items-center gap-1.5 rounded-lg border border-[#ddd0f7] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#5b21b6] hover:bg-[#f5f0ff]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Request
              </button>
            ) : (
              transfer &&
              !inlineFormOpen &&
              canEditThis &&
              onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(transfer)}
                  className="flex items-center gap-1.5 rounded-lg border border-[#ddd0f7] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#5b21b6] hover:bg-[#f5f0ff]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Request
                </button>
              )
            )}
            {transfer && !inlineFormOpen && lockNote && (
              <p
                data-testid="transfer-edit-lock-note"
                className="flex max-w-90 items-start gap-1.5 text-[11.5px] leading-snug text-ink-muted"
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {lockNote}
              </p>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4b4b5a] hover:bg-[#f1f1f4] hover:text-[#17171c]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {isLoading || !transfer ? (
          <div className="flex flex-1 items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        ) : (
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {/* Lifecycle trail, in its own card as on a Purchase Order. */}
            {status !== 'rejected' && status !== 'cancelled' && (
              <div className="overflow-x-auto rounded-xl border border-[#e4e4e9] bg-white px-4 py-3.5">
                <TransferStageTrail transfer={transfer} status={status} />
              </div>
            )}

            {/* Route + facts, side by side like a PO's supplier + facts. */}
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1fr_1.15fr]">
              {/* Route — the two branches read as the record's subject, so no
                avatar initials competing with the names themselves. */}
              <div className="rounded-xl border border-[#e4e4e9] bg-white p-3">
                <div className="flex items-center gap-3 rounded-lg border border-[#eeeef1] bg-[#fbfbfc] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    {/* Scenario 56 — who asks whom: the destination requests,
                      the source supplies. */}
                    <p className={`${MONO} text-[10px] uppercase tracking-[0.09em] text-ink-muted`}>
                      From · Supplying branch
                    </p>
                    <LocationName
                      wh={transfer.fromWarehouse}
                      className="mt-1 text-[16px] font-semibold"
                      wrap
                    />
                    <p className="mt-0.5 text-[11.5px] text-ink-muted">
                      Sends the stock · deducted on dispatch
                    </p>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#ddd0f7] bg-white text-[#5b21b6]">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1 text-right">
                    <p className={`${MONO} text-[10px] uppercase tracking-[0.09em] text-ink-muted`}>
                      To · Requesting branch
                    </p>
                    <LocationName
                      wh={transfer.toWarehouse}
                      className="mt-1 text-[16px] font-semibold"
                      wrap
                    />
                    <p className="mt-0.5 text-[11.5px] text-ink-muted">
                      Asked for the stock · added on receipt
                    </p>
                  </div>
                </div>
              </div>

              {/* Facts */}
              <div className="grid grid-cols-2 content-start gap-x-4 gap-y-3 rounded-xl border border-[#e4e4e9] bg-white p-4">
                <Fact
                  label="Transfer Ref"
                  value={transfer.transferNumber ?? NO_ST_NUMBER_YET}
                  mono={!!transfer.transferNumber}
                />
                <Fact label="Transfer Date" value={formatDateOnly(transfer.transferDate)} />
                <Fact
                  label="Expected Arrival"
                  value={transfer.expectedArrival ? formatDateOnly(transfer.expectedArrival) : null}
                />
                <Fact
                  label="Approved By"
                  value={
                    transfer.acceptedByName
                      ? `${transfer.acceptedByName} · ${branchLabel(transfer.fromWarehouse)}`
                      : null
                  }
                />
                {transfer.reason && (
                  <div className="col-span-2">
                    <Fact label="Reason" value={transfer.reason} />
                  </div>
                )}
              </div>
            </div>

            {/* Manager rejection reason (the requester's own branch manager
                declined it before it ever reached the source branch) */}
            {status === 'rejected' && transfer.managerRejectedReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-medium text-red-800">Rejected by Branch Manager</p>
                <p className="mt-1 text-sm text-red-700">{transfer.managerRejectedReason}</p>
                {transfer.managerActedByName && (
                  <p className="mt-1 text-xs text-red-500">
                    By {transfer.managerActedByName} on {formatDate(transfer.managerActedAt)}
                  </p>
                )}
              </div>
            )}

            {/* HQ rejection reason */}
            {status === 'rejected' && transfer.hqRejectedReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-medium text-red-800">Rejected at HQ</p>
                <p className="mt-1 text-sm text-red-700">{transfer.hqRejectedReason}</p>
                {transfer.hqActedByName && (
                  <p className="mt-1 text-xs text-red-500">
                    By {transfer.hqActedByName} on {formatDate(transfer.hqActedAt)}
                  </p>
                )}
              </div>
            )}

            {/* Source-branch rejection reason (distinct from an HQ rejection —
                the source branch declined it after HQ had already approved it,
                or it never needed HQ approval in the first place) */}
            {status === 'rejected' && transfer.branchRejectedReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-medium text-red-800">Rejected by Source Branch</p>
                <p className="mt-1 text-sm text-red-700">{transfer.branchRejectedReason}</p>
                {transfer.branchActedByName && (
                  <p className="mt-1 text-xs text-red-500">
                    By {transfer.branchActedByName} on {formatDate(transfer.branchActedAt)}
                  </p>
                )}
              </div>
            )}

            <NotDeliveredNote
              transfer={transfer}
              sourceLabel={branchLabel(transfer.fromWarehouse)}
            />

            {/* Receiving report (GRN) — issued when the transfer is received
                (in full or in part) */}
            {(status === 'received' || status === 'partially_received') &&
              transfer.goodsReceipts &&
              transfer.goodsReceipts.length > 0 && (
                <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-green-800">
                    <Receipt className="h-4 w-4" />
                    {transfer.goodsReceipts.length > 1
                      ? 'Receiving Reports Issued'
                      : 'Receiving Report Issued'}
                  </p>
                  <div className="mt-1 space-y-0.5">
                    {/* Scenario 50 — clickable through to the full RR detail
                        page (and its print action there), rather than a
                        bare code the receiver has to go look up themselves.
                        New tab so it doesn't disturb this modal's state. */}
                    {transfer.goodsReceipts.map((grn) => (
                      <Link
                        key={grn.id}
                        href={`/inventory/stock/reports/${grn.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 font-mono text-sm font-medium text-green-700 underline decoration-green-300 underline-offset-2 hover:text-green-900 hover:decoration-green-500"
                      >
                        {grn.code}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    ))}
                  </div>
                  {extraLinesReceived.length > 0 && (
                    <div className="mt-3 border-t border-green-200 pt-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Unlisted Items Received
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {extraLinesReceived.map((line) => (
                          <li key={line.id} className="flex items-center justify-between text-sm">
                            <span className="text-zinc-700">
                              {line.item?.name ?? line.itemId}
                              {line.notes && (
                                <span className="ml-1.5 text-xs text-zinc-400">— {line.notes}</span>
                              )}
                            </span>
                            <span className="font-medium text-zinc-700">
                              +{line.quantityReceived}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

            {/* Logistics / Driver info (displayed when in_transit or received) */}
            {(status === 'in_transit' ||
              status === 'received' ||
              status === 'partially_received') &&
              (transfer.driverName || transfer.vehiclePlate || transfer.carrierName) && (
                <div>
                  <p className="mb-2 text-[13.5px] font-semibold">Logistics</p>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm">
                    {transfer.driverName && <InfoRow label="Driver" value={transfer.driverName} />}
                    {transfer.driverPhone && <InfoRow label="Phone" value={transfer.driverPhone} />}
                    {transfer.driverLicense && (
                      <InfoRow label="License" value={transfer.driverLicense} />
                    )}
                    {transfer.vehiclePlate && (
                      <InfoRow label="Plate" value={transfer.vehiclePlate} />
                    )}
                    {transfer.carrierName && (
                      <InfoRow label="Carrier" value={transfer.carrierName} />
                    )}
                  </div>
                </div>
              )}

            {/* Lines */}
            {transfer.lines && transfer.lines.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-[13.5px] font-semibold">Items</p>
                  <span
                    className={`${MONO} rounded-full bg-white px-2.5 py-1 text-[10.5px] uppercase tracking-[0.07em] text-[#4b4b5a] ring-1 ring-[#e4e4e9]`}
                  >
                    {receivedUnits} of {totalUnits + arrivedUnits} units received
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-[#e4e4e9] bg-white">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#eeeef1] bg-[#fbfbfc]">
                        <th
                          className={`${MONO} px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted`}
                        >
                          Item
                        </th>
                        {hasSerialLine && (
                          <th
                            className={`${MONO} px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted`}
                          >
                            Serial
                          </th>
                        )}
                        <th
                          className={`${MONO} px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted`}
                        >
                          Qty
                        </th>
                        {isReceivedStatus && (
                          <th
                            className={`${MONO} px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted`}
                          >
                            Received
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1f1f4]">
                      {displayLines.map((line, i) => {
                        // A "Wrong unit" flag: this row stays the unit that was
                        // dispatched, with a remark (Not received yet — the
                        // flag leaves it unticked). The unit that actually
                        // arrived gets its own row below, marked Received.
                        const wrongUnit = wrongUnitOf(
                          line.serialNumber?.serialNumber,
                          line.item?.name
                        )
                        const wrongUnitReceived =
                          !!wrongUnit && Number(line.receivedQuantity ?? 0) >= 1
                        return (
                          <Fragment key={line.id ?? i}>
                            <tr>
                              <td className="px-3 py-2.5">
                                <p className="text-[12.5px] font-medium text-[#17171c]">
                                  {line.item?.name ?? line.itemId ?? '—'}
                                </p>
                                {line.item?.sku && (
                                  <p className={`${MONO} mt-0.5 text-[10.5px] text-ink-muted`}>
                                    {line.item.sku}
                                  </p>
                                )}
                              </td>
                              {hasSerialLine && (
                                <td className="px-3 py-2 font-mono text-[13px] font-semibold text-[#0b0b0f]">
                                  {awaitingDispatch &&
                                  !line.serialNumber?.serialNumber &&
                                  line.item?.isSerialTracked ? (
                                    <span className="font-sans text-xs italic text-zinc-400">
                                      Assigned at dispatch
                                    </span>
                                  ) : line.receiptCorrectedFromSerial ? (
                                    // Wrong serial swap — the unit that actually
                                    // arrived (the line's serial now) leads; the
                                    // serial that was dispatched goes in the note.
                                    <>
                                      <LineSerial line={line} />
                                      <p className="mt-0.5 font-sans text-[11px] font-medium text-amber-700">
                                        Wrong serial — dispatched{' '}
                                        <SerialLink
                                          serialId={line.receiptCorrectedFromSerial.id}
                                          serialNumber={
                                            line.receiptCorrectedFromSerial.serialNumber
                                          }
                                        />
                                        {serialCorrectionReason(line.receiptCorrectionReason) &&
                                          ` (reason: ${serialCorrectionReason(line.receiptCorrectionReason)})`}
                                      </p>
                                    </>
                                  ) : line.receiptCorrectionReason ? (
                                    // Typo fix — same unit, its serial rewritten
                                    // in place; the old text survives only here.
                                    <>
                                      <LineSerial line={line} />
                                      <p className="mt-0.5 font-sans text-[11px] font-medium text-amber-700">
                                        {line.receiptCorrectedFromSerialNumber
                                          ? `Serial typo fixed — was recorded as ${line.receiptCorrectedFromSerialNumber}`
                                          : 'Serial typo fixed at receipt'}
                                        {serialCorrectionReason(line.receiptCorrectionReason) &&
                                          ` (reason: ${serialCorrectionReason(line.receiptCorrectionReason)})`}
                                      </p>
                                    </>
                                  ) : (
                                    <LineSerial line={line} />
                                  )}
                                  {wrongUnit && (
                                    <p className="mt-0.5 font-sans text-[11px] font-medium text-amber-700">
                                      Wrong unit — {wrongUnit} arrived instead
                                    </p>
                                  )}
                                </td>
                              )}
                              <td className="px-3 py-2 text-right font-medium text-zinc-700">
                                {line.quantity}
                              </td>
                              {isReceivedStatus && (
                                <td className="px-3 py-2 text-right">
                                  {line.serialNumberId ? (
                                    Number(line.returnedQuantity ?? 0) >= 1 ? (
                                      // Never arrived; went back to the source
                                      // when it was marked not delivered.
                                      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-ink-muted">
                                        Not delivered
                                      </span>
                                    ) : Number(line.receivedQuantity ?? 0) < 1 ? (
                                      // Scenario 71 — left unticked on a partial
                                      // receive: still on its way, not lost.
                                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                                        Not received yet
                                      </span>
                                    ) : wrongUnitReceived ? (
                                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                                        Wrong unit
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                                        Received
                                      </span>
                                    )
                                  ) : (
                                    <div className="flex items-center justify-end gap-2">
                                      <span className="font-medium text-zinc-700">
                                        {line.receivedQuantity ?? 0}
                                      </span>
                                      <QtyVarianceBadge
                                        ordered={line.quantity}
                                        received={line.receivedQuantity ?? 0}
                                      />
                                      {Number(line.returnedQuantity ?? 0) > 0 && (
                                        <span className="text-xs text-ink-muted">
                                          {Number(line.returnedQuantity)} not delivered
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                            {wrongUnit && line.serialNumber?.serialNumber && (
                              <ArrivedUnitRow
                                label={wrongUnit}
                                dispatchedSerial={line.serialNumber.serialNumber}
                                showReceived={isReceivedStatus}
                              />
                            )}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Substitution — the warehouse's "we don't have that" lever */}
            {status === 'requested' &&
              canProposeSubstitutionThis &&
              (transfer.lines ?? [])
                .filter((line) => line.id)
                .map((line) => (
                  <div key={`propose-${line.id}`}>
                    {proposingLineId === line.id ? (
                      <form
                        onSubmit={proposeForm.handleSubmit(handleProposeSubmit)}
                        className="space-y-2 rounded-xl border border-[#ddd0f7] bg-[#fcfaff] p-3"
                      >
                        <p className="text-[12.5px] font-semibold text-[#3f1490]">
                          Propose a substitute for {line.item?.name ?? 'this item'}
                        </p>
                        <Controller
                          name="proposedItemId"
                          control={proposeForm.control}
                          render={({ field }) => (
                            <ItemSearchCombobox
                              value={field.value}
                              onChange={(id) => field.onChange(id)}
                              error={proposeForm.formState.errors.proposedItemId?.message}
                              placeholder="Search item by name or SKU…"
                            />
                          )}
                        />
                        <div className="flex items-center gap-2">
                          <Controller
                            name="proposedQuantity"
                            control={proposeForm.control}
                            render={({ field }) => (
                              <input
                                type="number"
                                min={0.01}
                                step="any"
                                value={Number.isNaN(field.value) ? '' : field.value}
                                onChange={(e) =>
                                  field.onChange(
                                    e.target.value === '' ? NaN : Number(e.target.value)
                                  )
                                }
                                placeholder="Qty"
                                className="w-24 rounded-lg border border-zinc-200 px-2 py-1.5 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
                              />
                            )}
                          />
                          {proposeForm.formState.errors.proposedQuantity && (
                            <span className="text-[11px] text-red-600">
                              {proposeForm.formState.errors.proposedQuantity.message}
                            </span>
                          )}
                        </div>
                        <Controller
                          name="reason"
                          control={proposeForm.control}
                          render={({ field }) => (
                            <textarea
                              {...field}
                              rows={2}
                              placeholder="Why the requested item can't be fulfilled…"
                              className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
                            />
                          )}
                        />
                        {proposeForm.formState.errors.reason && (
                          <span className="text-[11px] text-red-600">
                            {proposeForm.formState.errors.reason.message}
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isProposingSubstitution}
                            className="rounded-lg bg-prominent-purple-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-prominent-purple-800 disabled:opacity-50"
                          >
                            {isProposingSubstitution ? 'Proposing…' : 'Propose substitution'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProposingLineId(null)
                              proposeForm.reset()
                            }}
                            className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setProposingLineId(line.id ?? null)
                          proposeForm.reset({
                            proposedItemId: '',
                            proposedQuantity: Number(line.quantity) || 1,
                            reason: '',
                          })
                        }}
                        className="flex items-center gap-1 text-xs font-medium text-prominent-purple-700 hover:text-prominent-purple-800"
                      >
                        <Repeat className="h-3 w-3" /> Propose different item for{' '}
                        {line.item?.name ?? 'this line'}
                      </button>
                    )}
                  </div>
                ))}

            {status === 'pending_substitution_confirmation' &&
              (transfer.lines ?? [])
                .filter((line) => line.id && line.proposedItemId)
                .map((line) => (
                  <div
                    key={`confirm-${line.id}`}
                    className="space-y-2 rounded-xl border border-[#ddd0f7] bg-[#fcfaff] p-3"
                  >
                    <p className="text-[12.5px] font-semibold text-[#3f1490]">
                      Substitution proposed for {line.item?.name ?? 'this line'}
                    </p>
                    <p className="text-[12.5px] text-[#17171c]">
                      <span className="text-zinc-400 line-through">{line.item?.name}</span>{' '}
                      <ArrowRight className="inline h-3 w-3" />{' '}
                      <span className="font-medium">
                        {line.proposedItem?.name ?? line.proposedItemId}
                      </span>
                      {' · Qty '}
                      {line.proposedQuantity}
                    </p>
                    {line.substitutionReason && (
                      <p className="text-[11.5px] text-zinc-500">
                        Reason: {line.substitutionReason}
                      </p>
                    )}
                    {canConfirmSubstitutionThis ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfirmDecision(line.id as string, 'accept')}
                          disabled={isConfirmingSubstitution}
                          className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                        >
                          Accept substitution
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmDecision(line.id as string, 'reject')}
                          disabled={isConfirmingSubstitution}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11.5px] italic text-zinc-400">
                        Waiting on the requesting branch to confirm.
                      </p>
                    )}
                  </div>
                ))}

            {/* Ledger timeline */}
            <div>
              <p className="mb-2 text-[13.5px] font-semibold">Movement Log</p>
              {/* The rail sits at x=12px — the centre of each 24px event dot
                  — and stops 12px short of the bottom so it ends on the last
                  dot rather than trailing past it. */}
              <ol className="relative space-y-3 before:absolute before:bottom-3 before:left-3 before:top-3 before:w-px before:bg-[#e4e4e9] before:content-['']">
                <LedgerEvent
                  icon={<Inbox className="h-3.5 w-3.5" />}
                  label={
                    transfer.requestedByName
                      ? `Requested by ${transfer.requestedByName}`
                      : 'Request created'
                  }
                  timestamp={transfer.createdAt}
                  color="text-zinc-500 bg-zinc-100"
                />
                {status === 'pending_manager_approval' && (
                  <LedgerEvent
                    icon={<UserCheck className="h-3.5 w-3.5" />}
                    label="Pending branch manager approval"
                    timestamp={transfer.createdAt}
                    color="text-indigo-700 bg-indigo-100"
                  />
                )}
                {transfer.managerActedByName && status === 'rejected' && (
                  <LedgerEvent
                    icon={<Ban className="h-3.5 w-3.5" />}
                    label={`Rejected by branch manager — ${transfer.managerActedByName}`}
                    timestamp={transfer.managerActedAt}
                    color="text-red-600 bg-red-100"
                  />
                )}
                {transfer.managerActedByName &&
                  status !== 'rejected' &&
                  status !== 'pending_manager_approval' && (
                    <LedgerEvent
                      icon={<CheckCircle className="h-3.5 w-3.5" />}
                      label={`Approved by branch manager — ${transfer.managerActedByName}`}
                      timestamp={transfer.managerActedAt}
                      color="text-green-700 bg-green-100"
                    />
                  )}
                {status === 'pending_hq_approval' && (
                  <LedgerEvent
                    icon={<Hourglass className="h-3.5 w-3.5" />}
                    label="Pending head-office approval"
                    timestamp={transfer.createdAt}
                    color="text-amber-700 bg-amber-100"
                  />
                )}
                {transfer.hqActedByName && status === 'rejected' && (
                  <LedgerEvent
                    icon={<Ban className="h-3.5 w-3.5" />}
                    label={`Rejected at HQ by ${transfer.hqActedByName}`}
                    timestamp={transfer.hqActedAt}
                    color="text-red-600 bg-red-100"
                  />
                )}
                {transfer.hqActedByName &&
                  status !== 'rejected' &&
                  status !== 'pending_hq_approval' && (
                    <LedgerEvent
                      icon={<CheckCircle className="h-3.5 w-3.5" />}
                      label={`Approved at HQ by ${transfer.hqActedByName}`}
                      timestamp={transfer.hqActedAt}
                      color="text-green-700 bg-green-100"
                    />
                  )}
                {transfer.branchActedByName && status === 'rejected' && (
                  <LedgerEvent
                    icon={<Ban className="h-3.5 w-3.5" />}
                    label={`Rejected by source branch — ${transfer.branchActedByName}`}
                    timestamp={transfer.branchActedAt}
                    color="text-red-600 bg-red-100"
                  />
                )}
                {transfer.acceptedByName && (
                  <LedgerEvent
                    icon={<CheckCircle className="h-3.5 w-3.5" />}
                    label={`Accepted by source branch — ${transfer.acceptedByName}`}
                    timestamp={transfer.acceptedAt}
                    color="text-green-700 bg-green-100"
                  />
                )}
                {(status === 'in_transit' || isReceivedStatus) && (
                  <LedgerEvent
                    icon={<Truck className="h-3.5 w-3.5" />}
                    label={`Dispatched — stock deducted from ${branchLabel(transfer.fromWarehouse, 'source')}`}
                    timestamp={transfer.dispatchedAt}
                    color="text-blue-700 bg-blue-100"
                  />
                )}
                {status === 'received' && (
                  <LedgerEvent
                    icon={<CheckCircle className="h-3.5 w-3.5" />}
                    label={`Received — stock added to ${branchLabel(transfer.toWarehouse, 'destination')}`}
                    timestamp={lastReceivedAt}
                    color="text-green-700 bg-green-100"
                  />
                )}
                {status === 'partially_received' && (
                  <LedgerEvent
                    icon={<AlertTriangle className="h-3.5 w-3.5" />}
                    label="Partially received — see item table for shortfalls"
                    timestamp={lastReceivedAt}
                    color="text-amber-700 bg-amber-100"
                  />
                )}
                {status === 'cancelled' && (
                  <LedgerEvent
                    icon={<XCircle className="h-3.5 w-3.5" />}
                    label="Transfer cancelled — no ledger entries written"
                    timestamp={transfer.cancelledAt}
                    color="text-red-600 bg-red-100"
                  />
                )}
              </ol>
            </div>

            {/* Dispatch form (inline) */}
            {showDispatchForm && (
              <form
                onSubmit={dispatchForm.handleSubmit((data) => setPendingDispatch(data))}
                className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3"
              >
                <p className="flex items-center gap-1.5 text-sm font-semibold text-blue-800">
                  <Truck className="h-4 w-4" />
                  Dispatch Transfer
                </p>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600">
                    Expected Arrival <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <Controller
                    name="expectedArrival"
                    control={dispatchForm.control}
                    render={({ field }) => <input {...field} type="date" className={fieldClass} />}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600">Notes</label>
                  <Controller
                    name="notes"
                    control={dispatchForm.control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="text"
                        placeholder="Optional dispatch notes…"
                        className={fieldClass}
                      />
                    )}
                  />
                </div>

                {serialGroups.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-400 uppercase">
                      Assign Serial Numbers
                    </p>
                    <p className="mb-2 text-xs text-zinc-500">
                      Pick the exact unit being sent for each serial-tracked item — the requester
                      couldn&apos;t know what&apos;s on your shelf, so it&apos;s chosen here.
                    </p>
                    <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-3">
                      {serialGroups.map((g) => (
                        <ItemSerialGroup
                          key={g.itemId}
                          control={dispatchForm.control}
                          setValue={dispatchForm.setValue}
                          itemId={g.itemId}
                          itemLabel={g.itemLabel}
                          fromWarehouseId={transfer?.fromWarehouse?.id}
                          slotIndices={g.slotIndices}
                          pinnedSerials={g.pinnedSerials}
                          canOverride={canOverrideSerial}
                          errors={dispatchForm.formState.errors.serialAssignments}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Logistics / Driver
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600">
                      Driver Name
                    </label>
                    <Controller
                      name="driverName"
                      control={dispatchForm.control}
                      render={({ field }) => (
                        <VehicleAutocompleteInput
                          noun="drivers"
                          value={field.value ?? ''}
                          onChange={field.onChange}
                          onPick={pickDispatchDriver}
                          search={searchDispatchDrivers}
                          queryKey={`dispatch-driver-search-${transfer?.id}`}
                          placeholder="e.g. Juan dela Cruz"
                          error={dispatchForm.formState.errors.driverName?.message}
                        />
                      )}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600">
                      Driver Phone
                    </label>
                    <Controller
                      name="driverPhone"
                      control={dispatchForm.control}
                      render={({ field }) => (
                        <input
                          {...field}
                          type="text"
                          placeholder="e.g. 09171234567"
                          className={fieldClass}
                        />
                      )}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600">
                      Vehicle Plate <span className="text-red-500">*</span>
                    </label>
                    <Controller
                      name="vehiclePlate"
                      control={dispatchForm.control}
                      render={({ field }) => (
                        <VehicleAutocompleteInput
                          mono
                          value={field.value}
                          onChange={field.onChange}
                          onPick={pickDispatchVehicle}
                          search={searchDispatchVehicles}
                          queryKey={`dispatch-vehicle-search-${transfer?.id}`}
                          placeholder="e.g. ABC 1234"
                          error={dispatchForm.formState.errors.vehiclePlate?.message}
                        />
                      )}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600">
                    Carrier / Logistics Company
                  </label>
                  <Controller
                    name="carrierName"
                    control={dispatchForm.control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="text"
                        placeholder="e.g. LBC Express"
                        className={fieldClass}
                      />
                    )}
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDispatchForm(false)
                      dispatchForm.reset()
                    }}
                    className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={isDispatching}
                    className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isDispatching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Dispatch
                  </button>
                </div>
              </form>
            )}

            {/* Receive form (inline) */}
            {showReceiveForm && (
              <form
                onSubmit={receiveForm.handleSubmit(handleReceiveSubmit)}
                className="rounded-xl border border-green-200 bg-green-50/40 p-4 space-y-3"
              >
                <p className="flex items-center gap-1.5 text-sm font-semibold text-green-800">
                  <CheckCircle className="h-4 w-4" />
                  {status === 'partially_received' ? 'Continue Receiving' : 'Confirm Receipt'}
                </p>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600">
                    Received Date <span className="text-red-500">*</span>
                  </label>
                  <Controller
                    name="receivedDate"
                    control={receiveForm.control}
                    render={({ field }) => <input {...field} type="date" className={fieldClass} />}
                  />
                  {receiveForm.formState.errors.receivedDate && (
                    <p className="mt-1 text-xs text-red-600">
                      {receiveForm.formState.errors.receivedDate.message}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-zinc-600">
                      Items Received
                    </label>
                    {receiveLineFields.some((f) => f.isSerial) && (
                      <button
                        type="button"
                        onClick={() =>
                          receiveLineFields.forEach((f, i) => {
                            if (f.isSerial) {
                              receiveForm.setValue(`lines.${i}.quantityReceived`, 1, {
                                shouldDirty: true,
                              })
                            }
                          })
                        }
                        className="text-xs font-medium text-prominent-purple-600 hover:text-prominent-purple-800 hover:underline"
                      >
                        Mark all received
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
                    {receiveLineFields.map((lineField, idx) => (
                      <div
                        key={lineField.id}
                        className="border-b border-zinc-100 pb-2 last:border-0 last:pb-0"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-zinc-800">
                              {lineField.itemLabel ?? '—'}
                            </p>
                            {/* Oct 29 UAT STR-02 — the serial is as dark and
                                prominent here as in the detail table above. */}
                            {lineField.isSerial ? (
                              <p
                                data-testid="receive-line-serial"
                                className="truncate font-mono text-[13px] font-semibold text-[#0b0b0f]"
                              >
                                {lineField.serialLabel ?? '—'}
                              </p>
                            ) : (
                              <p className="truncate text-xs text-zinc-400">
                                Remaining: {lineField.dispatchedQty}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0">
                            {lineField.isSerial ? (
                              <Controller
                                name={`lines.${idx}.quantityReceived`}
                                control={receiveForm.control}
                                render={({ field }) => (
                                  <label className="flex items-center gap-1.5 text-sm text-zinc-600">
                                    <input
                                      type="checkbox"
                                      checked={field.value === 1}
                                      onChange={(e) => field.onChange(e.target.checked ? 1 : 0)}
                                      className="h-4 w-4 rounded border-zinc-300 text-green-600 focus:ring-green-500"
                                    />
                                    Received
                                  </label>
                                )}
                              />
                            ) : (
                              <Controller
                                name={`lines.${idx}.quantityReceived`}
                                control={receiveForm.control}
                                render={({ field }) => (
                                  <input
                                    type="number"
                                    min={0}
                                    max={lineField.dispatchedQty}
                                    // Number('') is 0, which would otherwise
                                    // snap the field straight back to "0" the
                                    // instant it's cleared — NaN lets it sit
                                    // visually blank while being edited.
                                    value={Number.isNaN(field.value) ? '' : field.value}
                                    onChange={(e) =>
                                      field.onChange(
                                        e.target.value === '' ? NaN : Number(e.target.value)
                                      )
                                    }
                                    onBlur={() => {
                                      if (Number.isNaN(field.value)) field.onChange(0)
                                    }}
                                    className="w-20 rounded-lg border border-zinc-200 px-2 py-1 text-right text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
                                  />
                                )}
                              />
                            )}
                          </div>
                        </div>
                        <NotDeliveredChoice control={receiveForm.control} index={idx} />
                        {lineField.isSerial && (
                          <SerialReceiveCorrection
                            control={receiveForm.control}
                            setValue={receiveForm.setValue}
                            index={idx}
                            itemId={lineField.itemId}
                            transferId={transfer.id}
                            ownSerial={lineField.serialLabel}
                            lineLabel={unitLabel(lineField.serialLabel, lineField.itemLabel)}
                            sourceBranchLabel={branchLabel(transfer.fromWarehouse, 'Source Branch')}
                            flaggedUnit={wrongUnitOf(lineField.serialLabel, lineField.itemLabel)}
                            canOverrideSerial={canOverrideSerial}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                  {receiveForm.formState.errors.lines && (
                    <p className="mt-1 text-xs text-red-600">
                      {missingCorrectionReasonMessage(receiveForm.formState.errors.lines) ??
                        'Check the values above — some entries are invalid.'}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-medium text-zinc-600">
                      Unlisted Items{' '}
                      <span className="font-normal text-zinc-400">
                        (received but not on the transfer)
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        prependExtraLine({
                          itemId: '',
                          quantity: 1,
                          notes: '',
                          isSerialTracked: false,
                          serialNumbers: undefined,
                        })
                      }
                      className="flex items-center gap-1 text-xs font-medium text-prominent-purple-700 hover:text-prominent-purple-800"
                    >
                      + Add unlisted item
                    </button>
                  </div>
                  {extraLineFields.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
                      {extraLineFields.map((extraField, idx) => {
                        const isSerialTracked = !!watchedExtraLines[idx]?.isSerialTracked
                        return (
                          <div
                            key={extraField.id}
                            className="border-b border-zinc-100 pb-2 last:border-0 last:pb-0"
                          >
                            <div className="flex items-center gap-2">
                              <div className="min-w-0 flex-1">
                                <Controller
                                  name={`extraLines.${idx}.itemId`}
                                  control={receiveForm.control}
                                  render={({ field }) => (
                                    <ItemSearchCombobox
                                      value={field.value ?? ''}
                                      onChange={(id) => field.onChange(id)}
                                      onSelect={(option) => {
                                        const meta = option.meta as ItemSearchMeta | undefined
                                        const tracked = !!meta?.isSerialTracked
                                        receiveForm.setValue(
                                          `extraLines.${idx}.isSerialTracked`,
                                          tracked,
                                          { shouldValidate: false }
                                        )
                                        receiveForm.setValue(
                                          `extraLines.${idx}.serialNumbers`,
                                          tracked ? [''] : undefined,
                                          { shouldValidate: false }
                                        )
                                        receiveForm.setValue(
                                          `extraLines.${idx}.quantity`,
                                          tracked ? 0 : 1,
                                          { shouldValidate: false }
                                        )
                                      }}
                                      error={
                                        receiveForm.formState.errors.extraLines?.[idx]?.itemId
                                          ?.message
                                      }
                                      placeholder="Search item by name or SKU…"
                                    />
                                  )}
                                />
                              </div>
                              {!isSerialTracked && (
                                <Controller
                                  name={`extraLines.${idx}.quantity`}
                                  control={receiveForm.control}
                                  render={({ field }) => (
                                    <input
                                      type="number"
                                      min={0.01}
                                      step="any"
                                      value={Number.isNaN(field.value) ? '' : field.value}
                                      onChange={(e) =>
                                        field.onChange(
                                          e.target.value === '' ? NaN : Number(e.target.value)
                                        )
                                      }
                                      onBlur={() => {
                                        if (Number.isNaN(field.value)) field.onChange(0)
                                      }}
                                      className="w-20 shrink-0 rounded-lg border border-zinc-200 px-2 py-1 text-right text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
                                    />
                                  )}
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => removeExtraLine(idx)}
                                className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                                aria-label="Remove unlisted item"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {isSerialTracked && (
                              <UnlistedSerialInputs
                                control={receiveForm.control}
                                setValue={receiveForm.setValue}
                                index={idx}
                                isDuplicate={isDuplicateExtraSerial}
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <p className="mt-1 text-xs text-zinc-400">
                    A serial-tracked pick switches to serial entry — one box per unit, scanner
                    ready.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-600">Notes</label>
                  <Controller
                    name="notes"
                    control={receiveForm.control}
                    render={({ field }) => (
                      <textarea
                        {...field}
                        rows={3}
                        placeholder="Optional receipt notes…"
                        className={`${fieldClass} resize-y`}
                      />
                    )}
                  />
                </div>
                <ReceiveTally control={receiveForm.control} />
                {receiveForm.formState.errors.root && (
                  <p className="text-xs text-red-600">
                    {receiveForm.formState.errors.root.message}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowReceiveForm(false)
                      receiveForm.reset()
                    }}
                    className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={isReceiving}
                    className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60"
                  >
                    {isReceiving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirm Receipt
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Footer actions */}
        {transfer && !inlineFormOpen && (
          <div className="sticky bottom-0 z-40 flex items-center justify-between gap-4 border-t border-[#e4e4e9] bg-white px-5 py-3">
            <div className="min-w-0">
              <p className="text-[11.5px] text-ink-muted">
                {totalUnits} {totalUnits === 1 ? 'unit' : 'units'} · {(transfer.lines ?? []).length}{' '}
                {(transfer.lines ?? []).length === 1 ? 'line' : 'lines'}
              </p>
              {receiveBlockedForDispatcher && (
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[#8a4b06]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  You dispatched this transfer, so someone else at the receiving branch has to
                  receive it.
                </p>
              )}
            </div>
            <div className="flex gap-3">
              {canCancelThis && (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="flex items-center gap-1.5 rounded-lg border border-[#f3cfcc] px-4 py-2 text-[13px] font-semibold text-[#b42318] hover:bg-[#fdeceb]"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel
                </button>
              )}
              {/* Printable from the moment it's requested: before dispatch it
                  prints as the Stock Request picking sheet the custodian
                  hands to warehouse staff, after it as the Stock Transfer. */}
              {!UNPRINTABLE_STATUSES.includes(status) && (
                <button
                  type="button"
                  onClick={async () => {
                    setIsPrinting(true)
                    try {
                      const res = await getTransferDocument(transfer.id)
                      if (res.success && res.data) printStockTransferDocument(res.data)
                    } finally {
                      setIsPrinting(false)
                    }
                  }}
                  disabled={isPrinting}
                  className="flex items-center gap-1.5 rounded-lg border border-[#e4e4e9] px-3 py-2 text-[13px] font-medium text-[#4b4b5a] hover:bg-[#f7f7f8] disabled:opacity-60"
                >
                  {isPrinting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5" />
                  )}
                  Print
                </button>
              )}
              {status === 'draft' && canDispatchThis && (
                <button
                  type="button"
                  onClick={openDispatchForm}
                  disabled={!lineDetailReady}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Truck className="h-4 w-4" />
                  Dispatch
                </button>
              )}
              {status === 'in_transit' && canReceiveThis && (
                <button
                  type="button"
                  onClick={openReceiveForm}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99]"
                >
                  <CheckCircle className="h-4 w-4" />
                  Receive
                </button>
              )}
              {status === 'partially_received' && canReceiveThis && (
                <button
                  type="button"
                  onClick={openReceiveForm}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99]"
                >
                  <AlertTriangle className="h-4 w-4" />
                  Receive
                </button>
              )}
              {status === 'pending_manager_approval' && canManagerRejectThis && (
                <button
                  type="button"
                  onClick={() => setShowRejectManagerForm(true)}
                  className="flex items-center gap-2 rounded-lg border border-[#f3cfcc] px-4 py-2 text-[13px] font-semibold text-[#b42318] hover:bg-[#fdeceb]"
                >
                  <Ban className="h-4 w-4" />
                  Reject
                </button>
              )}
              {status === 'pending_manager_approval' && canManagerApproveThis && (
                <button
                  type="button"
                  onClick={handleApproveManager}
                  disabled={isApprovingManager}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99] disabled:opacity-60"
                >
                  {isApprovingManager ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle className="h-4 w-4" />
                  )}
                  Approve
                </button>
              )}
              {status === 'pending_hq_approval' && canHqReject && (
                <button
                  type="button"
                  onClick={() => setShowRejectHqForm(true)}
                  className="flex items-center gap-2 rounded-lg border border-[#f3cfcc] px-4 py-2 text-[13px] font-semibold text-[#b42318] hover:bg-[#fdeceb]"
                >
                  <Ban className="h-4 w-4" />
                  Reject
                </button>
              )}
              {status === 'pending_hq_approval' && canHqApprove && (
                <button
                  type="button"
                  onClick={handleApproveHq}
                  disabled={isApprovingHq}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99] disabled:opacity-60"
                >
                  {isApprovingHq ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle className="h-4 w-4" />
                  )}
                  Approve
                </button>
              )}
              {status === 'requested' && canRejectThis && (
                <button
                  type="button"
                  onClick={() => setShowRejectForm(true)}
                  className="flex items-center gap-2 rounded-lg border border-[#f3cfcc] px-4 py-2 text-[13px] font-semibold text-[#b42318] hover:bg-[#fdeceb]"
                >
                  <Ban className="h-4 w-4" />
                  Reject
                </button>
              )}
              {status === 'requested' && canAcceptThis && (
                <button
                  type="button"
                  onClick={handleAccept}
                  disabled={isAccepting}
                  className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4c1a99] disabled:opacity-60"
                >
                  {isAccepting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle className="h-4 w-4" />
                  )}
                  Accept
                </button>
              )}
            </div>
          </div>
        )}

        {/* Rendered inside the panel so a click on its backdrop stays in the
            drawer instead of bubbling up and closing it. */}
        <ConfirmDialog
          open={!!pendingDispatch}
          title="Dispatch this transfer?"
          message={
            <>
              <p>
                {totalUnits} {totalUnits === 1 ? 'unit leaves' : 'units leave'}{' '}
                <span className="font-medium text-zinc-800">
                  {branchLabel(transfer?.fromWarehouse, 'the source branch')}
                </span>{' '}
                for{' '}
                <span className="font-medium text-zinc-800">
                  {branchLabel(transfer?.toWarehouse, 'the destination branch')}
                </span>
                .
              </p>
              <p>
                Stock is deducted from the source now and the transfer goes in transit. This cannot
                be undone.
              </p>
            </>
          }
          confirmLabel="Yes, dispatch"
          cancelLabel="Back"
          confirmColorClassName="bg-[#5b21b6] hover:bg-[#4c1a99]"
          loading={isDispatching}
          onConfirm={handleDispatchConfirmed}
          onCancel={() => setPendingDispatch(null)}
        />
        <ConfirmDialog
          open={confirmCancel}
          title="Cancel this transfer?"
          message="No stock movements will be recorded. This cannot be undone."
          confirmLabel="Yes, cancel"
          cancelLabel="Back"
          loading={isCancelling}
          destructive
          onConfirm={handleCancel}
          onCancel={() => setConfirmCancel(false)}
        />
        <RejectReasonModal
          open={showRejectHqForm}
          title="Reject request at HQ"
          formId="reject-hq-transfer"
          control={rejectHqForm.control}
          error={rejectHqForm.formState.errors.reason?.message}
          submitting={isRejectingHq}
          onSubmit={rejectHqForm.handleSubmit(handleRejectHqSubmit)}
          onClose={() => {
            setShowRejectHqForm(false)
            rejectHqForm.reset()
          }}
        />
        <RejectReasonModal
          open={showRejectForm}
          title="Reject incoming request"
          formId="reject-transfer"
          control={rejectForm.control}
          error={rejectForm.formState.errors.reason?.message}
          submitting={isRejecting}
          onSubmit={rejectForm.handleSubmit(handleRejectSubmit)}
          onClose={() => {
            setShowRejectForm(false)
            rejectForm.reset()
          }}
        />
        <RejectReasonModal
          open={showRejectManagerForm}
          title="Reject request"
          formId="reject-manager-transfer"
          control={rejectManagerForm.control}
          error={rejectManagerForm.formState.errors.reason?.message}
          submitting={isRejectingManager}
          onSubmit={rejectManagerForm.handleSubmit(handleRejectManagerSubmit)}
          onClose={() => {
            setShowRejectManagerForm(false)
            rejectManagerForm.reset()
          }}
        />
      </div>
    </div>
  )
}

// Lightweight "how far did it get" strip above the route card — a quick
// visual echo of the full Movement Log below, not a replacement for it.
// Rejected/cancelled transfers skip the trail entirely: forcing a stopped
// request into 4 forward-moving dots would misrepresent what happened, and
// the actual reason is already surfaced as its own red banner + log entry.
/** The three rejections (HQ, source branch, the requester's manager) all
 * ask for the same thing — a required reason — so they share one modal over
 * the drawer. The submit button sits in the modal's footer, outside the
 * <form>, and reaches it through `form={formId}`. */
function RejectReasonModal({
  open,
  title,
  formId,
  control,
  error,
  submitting,
  onSubmit,
  onClose,
}: {
  open: boolean
  title: string
  formId: string
  control: Control<{ reason: string }>
  error?: string
  submitting: boolean
  onSubmit: React.FormEventHandler<HTMLFormElement>
  onClose: () => void
}): React.JSX.Element {
  return (
    <Modal
      open={open}
      title={title}
      description="The requester sees this reason on the transfer."
      onClose={onClose}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Back
          </button>
          <button
            type="submit"
            form={formId}
            disabled={submitting}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Confirm Rejection
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit}>
        <label
          htmlFor={`${formId}-reason`}
          className="mb-1 block text-xs font-medium text-zinc-600"
        >
          Reason <span className="text-red-500">*</span>
        </label>
        <Controller
          name="reason"
          control={control}
          render={({ field }) => (
            <textarea
              {...field}
              id={`${formId}-reason`}
              rows={3}
              autoFocus
              placeholder="Why is this request being rejected?"
              className="w-full resize-none rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
            />
          )}
        />
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </form>
    </Modal>
  )
}

function TransferStageTrail({ transfer, status }: { transfer: TransferSummary; status: string }) {
  if (status === 'rejected' || status === 'cancelled') return null

  const totalQty = (transfer.lines ?? []).reduce((sum, l) => sum + Number(l.quantity), 0)
  const receivedQty = (transfer.lines ?? []).reduce(
    (sum, l) => sum + Number(l.receivedQuantity ?? 0),
    0
  )
  const isReceivedStatus = status === 'received' || status === 'partially_received'
  const doneAccepted = !!transfer.acceptedByName || status === 'in_transit' || isReceivedStatus
  const doneDispatched = status === 'in_transit' || isReceivedStatus
  // A fully-received transfer is finished — the Receive step is DONE, not
  // still the active one. `partially_received` (or a short receipt booked as
  // `received`) genuinely is still in progress, so that one stays active.
  // Units marked not delivered went back to the source — settled, too.
  const returnedQty = (transfer.lines ?? []).reduce(
    (sum, l) => sum + Number(l.returnedQuantity ?? 0),
    0
  )
  const fullyReceived =
    status === 'received' && totalQty > 0 && receivedQty + returnedQty >= totalQty
  const stageOf = fullyReceived
    ? 4
    : isReceivedStatus
      ? 3
      : doneDispatched
        ? 2
        : doneAccepted
          ? 1
          : 0

  // Deliberately verb-form labels ("Request", not "Requested") rather than
  // reusing STATUS_CONFIG's own past-tense labels — those already appear
  // once as the header's status badge, and e2e specs assert on that badge
  // via an unscoped `modal.getByText(status, { exact: true })`, which a
  // second exact-text match here would turn into a Playwright strict-mode
  // violation.
  // Each reached step shows the date it happened, like Request does. A step
  // reached with no date on record falls back to a plain word, not a dash.
  const dateOr = (iso: string | null | undefined, fallback: string): string =>
    iso ? formatDateOnly(iso) : fallback
  const steps: { label: string; meta: string }[] = [
    { label: 'Request', meta: formatDateOnly(transfer.transferDate) },
    {
      label: 'Accept',
      meta: doneAccepted ? dateOr(transfer.acceptedAt, 'Accepted') : 'Awaiting acceptance',
    },
    {
      label: 'Dispatch',
      meta: doneDispatched ? dateOr(transfer.dispatchedAt, 'Dispatched') : 'Not dispatched',
    },
    {
      label: 'Receive',
      meta: receivedQty > 0 ? dateOr(transfer.receivedDate, 'Received') : 'Not received',
    },
  ]

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {steps.map((step, i) => {
        const done = i < stageOf
        const active = i === stageOf
        return (
          <div key={step.label} className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span
                className={`h-[9px] w-[9px] shrink-0 rounded-full ${
                  done
                    ? 'bg-[#0f7b52]'
                    : active
                      ? 'bg-[#5b21b6] shadow-[0_0_0_3px_#f0e9fc]'
                      : 'bg-[#d3d3db]'
                }`}
              />
              <div className="leading-tight">
                <p
                  className={`text-[11.5px] font-semibold ${
                    done ? 'text-[#0b6644]' : active ? 'text-[#3f1490]' : 'text-ink-muted'
                  }`}
                >
                  {step.label}
                </p>
                <p className="text-[10.5px] text-ink-muted">{step.meta}</p>
              </div>
            </div>
            {i < steps.length - 1 && (
              <span className="hidden h-px w-[26px] bg-[#e4e4e9] sm:inline-block" />
            )}
          </div>
        )
      })}
    </div>
  )
}

function LedgerEvent({
  icon,
  label,
  timestamp,
  color,
}: {
  icon: React.ReactNode
  label: string
  timestamp?: string | null
  color: string
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-4 ring-[#f7f7f8] ${color}`}
      >
        {icon}
      </span>
      <div>
        <p className="text-[12.5px] font-medium text-[#17171c]">{label}</p>
        <p className="text-[11px] text-ink-muted">{formatDate(timestamp)}</p>
      </div>
    </li>
  )
}
