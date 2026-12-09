import { z } from 'zod'

/** One step of a supplier discount chain, applied in order off SRP. Same shape
 * PO lines use, so a receipt taken against a PO carries the terms unchanged. */
const LineDiscountSchema = z.object({
  name: z.string().optional().nullable(),
  type: z.enum(['percentage', 'amount']),
  value: z.number(),
})

const ReceiveStockLineSchema = z
  .object({
    itemId: z.string().optional(),
    // Scenario 55 (Stock-side Manual RR parity) — mirrors
    // ManualReceivingReportLineFormSchema's own itemId/newItemName either-or:
    // a line whose item genuinely has no catalog row yet is named here
    // instead, resolved into a real Item at receiving time server-side.
    newItemName: z.string().max(255).optional(),
    purchaseOrderLineId: z.string().optional(),
    quantityReceived: z.number().positive('Quantity must be greater than 0'),
    unitCost: z.number().min(0).optional(),
    // Scenario 46 — the supplier's pricing as stated: SRP and the ordered
    // discount chain that produced unitCost, plus per-line tax.
    //
    // These were missing here while the Receive modal collected them and the
    // backend persisted them, and zod strips unknown keys — so receive-stock.ts
    // forwards parsed.data with all four silently deleted. Every receipt line
    // ever created landed with srp/discounts NULL, and the RR could never show
    // why a cost was what it was (found 2026-09-07: the PO showed
    // "SRP ₱3,000 · 3% → ₱500 off → ₱2,410", the receipt showed only 2410).
    srp: z.number().min(0).optional(),
    discounts: z.array(LineDiscountSchema).optional(),
    taxCode: z.string().optional(),
    taxAmount: z.number().min(0).optional(),
    // Scenario 55 (Stock-side Manual RR parity) — mirrors
    // ManualReceivingReportLineFormSchema's own withholdingClass: 'goods'
    // withholds 1% of this line's net cost, 'services' 2%. Read server-side
    // only when the receipt carries no header vatTreatment (see
    // receiveStock()'s perLineTax branch).
    withholdingClass: z.string().optional(),
    // Promotional/free item included in the delivery — server forces
    // unitCost to 0 for these regardless of what's submitted (Scenario 05
    // followup, "freebies" gap).
    isFreebie: z.boolean().optional(),
    batchNumber: z.string().optional(),
    qualityHold: z.boolean().optional(),
    serialNumbers: z.array(z.string().min(1)).optional(),
    // Scenario 55 Part 4 — IDs of already-registered, already-sold serials
    // being repossessed on this line, picked from a real sale rather than
    // typed as new. Mutually exclusive with serialNumbers in practice — a
    // repossession picks existing units, never types brand-new ones.
    existingSerialNumberIds: z.array(z.string().min(1)).optional(),
    notes: z.string().optional(),
    // Scenario 55 Part 4 — which InstallmentAccount this unit was
    // repossessed from. Only meaningful when the header's `reason` is
    // `repossession`; the picker only renders for that reason. Auto-filled
    // from the picked serial's sale when it resolves to exactly one account,
    // editable/overridable either way.
    installmentAccountId: z.string().optional(),
    // Repair/return only — the POS sale (cash or financed) the unit was sold
    // on, picked by its Sales Invoice No.; installmentAccountId is the
    // repossession link.
    salesTransactionId: z.string().optional(),
    // Repair only — a unit never sold through this system (an existing
    // customer's): whose it is. Goes with a typed serialNumbers entry.
    customerId: z.string().optional(),
    // With customerId only — the number off the customer's old receipt.
    legacyInvoiceNumber: z.string().max(60).optional(),
    // With customerId, in place of itemId — the brand picked and the model
    // typed off a unit never sold here; the server resolves the item.
    manualBrandId: z.string().optional(),
    manualModel: z.string().max(100).optional(),
    // Form-only: the Returned-units block a hand-entered repair unit belongs
    // to. Never posted.
    manualKey: z.string().optional(),
  })
  .refine(
    (line) =>
      !line.serialNumbers ||
      line.serialNumbers.length === 0 ||
      line.serialNumbers.length === line.quantityReceived,
    {
      message: 'Serial count must match quantity received',
      path: ['serialNumbers'],
    }
  )
  .refine(
    (line) =>
      !line.existingSerialNumberIds ||
      line.existingSerialNumberIds.length === 0 ||
      line.existingSerialNumberIds.length === line.quantityReceived,
    {
      message: 'Serial count must match quantity received',
      path: ['existingSerialNumberIds'],
    }
  )
  .refine((line) => !!line.itemId || !!line.newItemName?.trim() || !!line.manualModel?.trim(), {
    message: 'Pick a catalog item or mark it "Non-catalog items".',
    path: ['itemId'],
  })

