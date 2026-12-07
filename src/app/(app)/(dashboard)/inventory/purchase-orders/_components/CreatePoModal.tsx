'use client'

import { useSeesSupplierPrices } from '@/src/hooks/useSeesSupplierPrices'
import { useEffect, useState } from 'react'
import { Controller, useForm, type Control } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Trash2 } from 'lucide-react'
import {
  AmendPoFormSchema,
  CreatePoFormSchema,
  type CreatePoFormValues,
} from '@/src/schema/inventory/purchase-orders'
import { locationLabel } from '@/src/libs/format/locationLabel'
import type { PurchaseRequestSummary } from '@/src/schema/inventory/purchase-requests'
import type { PurchaseOrderSummary } from '@/src/schema/inventory/purchase-orders'
import { ConfirmActionModal } from '@/src/components/inventory/ConfirmActionModal'
import { PurchaseOrderFormFields } from './PurchaseOrderFormFields'
import { PLEX, MONO } from './procurementTokens'
import { manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'

// The action bar sits outside the <form> (it is sticky, the form scrolls),
// so its buttons reach the form by id rather than by nesting.
const FORM_ID = 'purchase-order-form'

const STATUS_LABELS: Record<PurchaseOrderSummary['status'], string> = {
  draft: 'Draft',
  approved: 'Approved',
  sent: 'Sent',
  partially_received: 'Partial',
  fully_received: 'Received',
  closed: 'Closed',
  cancelled: 'Cancelled',
}

type Props = {
  open: boolean
  onClose: () => void
  // Creating always drafts a Purchase Request (pending approval) — there's
  // no more "skip the draft, create a live PO" path. A PO only comes into
  // being afterward, via approve -> convert. This same modal, unchanged,
  // also handles editing an existing draft PR (pr/onUpdate below).
  onCreate?: (data: CreatePoFormValues) => Promise<void>
  isCreating?: boolean
  pr?: PurchaseRequestSummary | null
  onUpdate?: (id: string, data: CreatePoFormValues) => Promise<void>
  isSaving?: boolean
  // Scenario 29 PO-06/PO-08 — editing an existing PO directly (draft, or
  // approved/sent — the backend reverts those to draft and voids the prior
  // approval). Mutually exclusive with pr/onUpdate above.
  po?: PurchaseOrderSummary | null
  onUpdatePo?: (id: string, data: CreatePoFormValues) => Promise<void>
  isSavingPo?: boolean
  /** With `po`: the Business Owner amends a sent / partially received PO
   * instead of editing it (NIG, 2026-12-02). Supplier and location are kept,
   * lines with stock received keep their item, a reason is required, and the
   * PO's status is not reset. */
  amend?: boolean
  onAmendPo?: (id: string, data: CreatePoFormValues) => Promise<void>
  isAmending?: boolean
  /** Sent as branchId attribution ("requested by this branch") — not a
   * visible form field, forced server-side (user.branchId ?? dto.branchId)
   * for a branch-scoped creator regardless of what's submitted.
   * null/undefined (Head Office / Business Owner) leaves it unattributed. */
  currentUserBranchId?: string | null
  /** Pre-picks the supplier on a brand-new purchase — set when arriving from
   * that supplier's own screen, where the buyer has already chosen who they
   * are buying from. Ignored in edit mode, which takes its supplier off the
   * record being edited. */
  initialSupplier?: { id: string; name: string } | null
}

// Computes the form's default values for create mode (no pr/po), PR-edit
// mode (pr provided), or PO-edit mode (po provided). On create, branchId
// defaults to the actor's own branch (forced server-side regardless). On
// edit, the existing record's branchId/fields are preserved as-is rather
// than silently reattributed.
function getDefaultValues(
  pr: PurchaseRequestSummary | null | undefined,
  po: PurchaseOrderSummary | null | undefined,
  currentUserBranchId: string | null | undefined,
  initialSupplier?: { id: string; name: string } | null
): CreatePoFormValues {
  const source = po ?? pr
  if (source) {
    return {
      supplierId: source.supplierId ?? '',
      branchId: (po ? po.branchId : pr?.branchId) ?? undefined,
      warehouseId: source.warehouseId ?? '',
      // Manila calendar day, not the UTC slice — a PO stamped before 8am in
      // Manila is still "yesterday" in UTC.
      orderDate: source.orderDate ? manilaDateOf(source.orderDate) : undefined,
      expectedDeliveryDate: source.expectedDeliveryDate
        ? source.expectedDeliveryDate.slice(0, 10)
        : undefined,
      deliveryInstructions: source.deliveryInstructions ?? undefined,
      paymentTerms: source.paymentTerms ?? undefined,
      notes: source.notes ?? undefined,
      lines: source.lines.map((line) => ({
        // A PO line's id and received quantity ride along for an amendment
        // (receipts stay attached; a received line keeps its item). The
        // ordinary edit's PATCH ignores both.
        ...(po ? poLineRef(line) : {}),
        itemId: line.itemId,
        quantity: Number(line.quantity),
        unitPrice: line.unitPrice != null ? Number(line.unitPrice) : 0,
        description: line.description ?? undefined,
        notes: line.notes ?? undefined,
        srp: line.srp != null ? Number(line.srp) : undefined,
        discounts: line.discounts ?? [],
        isFreebie: line.isFreebie ?? false,
      })),
      amendReason: '',
    }
  }

  return {
    supplierId: initialSupplier?.id ?? '',
    branchId: currentUserBranchId ?? undefined,
    warehouseId: '',
    // Today in Manila, as YYYY-MM-DD.
    orderDate: manilaToday(),
    expectedDeliveryDate: undefined,
    deliveryInstructions: undefined,
    paymentTerms: undefined,
    notes: undefined,
    // Starts empty: lines are added from the catalog search at the foot of
    // the line-items card, so a blank placeholder row would just have to be
    // filled or removed. Zod still requires at least one before submit.
    lines: [],
  }
}

/** A PO line's id and what was received on it — the amend form's anchor. */
function poLineRef(line: { id?: string; receivedQuantity?: number | null }): {
  id?: string
  receivedQuantity: number
} {
  return { id: line.id, receivedQuantity: Number(line.receivedQuantity ?? 0) }
}

export function CreatePoModal({
  open,
  onClose,
  onCreate,
  isCreating,
  pr,
  onUpdate,
  isSaving,
  po,
  onUpdatePo,
  isSavingPo,
  amend = false,
  onAmendPo,
  isAmending,
  currentUserBranchId,
  initialSupplier,
}: Props) {
  const isPrEditMode = !!pr
  const isPoEditMode = !!po
  const isAmendMode = isPoEditMode && amend
  // Editing a PO without receiving-cost access: the API blanks its prices and
  // the save keeps the order's own, so the price fields are hidden rather
  // than shown empty. A purchase request keeps them — they are the
  // requester's own estimates.
  const seesPrices = useSeesSupplierPrices()
  const showPrices = !isPoEditMode || seesPrices
  const isBusy = isAmendMode
    ? isAmending
    : isPoEditMode
      ? isSavingPo
      : isPrEditMode
        ? isSaving
        : isCreating
  // Nothing to save yet if editing and the loaded record hasn't been touched.
  const isEditMode = isPoEditMode || isPrEditMode

  // Edit mode's line items come in pre-filled with an itemId but no display
  // name — ItemSearchCombobox only knows an id, so without this it renders
  // blank instead of showing what's already selected (SearchCombobox seeds
  // its shown label from initialLabel once, on mount). Same story for the
  // Supplier field.
  // Keyed by itemId, not position: lines can be reordered (a new line is
  // prepended), and a positional list would then hand each line its
  // neighbour's label.
  const initialItemLabels = Object.fromEntries(
    ((po ?? pr)?.lines ?? [])
      .filter((line) => line.itemId && line.item?.name)
      .map((line) => [line.itemId, line.item!.name as string])
  )
  const initialSupplierLabel = (po ?? pr)?.supplier?.name ?? initialSupplier?.name ?? undefined
  // Location too, through the same helper the rest of the app labels a
  // destination with: a branch's location is stored as "{branch} Warehouse"
  // but reads as just the branch everywhere it is shown, while a standalone
  // warehouse keeps its own name. Using the raw name here made an existing
  // PO open on "Bago Warehouse" where the picker itself says "Bago".
  // Only when there IS one: locationLabel falls back to an em dash, and
  // handing that to the combobox as a confirmed label hides its "Search
  // location by branch or code…" placeholder on a brand-new PO.
  const poWarehouse = (po ?? pr)?.warehouse
  const initialWarehouseLabel = poWarehouse ? locationLabel(poWarehouse) : undefined

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty, isSubmitted },
  } = useForm<CreatePoFormValues>({
    resolver: zodResolver(isAmendMode ? AmendPoFormSchema : CreatePoFormSchema),
    defaultValues: getDefaultValues(pr, po, currentUserBranchId, initialSupplier),
  })

  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const initialSupplierId = initialSupplier?.id
  useEffect(() => {
    if (open) {
      reset(getDefaultValues(pr, po, currentUserBranchId, initialSupplier))
    } else {
      reset(getDefaultValues(null, null, currentUserBranchId))
    }
    // initialSupplier is rebuilt on every render by the caller, so the id is
    // what this actually depends on — the object identity would re-reset the
    // form under the buyer mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pr, po, currentUserBranchId, initialSupplierId, reset])

  async function handleFormSubmit(data: CreatePoFormValues) {
    if (po && isAmendMode) {
      await onAmendPo?.(po.id, data)
    } else if (po) {
      await onUpdatePo?.(po.id, data)
    } else if (pr) {
      await onUpdate?.(pr.id, data)
    } else {
      await onCreate?.(data)
    }
    onClose()
  }

  if (!open) return null

  const title = isAmendMode
    ? 'Amend Purchase Order'
    : isPoEditMode
      ? 'Edit Purchase Order'
      : isPrEditMode
        ? 'Edit Purchase Request'
        : 'New Purchase Request'
  const submitLabel = isAmendMode
    ? isBusy
      ? 'Saving…'
      : 'Save Amendment'
    : isPoEditMode
      ? isBusy
        ? 'Saving…'
        : 'Save Changes'
      : isPrEditMode
        ? isBusy
          ? 'Saving…'
          : 'Save Changes'
        : isBusy
          ? 'Creating…'
          : 'Create Purchase Request'

  // The code is assigned server-side on save, so there is nothing real to
  // show on a new record — the chip stands in until then.
  // Only a saved record has a code; a new one shows no chip at all.
  const code = po?.code ?? pr?.code ?? null
  const breadcrumb = isAmendMode
    ? 'Purchase Orders › Amend'
    : isPoEditMode
      ? 'Purchase Orders › Edit'
      : isPrEditMode
        ? 'Purchase Requests › Edit'
        : 'Purchase Orders › New'
  const statusLabel = isPoEditMode ? (STATUS_LABELS[po!.status] ?? 'Draft') : 'Draft'

  return (
    // absolute, not fixed: the working surface fills the content column
    // (the app shell's `main` is the positioning frame) so the nav sidebar
    // and top bar stay visible and usable while a purchase is being drafted.
    // Same shell as PoDetailModal.
    <div className={`${PLEX} absolute inset-0 z-50 flex flex-col bg-[#f2f2f3] text-[#17171c]`}>
      {/* Sticky action bar */}
      <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-5 border-b border-[#e4e4e9] bg-white px-5 py-3">
        <div className="flex min-w-0 flex-col gap-[3px]">
          <div className={`${MONO} text-[10.5px] uppercase tracking-[.08em] text-ink-subtle`}>
            {breadcrumb}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[17px] font-semibold tracking-[-.01em]">{title}</h2>
            {code && (
              <span
                className={`${MONO} rounded-[5px] border border-[#e4e4e9] bg-[#faf9fb] px-1.5 py-0.5 text-[11px] text-[#4b4b5a]`}
              >
                {code}
              </span>
            )}
            <span className="rounded-[5px] bg-[#fdf3e7] px-2 py-0.5 text-[11px] font-medium text-[#8a4b06]">
              {statusLabel}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (isDirty ? setConfirmDiscard(true) : onClose())}
            disabled={isBusy}
            className="rounded-lg px-3 py-2 text-[13px] text-[#4b4b5a] hover:bg-[#f1f1f4] hover:text-[#17171c] disabled:opacity-50"
          >
            Discard
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={isBusy || (isEditMode && !isDirty)}
            className="flex items-center gap-2 rounded-lg bg-[#5b21b6] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#4a189b] disabled:opacity-60"
          >
            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </div>

      {!isAmendMode && isPoEditMode && po?.status === 'approved' && (
        <div className="mx-5 mt-3 rounded-lg border border-[#f7dfc0] bg-[#fdf3e7] px-4 py-2.5 text-[12px] text-[#8a4b06]">
          This PO is already {po?.status}. Saving changes reverts it to Draft and voids the existing
          approval — it will need to be approved again.
        </div>
      )}

      <form
        id={FORM_ID}
        onSubmit={handleSubmit(handleFormSubmit)}
        noValidate
        className="flex flex-1 flex-col overflow-y-auto"
      >
        {isAmendMode && <AmendReasonCard control={control} error={errors.amendReason?.message} />}
        <PurchaseOrderFormFields
          amend={isAmendMode}
          control={control}
          register={register}
          errors={errors}
          setValue={setValue}
          initialItemLabels={initialItemLabels}
          initialSupplierLabel={initialSupplierLabel}
          initialWarehouseLabel={initialWarehouseLabel}
          submitted={isSubmitted}
          // Only when editing an existing record. Creating a new request
          // shows no warning: the destination can be set later, before the
          // PO is sent.
          warnNoDestination={isEditMode}
          showPrices={showPrices}
        />
      </form>

      {/* Discarding throws away everything typed so far — there is no draft
          behind it to fall back on. Only asked when the form is actually
          dirty; an untouched form just closes. */}
      <ConfirmActionModal
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes"
        icon={<Trash2 className="h-5 w-5" />}
        iconColorClass="text-red-600"
        summary={<p className="text-sm font-medium text-zinc-900">{title}</p>}
        message={
          isEditMode
            ? 'Your unsaved edits will be lost. The saved record itself is not changed.'
            : 'Everything entered on this form will be lost. Nothing has been saved yet.'
        }
        confirmLabel="Discard"
        confirmingLabel="Discarding…"
        confirmButtonClass="bg-red-600 hover:bg-red-700"
        onConfirm={async () => {
          setConfirmDiscard(false)
          onClose()
        }}
      />
    </div>
  )
}

/** Amend mode's header: what an amendment does, and the reason it needs. */
function AmendReasonCard({
  control,
  error,
}: {
  control: Control<CreatePoFormValues>
  error?: string
}): React.ReactElement {
  return (
    <div className="mx-auto mt-3 w-full max-w-[1560px] px-3.5 min-[1240px]:px-5">
      <div className="rounded-xl border border-[#f7dfc0] bg-[#fdf3e7] px-4 py-3">
        <p className="text-[12.5px] text-[#8a4b06]">
          This PO is already with the supplier. Change a line to the model that actually arrived, or
          add the freebies that came with the delivery. Supplier and location stay as sent, and a
          line with stock received keeps its item. The PO keeps its status, so receiving can carry
          on.
        </p>
        <label
          htmlFor="po-amend-reason"
          className="mt-3 block text-[12px] font-medium text-[#3d3d4a]"
        >
          Reason for amending <span className="text-[#b42318]">*</span>
        </label>
        <Controller
          name="amendReason"
          control={control}
          render={({ field }) => (
            <textarea
              id="po-amend-reason"
              rows={2}
              maxLength={500}
              value={field.value ?? ''}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="e.g. Delivery came in as SHARP AH-X10 instead of AH-X9; 1 stand fan freebie included"
              className="mt-1 w-full resize-y rounded-lg border border-[#d3d3db] bg-white px-3 py-2 text-[13px] text-[#3d3d4a] outline-none placeholder:text-ink-faint focus:border-[#5b21b6] focus:shadow-[0_0_0_3px_#f0e9fc]"
            />
          )}
        />
        {error && <p className="mt-1 text-[11.5px] text-[#b42318]">{error}</p>}
      </div>
    </div>
  )
}
