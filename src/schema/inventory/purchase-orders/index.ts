import { z } from 'zod'

// ─── Create PO (direct, no PR) ────────────────────────────────────────────────

export const POLineDiscountTypeSchema = z.enum(['percentage', 'amount'])

// Scenario 10 Part 6 (revised) — one step in a line's discount chain,
// applied sequentially off srp: each step's output feeds the next (e.g.
// 30% then 20% off, not 30+20=50% off in one step).
export const LineDiscountSchema = z.object({
  name: z.string().max(100).optional(),
  type: POLineDiscountTypeSchema,
  value: z.number().min(0),
})

export const CreatePoLineSchema = z.object({
  itemId: z.string().min(1, 'Item is required'),
  quantity: z.number().positive('Quantity must be greater than 0'),
  unitPrice: z.number().min(0, 'Unit price must be 0 or greater'),
  description: z.string().max(500).optional(),
  notes: z.string().max(500).optional(),
  // Scenario 10 Part 6 — supplier SRP + an ordered chain of discounts off
  // it. The form normalizes an empty number input to undefined via
  // `setValueAs` before this ever validates (see CreatePoModal.tsx) —
  // react-hook-form's `valueAsNumber` alone would leave an empty field as
  // NaN, which z.number().optional() still rejects.
  srp: z.number().min(0).optional(),
  discounts: z.array(LineDiscountSchema).optional(),
  // Scenario 10 Part 8 — a supplier-given free unit; price is forced to 0.
  isFreebie: z.boolean().optional(),
  // Amend only (a sent PO): the PO line this row updates, so receipts booked
  // against it stay attached, and what was already received on it (form-only
  // — locks its item and sets its quantity floor). A create / edit ignores both.
  id: z.string().optional(),
  receivedQuantity: z.number().optional(),
})

/** Location is optional (drop-ship), but a PO can't be sent to the supplier
 * without a Location or Delivery instructions — the backend's send() refuses
 * it with `po_destination_required`. Drafts may be saved without either. */
export const DESTINATION_REQUIRED_MESSAGE =
  'Edit the purchase order and set a Location or Delivery instructions so the supplier knows where to deliver.'

export const CreatePoFormSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  branchId: z.string().optional(),
  // Optional: a drop-ship PO goes from the supplier straight to the
  // customer, so it has no receiving location of ours.
  warehouseId: z.string().optional(),
  // The PO's own date (printed as "PO Date", and carried onto every RR
  // received against it). Blank → the server stamps today.
  orderDate: z.string().optional(),
  expectedDeliveryDate: z.string().optional(),
  deliveryInstructions: z.string().max(1000).optional(),
  paymentTerms: z.string().max(50).optional(),
  notes: z.string().max(1000).optional(),
  lines: z.array(CreatePoLineSchema).min(1, 'At least one line item is required'),
  // Amend only — why a sent PO is being changed (kept in the audit log).
  amendReason: z.string().max(500).optional(),
})

const CreatePoLineServerSchema = CreatePoLineSchema.extend({
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  unitPrice: z.coerce.number().min(0, 'Unit price must be 0 or greater'),
  srp: z.coerce.number().min(0).optional(),
})

export const CreatePoServerSchema = CreatePoFormSchema.extend({
  lines: z.array(CreatePoLineServerSchema).min(1, 'At least one line item is required'),
})

// ─── Update PO (draft/approved/sent — full replace, same shape as create;
// Scenario 29 PO-16 reverts approved/sent back to draft server-side) ────────

export const UpdatePoFormSchema = CreatePoFormSchema

export const UpdatePoServerSchema = CreatePoServerSchema

// ─── Amend PO (Business Owner — sent / partially received; NIG 2026-12-02) ──
// Lines change in place on the server, so receipts stay attached: a line with
// stock received keeps its item and can't go below what was received.

export const AMENDABLE_PO_STATUSES: readonly string[] = ['sent', 'partially_received']

/** Whether the Business Owner may amend a PO in this status. */
export function isAmendable(status: string): boolean {
  return AMENDABLE_PO_STATUSES.includes(status)
}