export const ReceiveStockFormSchema = z
  .object({
    purchaseOrderNumber: z.string().optional(),
    supplierId: z.string().optional(),
    // Scenario 55 (Stock-side Manual RR parity) — mirrors
    // CreateManualReceivingReportFormSchema's own supplierId/newSourceName
    // either-or: an unregistered source is named here instead of picked.
    newSourceName: z.string().max(255).optional(),
    // Required for every ordinary/PO/reasoned receipt — Location is asked
    // for on the form. Repossession is the one exception: the destination
    // is silently the receiver's own branch warehouse (or, unrestricted, one
    // of the 2 real warehouses) rather than a field, so it can arrive here
    // already set programmatically with no Location control ever rendered
    // (see the refine below, and ReceiveStockModal's own auto-default
    // effect).
    warehouseId: z.string().optional(),
    // Set once the receiver has seen and dismissed the cross-warehouse
    // mismatch warning (New Receipt only) — re-sent on the confirmed retry so
    // the backend posts instead of warning again.
    confirmWarehouseMismatch: z.boolean().optional(),
    // Scenario 55 (Stock-side Manual RR parity, follow-up) — applicationType
    // (new_stock/revert) is gone from the form: 'revert' was never reachable
    // anywhere else in the app (receive-against-PO always hardcodes
    // new_stock too) and existed here only to waive the DR# requirement
    // below, which this screen no longer offers a way to do. The backend
    // DTO still requires the field, so receive-stock.ts sends 'new_stock'
    // directly rather than carrying a fixed value through form state.
    modeOfTransfer: z.string().optional(),
    receivedAt: z.string().optional(),
    notes: z.string().max(1000).optional(),
    // Document chain: PO -> DR from supplier -> Invoice (SI) from supplier
    // -> this Receiving Report. Both are the supplier's own paperwork,
    // typed in by whoever is physically receiving the delivery.
    // Scenario 46 — originally required at receiving, unlike the SI. Scenario
    // 55 (Stock-side Manual RR parity, follow-up) dropped that requirement
    // for this screen specifically, to mirror ManualReceivingReportDto's own
    // deliveryReceiptNumber, which was never required either — a receiver
    // here may not have the DR in hand yet. Still required server-side for
    // every other caller (see receiveStock()'s perLineTax-gated ValidateIf).
    deliveryReceiptNumber: z.string().optional(),
    supplierInvoiceNumber: z.string().optional(),
    // Which tax model the server applies. Create RR sends perLineTax: true
    // (per-line tax code/withholding class); Receive Against PO sends
    // vatTreatment instead and keeps the supplier-driven model. Both used to
    // be stripped here and perLineTax forced on in receive-stock.ts, which
    // zeroed VAT/withholding on every PO receipt.
    perLineTax: z.boolean().optional(),
    vatTreatment: z.enum(['inclusive', 'exclusive', 'exempt']).optional(),
    // Scenario 55 — why this is a no-PO receipt with no registered supplier:
    // getting your own stock back (a repair return, a repossession) rather
    // than a purchase. Mirrors StockReceiptReason server-side. When set,
    // `supplierId` is no longer required (see the refine below) and a
    // branch's own warehouse becomes a valid destination. '' is the
    // picker's "unset" state (SearchableSelect has no undefined value of
    // its own) — accepted here so the resolver doesn't reject an untouched
    // form, normalized to undefined only when building the submit payload.
    // 'customer_return' (ticket #27) is a lookup only — the POS return already
    // received the unit — so it never reaches the submit payload.
    reason: z
      .union([z.enum(['repair_return', 'repossession', 'other', 'customer_return']), z.literal('')])
      .optional(),
    // Repair/Return only — where the unit is serviced. Decides which
    // documents are required (UDS/RFS, see rrAttachments.ts).
    repairType: z.enum(['in_store', 'home_service']).optional(),
    // Scenario 73 — Repair/Return only: where the unit comes back from. A
    // customer (the invoice blocks, Repair Type) or a service center, which
    // replaces Repair Type with the service center the units come back from
    // (the tickets' repair provider, a Supplier).
    origin: z.enum(['customer', 'service_center']).optional(),
    serviceCenterId: z.string().optional(),
    // Scenario 73 — From Service Center: the actual repair cost per unit.
    repairCosts: z
      .array(z.object({ serialNumberId: z.string().min(1), actualCost: z.number().min(0) }))
      .optional(),
    // Already-uploaded UDS/RFS files, attached to the receipt server-side.
    attachments: z
      .array(z.object({ fileId: z.string().min(1), kind: z.enum(['UDS', 'RFS']) }))
      .optional(),
    lines: z.array(ReceiveStockLineSchema).min(1, 'At least one item line is required'),
  })
  .refine(
    (data) =>
      !!data.supplierId ||
      !!data.newSourceName?.trim() ||
      data.lines.some((line) => !!line.purchaseOrderLineId) ||
      !!data.reason,
    {
      message: 'Source is required when this receipt is not linked to a PO',
      path: ['supplierId'],
    }
  )
  .refine(
    (data) =>
      data.reason !== 'repair_return' || data.origin === 'service_center' || !!data.repairType,
    {
      message: 'Pick In-Store or Home Service',
      path: ['repairType'],
    }
  )
  .refine(
    (data) =>
      data.reason !== 'repair_return' || data.origin !== 'service_center' || !!data.serviceCenterId,
    {
      message: 'Pick the service center the units came back from',
      path: ['serviceCenterId'],
    }
  )
  // Scenario 73 Part 5 — Home Service: the service center is known at intake.
  .refine(
    (data) =>
      data.reason !== 'repair_return' ||
      data.origin === 'service_center' ||
      data.repairType !== 'home_service' ||
      !!data.serviceCenterId,
    {
      message: 'Pick the service center handling this Home Service',
      path: ['serviceCenterId'],
    }
  )
  // Every receipt lands somewhere — receiveStock() requires it. A unit return
  // used to be exempt because the form silently filled one in, falling back
  // to the first standalone warehouse (Negros) for a head-office receiver
  // (WH-07); now the receiver's own branch fills it, and anyone without one
  // picks it.
  .refine((data) => !!data.warehouseId, {
    message: 'Pick where the goods are received',
    path: ['warehouseId'],
  })

