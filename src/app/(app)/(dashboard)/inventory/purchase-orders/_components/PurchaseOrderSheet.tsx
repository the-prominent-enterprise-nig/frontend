'use client'

import { discountChainLabel } from '@/src/libs/format/discount-chain'
import { locationLabel } from '@/src/libs/format/locationLabel'
import { formatManilaDate } from '@/src/libs/format/manila-date'

/** Print/document envelope for one purchase order
 * (GET /procurement/purchase-orders/:id/document) — the order plus the
 * letterhead's enterprise block. Same shape buildPurchaseOrderHtml() (the
 * popup print/download builder) consumes, so this on-screen sheet and that
 * printed paper can never quietly disagree. */
export interface PurchaseOrderPrintDocument {
  documentNumber: string
  enterprise?: {
    companyLegalName?: string | null
    address?: string | null
  } | null
  document: {
    code: string
    orderDate: string
    totalAmount: number | string
    deliveryInstructions?: string | null
    shippingAddress?: string | null
    supplier?: { name?: string | null; address?: string | null; taxId?: string | null } | null
    warehouse?: {
      name: string
      address?: string | null
      branchId?: string | null
      branch?: { name?: string | null; addressLine1?: string | null; city?: string | null } | null
    } | null
    branch?: { name?: string | null; addressLine1?: string | null; city?: string | null } | null
    lines?: {
      id: string
      quantity: number | string
      unitPrice: number | string
      lineTotal?: number | string | null
      isFreebie?: boolean | null
      srp?: number | string | null
      discounts?: { name?: string | null; type: string; value: number }[] | null
      discountedCost?: number | string | null
      item?: { name?: string | null } | null
    }[]
  }
}

const TH = 'border border-gray-300 bg-gray-100 px-2.5 py-[7px] text-center font-bold'
const TD = 'border border-gray-300 px-2.5 py-[7px] align-top'

function fmtPeso(n: number): string {
  return n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
}

function docDate(v: string | undefined | null): string {
  return v ? formatManilaDate(v) : '—'
}

function MetaPair({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <p className="font-bold text-prominent-purple-900">{label}</p>
      <p className="mb-3 text-gray-700">{value}</p>
    </>
  )
}