export const AmendPoFormSchema = CreatePoFormSchema.extend({
  amendReason: z.string().trim().min(1, 'Say why this purchase order is being amended').max(500),
}).superRefine((data, ctx) => {
  data.lines.forEach((line, i) => {
    const received = line.receivedQuantity ?? 0
    if (received > 0 && line.quantity < received) {
      ctx.addIssue({
        code: 'custom',
        path: ['lines', i, 'quantity'],
        message: `${received} already received — can't go lower`,
      })
    }
  })
})

export const AmendPoServerSchema = CreatePoServerSchema.extend({
  lines: z
    .array(CreatePoLineServerSchema.extend({ id: z.string().optional() }))
    .min(1, 'At least one line item is required'),
  amendReason: z.string().trim().min(1, 'Say why this purchase order is being amended').max(500),
})

// ─── Cancel PO ────────────────────────────────────────────────────────────────

export const CancelPoSchema = z.object({
  reason: z.string().min(1, 'Reason is required').max(500),
})

// ─── Convert PR → PO ─────────────────────────────────────────────────────────

export const ConvertPrToPoLineSchema = z.object({
  prLineId: z.string().min(1, 'PR line is required'),
  quantity: z.number().positive('Quantity must be greater than 0'),
  unitPrice: z.number().min(0, 'Unit price must be 0 or greater'),
  description: z.string().max(500).optional(),
  notes: z.string().max(500).optional(),
  // Scenario 29 PO-14 — carry the discount breakdown into the PO line at
  // conversion time too, not just the already-computed unit price (same
  // fields as CreatePoLineSchema).
  srp: z.number().min(0).optional(),
  discounts: z.array(LineDiscountSchema).optional(),
  isFreebie: z.boolean().optional(),
})

export const ConvertPrToPoFormSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  // Optional: a drop-ship PO goes from the supplier straight to the
  // customer, so it has no receiving location of ours.
  warehouseId: z.string().optional(),
  // The PO's own date (printed as "PO Date", and carried onto every RR
  // received against it). Blank → the server stamps today.
  orderDate: z.string().optional(),
  expectedDeliveryDate: z.string().optional(),
  deliveryInstructions: z.string().max(1000).optional(),
  paymentTerms: z.string().max(50).optional(),
  notes: z.string().max(1000).optional(),
  lines: z.array(ConvertPrToPoLineSchema).min(1, 'At least one line item is required'),
})

const ConvertPrToPoLineServerSchema = ConvertPrToPoLineSchema.extend({
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  unitPrice: z.coerce.number().min(0, 'Unit price must be 0 or greater'),
  srp: z.coerce.number().min(0).optional(),
})

export const ConvertPrToPoServerSchema = ConvertPrToPoFormSchema.extend({
  lines: z.array(ConvertPrToPoLineServerSchema).min(1, 'At least one line item is required'),
})

const PoSupplierSchema = z.object({
  id: z.string(),
  name: z.string(),
  taxId: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  // Tax defaults, so the receiving screen can preview the Input VAT and
  // withholding this receipt will generate — both derived server-side from
  // these, not typed in. Optional so an older cached PO payload still parses.
  defaultInputVat: z.enum(['pct_12', 'none']).optional().nullable(),
  defaultWithholding: z.enum(['pct_1', 'none']).optional().nullable(),
  // Scenario 69 Part D — the EWT code the receipt is withheld at.
  defaultWithholdingTaxCode: z.string().optional().nullable(),
})

const PoWarehouseSchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string().optional().nullable(),
  // Set on a branch's own stock location, null on a standalone warehouse.
  // Only used to decide how to label it — see locationLabel().
  branchId: z.string().optional().nullable(),
})

const PoItemSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  isSerialTracked: z.boolean().optional(),
  // Scenario 46 — how the warehouse actually identifies a unit: brand, group,
  // model. "Group" is the primary category; the schema keeps group/subgroup on
  // that category's own parent/child hierarchy rather than a separate table.
  modelNumber: z.string().optional().nullable(),
  brand: z.object({ id: z.string(), name: z.string() }).optional().nullable(),
  primaryCategory: z
    .object({
      id: z.string(),
      name: z.string(),
      // Group/subgroup is this category's own parent/child hierarchy: a leaf
      // category is the subgroup, its parent is the group.
      parentCategory: z.object({ id: z.string(), name: z.string() }).optional().nullable(),
    })
    .optional()
    .nullable(),
})

const PoLineSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  item: PoItemSchema,
  description: z.string().optional().nullable(),
  quantity: z.coerce.number(),
  unitPrice: z.coerce.number(),
  receivedQuantity: z.coerce.number().optional().nullable(),
  // Prisma Decimal fields serialize as strings over JSON — coerced like its
  // siblings above/below. Plain z.number() here silently rejected every
  // real record (only the un-validated list fetch never noticed): the one
  // path that actually parses a PO — the ?po=<id> deep link's single-record
  // fetch — failed on every order that had ever priced a line.
  lineTotal: z.coerce.number().optional().nullable(),
  notes: z.string().optional().nullable(),
  // Scenario 10 Part 6 — supplier SRP + an ordered chain of discounts off
  // it, and the computed discounted cost / whether unitPrice was manually
  // overridden from it.
  srp: z.coerce.number().optional().nullable(),
  discounts: z.array(LineDiscountSchema).optional().nullable(),
  discountedCost: z.coerce.number().optional().nullable(),
  lastPriceOverridden: z.boolean().optional().nullable(),
  // Scenario 10 Part 8 — a supplier-given free unit.
  isFreebie: z.boolean().optional().nullable(),
})

export const PurchaseOrderSummarySchema = z.object({
  id: z.string(),
  code: z.string(),
  status: z.enum([
    'draft',
    'approved',
    'sent',
    'partially_received',
    'fully_received',
    'closed',
    'cancelled',
  ]),
  supplierId: z.string(),
  supplier: PoSupplierSchema,
  branchId: z.string().optional().nullable(),
  branch: PoWarehouseSchema.optional().nullable(),
  warehouseId: z.string().optional().nullable(),
  warehouse: PoWarehouseSchema.optional().nullable(),
  orderDate: z.string().optional().nullable(),
  expectedDeliveryDate: z.string().optional().nullable(),
  deliveryInstructions: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  shippingAddress: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  subtotalAmount: z.coerce.number().optional().nullable(),
  totalAmount: z.coerce.number(),
  preparedById: z.string().optional().nullable(),
  preparedByName: z.string().optional().nullable(),
  approvedById: z.string().optional().nullable(),
  approvedByName: z.string().optional().nullable(),
  approvedAt: z.string().optional().nullable(),
  sentAt: z.string().optional().nullable(),
  cancellationReason: z.string().optional().nullable(),
  cancelledById: z.string().optional().nullable(),
  fromPr: z
    .object({
      id: z.string(),
      code: z.string(),
    })
    .nullable(),
  lines: z.array(PoLineSchema),
  createdAt: z.string(),
  // Scenario 41 Part 3 — bills matched against this PO, for the "View
  // Invoice" link. billNumber is null on a DRAFT auto-generated off a
  // receipt before anyone's filled in the supplier's real invoice number.
  apBills: z
    .array(
      z.object({
        id: z.string(),
        billNumber: z.string().nullable(),
        status: z.string(),
      })
    )
    .default([]),
})

export const PurchaseOrderListResponseSchema = z.object({
  data: z.array(PurchaseOrderSummarySchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
})

export type CreatePoLineValues = z.infer<typeof CreatePoLineSchema>
export type CreatePoFormValues = z.infer<typeof CreatePoFormSchema>
export type UpdatePoFormValues = z.infer<typeof UpdatePoFormSchema>
export type CancelPoValues = z.infer<typeof CancelPoSchema>
export type ConvertPrToPoLineValues = z.infer<typeof ConvertPrToPoLineSchema>
export type ConvertPrToPoFormValues = z.infer<typeof ConvertPrToPoFormSchema>
export type PurchaseOrderSummary = z.infer<typeof PurchaseOrderSummarySchema>
export type PurchaseOrderListResponse = z.infer<typeof PurchaseOrderListResponseSchema>