export type ReceiveStockFormValues = z.infer<typeof ReceiveStockFormSchema>

// ─── Stock Balances ───────────────────────────────────────────────────────────

const StockBalanceItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  sku: z.string(),
  // Scenario 50 — the Stock Balance list reads an item as brand + model
  // ("Sharp SJML70"), and search resolves through these three.
  modelNumber: z.string().nullable().optional(),
  brand: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  primaryCategory: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
})

const StockBalanceWarehouseSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  branch: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
})

export const StockBalanceSchema = z.object({
  id: z.string(),
  itemId: z.string().optional(),
  item: StockBalanceItemSchema.optional().nullable(),
  warehouse: StockBalanceWarehouseSchema.optional().nullable(),
  // A real StockBalance row's Decimal fields arrive as strings over JSON
  // (Prisma Decimal.toJSON()), while the serial-derived and rolled-up rows
  // are plain numbers — coerce so both shapes parse.
  onHandQty: z.coerce.number().default(0),
  availableQty: z.coerce.number().default(0),
  reservedQty: z.coerce.number().default(0),
  // Scenario 50 — all-time sold, scoped to the active filter.
  soldQty: z.coerce.number().default(0),
  // Scenario 50 — units on the road toward this location, summed from open
  // transfer lines. The balance rows don't know about them (dispatch
  // decrements the source); serials do since Scenario 56 (`in_transit`).
  inTransitQty: z.coerce.number().default(0),
  // Only present on a groupBy=item row: how many locations were rolled up.
  locationCount: z.number().optional(),
  reorderPoint: z.number().optional().nullable(),
  unitCost: z.number().optional().nullable(),
  updatedAt: z.string().optional(),
})