export default function PurchaseOrderSheet({
  doc,
  showPrices = true,
  paperLayout = false,
}: {
  doc: PurchaseOrderPrintDocument
  /** Prices (unit, line and total): roles that may see item cost
   * (see canSeeSupplierPrices) only. Everyone else gets quantities. */
  showPrices?: boolean
  /** Docket #108 — the downloaded PDF. Always the wide layout: the `sm:` / `md:`
   * classes follow the screen, and a phone's stacked header would repeat on
   * every page. */
  paperLayout?: boolean
}) {
  const po = doc.document
  const enterprise = doc.enterprise
  const lines = po.lines ?? []
  const supplier = po.supplier

  // Same branch-over-warehouse preference as buildPurchaseOrderHtml() —
  // Warehouse.address is null for every warehouse in the data, while the
  // branch carries the real street address.
  const branch = po.warehouse?.branch ?? po.branch
  const destinationName = po.warehouse
    ? locationLabel(po.warehouse as Parameters<typeof locationLabel>[0], '')
    : ''
  const destinationAddress =
    po.warehouse?.address ||
    [branch?.addressLine1, branch?.city].filter(Boolean).join(', ') ||
    po.shippingAddress ||
    ''

  const total = Number(po.totalAmount ?? 0)

  return (
    <div
      className={`bg-white text-[13px] text-gray-900 ${paperLayout ? 'px-8 py-8' : 'px-5 py-6 sm:px-8 sm:py-8'}`}
    >
      {/* Docket #108 — the data-doc-* marks tell the page layout (see
          libs/print/paginateDocument) what repeats on every page. */}
      <div data-doc-header>
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-2xl font-bold text-prominent-purple-900">Purchase Order</h1>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/nig-logo.png"
            alt="NIG Marketing"
            className={`w-auto object-contain ${paperLayout ? 'h-20' : 'h-16 sm:h-20'}`}
          />
        </div>

        <div className={`mt-6 grid gap-7 ${paperLayout ? 'grid-cols-3' : 'md:grid-cols-3'}`}>
          <div>
            <p className="font-bold text-prominent-purple-900">{supplier?.name ?? '—'}</p>
            <p className="mt-1 text-gray-700">{supplier?.address || '—'}</p>
          </div>
          {/* Right-aligned so the meta column sits against the divider, same
            as the RR sheet. */}
          <div className="text-right">
            <MetaPair label="Issue date" value={docDate(po.orderDate)} />
            <MetaPair label="Reference" value={po.code} />
            <MetaPair label="Payee's TIN" value={supplier?.taxId || '—'} />
          </div>
          <div
            className={
              paperLayout
                ? 'border-l border-gray-300 pl-7'
                : 'md:border-l md:border-gray-300 md:pl-7'
            }
          >
            <p className="font-bold text-prominent-purple-900">
              {enterprise?.companyLegalName ?? '—'}
            </p>
            <p className="mt-1 whitespace-pre-line text-gray-700">{enterprise?.address || '—'}</p>
          </div>
        </div>
      </div>

      <div data-doc-section>
        {(destinationName || destinationAddress || po.deliveryInstructions) && (
          // Laid out like the supplier block above: the destination in bold
          // (the Location, or the instructions on a drop-ship), details under it.
          <div className="mt-6" data-doc-intro>
            {destinationName && (
              <p className="font-bold text-prominent-purple-900">{destinationName}</p>
            )}
            {destinationAddress && <p className="mt-0.5 text-gray-700">{destinationAddress}</p>}
            {po.deliveryInstructions && (
              <p
                className={
                  destinationName
                    ? 'mt-0.5 text-gray-700'
                    : 'whitespace-pre-line font-bold text-prominent-purple-900'
                }
              >
                {po.deliveryInstructions}
              </p>
            )}
          </div>
        )}

        <div className="mt-7 overflow-x-auto" data-doc-table>
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr>
                <th className={`${TH} w-[32px]`}>#</th>
                <th className={TH}>Item</th>
                <th className={`${TH} w-[8%]`}>Qty</th>
                {showPrices && (
                  <>
                    <th className={`${TH} w-[13%]`}>Unit price</th>
                    <th className={`${TH} w-[14%]`}>Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const qty = Number(l.quantity ?? 0)
                const unitPrice = Number(l.unitPrice ?? 0)
                const lineTotal = Number(l.lineTotal ?? qty * unitPrice)
                const discountNote = discountChainLabel(l, fmtPeso)
                return (
                  <tr key={l.id}>
                    <td className={`${TD} text-center`}>{i + 1}</td>
                    <td className={TD}>
                      {l.item?.name ?? '—'}
                      {l.isFreebie && ' (Freebie)'}
                      {showPrices && discountNote && (
                        <p className="mt-0.5 text-[11px] text-gray-600">{discountNote}</p>
                      )}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{qty}</td>
                    {showPrices && (
                      <>
                        <td className={`${TD} text-right tabular-nums`}>{fmtPeso(unitPrice)}</td>
                        <td className={`${TD} text-right tabular-nums`}>{fmtPeso(lineTotal)}</td>
                      </>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {showPrices && (
          <div className="mt-3 flex justify-end" data-doc-closing>
            <table className="border-collapse text-[12.5px] font-bold">
              <tbody>
                <tr>
                  <td className={`${TD} text-right`}>Total</td>
                  <td className={`${TD} min-w-[120px] text-right tabular-nums`}>
                    {fmtPeso(total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div
        className={`mt-10 grid gap-10 ${paperLayout ? 'grid-cols-2' : 'sm:grid-cols-2'}`}
        data-doc-footer
      >
        <div className="max-w-xs">
          <p className="mb-8 font-bold text-prominent-purple-900">Prepared By:</p>
          <div className="border-b border-gray-700" />
        </div>
        <div className="max-w-xs">
          <p className="mb-8 font-bold text-prominent-purple-900">Approved by:</p>
          <div className="border-b border-gray-700" />
        </div>
      </div>
    </div>
  )
}
