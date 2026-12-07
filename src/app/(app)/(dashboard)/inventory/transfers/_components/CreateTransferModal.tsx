'use client'

import { useEffect, useRef, useState } from 'react'
import {
  useForm,
  useWatch,
  useController,
  Controller,
  useFieldArray,
  type Control,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { X, Loader2, Trash2, ArrowRight, PackageSearch } from 'lucide-react'
import {
  CreateTransferFormSchema,
  CreateTransferFormValues,
  type CreateTransferLineValues,
  type NewCaravanFormValues,
  type TransferSummary,
} from '@/src/schema/inventory/transfers'
import {
  caravanScopeBranchId,
  isCaravanBranch,
  isCaravanEnded,
  warehouseLabel,
  type WarehouseSummary,
} from '@/src/schema/inventory/warehouses'
import type { ApiResponse } from '@/src/libs/api/client'
import { getItem } from '../../items/_actions/get-item'
import { ItemSearchCombobox } from '../../purchase-requests/_components/ItemSearchCombobox'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import {
  NewCaravanFields,
  caravanFormValues,
  type CaravanFieldsForm,
} from './CaravanDestinationFields'
import { DispatchDeliveryFields } from './DispatchDeliveryFields'
import Tooltip from '@/src/components/ui/Tooltip'
import { getSerialNumbers } from '../../serial-numbers/_actions/get-serial-numbers'
import { getCrossBranchStock } from '@/src/app/(app)/(dashboard)/pos/_actions/pos-actions'
import { PLEX, MONO, CONTROL_CHROME } from '../../purchase-orders/_components/procurementTokens'
import { manilaToday } from '@/src/libs/format/manila-date'
import { transferRef } from '@/src/libs/format/transfer-ref'

type Props = {
  isOpen: boolean
  onClose: () => void
  onSubmit: (data: CreateTransferFormValues) => Promise<ApiResponse<unknown>>
  isSubmitting: boolean
  warehouses: WarehouseSummary[]
  // A Branch Manager is always requesting stock be sent TO their own branch
  // — "To Branch" locks to it, "From Branch" stays their free choice of who
  // to ask. A Warehouse Custodian (canPickAnyDestination) instead starts on
  // their own branch but may send to any branch. null/undefined (head office
  // / Business Owner) leaves both fully open, matching this project's
  // role-hierarchy convention.
  currentUserBranchId?: string | null
  /** Set for a warehouse branch's staff: the region of the standalone
   * warehouse (Negros / Panay, branchId null) that is theirs. Null for
   * anyone else. */
  currentUserRegion?: string | null
  /** Warehouse Custodian: supplies the branches, so any branch can be the
   * destination — their own is only the starting value. */
  canPickAnyDestination?: boolean
  // Scenario 50 — gates the direct-transfer checkbox below. The backend
  // enforces this independently (ForbiddenException on
  // inventory:transfers:direct), so hiding the control isn't the real
  // security boundary — it just keeps someone who can't use it from being
  // offered it at all.
  canSkipApproval?: boolean
  // Deep-link from Item 360's Stock tab: seeds the source branch and one
  // line for the item being looked at. Only a count — the exact units are
  // the source's call at dispatch, so a selection made over there can't be
  // carried through as a binding choice.
  initialDraft?: {
    fromWarehouseId?: string
    // A caravan heading's "Transfer in" opens with the caravan as destination.
    toWarehouseId?: string
    itemId?: string
    itemLabel?: string
    quantity?: number
    // Set by General Stockbook's "Stock Transfer": each ticked unit becomes
    // one line pinned to that exact serial (quantity 1).
    pinnedLines?: { itemId: string; itemLabel?: string; serialNumberId: string }[]
    // Set by the UDS list's "Send to Main": the repair unit goes to Main for
    // assessment, so the destination is fixed there whatever the user's own
    // branch lock would be.
    toMain?: boolean
    reason?: string
    // Set by General Stockbook's "Stock Transfer": whoever holds the ticked
    // units sends them now — the form becomes a dispatch (source fixed,
    // destination open, delivery details) instead of a request.
    dispatchNow?: boolean
  } | null
  // Scenario 60 — a caravan can be created inline as the destination. It is
  // created first; its warehouse then becomes the transfer's toWarehouseId.
  onCreateCaravan?: (data: NewCaravanFormValues) => Promise<ApiResponse<{ warehouseId: string }>>
  // Edit Request to a caravan: saves the caravan's own details first.
  onUpdateCaravan?: (id: string, data: NewCaravanFormValues) => Promise<ApiResponse<unknown>>
  isCreatingCaravan?: boolean
  // Gated on inventory:caravan:manage — transfers:create alone doesn't grant it.
  canCreateCaravan?: boolean
  // Set to turn this screen into an edit of an existing, undispatched
  // request instead of a new one. The whole form is reused rather than given
  // a second copy: an edit submits the same complete request shape a create
  // does (the backend replaces the request wholesale and re-routes it), so
  // the two differ only in where the initial values come from and where the
  // submit goes.
  editing?: TransferSummary | null
  /** With `editing`: the source custodian reshaping an incoming request before
   * dispatching it (requested or accepted). Only the lines are editable; the route, dates and reason
   * show read-only, and the request keeps its status and approvals. */
  sourceEdit?: boolean
  // 'page' renders the form inline as a tab's content (Stock Transaction's
  // Stock Request tab) instead of over the list: no close button, Cancel
  // clears the form, and the footer sticks to the viewport bottom.
  variant?: 'overlay' | 'page'
}

/**
 * Undoes what handleFormSubmit's split did on the way out. A serial-tracked
 * line asking for N units is sent as N single-unit lines (the backend allows
 * exactly 1 unit per serial-tracked line so each can take its own serial at
 * dispatch), so a saved request reads back as those N rows. Showing them as N
 * separate rows would misrepresent what the requester typed — and editing one
 * of them would be meaningless — so they fold back into one row of quantity N.
 *
 * Grouped by item rather than by adjacency: the backend preserves no line
 * order the client can rely on, and two rows for the same item in one request
 * are indistinguishable from a split anyway.
 *
 * Lines pinned to a specific serial need no special case here — the backend
 * refuses to edit a transfer that has any (see TransfersService.update), so
 * such a transfer never reaches this form.
 */
function collapseLinesForEdit(
  lines: NonNullable<TransferSummary['lines']>
): CreateTransferLineValues[] {
  const byItem = new Map<string, CreateTransferLineValues>()

  for (const line of lines) {
    const itemId = line.itemId ?? line.item?.id ?? ''
    if (!itemId) continue
    const existing = byItem.get(itemId)
    if (existing) {
      existing.quantity += Number(line.quantity) || 0
      continue
    }
    byItem.set(itemId, {
      itemId,
      quantity: Number(line.quantity) || 0,
      isSerialTracked: line.item?.isSerialTracked ?? false,
      itemLabel: line.item?.name,
      itemSku: line.item?.sku,
    })
  }

  return [...byItem.values()]
}

// Each branch has exactly one warehouse, so this picker is really choosing a
// branch — display the branch's own name rather than the warehouse's
// auto-generated "{branch} Warehouse" name. A caravan names its event and
// host; one whose event is over says so — while it's still open it can be a
// source, for sending its leftover stock back.
function branchLabel(wh: WarehouseSummary): string {
  const label = warehouseLabel(wh)
  if (wh.branch?.closedAt) return `${label} (closed)`
  return isCaravanEnded(wh.branch) ? `${label} (ended)` : label
}

/** A caravan hosted at the user's own branch — stock that branch answers for. */
function isOwnCaravan(
  wh: WarehouseSummary | undefined,
  branchId: string | null | undefined
): boolean {
  return !!branchId && isCaravanBranch(wh?.branch) && wh?.branch?.hostBranch?.id === branchId
}

const EMPTY_NEW_CARAVAN: NewCaravanFormValues = {
  hostBranchId: '',
  eventName: '',
  location: '',
  startDate: '',
  endDate: '',
}

/** An existing caravan's details, loaded into the same fields New uses. */
const inputClass =
  'w-full rounded-lg border border-[#d3d3db] bg-white px-3 py-2 text-[13px] text-[#17171c] outline-none transition-colors focus:border-[#5b21b6] focus:shadow-[0_0_0_3px_#f0e9fc]'

// Stable reference for useWatch's fallback below — `?? []` inline would hand
// back a fresh array every render, so anything depending on it would see a
// change every render regardless of whether the lines actually changed.
const EMPTY_LINES: CreateTransferFormValues['lines'] = []
const labelClass = 'mb-1.5 block text-[12px] font-medium text-[#3d3d4a]'
const EMPTY_DELIVERY: NonNullable<CreateTransferFormValues['delivery']> = {
  driverName: '',
  driverPhone: '',
  vehiclePlate: '',
  carrierName: '',
  notes: '',
}

/** The request's route, dates and reason, read-only for the source's edit. */
function SourceEditRoute({
  transfer,
  from,
  to,
}: {
  transfer: TransferSummary
  from?: WarehouseSummary
  to?: WarehouseSummary
}): React.ReactElement {
  const fields: [string, string][] = [
    ['From', from ? branchLabel(from) : (transfer.fromWarehouse?.name ?? '—')],
    ['To', to ? branchLabel(to) : (transfer.toWarehouse?.name ?? '—')],
    ['Transfer date', (transfer.transferDate ?? '').slice(0, 10) || '—'],
    ['Expected arrival', (transfer.expectedArrival ?? '').slice(0, 10) || '—'],
    ['Reason', transfer.reason || '—'],
  ]
  return (
    <div className="rounded-xl border border-[#e4e4e9] bg-white">
      <div className="border-b border-[#eeeef1] px-[18px] py-[13px]">
        <span className="text-[13.5px] font-semibold text-[#17171c]">Request details</span>
      </div>
      <dl className="grid grid-cols-1 gap-3 px-[18px] py-4 sm:grid-cols-2 lg:grid-cols-5">
        {fields.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className={labelClass}>{label}</dt>
            <dd className="truncate text-[13px] text-[#17171c]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

type LineRowProps = {
  control: Control<CreateTransferFormValues>
  index: number
  canRemove: boolean
  onRemove: () => void
  itemError?: string
  quantityError?: string
  // Only set for a row seeded from Item 360's "Transfer selected" deep link
  // — ItemSearchCombobox only ever learns a label from a search result the
  // user picked, so without this the row would show a bare, unlabeled id
  // until someone happened to re-search the same item.
  initialItemLabel?: string
  /** Scenario 60 — this transfer goes to or from a caravan, which carries
   * serial-tracked units only (the host's POS sells caravan stock by serial). */
  caravanLeg?: boolean
}

function TransferLineRow({
  control,
  index,
  canRemove,
  onRemove,
  itemError,
  quantityError,
  initialItemLabel,
  caravanLeg = false,
}: LineRowProps) {
  const selectedItemId = useWatch({ control, name: `lines.${index}.itemId` })
  const fromWarehouseId = useWatch({ control, name: 'fromWarehouseId' })
  const quantityWatched = useWatch({ control, name: `lines.${index}.quantity` })
  const quantityValue = Number(quantityWatched) || 0

  // ItemSearchCombobox searches the catalog server-side rather than from a
  // fixed pre-fetched list, so the selected item's own isSerialTracked flag
  // is looked up directly by id rather than assumed present in some list.
  const itemDetailQuery = useQuery({
    queryKey: ['inventory-item-detail', selectedItemId],
    queryFn: () => getItem(selectedItemId),
    enabled: !!selectedItemId,
    staleTime: 5 * 60 * 1000,
  })
  const isSerialTracked = itemDetailQuery.data?.data?.isSerialTracked ?? false

  // Prefer what the search result that added this line already told us, so
  // the row reads correctly from the first paint; the detail fetch is only a
  // fallback (e.g. a line seeded from Item 360's deep link, which carries a
  // name but no SKU).
  const storedLabel = useWatch({ control, name: `lines.${index}.itemLabel` })
  const storedSku = useWatch({ control, name: `lines.${index}.itemSku` })
  const itemName = storedLabel || initialItemLabel || itemDetailQuery.data?.data?.name || ''
  const itemSku = storedSku || itemDetailQuery.data?.data?.sku || ''

  // How many units of a serial-tracked item are free at the source — a
  // count only, never the list: the requester doesn't choose which one, so
  // there's nothing to enumerate. limit:1 keeps it to `total` off the
  // envelope rather than dragging hundreds of rows across for a number.
  const serialAvailabilityQuery = useQuery({
    queryKey: ['inventory-serials-available-count', fromWarehouseId, selectedItemId],
    queryFn: () =>
      getSerialNumbers({
        warehouseId: fromWarehouseId,
        itemId: selectedItemId,
        status: 'in_stock',
        freeForTransfer: true,
        limit: 1,
      }),
    enabled: itemDetailQuery.isSuccess && isSerialTracked && !!fromWarehouseId && !!selectedItemId,
    staleTime: 30 * 1000,
  })
  // Availability at the chosen source. A request can't ask for more than
  // this (see the line schema's availableQty); dispatch re-checks, since
  // actual stock can shift between a request and its dispatch.
  const crossBranchStockQuery = useQuery({
    queryKey: ['inventory-cross-branch-stock', selectedItemId],
    queryFn: () => getCrossBranchStock(selectedItemId),
    enabled: itemDetailQuery.isSuccess && !isSerialTracked && !!selectedItemId,
    staleTime: 30 * 1000,
  })
  const available = isSerialTracked
    ? serialAvailabilityQuery.data?.data?.total
    : crossBranchStockQuery.isSuccess
      ? // Decimal columns arrive as strings ("99.0000") — the line schema's
        // availableQty is a number, and a string there silently fails it.
        Number(
          crossBranchStockQuery.data?.data?.find((b) => b.warehouse.id === fromWarehouseId)
            ?.availableQty ?? 0
        )
      : undefined
  // A line pinned to one unit from the stockbook is that unit, not a draw on
  // the shelf — it may be one in repair, which the in-stock count leaves out.
  const pinnedSerialId = useWatch({ control, name: `lines.${index}.serialNumberId` })
  const showAvailability =
    !pinnedSerialId && !!fromWarehouseId && !!selectedItemId && available !== undefined
  const exceedsAvailable = showAvailability && quantityValue > (available ?? 0)

  const quantityController = useController({ control, name: `lines.${index}.quantity` })

  // Form-only field carrying whether this line's item is serial-tracked, so
  // handleFormSubmit knows which lines to split into single-unit lines
  // without re-deriving it.
  const isTrackedController = useController({
    control,
    name: `lines.${index}.isSerialTracked`,
  })
  useEffect(() => {
    isTrackedController.field.onChange(isSerialTracked)
    // Only re-run when the tracked-ness itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSerialTracked])

  // Form-only field the line schema caps the quantity against.
  const availableController = useController({ control, name: `lines.${index}.availableQty` })
  const cap = showAvailability ? available : undefined
  useEffect(() => {
    availableController.field.onChange(cap)
    // Only re-run when the looked-up count itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap])

  return (
    <div
      className={`rounded-[10px] border p-3 ${PLEX} ${itemError ? 'border-[#f3c9c5] bg-[#fffbfb]' : 'border-[#eeeef1] bg-white'}`}
    >
      <div className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-[minmax(0,1fr)_96px_40px]">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-[#17171c]">
            {itemName || 'Unknown item'}
          </p>
          {itemSku && <p className={`${MONO} mt-0.5 text-[11px] text-ink-muted`}>{itemSku}</p>}
          {itemError && <p className="mt-1 text-[11.5px] text-[#b42318]">{itemError}</p>}
        </div>

        <div>
          <input
            {...quantityController.field}
            type="number"
            min="1"
            step="1"
            placeholder="Qty"
            aria-label="Units to send"
            className={`${inputClass} text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
            onChange={(e) =>
              quantityController.field.onChange(e.target.value === '' ? '' : Number(e.target.value))
            }
          />
        </div>

        <div className="flex items-center justify-end">
          <Tooltip label="Remove line">
            <button
              type="button"
              onClick={onRemove}
              disabled={!canRemove}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-subtle hover:bg-[#fdeceb] hover:text-[#b42318] disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Over the source's stock reads from the availability note below —
          the schema's own message would only repeat it. */}
      {quantityError && !exceedsAvailable && (
        <p className="mt-1.5 pl-0.5 text-[11.5px] text-[#b42318]">{quantityError}</p>
      )}

      {showAvailability && (
        <p
          className={`mt-1 pl-0.5 text-[11.5px] ${
            exceedsAvailable ? 'font-medium text-[#b42318]' : 'text-ink-muted'
          }`}
        >
          {exceedsAvailable
            ? `Not enough stock. Available: ${available}`
            : `Available at the source: ${available}`}
        </p>
      )}

      {caravanLeg &&
        !isSerialTracked &&
        selectedItemId &&
        itemDetailQuery.isSuccess &&
        !itemError && (
          <p className="mt-2 pl-0.5 text-[11.5px] font-medium text-[#8a4b06]">
            Only serial-tracked items can be transferred to or from a caravan.
          </p>
        )}
    </div>
  )
}

export default function CreateTransferModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  warehouses,
  currentUserBranchId,
  currentUserRegion,
  canPickAnyDestination = false,
  canSkipApproval = false,
  initialDraft = null,
  onCreateCaravan,
  onUpdateCaravan,
  isCreatingCaravan = false,
  canCreateCaravan = false,
  editing = null,
  sourceEdit = false,
  variant = 'overlay',
}: Props) {
  const today = manilaToday()
  const isEditing = !!editing
  const isSourceEdit = isEditing && sourceEdit
  const isDispatchMode = !isEditing && !!initialDraft?.dispatchNow
  // Units already chosen where they sit (stockbook ticks, a repair ticket):
  // the source is fixed to that location and the destination is open, both
  // when dispatching and when requesting. Locking To to the user's own branch
  // here emptied From whenever the units were at that same branch.
  const sendsChosenUnits = !isEditing && !!initialDraft?.pinnedLines?.length
  const isPage = variant === 'page'
  const editingCaravan = isCaravanBranch(editing?.toWarehouse?.branch)
    ? (editing?.toWarehouse?.branch ?? null)
    : null

  // A warehouse branch has no warehouse row of its own — its staff work the
  // standalone warehouse of their region (branchId null), so without this a
  // Negros/Panay Warehouse user had an empty "To" list.
  const ownBranchWarehouses = currentUserBranchId
    ? warehouses.filter(
        (wh) =>
          wh.branchId === currentUserBranchId ||
          (!!currentUserRegion && wh.branchId === null && wh.region === currentUserRegion)
      )
    : []
  // A field is only ever locked to the user's own warehouse when it resolves
  // to exactly one — if a branch ever has more than one, a Branch Manager
  // still needs to choose among their own rather than have an arbitrary one
  // silently picked.
  const ownWarehouseId = ownBranchWarehouses.length === 1 ? ownBranchWarehouses[0].id : undefined
  // A repair ticket's trip to Main fixes the destination there instead.
  const mainWarehouse =
    !editing && initialDraft?.toMain
      ? warehouses.find((wh) => wh.branch?.isMainBranch && !isCaravanBranch(wh.branch))
      : undefined

  // Remounts the header's "add item" search box after each pick — it never
  // holds a confirmed value itself (each pick adds a new line instead),
  // so its own internal state has to be reset back to blank some other way.
  const [addItemKey, setAddItemKey] = useState(0)

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors, isSubmitted },
  } = useForm<CreateTransferFormValues>({
    resolver: zodResolver(CreateTransferFormSchema),
    defaultValues: {
      fromWarehouseId: '',
      toWarehouseId: '',
      transferDate: today,
      expectedArrival: '',
      reason: '',
      skipDestinationApproval: false,
      destinationType: 'branch',
      lines: [],
    },
  })

  const { fields, prepend, remove } = useFieldArray({ control, name: 'lines' })
  const addItemSearchRef = useRef<HTMLDivElement>(null)
  const fromId = watch('fromWarehouseId')
  const transferDate = watch('transferDate')
  const expectedArrival = watch('expectedArrival')
  const watchedLines = useWatch({ control, name: 'lines' }) ?? EMPTY_LINES

  // "Send directly" turns a request into a send. Ticked, the user's own branch
  // is the SOURCE (locked) and the destination is open; unticked it is a
  // request — their own branch is the DESTINATION (locked) and the source is
  // theirs to choose. A Warehouse Custodian's destination is never locked. A
  // saved request keeps its route, so editing never flips it.
  const sendsDirect = !isEditing && canSkipApproval && !!watch('skipDestinationApproval')
  // A caravan the user's branch hosts is that branch's own stock (the backend
  // scopes it the same way), so sending out of it is a send: the destination
  // is open to every branch, not only back to the host (NIG, 2026-11-18).
  const fromOwnCaravan = isOwnCaravan(
    warehouses.find((wh) => wh.id === fromId),
    currentUserBranchId
  )
  // A repair unit dispatched by whoever holds it starts on Main, but the
  // sender may pick another destination.
  const lockedWarehouse =
    (sendsChosenUnits ? undefined : mainWarehouse) ??
    (!canPickAnyDestination &&
    !sendsDirect &&
    !sendsChosenUnits &&
    !fromOwnCaravan &&
    ownWarehouseId
      ? ownBranchWarehouses[0]
      : undefined)
  const lockedToWarehouseId = lockedWarehouse?.id
  // A stockbook dispatch leaves from where the ticked units sit; a direct
  // send out of the user's own caravan keeps the caravan as its source.
  const lockedFromWarehouseId = sendsChosenUnits
    ? initialDraft?.fromWarehouseId
    : sendsDirect && !fromOwnCaravan
      ? ownWarehouseId
      : undefined
  const lockedFromWarehouse = warehouses.find((wh) => wh.id === lockedFromWarehouseId)

  // Live check (not gated behind a submit attempt) so the error and disabled
  // Save button appear the instant an invalid date is picked, not only after
  // the user tries to submit once.
  const arrivalBeforeTransfer =
    !!expectedArrival && !!transferDate && expectedArrival < transferDate

  useEffect(() => {
    if (isOpen) {
      // Re-applied on every open (not just mount) since `warehouses` loads
      // asynchronously and may not have resolved the lock yet at mount time.
      reset(
        editing
          ? {
              fromWarehouseId: editing.fromWarehouse?.id ?? '',
              // The saved destination wins over lockedToWarehouseId: the
              // lock exists to stop a Branch Manager requesting stock TO
              // somewhere that isn't theirs, and an existing request has
              // already cleared that. Overriding it here would silently
              // redirect the request being edited.
              toWarehouseId: editing.toWarehouse?.id ?? lockedToWarehouseId ?? '',
              // Date inputs need YYYY-MM-DD; the API sends full ISO stamps.
              transferDate: (editing.transferDate ?? '').slice(0, 10) || today,
              expectedArrival: (editing.expectedArrival ?? '').slice(0, 10),
              reason: editing.reason ?? '',
              skipDestinationApproval: false,
              destinationType: editingCaravan ? 'caravan' : 'branch',
              // Its details open editable to anyone who could have created
              // it; everyone else sees it as a fixed destination.
              newCaravan:
                editingCaravan && canCreateCaravan && !sourceEdit
                  ? caravanFormValues(editingCaravan)
                  : undefined,
              lines: collapseLinesForEdit(editing.lines ?? []),
            }
          : {
              fromWarehouseId: initialDraft?.fromWarehouseId ?? '',
              // A caravan heading's "Transfer in" names an existing caravan —
              // it wins over the own-branch lock, as sending to a caravan
              // the user's branch hosts always has.
              toWarehouseId: initialDraft?.toWarehouseId ?? lockedToWarehouseId ?? '',
              transferDate: today,
              expectedArrival: '',
              reason: initialDraft?.reason ?? '',
              destinationType: initialDraft?.toWarehouseId ? 'caravan' : 'branch',
              delivery: initialDraft?.dispatchNow ? EMPTY_DELIVERY : undefined,
              lines: initialDraft?.pinnedLines?.length
                ? initialDraft.pinnedLines.map((pin) => ({
                    itemId: pin.itemId,
                    quantity: 1,
                    itemLabel: pin.itemLabel,
                    serialNumberId: pin.serialNumberId,
                    isSerialTracked: true,
                  }))
                : initialDraft?.itemId
                  ? [
                      {
                        itemId: initialDraft.itemId,
                        quantity: initialDraft.quantity ?? 1,
                        itemLabel: initialDraft.itemLabel,
                      },
                    ]
                  : [],
            }
      )
      setAddItemKey((k) => k + 1)
    } else {
      reset({
        fromWarehouseId: '',
        toWarehouseId: '',
        transferDate: today,
        expectedArrival: '',
        reason: '',
        lines: [],
      })
    }
    // lockedToWarehouseId intentionally omitted — this must only reset on
    // the open/close transition, not on every render while the modal stays
    // open (which would wipe in-progress edits if `warehouses` re-fetches).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, reset, today, initialDraft, editing, sourceEdit])

  // `warehouses` (and therefore lockedToWarehouseId) resolves asynchronously
  // and can still be empty at the moment the effect above runs on open, so
  // the locked value wouldn't otherwise reach the form state until the next
  // open/close cycle. This narrowly re-syncs just that one field — safe to
  // depend on lockedToWarehouseId directly since a locked field is never
  // something the user is actively editing.
  //
  // Skipped while editing (an existing request already has a destination)
  // and for a caravan destination (the caravan is the destination instead).
  const destinationIsCaravan = watch('destinationType') === 'caravan'
  // Dispatching a repair unit: Main is only the starting destination, filled
  // in once the warehouses have loaded and only while To is still empty.
  const suggestedMainId = sendsChosenUnits ? mainWarehouse?.id : undefined
  useEffect(() => {
    if (isOpen && suggestedMainId && !getValues('toWarehouseId')) {
      setValue('toWarehouseId', suggestedMainId, { shouldValidate: true })
    }
  }, [isOpen, suggestedMainId, getValues, setValue])
  useEffect(() => {
    if (isOpen && !isEditing && !destinationIsCaravan && lockedToWarehouseId) {
      setValue('toWarehouseId', lockedToWarehouseId, { shouldValidate: true })
    }
  }, [isOpen, isEditing, destinationIsCaravan, lockedToWarehouseId, setValue])

  // Same re-sync for a direct send's locked source: ticking the box — or the
  // warehouses finishing loading while it is ticked — puts the user's own
  // branch in From.
  useEffect(() => {
    if (isOpen && lockedFromWarehouseId) {
      setValue('fromWarehouseId', lockedFromWarehouseId, { shouldValidate: true })
    }
  }, [isOpen, lockedFromWarehouseId, setValue])

  const totalUnits = watchedLines.reduce((sum, l) => sum + (Number(l?.quantity) || 0), 0)

  // Scenario 60 — "For a caravan": the stock goes to a new caravan (a
  // temporary branch set up at a host branch for an event), created from the
  // details entered here. A caravan that is still running can also be picked
  // straight from the destination list, like any branch.
  const isCaravanDestination = (watch('destinationType') ?? 'branch') === 'caravan'
  const isCreatingNewCaravan = isCaravanDestination && !!watch('newCaravan')
  const toId = watch('toWarehouseId')
  const fromWarehouse = warehouses.find((w) => w.id === fromId)
  const toWarehouse = warehouses.find((w) => w.id === toId)
  const caravanLeg = isCaravanDestination || isCaravanBranch(fromWarehouse?.branch)
  // Editing a request that already goes to a caravan keeps that caravan.
  const editingCaravanDestination = isEditing && isCaravanDestination && !isCreatingNewCaravan

  // A caravan still running is a destination like any branch; an ended one
  // takes no new stock. Whenever the destination is open (sending directly,
  // a Warehouse Custodian, head office) every running caravan is offered,
  // whoever hosts it — just as every branch is. Only a request, whose
  // destination is the user's own side, keeps to the caravans their branch
  // hosts.
  const caravanScope = caravanScopeBranchId(warehouses, currentUserBranchId)
  const destinationOpen = canPickAnyDestination || sendsDirect || sendsChosenUnits || fromOwnCaravan
  const runningCaravans = warehouses.filter(
    (wh) =>
      isCaravanBranch(wh.branch) &&
      !isCaravanEnded(wh.branch) &&
      (!caravanScope || destinationOpen || wh.branch?.hostBranch?.id === caravanScope)
  )
  const branchDestinations = [
    // A Warehouse Custodian, head office and anyone sending directly can send
    // to any branch; anyone else with a branch only requests to their own.
    ...(currentUserBranchId && !destinationOpen ? ownBranchWarehouses : warehouses).filter(
      (wh) => !isCaravanBranch(wh.branch)
    ),
    ...runningCaravans,
  ].filter((wh) => wh.id !== fromId)

  // Picking a caravan applies the caravan rules (serial-tracked items only).
  function pickDestination(id: string): void {
    const picked = warehouses.find((wh) => wh.id === id)
    setValue('destinationType', isCaravanBranch(picked?.branch) ? 'caravan' : 'branch')
  }
  // Host branch for a new caravan: a real branch, never another caravan. A
  // branch-scoped user can only host at their own branch (the backend
  // enforces the same).
  const hostBranchOptions = (caravanScope ? ownBranchWarehouses : warehouses)
    .filter((wh) => !!wh.branchId && !isCaravanBranch(wh.branch))
    .map((wh) => ({ value: wh.branchId as string, label: branchLabel(wh) }))

  // The host is always the user's own pick — the source branch says nothing
  // about where the event is. Only a branch-scoped user, who can host at
  // their own branch alone, gets it filled in.
  const defaultHostBranchId = caravanScope ?? ''

  // Ticking / unticking "Send directly" swaps which end is the user's own
  // branch (see sendsDirect). The lock effects fill the newly locked end; this
  // clears the end that just became open, so one branch is never both From and
  // To.
  function onSendDirectlyChange(checked: boolean): void {
    if (isEditing || !ownWarehouseId) return
    if (checked && toId === ownWarehouseId) setValue('toWarehouseId', '')
    if (!checked && fromId === ownWarehouseId) setValue('fromWarehouseId', '')
  }

  function setForCaravan(on: boolean): void {
    setValue('destinationType', on ? 'caravan' : 'branch')
    setValue(
      'newCaravan',
      on ? { ...EMPTY_NEW_CARAVAN, hostBranchId: defaultHostBranchId, startDate: today } : undefined
    )
    setValue('toWarehouseId', on ? '' : (lockedToWarehouseId ?? ''), {
      shouldValidate: isSubmitted,
    })
  }

  const fromLabel = warehouses.find((w) => w.id === fromId)

  if (!isOpen) return null

  // Scenario 60 — a new caravan is created before the transfer, and the
  // form is switched over to it as an existing caravan straight away: if the
  // transfer then fails, a retry reuses the caravan instead of making another.
  async function resolveDestination(data: CreateTransferFormValues): Promise<string | null> {
    if (!data.newCaravan) return data.toWarehouseId
    // Editing a request to an existing caravan: update it in place, the
    // request still goes to the same caravan warehouse.
    if (editingCaravan) {
      if (!onUpdateCaravan) return null
      const updated = await onUpdateCaravan(editingCaravan.id, data.newCaravan)
      return updated.success ? data.toWarehouseId : null
    }
    if (!onCreateCaravan) return null
    const created = await onCreateCaravan(data.newCaravan)
    if (!created.success || !created.data) return null
    setValue('newCaravan', undefined)
    setValue('toWarehouseId', created.data.warehouseId)
    return created.data.warehouseId
  }

  async function handleFormSubmit(data: CreateTransferFormValues) {
    // Strip every form-only field before this reaches the server action, and
    // split a serial-tracked line asking for N units into N single-unit
    // lines — the backend enforces exactly 1 unit per serial-tracked line
    // (validateSerialLineQuantities) so each can take its own serial at
    // dispatch, but the requester shouldn't have to add the same item N
    // times to satisfy that.
    const lines = data.lines.flatMap((line) => {
      // A pinned line already is one unit of one serial; it is never split.
      if (line.serialNumberId) {
        return [{ itemId: line.itemId, quantity: 1, serialNumberId: line.serialNumberId }]
      }
      const quantity = Number(line.quantity) || 0
      if (line.isSerialTracked && quantity > 1) {
        return Array.from({ length: quantity }, () => ({ itemId: line.itemId, quantity: 1 }))
      }
      return [{ itemId: line.itemId, quantity }]
    })

    const toWarehouseId = await resolveDestination(data)
    if (!toWarehouseId) return

    const result = await onSubmit({
      ...data,
      toWarehouseId,
      newCaravan: undefined,
      lines,
      // Fields are defaulted to '' (not undefined) so their inputs stay
      // controlled from mount — but the backend DTO's @IsOptional() only
      // skips validation for undefined, not '', so an empty expectedArrival
      // would fail @IsDateString(). Normalize back to undefined here.
      expectedArrival: data.expectedArrival || undefined,
      reason: data.reason?.trim() || undefined,
    })
    if (result.success) onClose()
  }

  return (
    <div
      className={`${isPage ? 'flex-1' : 'absolute inset-0 z-50'} flex flex-col bg-[#f2f2f3] ${PLEX}`}
    >
      {/* Header */}
      <div className="shrink-0 border-b border-[#e4e4e9] bg-white px-6 py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className={`${MONO} mb-1 text-[10.5px] uppercase tracking-[0.08em] text-ink-subtle`}>
              Inventory &rsaquo; Stock transfers &rsaquo;{' '}
              {isEditing ? (editing ? transferRef(editing) : 'Edit') : 'New'}
            </p>
            <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[#17171c]">
              {isEditing
                ? editing?.transferNumber
                  ? `Edit Request ${editing.transferNumber}`
                  : `Edit ${editing ? transferRef(editing) : 'Request'}`
                : isDispatchMode
                  ? 'New Stock Dispatch'
                  : 'New Stock Request'}
            </h2>
            <p className="mt-1 text-[13px] text-[#4b4b5a]">
              {isSourceEdit
                ? editing?.status === 'draft'
                  ? 'Change what you will send — quantities, lines and items. The request stays accepted, ready to dispatch, and keeps its approvals.'
                  : editing?.status === 'requested'
                    ? 'Change what you will send — quantities, lines and items. The request stays with you to accept, and keeps its approvals.'
                    : 'Change the lines — quantities and items. The request keeps its status and the approvals it already has.'
                : isEditing
                  ? 'Saving resubmits this request for approval from the start — any sign-off it already has is cleared.'
                  : isDispatchMode
                    ? 'Sent straight away — the units go In Transit as soon as you dispatch. No request or approval.'
                    : 'Submitted as a request — routed to the source branch, or to head office first if approval is required.'}
            </p>
          </div>
          {!isPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-2 text-[#4b4b5a] hover:bg-[#f1f1f4]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit(handleFormSubmit)}
        noValidate
        className={`flex flex-1 flex-col ${isPage ? '' : 'overflow-hidden'}`}
      >
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
            {isSourceEdit && editing && (
              <SourceEditRoute transfer={editing} from={fromWarehouse} to={toWarehouse} />
            )}
            <div className={`grid grid-cols-1 gap-4 ${isSourceEdit ? 'hidden' : ''}`}>
              {/* Request details */}
              <div className="rounded-xl border border-[#e4e4e9] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eeeef1] px-[18px] py-[13px]">
                  <span className="text-[13.5px] font-semibold text-[#17171c]">
                    {isDispatchMode ? 'Transfer details' : 'Request details'}
                  </span>
                  {canCreateCaravan && !isEditing && !mainWarehouse && !isDispatchMode && (
                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#3d3d4a]">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={isCreatingNewCaravan}
                        onChange={(e) => setForCaravan(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="relative h-[18px] w-8 shrink-0 rounded-full bg-[#d3d3db] transition-colors after:absolute after:top-[2px] after:left-[2px] after:h-[14px] after:w-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[#5b21b6] peer-checked:after:translate-x-[14px] peer-focus-visible:ring-2 peer-focus-visible:ring-[#5b21b6]/40"
                      />
                      <span className="font-medium">For a caravan</span>
                      <span className="hidden text-ink-muted sm:inline">
                        — requesting stock for a caravan event hosted at a branch
                      </span>
                    </label>
                  )}
                </div>
                <div className="flex flex-col gap-4 px-[18px] py-4">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`${MONO} text-[10px] font-semibold tracking-[.09em] text-ink-muted uppercase`}
                      >
                        Route
                      </span>
                    </div>

                    <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                      <div>
                        <label className={labelClass}>
                          From <span className="text-[#b42318]">*</span>
                        </label>
                        <Controller
                          name="fromWarehouseId"
                          control={control}
                          render={({ field }) =>
                            lockedFromWarehouseId ? (
                              // A direct send always leaves from the user's
                              // own branch.
                              <SearchableSelect
                                value={field.value ?? ''}
                                onChange={field.onChange}
                                disabled
                                chrome={CONTROL_CHROME}
                                options={
                                  lockedFromWarehouse
                                    ? [
                                        {
                                          value: lockedFromWarehouse.id,
                                          label: branchLabel(lockedFromWarehouse),
                                        },
                                      ]
                                    : []
                                }
                              />
                            ) : (
                              <SearchableSelect
                                value={field.value ?? ''}
                                onChange={field.onChange}
                                placeholder="Search source branch…"
                                chrome={CONTROL_CHROME}
                                // The branch picked as the destination can't
                                // also be the source — except when it is
                                // sending to a caravan it hosts.
                                // A closed caravan never appears: head office
                                // can only close one that's empty with no open
                                // transfer, so it has nothing to send and no
                                // request can still point at it.
                                options={warehouses
                                  .filter((wh) => isCaravanDestination || wh.id !== toId)
                                  .filter((wh) => !wh.branch?.closedAt)
                                  .map((wh) => ({ value: wh.id, label: branchLabel(wh) }))}
                              />
                            )
                          }
                        />
                        <p className="mt-1 text-[11px] text-[#4b4b5a]">
                          {sendsChosenUnits
                            ? 'Where the chosen units are now.'
                            : lockedFromWarehouseId
                              ? 'Direct sends always leave from your own branch.'
                              : isCaravanBranch(fromWarehouse?.branch)
                                ? `Caravan stock, recorded under ${fromWarehouse?.branch?.hostBranch?.name ?? 'its host branch'}.`
                                : 'Stock leaves here.'}
                        </p>
                        {errors.fromWarehouseId && (
                          <p className="mt-1 text-[11.5px] text-[#b42318]">
                            {errors.fromWarehouseId.message}
                          </p>
                        )}
                      </div>

                      {/* Hidden for "For a caravan": the caravan's details
                          below are the destination. */}
                      {!isCreatingNewCaravan && (
                        <>
                          <span
                            aria-hidden="true"
                            className="mt-6.5 hidden h-7 w-7 items-center justify-center rounded-full bg-[#f1ebfb] text-[#5b21b6] sm:flex"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>

                          <div>
                            <label className={labelClass}>
                              To <span className="text-[#b42318]">*</span>
                            </label>
                            {editingCaravanDestination ? (
                              <SearchableSelect
                                value={toId ?? ''}
                                onChange={() => {}}
                                disabled
                                chrome={CONTROL_CHROME}
                                options={
                                  toWarehouse
                                    ? [{ value: toWarehouse.id, label: branchLabel(toWarehouse) }]
                                    : []
                                }
                              />
                            ) : (
                              <Controller
                                name="toWarehouseId"
                                control={control}
                                render={({ field }) =>
                                  lockedWarehouse &&
                                  (mainWarehouse || runningCaravans.length === 0) ? (
                                    <SearchableSelect
                                      value={field.value ?? ''}
                                      onChange={field.onChange}
                                      disabled
                                      chrome={CONTROL_CHROME}
                                      options={[
                                        {
                                          value: lockedWarehouse.id,
                                          label: branchLabel(lockedWarehouse),
                                        },
                                      ]}
                                    />
                                  ) : (
                                    <SearchableSelect
                                      value={field.value ?? ''}
                                      onChange={(v) => {
                                        field.onChange(v)
                                        pickDestination(v)
                                      }}
                                      placeholder="Search destination branch or caravan…"
                                      chrome={CONTROL_CHROME}
                                      options={branchDestinations.map((wh) => ({
                                        value: wh.id,
                                        label: branchLabel(wh),
                                      }))}
                                    />
                                  )
                                }
                              />
                            )}
                            <p className="mt-1 text-[11px] text-[#4b4b5a]">
                              {isCaravanDestination
                                ? ''
                                : mainWarehouse
                                  ? sendsChosenUnits
                                    ? 'Repair units normally go to Main for assessment.'
                                    : 'Repair units go to Main for assessment.'
                                  : lockedToWarehouseId
                                    ? 'Requests are always routed to your own branch.'
                                    : 'Stock arrives here.'}
                            </p>
                            {errors.toWarehouseId && (
                              <p className="mt-1 text-[11.5px] text-[#b42318]">
                                {errors.toWarehouseId.message}
                              </p>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {isCreatingNewCaravan && (
                    <NewCaravanFields
                      control={control as unknown as Control<CaravanFieldsForm>}
                      errors={errors}
                      hostBranchOptions={hostBranchOptions}
                      hostLocked={!!caravanScope}
                    />
                  )}
                  {/* Same column template as the route grid above (with an
                      empty cell where the arrow sits) so Transfer date lines
                      up under the source and Expected arrival under the
                      destination — the dates belong to those two ends. */}
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                    <div>
                      <label className={labelClass}>
                        Transfer date <span className="text-[#b42318]">*</span>
                      </label>
                      <Controller
                        name="transferDate"
                        control={control}
                        render={({ field }) => (
                          <input {...field} type="date" className={inputClass} />
                        )}
                      />
                      {errors.transferDate && (
                        <p className="mt-1 text-[11.5px] text-[#b42318]">
                          {errors.transferDate.message}
                        </p>
                      )}
                    </div>

                    <span aria-hidden="true" className="hidden w-7 sm:block" />

                    <div>
                      <label className={labelClass}>Expected arrival</label>
                      <Controller
                        name="expectedArrival"
                        control={control}
                        render={({ field }) => (
                          <input {...field} type="date" className={inputClass} />
                        )}
                      />
                      {(arrivalBeforeTransfer || errors.expectedArrival) && (
                        <p className="mt-1 text-[11.5px] text-[#b42318]">
                          {errors.expectedArrival?.message ??
                            'Expected arrival cannot be before the transfer date'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Reason</label>
                    <Controller
                      name="reason"
                      control={control}
                      render={({ field }) => (
                        <input
                          {...field}
                          type="text"
                          placeholder="e.g. Rebalancing stock for upcoming campaign"
                          className={inputClass}
                        />
                      )}
                    />
                  </div>

                  {/* Direct transfer — Scenario 50, additive to the existing
                      Stock Request flow. Both paths stay available; this only
                      changes whether the destination branch's manager has to
                      approve first. */}
                  {canSkipApproval && !sendsChosenUnits && (
                    <div className="rounded-lg border border-[#e4e4e9] bg-[#faf9fb] px-3 py-2.5">
                      <label className="flex items-start gap-2 text-[13px] text-[#3d3d4a]">
                        <Controller
                          name="skipDestinationApproval"
                          control={control}
                          render={({ field }) => (
                            <input
                              type="checkbox"
                              checked={field.value ?? false}
                              onChange={(e) => {
                                field.onChange(e.target.checked)
                                onSendDirectlyChange(e.target.checked)
                              }}
                              className="mt-0.5"
                            />
                          )}
                        />
                        <span>
                          <span className="font-medium">
                            Send directly — no destination approval required
                          </span>
                          <span className="block text-[11.5px] text-[#4b4b5a]">
                            Skips the receiving branch manager&apos;s sign-off for this request
                            only. Other stock requests still need it.
                          </span>
                          {/* A transfer doesn't record whether it was raised
                              directly, so an edit can't restore the choice —
                              it starts unticked, which routes through the
                              approval rather than around it. Said plainly
                              here because the safe default is also the
                              surprising one for whoever raised it directly. */}
                          {isEditing && (
                            <span className="mt-1 block text-[11.5px] text-[#8a4b06]">
                              If this request was raised directly, re-tick this — saving otherwise
                              sends it through the destination manager&apos;s approval.
                            </span>
                          )}
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {isDispatchMode && (
              <DispatchDeliveryFields control={control} errors={errors.delivery} />
            )}

            {/* Items */}
            <div className="rounded-xl border border-[#e4e4e9] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eeeef1] px-[18px] py-[13px]">
                <div className="flex items-center gap-2.5">
                  <span className="text-[13.5px] font-semibold text-[#17171c]">
                    {isDispatchMode ? 'Units to dispatch' : 'Items to request'}{' '}
                    <span className="text-[#b42318]">*</span>
                  </span>
                  <span className={`${MONO} text-[11px] text-[#4b4b5a]`}>
                    {fields.length} {fields.length === 1 ? 'line' : 'lines'} · {totalUnits} units
                  </span>
                </div>
                {/* A dispatch carries exactly the units ticked in the
                    stockbook — each line names its serial. */}
                <div
                  className={`flex w-full items-center gap-2 sm:w-[520px] sm:max-w-[55%] sm:flex-1 ${isDispatchMode ? 'hidden' : ''}`}
                >
                  <div ref={addItemSearchRef} className="min-w-0 flex-1">
                    <ItemSearchCombobox
                      key={addItemKey}
                      value=""
                      onChange={() => {}}
                      onSelect={(option) => {
                        // New lines go to the top, right under this search.
                        prepend({
                          itemId: option.id,
                          quantity: 1,
                          itemLabel: option.primary,
                          itemSku: option.secondary,
                        })
                        // The box never holds a confirmed value of its own —
                        // remount it so it drops straight back to a blank
                        // "add another" state instead of showing the last pick.
                        setAddItemKey((k) => k + 1)
                      }}
                      placeholder="Add item — search name or SKU…"
                      stockWarehouseId={fromId || undefined}
                      stockFromOtherBranch
                      // A caravan sends only what it holds — no catalog tail.
                      stockOnly={isCaravanBranch(fromWarehouse?.branch)}
                    />
                  </div>
                  {/* Opens the search beside it, as on the Purchase Order. */}
                  <button
                    type="button"
                    onClick={() => addItemSearchRef.current?.querySelector('button')?.click()}
                    className="shrink-0 rounded-[7px] border border-[#ddd0f7] bg-[#f1ebfb] px-3 py-1.5 text-[12.5px] font-medium text-[#3f1490] hover:bg-[#e8ddfa]"
                  >
                    + Add item
                  </button>
                </div>
              </div>

              {typeof errors.lines?.message === 'string' && (
                <p className="px-[18px] pt-3 text-[11.5px] text-[#b42318]">
                  {errors.lines.message}
                </p>
              )}
              {errors.lines?.root && (
                <p className="px-[18px] pt-3 text-[11.5px] text-[#b42318]">
                  {errors.lines.root.message}
                </p>
              )}

              {/* Column headings — matches each line row's own grid below */}
              {fields.length > 0 && (
                <div
                  className={`${MONO} hidden items-center gap-3 border-b border-[#eeeef1] bg-[#fbfbfc] px-[18px] py-2 text-[10px] font-semibold tracking-[.09em] text-ink-muted uppercase sm:grid sm:grid-cols-[minmax(0,1fr)_96px_40px]`}
                >
                  <span>Item / SKU</span>
                  <span className="text-center">Units</span>
                  <span />
                </div>
              )}

              {fields.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                  <PackageSearch className="h-7 w-7 text-ink-faint" />
                  <p className="text-[13.5px] font-semibold text-[#17171c]">No items yet</p>
                  <p className="max-w-[420px] text-[12px] leading-relaxed text-[#4b4b5a]">
                    Use the search above to add stock held at{' '}
                    {fromLabel ? branchLabel(fromLabel) : 'the source branch'}, then say how many
                    units you need.
                  </p>
                </div>
              )}

              <div className={`flex flex-col gap-2.5 ${fields.length > 0 ? 'p-[18px]' : ''}`}>
                {fields.map((field, index) => (
                  <TransferLineRow
                    key={field.id}
                    control={control}
                    index={index}
                    canRemove
                    onRemove={() => remove(index)}
                    itemError={errors.lines?.[index]?.itemId?.message}
                    quantityError={errors.lines?.[index]?.quantity?.message}
                    caravanLeg={caravanLeg}
                    initialItemLabel={
                      initialDraft && watchedLines[index]?.itemId === initialDraft.itemId
                        ? initialDraft.itemLabel
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <div
          className={`flex shrink-0 items-center justify-between gap-4 border-t border-[#e4e4e9] bg-white px-6 py-3.5 ${isPage ? 'sticky bottom-0' : ''}`}
        >
          <div className="hidden sm:flex flex-col gap-0.5">
            <span className="text-[11px] text-[#4b4b5a]">Units selected</span>
            <span className={`${MONO} text-[16px] font-semibold tracking-[-0.01em] text-[#17171c]`}>
              {totalUnits}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {/* Inline on the Stock Request tab there's nothing to close, and a
                one-click wipe of the whole request did more harm than good. */}
            {!isPage && (
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-lg px-4 py-2 text-[13px] font-medium text-[#4b4b5a] hover:bg-[#f1f1f4] disabled:opacity-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmitting || isCreatingCaravan || arrivalBeforeTransfer}
              className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#4a189b] disabled:opacity-60"
            >
              {(isSubmitting || isCreatingCaravan) && <Loader2 className="h-4 w-4 animate-spin" />}
              {isCreatingCaravan
                ? 'Creating caravan…'
                : isSubmitting
                  ? isEditing
                    ? 'Saving…'
                    : isDispatchMode
                      ? 'Dispatching…'
                      : 'Submitting…'
                  : isSourceEdit
                    ? 'Save Changes'
                    : isEditing
                      ? 'Save & Resubmit'
                      : isDispatchMode
                        ? 'Dispatch'
                        : 'Submit Request'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