// The backend nests pagination under `meta` (`{ data, meta: { total, page,
// limit, lastPage } }`), not at the top level — same shape as
// ItemListResponseSchema/SerialNumberListResponseSchema. Parsing the real
// shape and transforming it back to a flat one keeps every existing
// consumer (useStockBalance's `pagination`) unchanged.
const StockBalanceSummarySchema = z.object({
  totalOnHandQty: z.number(),
  totalAvailableQty: z.number(),
  totalReservedQty: z.number(),
  totalSoldQty: z.number().optional(),
  // Units in transit across the filtered set, summed server-side.
  totalInTransitQty: z.number().optional(),
  // On-hand units per item category — the cost-free health view for roles
  // without valuation (Branch Custodian).
  byCategory: z.array(z.object({ category: z.string(), totalOnHandQty: z.number() })).optional(),
  byWarehouse: z
    .array(z.object({ warehouseName: z.string(), totalOnHandQty: z.number() }))
    .optional(),
})

export const StockBalanceListResponseSchema = z
  .object({
    data: z.array(StockBalanceSchema),
    summary: StockBalanceSummarySchema.optional(),
    meta: z.object({
      total: z.number(),
      page: z.number(),
      limit: z.number(),
    }),
  })
  .transform(({ data, meta, summary }) => ({
    data,
    total: meta.total,
    page: meta.page,
    limit: meta.limit,
    summary,
  }))

export type StockBalance = z.infer<typeof StockBalanceSchema>
export type StockBalanceListResponse = z.infer<typeof StockBalanceListResponseSchema>

// ─── Stock Ledger ─────────────────────────────────────────────────────────────

const BranchSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string().optional().nullable(),
  // Scenario 60 — set on a caravan, so a receipt for stock coming back from
  // one can name where it was set up and the event.
  isTemporary: z.boolean().optional(),
  eventName: z.string().optional().nullable(),
  addressLine1: z.string().optional().nullable(),
})

const LedgerWarehouseSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  branchId: z.string().optional().nullable(),
  branch: BranchSchema.optional().nullable(),
})

export const StockLedgerEntrySchema = z.object({
  id: z.string(),
  transactionType: z.string(),
  /** Absolute size of the movement — no direction. Read `quantityChange`
   *  for that: an `adjustment` goes either way, so transactionType alone
   *  cannot tell an inflow from an outflow. */
  quantity: z.number(),
  /** The signed movement: negative for sales, transfer-outs, write-offs and
   *  supplier returns. Optional so older payloads still parse. */
  quantityChange: z.number().optional().nullable(),
  condition: z.string().optional().nullable(),
  originalSaleId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  item: StockBalanceItemSchema.optional().nullable(),
  warehouse: LedgerWarehouseSchema.optional().nullable(),
  occurredAt: z.string().optional(),
  createdAt: z.string().optional(),
  /** What the movement was worth. Carried by receipts and, since customer
   *  returns started posting to the GL, by returns too. */
  unitCost: z.coerce.number().optional().nullable(),
  serialNumberId: z.string().optional().nullable(),
  serialNumber: z.string().optional().nullable(),
  // Scenario 50 Gap 4 — where the movement came from. Present on every row
  // for a stable shape; null on movements with no receipt behind them.
  goodsReceiptLineId: z.string().optional().nullable(),
  receivingReportId: z.string().optional().nullable(),
  receivingReportCode: z.string().optional().nullable(),
  // Scenario 56 — the linked PO's id, so the ledger's PO link opens it.
  purchaseOrderId: z.string().optional().nullable(),
  purchaseOrderNumber: z.string().optional().nullable(),
  deliveryReceiptNumber: z.string().optional().nullable(),
  supplierInvoiceNumber: z.string().optional().nullable(),
  supplier: z.object({ id: z.string(), name: z.string() }).optional().nullable(),
  customerId: z.string().optional().nullable(),
  customer: z
    .object({
      id: z.string(),
      name: z.string(),
      customerCode: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  journalEntryId: z.string().optional().nullable(),
  creditMemoId: z.string().optional().nullable(),
  creditMemoNumber: z.string().optional().nullable(),
  // Where a transfer_out/transfer_in row leads: the ST number, and the
  // OTHER end of the move (a dispatch row's own `warehouse` is already the
  // source, so this is the destination, and vice versa for a receive row).
  stockTransferNumber: z.string().optional().nullable(),
  transferWarehouse: LedgerWarehouseSchema.optional().nullable(),
  // A supplier_return row traces back to the RR its returned line
  // originally arrived on (via the debit memo line), same as a receipt.
  supplierDebitMemoNumber: z.string().optional().nullable(),
})

export const StockLedgerListResponseSchema = z.object({
  data: z.array(StockLedgerEntrySchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
})

export type StockLedgerEntry = z.infer<typeof StockLedgerEntrySchema>
export type StockLedgerListResponse = z.infer<typeof StockLedgerListResponseSchema>

// ─── Receiving Reports ────────────────────────────────────────────────────────

const DiscrepancySchema = z.object({
  purchaseOrderId: z.string(),
  qtyOrdered: z.number(),
  qtyReceived: z.number(),
  // Across every receipt against the PO line, this one included.
  qtyReceivedToDate: z.number().optional(),
  qtyVariance: z.number(),
  hasQtyDiscrepancy: z.boolean(),
  hasConditionIssue: z.boolean(),
})

const ReceivingReportPoLineSchema = z.object({
  id: z.string(),
  quantity: z.number(),
  purchaseOrderId: z.string(),
  purchaseOrder: z.object({ code: z.string() }).optional().nullable(),
})

const ReceivingReportLineItemSchema = StockBalanceItemSchema.extend({
  // Catalog-level classification, used to fill the printed Receiving
  // Report's Brand / Subgroup / Model columns.
  modelNumber: z.string().optional().nullable(),
  brand: z.object({ name: z.string() }).optional().nullable(),
  type: z.object({ name: z.string() }).optional().nullable(),
  primaryCategory: z.object({ name: z.string() }).optional().nullable(),
})

const ReceivingReportLineSchema = z.object({
  id: z.string(),
  // Optional: a merged-in Manual Receiving Report row (see sourceType below)
  // has no goodsReceiptId/itemId of its own — it's a different Prisma model
  // entirely, normalized just enough to render in this same list/row shape.
  goodsReceiptId: z.string().optional(),
  itemId: z.string().optional(),
  item: ReceivingReportLineItemSchema.optional().nullable(),
  purchaseOrderLineId: z.string().optional().nullable(),
  purchaseOrderLine: ReceivingReportPoLineSchema.optional().nullable(),
  quantityReceived: z.number(),
  batchNumber: z.string().optional().nullable(),
  serialNumbers: z.array(z.string()).optional(),
  unitCost: z.number().optional().nullable(),
  // Scenario 46 — the supplier's pricing as stated, not just the resulting
  // cost, so the DR can show WHY a unit cost is what it is.
  srp: z.number().optional().nullable(),
  discounts: z
    .array(
      z.object({
        name: z.string().optional().nullable(),
        type: z.enum(['percentage', 'amount']),
        value: z.number(),
      })
    )
    .optional()
    .nullable(),
  discountedCost: z.number().optional().nullable(),
  taxCode: z.string().optional().nullable(),
  taxAmount: z.number().optional().nullable(),
  qualityHold: z.boolean().optional(),
  isFreebie: z.boolean().optional(),
  notes: z.string().optional().nullable(),
  // A hand-entered Repair/Repo unit: the old receipt number and (on a
  // Customer unit line) the model, as the custodian typed them.
  legacyInvoiceNumber: z.string().optional().nullable(),
  manualModel: z.string().optional().nullable(),
  discrepancy: DiscrepancySchema.nullable().optional(),
})

const ReceivingReportWarehouseSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  branchId: z.string().optional().nullable(),
  branch: BranchSchema.optional().nullable(),
})

const ReceivingReportSupplierSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
})

export const ReceivingReportSchema = z.object({
  id: z.string(),
  code: z.string(),
  status: z.string(),
  // Present on every row from getReceivingReports() (see stock.service.ts) —
  // optional here only so this schema still fits the single-receipt detail
  // response, which never sets it since a merged list is meaningless there.
  sourceType: z.enum(['goods_receipt', 'manual_rr', 'customer_return']).optional(),
  applicationType: z.string().optional(),
  modeOfTransfer: z.string().optional().nullable(),
  // Why the stock came in. A repair_return / repossession receipt takes units
  // back from a customer, so it has no supplier invoice behind it.
  reason: z.string().optional().nullable(),
  repairType: z.string().optional().nullable(),
  receivedAt: z.string(),
  notes: z.string().optional().nullable(),
  warehouse: ReceivingReportWarehouseSchema.optional().nullable(),
  supplier: ReceivingReportSupplierSchema.optional().nullable(),
  // Single-receipt response only: the customer a return/repossession came from.
  returnedBy: z
    .object({ id: z.string(), name: z.string(), customerCode: z.string().optional() })
    .optional()
    .nullable(),
  returnedInvoices: z
    .array(z.object({ number: z.string(), date: z.string().nullable().optional() }))
    .optional(),
  receivedById: z.string().optional().nullable(),
  receivedByName: z.string().optional().nullable(),
  poDate: z.string().optional().nullable(),
  purchaseOrderNumber: z.string().optional().nullable(),
  driverName: z.string().optional().nullable(),
  helperName: z.string().optional().nullable(),
  // Set only on a receipt that arrived from another branch rather than a
  // supplier. Its number takes the printed report's PO slot — a transfer
  // receipt has no purchase order behind it.
  stockTransfer: z
    .object({
      id: z.string().optional(),
      transferNumber: z.string().optional().nullable(),
      transferDate: z.string().optional().nullable(),
      // Where the goods came FROM. The reports list has no supplier to name
      // on a transfer-sourced row, so it names this branch instead; only the
      // list endpoint selects it, hence optional.
      fromWarehouse: ReceivingReportWarehouseSchema.optional().nullable(),
    })
    .optional()
    .nullable(),
  deliveryReceiptNumber: z.string().optional().nullable(),
  supplierInvoiceNumber: z.string().optional().nullable(),
  journalEntryId: z.string().optional().nullable(),
  withholding: z.enum(['none', 'pct_1']).optional(),
  withheldAmount: z.number().optional().nullable(),
  // Scenario 36 Gap 4 — Input VAT, resolved from each line's item's own
  // tax rate at receiving time.
  vatAmount: z.number().optional().nullable(),
  lines: z.array(ReceivingReportLineSchema),
  hasAnyDiscrepancy: z.boolean(),
  // Scenario 56 — for a PO-linked receipt: does its order still expect more?
  // Null when there's no PO (transfer, standalone). List response only.
  deliveryStatus: z.enum(['partial', 'complete']).nullable().optional(),
  // Scenario 51 — the receipt-sourced invoice behind this receipt, if any.
  // Used to warn before a cost correction pushes an already-settled invoice
  // back to owing money.
  apBill: z
    .object({
      id: z.string(),
      status: z.string(),
      totalAmount: z.number(),
      amountPaid: z.number(),
      // Scenario 56 — the supplier's SI number, shown on the Reports list.
      billNumber: z.string().nullable().optional(),
    })
    .optional()
    .nullable(),
})

export const ReceivingReportListResponseSchema = z.object({
  data: z.array(ReceivingReportSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    lastPage: z.number(),
  }),
})

export type ReceivingReport = z.infer<typeof ReceivingReportSchema>
export type ReceivingReportListResponse = z.infer<typeof ReceivingReportListResponseSchema>

// ─── Withholding Summary ──────────────────────────────────────────────────────

export const WithholdingSummaryRowSchema = z.object({
  id: z.string(),
  code: z.string(),
  receivedAt: z.string(),
  withholding: z.enum(['none', 'pct_1']),
  withheldAmount: z.number().nullable(),
  supplier: ReceivingReportSupplierSchema.optional().nullable(),
})

export const WithholdingSummaryResponseSchema = z.object({
  data: z.array(WithholdingSummaryRowSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    lastPage: z.number(),
    totalWithheld: z.number(),
  }),
})

export type WithholdingSummaryRow = z.infer<typeof WithholdingSummaryRowSchema>
export type WithholdingSummaryResponse = z.infer<typeof WithholdingSummaryResponseSchema>

// Scenario 50 (Closing Gap 3) — the states the Stock Balance filter offers.
// Four mirror the badge the list derives per row (`stockStatusOf` in
// StockBalanceList, and `deriveStockState` server-side, which must stay in
// step with it); `in_transit` is the separate open-transfer axis, counted off
// open transfer lines rather than the balance row's own quantities.
export const StockStateFilterSchema = z.enum([
  'in_stock',
  'in_transit',
  'sold',
  'out',
  'fully_reserved',
  'low',
])
export type StockStateFilter = z.infer<typeof StockStateFilterSchema>
