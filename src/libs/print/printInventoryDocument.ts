import type {
  InstallmentLedger,
  InstallmentLedgerRow,
  CustomerLedger,
  CashSaleCard,
  AgingReportResponse,
} from '@/src/schema/crm/types'
import { locationLabel } from '@/src/libs/format/locationLabel'
import { layoutPages, whenReadyToMeasure } from '@/src/libs/print/paginateDocument'
import { ledgerScheme } from '@/src/libs/format/ledgerScheme'
import { ledgerNoteSuffix } from '@/src/libs/format/ledgerNote'
import { MANILA_TZ, manilaDateOf, manilaMonthOf } from '@/src/libs/format/manila-date'
import {
  receivingReportSourceName,
  receivingReportSourceSubtitle,
  receivingReportBranchLine,
  receivingReportMetaSlots,
  receivingReportGrossUnitCosts,
  receivingReportReceivedOnly,
  receivingReportRows,
} from '@/src/libs/format/receiving-report'
import { receivingReportDriverHelper } from '@/src/libs/format/receiving-driver-helper'
import { transferRef } from '@/src/libs/format/transfer-ref'

export interface PrintDocumentEnvelope {
  documentType: string
  documentNumber: string
  generatedAt: string
  enterprise: {
    companyLegalName: string
    companyTradingName?: string
    registrationNumber?: string
    taxId?: string
    contactPerson?: string
    address?: string
  } | null
  document: Record<string, unknown>
}

/**
 * Shared print shell for inventory documents (goods receipts, transfers, etc).
 * Renders the enterprise header/meta block and hands off the document-type-
 * specific content to `renderBody`.
 */
export function printInventoryDocument(
  data: unknown,
  label: string,
  renderBody: (doc: PrintDocumentEnvelope) => string
): void {
  const doc = data as PrintDocumentEnvelope

  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) return

  win.document.write(`<!DOCTYPE html><html><head><title>${doc.documentNumber}</title><style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #111; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 14px; font-weight: 600; margin: 16px 0 8px; color: #555; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 13px; margin-bottom: 12px; }
    .label { color: #888; font-size: 11px; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; padding: 6px 8px; background: #f5f5f5; font-size: 11px; text-transform: uppercase; }
    td { padding: 6px 8px; border-top: 1px solid #eee; }
    .footer { margin-top: 32px; font-size: 11px; color: #999; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <p class="label">${label}</p>
    <h1>${doc.documentNumber}</h1>
    <p style="font-size:12px;color:#666">Generated: ${new Date(doc.generatedAt).toLocaleString('en-PH', { timeZone: MANILA_TZ })}</p>
    ${
      doc.enterprise
        ? `<h2>Enterprise</h2><div class="meta">
      <div><p class="label">Company</p><p>${doc.enterprise.companyLegalName}</p></div>
      ${doc.enterprise.companyTradingName ? `<div><p class="label">Trading Name</p><p>${doc.enterprise.companyTradingName}</p></div>` : ''}
      ${doc.enterprise.registrationNumber ? `<div><p class="label">Reg. No.</p><p>${doc.enterprise.registrationNumber}</p></div>` : ''}
      ${doc.enterprise.taxId ? `<div><p class="label">Tax ID</p><p>${doc.enterprise.taxId}</p></div>` : ''}
      ${doc.enterprise.contactPerson ? `<div><p class="label">Contact</p><p>${doc.enterprise.contactPerson}</p></div>` : ''}
    </div>`
        : ''
    }
    ${renderBody(doc)}
    <button onclick="window.print()" style="margin:12px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`)
  win.document.close()
}

/**
 * Builds the Receiving Report document as a standalone HTML string — same
 * typographic system as printPurchaseOrderDocument() below (title left /
 * logo right, stacked label-over-value meta columns, light #ccc-bordered
 * table) so the two lettered documents read as one family, rather than the
 * earlier version's pre-printed-pad look (underlined fill-in blanks, heavy
 * ruled borders). Kept separate from printReceivingReportDocument() so a
 * preview (e.g. an iframe) can render the exact same markup without opening
 * a popup window.
 */
export function buildReceivingReportHtml(
  data: unknown,
  opts: { showAmounts?: boolean; showPrices?: boolean } = {}
): string {
  const doc = data as PrintDocumentEnvelope
  // Only what actually arrived — a transfer receipt also carries its 0-received lines.
  const rr = receivingReportReceivedOnly(doc.document as Record<string, unknown>)
  const enterprise = doc.enterprise
  const lines = Array.isArray(rr.lines) ? (rr.lines as Record<string, unknown>[]) : []
  // Costs reach the document only for whoever may see them — the Business
  // Owner on the inventory copy, Accounting on its own — so the amounts
  // print whenever it carries them, quantities only otherwise.
  // `showPrices: false` (anyone but roles that may see item cost
  // (see canSeeSupplierPrices)) prints quantities only: no unit cost, amounts or totals.
  const showAmounts =
    opts.showPrices !== false && (opts.showAmounts ?? lines.some((l) => l.unitCost != null))

  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const fmtMoney = (n: number) =>
    n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  // Reference, then the source document and its date — or, on a customer
  // return, the sales invoice it came back from. The on-screen sheet renders
  // the same slots through this same formatter.
  const metaSlots = receivingReportMetaSlots(rr as Parameters<typeof receivingReportMetaSlots>[0])
  const supplierAddress = (rr.supplier as { address?: string | null } | null | undefined)?.address
  const branch = receivingReportBranchLine(rr as Parameters<typeof receivingReportBranchLine>[0])
  // The supplier on a bought-in delivery, the sending branch on one that came
  // from another branch — a transfer receipt has no supplier to name.
  const sourceName = receivingReportSourceName(
    rr as Parameters<typeof receivingReportSourceName>[0]
  )
  const sourceSubtitle = receivingReportSourceSubtitle(
    rr as Parameters<typeof receivingReportSourceSubtitle>[0]
  )
  // The same formatter the on-screen sheet uses, so the printout and the
  // preview never disagree on how the crew is written.
  const driverHelper = receivingReportDriverHelper(
    rr as Parameters<typeof receivingReportDriverHelper>[0]
  )

  let totalQty = 0
  let totalAmount = 0
  // VAT-inclusive, so the unit cost reads the same as the PO's unit price.
  const grossUnitCosts = receivingReportGrossUnitCosts(
    rr as Parameters<typeof receivingReportGrossUnitCosts>[0]
  )

  // Same Brand / Subgroup / Model (and unit cost) prints as one row — the
  // on-screen sheet groups through this same helper.
  const rows = receivingReportRows(
    lines as Parameters<typeof receivingReportRows>[0],
    grossUnitCosts,
    rr.notes as string | null | undefined
  )
    .map((row) => {
      totalQty += row.quantity
      if (row.unitCost != null) totalAmount += row.quantity * row.unitCost
      return `<tr>
        <td class="mono">${esc(row.serials.join(', '))}${row.remark ? `<div class="remark">${esc(row.remark)}</div>` : ''}</td>
        <td>${esc(row.brand)}</td>
        <td>${esc(row.subgroup)}</td>
        <td>${esc(row.model)}</td>
        <td class="right">${row.quantity}</td>
        ${
          showAmounts
            ? `<td class="right">${row.unitCost != null ? fmtMoney(row.unitCost) : '—'}</td>
        <td class="right">${row.unitCost != null ? fmtMoney(row.quantity * row.unitCost) : '—'}</td>`
            : ''
        }
      </tr>`
    })
    .join('')

  // Input VAT is already inside the (VAT-inclusive) unit costs, so it is
  // shown as part of the total rather than added on top; withholding comes
  // off it. AP's invoice takes both from this receipt.
  const vatAmount = Number(rr.vatAmount ?? 0)
  const withheldAmount = Number(rr.withheldAmount ?? 0)
  const taxRows =
    showAmounts && (vatAmount > 0 || withheldAmount > 0)
      ? `<tr><td class="label">Input VAT (included)</td><td class="value">${fmtMoney(vatAmount)}</td></tr>
        <tr><td class="label">Less: Withholding tax</td><td class="value">${withheldAmount > 0 ? '- ' : ''}${fmtMoney(withheldAmount)}</td></tr>
        <tr><td class="label">Net payable</td><td class="value">${fmtMoney(totalAmount - withheldAmount)}</td></tr>`
      : ''

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 20px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    /* Against the divider, as on the on-screen sheet. */
    .info .meta { text-align: right; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .rr-branch { margin: 0 0 10px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    thead th { background: #f5f5f5; text-align: center; font-weight: 700; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    .remark { font-family: Arial, sans-serif; font-size: 10px; color: #92400e; margin-top: 2px; }
    .total-wrap { display: flex; justify-content: flex-end; margin-top: 12px; }
    .total-wrap table { width: auto; }
    .total-wrap td { font-weight: 700; }
    .total-wrap td.label { text-align: right; }
    .total-wrap td.value { text-align: right; min-width: 120px; }
    .signatures { margin-top: 40px; display: flex; gap: 56px; }
    /* One signature on an RR: a signing line, not a rule across the page. */
    .sig-block { flex: 0 1 320px; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    .sig-name { margin: 4px 0 0; font-size: 12px; color: #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Receiving Report</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(sourceName) || '—'}</p>
        ${sourceSubtitle ? `<p class="party-address">${esc(sourceSubtitle)}</p>` : ''}
        ${supplierAddress ? `<p class="party-address">${esc(supplierAddress)}</p>` : ''}
        ${driverHelper ? `<p class="party-address">Driver/Helper: ${esc(driverHelper)}</p>` : ''}
      </div>
      <div class="meta">
        <p class="meta-label">RR No.</p>
        <p class="meta-value">${esc(doc.documentNumber)}</p>
        <p class="meta-label">RR Date</p>
        <p class="meta-value">${fmtDate(rr.receivedAt)}</p>
        ${metaSlots
          .map(
            (slot) => `<p class="meta-label">${esc(slot.label)}</p>
        <p class="meta-value">${slot.isDate ? fmtDate(slot.value) : esc(slot.value) || '—'}</p>`
          )
          .join('')}
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${
      branch
        ? `<p class="rr-branch"><strong>Branch:</strong> ${esc(branch.name)}${branch.address ? `, ${esc(branch.address)}` : ''}</p>`
        : ''
    }

    <table>
      <thead>
        <tr>
          <th rowspan="2" style="width:14%">Part No. / Serial No.</th>
          <th colspan="3">Description</th>
          <th rowspan="2" style="width:10%">Qty</th>
          ${
            showAmounts
              ? `<th rowspan="2" style="width:12%">Unit Cost</th>
          <th rowspan="2" style="width:14%">Amount</th>`
              : ''
          }
        </tr>
        <tr>
          <th>Brand</th>
          <th>Subgroup</th>
          <th>Model</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="total-wrap">
      <table>
        <tr>
          <td class="label">Total</td>
          <td class="value">${totalQty} unit${totalQty === 1 ? '' : 's'}${showAmounts ? ` — ${fmtMoney(totalAmount)}` : ''}</td>
        </tr>
        ${taxRows}
      </table>
    </div>

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Received by:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printReceivingReportDocument(
  data: unknown,
  opts: { showAmounts?: boolean; showPrices?: boolean } = {}
): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildReceivingReportHtml(data, opts))
  win.document.close()
}

/** One line of a customer return, as the document endpoint emits it. */
type CustomerReturnDocLine = {
  item?: { sku?: string | null; name?: string | null } | null
  quantity?: number | string
  unitPrice?: number | string | null
  disposition?: string | null
  reason?: string | null
  serialNumber?: string | null
  replacementSerialNumber?: string | null
}

/** How each disposition reads on the customer's copy. Spelled out rather than
 *  printed as the stored enum: "quarantine" is a warehouse word, and the
 *  person holding this paper wants to know what happens to their unit. */
const RETURN_OUTCOME_LABEL: Record<string, string> = {
  restock: 'Returned to stock',
  quarantine: 'Held for inspection',
  repair: 'Taken in for repair',
  exchange: 'Exchanged',
  scrap: 'Written off',
}

/**
 * The customer's copy of a return — the paper they walk out holding.
 *
 * Same typographic system as buildReceivingReportHtml() and the stock
 * transfer (title left / logo right, three-column info row, light
 * #ccc-bordered table, signature blocks), because this IS a receiving report:
 * the RRC series it is numbered from is the customer-side counterpart of the
 * supplier-side RR05, and the two are handed across the same counter. It
 * previously printed to a shape of its own and read as though it came from a
 * different company.
 *
 * What differs from the supplier RR is only what the document is about: the
 * party is the customer rather than a supplier, each line carries why it came
 * back and what was decided about it, and the money column states value
 * returned rather than cost received. An exchange line names the unit that
 * went out, since that is the half of the swap the customer cannot see on
 * their own receipt.
 */
export function buildCustomerReturnReceiptHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const ret = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise
  const customer = ret.customer as { name?: string; customerCode?: string } | null | undefined
  // Where the goods came back in — printed above the table as the supplier RR
  // prints it: "Branch: name, address".
  const branch = receivingReportBranchLine(ret as Parameters<typeof receivingReportBranchLine>[0])
  const lines = Array.isArray(ret.lines) ? (ret.lines as CustomerReturnDocLine[]) : []

  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const fmtMoney = (n: number) =>
    n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  let totalQty = 0
  let totalValue = 0

  const rows = lines
    .map((l) => {
      const qty = Number(l.quantity ?? 0)
      const unitPrice = Number(l.unitPrice ?? 0)
      totalQty += qty
      totalValue += qty * unitPrice
      const outcome = l.disposition ? (RETURN_OUTCOME_LABEL[l.disposition] ?? l.disposition) : '—'
      return `<tr>
        <td class="mono">${esc(l.item?.sku) || '—'}${
          l.serialNumber ? `<div class="sub">${esc(l.serialNumber)}</div>` : ''
        }</td>
        <td>${esc(l.item?.name) || '—'}</td>
        <td>${esc(l.reason) || '—'}</td>
        <td>${esc(outcome)}${
          l.replacementSerialNumber
            ? `<div class="sub">Replaced with ${esc(l.replacementSerialNumber)}</div>`
            : ''
        }</td>
        <td class="right">${qty}</td>
        <td class="right">${fmtMoney(qty * unitPrice)}</td>
      </tr>`
    })
    .join('')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 20px; }
    .info > div { flex: 1; }
    .rr-branch { margin: 0 0 10px; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; vertical-align: top; }
    thead th { background: #f5f5f5; text-align: center; font-weight: 700; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    .sub { color: #555; font-size: 11px; margin-top: 3px; }
    .total-wrap { display: flex; justify-content: flex-end; margin-top: 12px; }
    .total-wrap table { width: auto; }
    .total-wrap td { font-weight: 700; }
    .total-wrap td.label { text-align: right; }
    .total-wrap td.value { text-align: right; min-width: 120px; }
    .note { margin-top: 16px; font-size: 12px; color: #333; }
    .note .meta-label { margin-bottom: 4px; }
    .signatures { margin-top: 40px; display: flex; gap: 56px; }
    /* Signing lines, not rules across the page — same as the supplier RR. */
    .sig-block { flex: 0 0 240px; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    .sig-name { margin: 4px 0 0; font-size: 12px; color: #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Receiving Report</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(customer?.name) || 'Walk-in customer'}</p>
        <p class="party-address">${esc(customer?.customerCode) || 'No account'}</p>
        <p class="party-address">Goods received from customer</p>
      </div>
      <div class="meta">
        <p class="meta-label">No.</p>
        <p class="meta-value">${esc(doc.documentNumber)}</p>
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(ret.occurredAt ?? doc.generatedAt)}</p>
        <p class="meta-label">Return No.</p>
        <p class="meta-value">${esc(ret.returnNumber) || '—'}</p>
        <p class="meta-label">Against Invoice</p>
        <p class="meta-value">${esc(ret.salesInvoiceNumber) || '—'}</p>
        <p class="meta-label">Credit Memo</p>
        <p class="meta-value">${esc(ret.creditMemoNumber) || '—'}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName) || '—'}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${
      branch
        ? `<p class="rr-branch"><strong>Branch:</strong> ${esc(branch.name)}${branch.address ? `, ${esc(branch.address)}` : ''}</p>`
        : ''
    }

    <table>
      <thead>
        <tr>
          <th style="width:16%">Part No. / Serial No.</th>
          <th>Description</th>
          <th style="width:18%">Reason</th>
          <th style="width:18%">Outcome</th>
          <th class="right" style="width:8%">Qty</th>
          <th class="right" style="width:14%">Value</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="total-wrap">
      <table>
        <tr>
          <td class="label">Total</td>
          <td class="value">${totalQty} unit${totalQty === 1 ? '' : 's'} — ${fmtMoney(totalValue)}</td>
        </tr>
      </table>
    </div>

    ${
      ret.notes
        ? `<div class="note"><p class="meta-label">Notes</p><p>${esc(ret.notes)}</p></div>`
        : ''
    }

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Received by:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Customer:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

/** A transfer's From/To party. Every branch owns exactly one shadow
 * warehouse, so the party people recognise is the BRANCH — "Mabini Branch",
 * not "Mabini Warehouse (WH-34)". Only the two real standalone warehouses
 * (PANAY/NEGROS) have no branch behind them, and those print under their own
 * warehouse name. */
type TransferParty = {
  name?: string
  code?: string
  address?: string | null
  branch?: { name?: string; addressLine1?: string | null; city?: string | null } | null
}

function partyName(wh: TransferParty | undefined): string {
  if (wh?.branch?.name) {
    // Branch names are stored bare ("Mabini"), so label them explicitly —
    // otherwise the document reads as two loose place names.
    return /branch$/i.test(wh.branch.name) ? wh.branch.name : `${wh.branch.name} Branch`
  }
  return wh?.name ?? '—'
}

function partyAddress(wh: TransferParty | undefined): string {
  // A branch with no street address on file falls back to the warehouse's
  // own address rather than printing blank (Scenario 69 item 25).
  const branchAddress = wh?.branch ? joinAddress(wh.branch.addressLine1, wh.branch.city) : ''
  return branchAddress || wh?.address || ''
}

/** Line 1 often already ends in the city ("…, Pandan, Antique"), so the city is
 * appended only when line 1 doesn't contain it — no "Pandan, Antique, Pandan, Antique". */
function joinAddress(line1?: string | null, city?: string | null): string {
  if (!line1) return city ?? ''
  if (!city || line1.toLowerCase().includes(city.toLowerCase())) return line1
  return `${line1}, ${city}`
}

/** The receipts a transfer arrived on, oldest first. A reopened, partially
 * received transfer issues a separate RR per receive, so there can be more
 * than one — every one is listed (Scenario 69 item 24). */
function transferReceipts(
  transfer: Record<string, unknown>
): { code: string; receivedAt: string }[] {
  const receipts = Array.isArray(transfer.goodsReceipts)
    ? (transfer.goodsReceipts as { code?: string; receivedAt?: string }[])
    : []
  return receipts
    .filter((r): r is { code: string; receivedAt: string } => !!r.code && !!r.receivedAt)
    .sort((a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime())
}

/** The picking sheet lists one row per model: a serial-tracked item requested
 * as several units arrives as several lines (one per unit), so they're folded
 * into a single row with the quantities summed, in first-seen order. */
function groupLinesByItem(lines: Record<string, unknown>[]): Record<string, unknown>[] {
  const groups = new Map<string, Record<string, unknown>>()
  lines.forEach((l, i) => {
    const item = l.item as { id?: string; sku?: string; name?: string } | undefined
    const key = String(l.itemId ?? item?.id ?? item?.sku ?? item?.name ?? `line-${i}`)
    const existing = groups.get(key)
    const qty = Number(l.quantity ?? 0)
    if (existing) existing.quantity = Number(existing.quantity ?? 0) + qty
    else groups.set(key, { ...l, quantity: qty })
  })
  return [...groups.values()]
}

type TransferSheet = { title: string; noun: string; picking: boolean; signatures: string[] }

const STOCK_TRANSFER_SHEET: TransferSheet = {
  title: 'Stock Transfer',
  noun: 'Transfer',
  picking: false,
  signatures: ['Dispatched by:', 'Received by:'],
}

const STOCK_REQUEST_SHEET: TransferSheet = {
  title: 'Stock Request',
  noun: 'Request',
  picking: true,
  signatures: ['Prepared by:', 'Checked by:'],
}

/**
 * Stock Transfer print — same typographic system as buildReceivingReportHtml()
 * and printPurchaseOrderDocument() (title left / logo right, three-column
 * info row, light #ccc-bordered table, signature blocks) so all three
 * lettered documents read as one family.
 */
export function buildStockTransferHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const transfer = doc.document as Record<string, unknown>
  const fromWarehouse = transfer.fromWarehouse as TransferParty | undefined
  const toWarehouse = transfer.toWarehouse as TransferParty | undefined
  const enterprise = doc.enterprise
  const rawLines = Array.isArray(transfer.lines)
    ? (transfer.lines as Record<string, unknown>[])
    : []

  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  // Only a not-yet-dispatched transfer's empty serial is "to come".
  const awaitingDispatch = [
    'pending_manager_approval',
    'requested',
    'pending_hq_approval',
    'draft',
  ].includes(String(transfer.status))
  // Before dispatch the sheet is the warehouse's picking list: titled Stock
  // Request, one row per model with its SKU and a blank Picked box for whoever
  // prepares the stock, no serials (none are assigned yet), and prepare/check
  // signatures instead of dispatch/receive.
  const sheet = awaitingDispatch ? STOCK_REQUEST_SHEET : STOCK_TRANSFER_SHEET
  // The ST number is drawn at dispatch; a request prints its short ref.
  const docNo = doc.documentNumber ?? transferRef({ id: String(transfer.id ?? '') })
  const lines = sheet.picking ? groupLinesByItem(rawLines) : rawLines
  // The transfer sheet shows the serial column for any serial-tracked line
  // (Scenario 71 item 19), not only once a serial is assigned.
  const hasSerialLine =
    !sheet.picking &&
    lines.some(
      (l) =>
        (l.serialNumber as Record<string, unknown> | null)?.serialNumber ||
        (l.item as { isSerialTracked?: boolean } | undefined)?.isSerialTracked
    )
  // Blank (—) until the transfer is received.
  const receipts = transferReceipts(transfer)

  // The sheet prints the transfer as it was created: every line with the
  // serial that was dispatched. A receipt-time Wrong serial / Wrong unit is
  // recorded on the receiving report, not here — a swap repointed the line at
  // the unit that arrived, so the dispatched serial is read back from
  // receiptCorrectedFromSerialNumber.
  const serialCell = (l: Record<string, unknown>, serial?: string): string => {
    const dispatched = (l.receiptCorrectedFromSerialNumber as string | null | undefined) || serial
    return esc(dispatched) || '—'
  }

  // Once anything has been received, a line still short gets a note under
  // its item, worded like the drawer's Received column — so a partial
  // receipt's sheet can't read as if every unit arrived. Received lines stay
  // plain.
  const showStatus = ['received', 'partially_received'].includes(String(transfer.status))
  const shortfallNote = (l: Record<string, unknown>): string => {
    if (!showStatus) return ''
    const received = Number(l.receivedQuantity ?? 0)
    const qty = Number(l.quantity ?? 0)
    // A serial line not received yet prints plain — the sheet shows the
    // transfer as created, and the receipts say what arrived.
    const text = received >= qty || l.serialNumberId ? '' : `${received} of ${qty} received`
    return text ? `<div class="line-status">${text}</div>` : ''
  }

  let totalQty = 0
  const rows = lines
    .map((l, i) => {
      const item = l.item as { name?: string; sku?: string; isSerialTracked?: boolean } | undefined
      const serial = (l.serialNumber as Record<string, unknown> | null)?.serialNumber as
        | string
        | undefined
      const qty = Number(l.quantity ?? 0)
      totalQty += qty
      return `<tr>
        <td class="num">${i + 1}</td>
        <td>${esc(item?.name) || '—'}${shortfallNote(l)}</td>
        ${sheet.picking ? `<td class="mono">${esc(item?.sku) || '—'}</td>` : ''}
        ${hasSerialLine ? `<td class="mono">${serialCell(l, serial)}</td>` : ''}
        <td class="right">${qty}</td>
        ${sheet.picking ? '<td class="pick"><span class="pick-box"></span></td>' : ''}
      </tr>`
    })
    .join('')

  const logisticsFields = [
    { label: 'Driver', value: transfer.driverName },
    { label: 'Phone', value: transfer.driverPhone },
    { label: 'License', value: transfer.driverLicense },
    { label: 'Plate', value: transfer.vehiclePlate },
    { label: 'Carrier', value: transfer.carrierName },
  ].filter((f) => f.value)

  return `<!DOCTYPE html><html><head><title>${esc(docNo)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .head-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr) minmax(0, 1fr); column-gap: 28px; }
    .info, .logistics { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; margin-bottom: 20px; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .party-dir { font-weight: 700; }
    .party .party-to { margin-top: 12px; }
    .meta-value { margin: 0 0 12px; overflow-wrap: anywhere; }
    .logistics > div:nth-child(odd) { grid-column: 1; }
    .logistics > div:nth-child(even) { grid-column: 2 / span 2; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.num, th.num { text-align: center; width: 32px; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    .line-status { font-size: 10px; color: #555; margin-top: 2px; }
    .total-wrap { display: flex; justify-content: flex-end; margin-top: 12px; }
    .total-wrap table { width: auto; }
    .total-wrap td { font-weight: 700; }
    .total-wrap td.label { text-align: right; }
    .total-wrap td.value { text-align: right; min-width: 120px; }
    .signatures { margin-top: 40px; display: flex; gap: 56px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    td.pick, th.pick { text-align: center; width: 56px; }
    .pick-box { display: inline-block; width: 14px; height: 14px; border: 1px solid #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>${sheet.title}</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="head-grid">
    <div class="info">
      <div class="party">
        <p class="party-name"><span class="party-dir">From</span> ${esc(partyName(fromWarehouse))}</p>
        <p class="party-address">${esc(partyAddress(fromWarehouse)) || '—'}</p>
        <p class="party-name party-to"><span class="party-dir">To</span> ${esc(partyName(toWarehouse))}</p>
        <p class="party-address">${esc(partyAddress(toWarehouse)) || '—'}</p>
      </div>
      <div class="meta">
        <p class="meta-label">${sheet.noun} No.</p>
        <p class="meta-value">${esc(docNo)}</p>
        <p class="meta-label">${sheet.noun} Date</p>
        <p class="meta-value">${fmtDate(transfer.transferDate)}</p>
        ${
          sheet.picking
            ? ''
            : `<p class="meta-label">RR No.</p>
        <p class="meta-value">${receipts.map((r) => esc(r.code)).join(', ') || '—'}</p>
        <p class="meta-label">RR Date</p>
        <p class="meta-value">${receipts.map((r) => fmtDate(r.receivedAt)).join(', ') || '—'}</p>`
        }
        ${transfer.reason ? `<p class="meta-label">Reason</p><p class="meta-value">${esc(transfer.reason)}</p>` : ''}
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${
      logisticsFields.length > 0
        ? `<div class="logistics">${logisticsFields
            .map(
              (f) =>
                `<div><p class="meta-label">${f.label}</p><p class="meta-value">${esc(f.value)}</p></div>`
            )
            .join('')}</div>`
        : ''
    }
    </div>

    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Item</th>
          ${sheet.picking ? '<th>SKU</th>' : ''}
          ${hasSerialLine ? '<th>Serial No.</th>' : ''}
          <th class="right">Qty</th>
          ${sheet.picking ? '<th class="pick">Picked</th>' : ''}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="total-wrap">
      <table>
        <tr><td class="label">Total</td><td class="value">${totalQty} unit${totalQty === 1 ? '' : 's'}</td></tr>
      </table>
    </div>

    <div class="signatures">
      ${sheet.signatures
        .map(
          (label) =>
            `<div class="sig-block"><p class="sig-label">${label}</p><div class="sig-line"></div></div>`
        )
        .join('')}
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printStockTransferDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildStockTransferHtml(data))
  win.document.close()
}

/**
 * Purpose-built letterhead layout for the Purchase Order print/download —
 * doesn't reuse printInventoryDocument()'s generic "Enterprise" meta-grid
 * shell, since a PO needs its own two-party (supplier + enterprise) header,
 * a delivery note, and signature blocks that don't fit that shared shape.
 *
 * Split out into its own function purely so printPurchaseOrderDocument()
 * doesn't have to inline this much markup — it's the only caller.
 */
function buildPurchaseOrderHtml(
  data: unknown,
  // Purchase order lines don't carry their received serial numbers
  // themselves (those live on the goods receipt) — pass in a
  // purchaseOrderLineId -> serials map (see get-purchase-order-receipts.ts)
  // once the PO is closed, so a fully-received PO's printout can show them.
  serialsByLineId?: Record<string, string[]>,
  // Prices (unit price, line totals, PO total): roles that may see item cost
  // (see canSeeSupplierPrices) only. Everyone else gets quantities.
  showPrices = true
): string {
  const doc = data as PrintDocumentEnvelope
  const po = doc.document as Record<string, unknown>
  const supplier = po.supplier as { name?: string; address?: string; taxId?: string } | undefined
  const lines = Array.isArray(po.lines) ? (po.lines as Record<string, unknown>[]) : []
  const enterprise = doc.enterprise

  // Where the goods actually go, laid out like the supplier block: the
  // location in bold (or, on a drop-ship, the instructions), the street
  // address beneath it.
  //
  // This used to print only the free-text `deliveryInstructions` note, so a
  // PO with nothing typed there told the supplier nothing about the
  // destination at all.
  //
  // The address deliberately prefers the BRANCH over the warehouse:
  // Warehouse.address is null for every warehouse in the data (which is
  // also why the server's `shippingAddress`, resolved from it at create
  // time, is empty too), while the branch carries the real street address.
  type PrintBranch = { name?: string; addressLine1?: string | null; city?: string | null }
  const warehouse = po.warehouse as
    | {
        name: string
        address?: string | null
        branchId?: string | null
        branch?: PrintBranch | null
      }
    | undefined
  const branch = (warehouse?.branch ?? po.branch) as PrintBranch | undefined

  // The location as staff name it — the branch for a branch-owned
  // warehouse, its own name for the two standalone ones.
  const destinationName = warehouse
    ? locationLabel(warehouse as Parameters<typeof locationLabel>[0], '')
    : ''
  const destinationAddress = (warehouse?.address ||
    [branch?.addressLine1, branch?.city].filter(Boolean).join(', ') ||
    po.shippingAddress ||
    '') as string

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const rows = lines
    .map((l, i) => {
      const item = l.item as { name?: string } | undefined
      const qty = Number(l.quantity ?? 0)
      const unitPrice = Number(l.unitPrice ?? 0)
      const lineTotal = Number(l.lineTotal ?? qty * unitPrice)
      const name = l.isFreebie ? `${item?.name ?? '—'} (Freebie)` : (item?.name ?? '—')
      const srp = l.srp != null ? Number(l.srp) : null
      const discounts = Array.isArray(l.discounts)
        ? (l.discounts as { name?: string; type: string; value: number }[])
        : []
      const discountNote =
        showPrices && srp != null && discounts.length > 0
          ? `<div class="discount-note">SRP ${fmt(srp)} · ${discounts
              .map((d) => {
                const amount = d.type === 'percentage' ? `${d.value}%` : fmt(d.value)
                return esc(d.name ? `${d.name} (${amount})` : amount)
              })
              .join(
                ' → '
              )} off → ${fmt(l.discountedCost != null ? Number(l.discountedCost) : unitPrice)}</div>`
          : ''
      return `<tr>
        <td class="num">${i + 1}</td>
        <td>${esc(name)}${discountNote}</td>
        <td class="right">${qty}</td>
        ${showPrices ? `<td class="right">${fmt(unitPrice)}</td><td class="right">${fmt(lineTotal)}</td>` : ''}
      </tr>`
    })
    .join('')

  // Page 2 — a per-unit list a receiver can check against the physical
  // delivery. One header row per item (numbered, bold), then one
  // unnumbered row per serial underneath it — not a flat list repeating
  // the item name on every row.
  const serialRows = lines
    .map((l) => {
      const item = l.item as { name?: string } | undefined
      return { itemName: item?.name ?? '—', serials: serialsByLineId?.[String(l.id)] ?? [] }
    })
    .filter((g) => g.serials.length > 0)
    .map((g, i) => {
      const header = `<tr>
        <td class="num">${i + 1}</td>
        <td class="item-name">${esc(g.itemName)}</td>
      </tr>`
      const serialLines = g.serials
        .map(
          (sn) => `<tr>
        <td class="num"></td>
        <td class="mono">${esc(sn)}</td>
      </tr>`
        )
        .join('')
      return header + serialLines
    })
    .join('')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; margin: 0; color: #111; font-size: 13px; }
    /* Docket #108 — an A4 page wide, which is what the page layout measures. The
       zero page margin is added only once the page boxes exist, so a document
       still flowing keeps the printer's own margins. */
    .po-doc { width: 794px; box-sizing: border-box; padding: 32px; margin: 0 auto; }
    @media print { [data-doc-source] { width: auto; padding: 0; } }
    [data-doc-page] { break-after: page; }
    [data-doc-page]:last-child { break-after: auto; }
    [data-doc-page] .signatures { margin-top: 24px; }
    [data-doc-page] .sig-block:last-child { margin-bottom: 0; }
    .po-button { display: block; margin: 12px auto; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 20px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .info .meta { text-align: right; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .delivery { margin: 0 0 16px; }
    .delivery-label { font-weight: 700; margin: 0 0 2px; }
    .delivery-address { margin: 0; color: #333; }
    .delivery-note { margin: 2px 0 0; color: #333; }
    .delivery-label.delivery-note { margin: 0 0 2px; color: inherit; white-space: pre-line; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.num, th.num { text-align: center; width: 32px; }
    td.right, th.right { text-align: right; }
    .total-wrap { display: flex; justify-content: flex-end; margin-top: 0; }
    .total-wrap table { width: auto; margin-top: 0; }
    .total-wrap td { font-weight: 700; }
    .total-wrap td.label { text-align: right; }
    .total-wrap td.value { text-align: right; min-width: 120px; }
    .signatures { margin-top: 56px; }
    .sig-block { margin-bottom: 40px; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; width: 260px; }
    .sig-name { margin: 4px 0 0; font-size: 12px; color: #333; }
    .page-break { page-break-before: always; break-before: page; padding-top: 32px; }
    .mono { font-family: "Courier New", monospace; }
    .item-name { font-weight: 700; }
    .discount-note { font-size: 11px; color: #555; margin-top: 2px; }
    .sn-table thead { display: table-header-group; }
    .sn-table tr { break-inside: avoid; }
    @media print { .page-break { padding-top: 0; } .po-button { display: none; } }
  </style></head><body>
    <div class="po-doc" data-doc-source>
    <div data-doc-header>
    <div class="top">
      <h1>Purchase Order</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="supplier">
        <p class="party-name">${esc(supplier?.name)}</p>
        <p class="party-address">${esc(supplier?.address) || '—'}</p>
      </div>
      <div class="meta">
        <p class="meta-label">Issue date</p>
        <p class="meta-value">${fmtDate(po.orderDate)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${esc(po.code)}</p>
        <p class="meta-label">PAYEE'S TIN:</p>
        <p class="meta-value">${esc(supplier?.taxId) || '—'}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>
    </div>

    <div data-doc-section>

    ${
      destinationName || destinationAddress || po.deliveryInstructions
        ? `<div class="delivery" data-doc-intro>
      ${destinationName ? `<p class="delivery-label">${esc(destinationName)}</p>` : ''}
      ${destinationAddress ? `<p class="delivery-address">${esc(destinationAddress)}</p>` : ''}
      ${po.deliveryInstructions ? `<p class="${destinationName ? 'delivery-note' : 'delivery-label delivery-note'}">${esc(po.deliveryInstructions)}</p>` : ''}
    </div>`
        : ''
    }

    <table data-doc-table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Item</th>
          <th class="right">Qty</th>
          ${showPrices ? '<th class="right">Unit price</th><th class="right">Total</th>' : ''}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    ${
      showPrices
        ? `<div class="total-wrap" data-doc-closing>
      <table>
        <tr><td class="label">Total</td><td class="value">${fmt(Number(po.totalAmount ?? 0))}</td></tr>
      </table>
    </div>`
        : ''
    }

    </div>

    <div class="signatures" data-doc-footer>
      <div class="sig-block">
        <p class="sig-label">Prepared By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Approved by:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    ${
      serialRows
        ? `<div class="page-break" data-doc-section>
      <div data-doc-intro>
        <h1>Serial Numbers Received</h1>
        <p class="party-address" style="margin: 4px 0 16px">${esc(po.code)} — check off each unit against the physical delivery.</p>
      </div>
      <table class="sn-table" data-doc-table>
        <thead>
          <tr>
            <th class="num">#</th>
            <th>Item / Serial Number</th>
          </tr>
        </thead>
        <tbody>${serialRows}</tbody>
      </table>
    </div>`
        : ''
    }
    </div>

    <button class="po-button" onclick="window.print()" style="padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

/** An A4 page at 96 dpi, a little short so rounding never spills one over. */
const PO_PAGE_HEIGHT = 1120

/** The page boxes carry their own padding, so the paper adds none. */
const PO_PAGE_RULE = '@page { size: A4 portrait; margin: 0; }'

/** Docket #108 — swaps the flowing document for page boxes that each carry the
 * header and footer. If that fails, the flowing document stays and still prints. */
async function paginatePrintWindow(win: Window): Promise<void> {
  const source = win.document.querySelector<HTMLElement>('[data-doc-source]')
  if (!source) return
  const target = win.document.createElement('div')
  try {
    await whenReadyToMeasure(source)
    source.before(target)
    layoutPages(source, target, PO_PAGE_HEIGHT)
    source.remove()
    const pageRule = win.document.createElement('style')
    pageRule.textContent = PO_PAGE_RULE
    win.document.head.appendChild(pageRule)
  } catch (error) {
    target.remove()
    console.error('purchase_order_pagination_failed', error)
  }
}

export function printPurchaseOrderDocument(
  data: unknown,
  serialsByLineId?: Record<string, string[]>,
  showPrices = true
): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildPurchaseOrderHtml(data, serialsByLineId, showPrices))
  win.document.close()
  void paginatePrintWindow(win)
}

/**
 * Bespoke print layout for the Customer Ledger (developer-requested,
 * 2026-08-27, format-matched 2026-08-27 against a photo of the client's
 * actual paper "Customer Ledger" form) — doesn't reuse
 * printInventoryDocument()'s generic Enterprise shell since there's no
 * server-side document envelope for this view (the ledger is already fully
 * loaded client-side via installmentAccountsApi.getLedger()).
 *
 * Reproduces the paper form's own grid-of-boxed-cells layout (value on top,
 * small caps label underneath, thin borders around every cell) rather than
 * the label-above-value meta style the rest of this file's documents use —
 * this one specific document is meant to visually match that paper form.
 * "NIG Marketing Corporation" is hardcoded as the letterhead since this
 * layout only exists to match that one client's form; not reusable as a
 * generic multi-tenant letterhead.
 *
 * Field groups, in the paper form's own row order — 1-6 are the bordered
 * grid (table.form-grid), always exactly 4 columns wide per row (row 1's
 * Sales Invoice No./SI Date share one cell precisely so it doesn't become
 * a 5th column and throw off every other row's alignment); 7-9 are plain
 * italic "Label : value" lines below the grid instead of more boxed cells
 * — mixing those into the bordered table was what made the grid
 * misalign in the first place, and doesn't match the paper form anyway:
 *   1. Lastname / Firstname / Middle / (Sales Invoice No. + SI Date)
 *   2. Brand / Type / Model / Serial
 *   3. Agent / Collector (two cells wide) / FMI — or, when the viewer may see
 *      the agent's pay, two rows of four: Agent (two wide) / Sales Commission
 *      / SMI, then Collector (two wide) / FMI (two wide)
 *   4. LCP / Down / Amt. Financed / Inst. Diff.
 *   5. Scheme (the paper form's "WIP") / MI / Term / Branch
 *   6. PN / IC / Total Price / Phone (Oct 29 UAT CL-01)
 *   7. Total Payments / Total Penalty / Penalty Balance (column 1)
 *   8. Total Rebates / Total Billing / Required DP (column 2)
 *   9. DP Balance / Tot. Amt. Due / Tot. Amt. Out (column 3)
 * Lastname/Firstname/Middle (developer-requested 2026-08-27) come from the
 * customer's own real stored name-part columns now, falling back to the
 * single merged `name` in the Lastname cell only for the rare customer
 * created before those columns existed and never re-saved since. The one
 * thing the paper form has that this does not carry over is "Unit
 * Manager" — no such role exists in this system, and the client asked for
 * it off the Customer Ledger (2026-10-11).
 */
export function buildCustomerLedgerHtml(
  ledger: InstallmentLedger,
  // The selling agent's commission and SMI are agent data, so they are left
  // off the printout unless the caller says this user may see them. They sit
  // on the Agent row, which then takes a second row so the grid keeps four
  // columns.
  options: { showCommission?: boolean } = {}
): string {
  const { account, rows } = ledger
  const fmt = paperFormMoney
  const fmtDate = paperFormDate

  return buildPaperFormLedgerHtml({
    documentRef: account.accountNumber,
    lastName: account.customer.lastName ?? account.customer.name,
    firstName: account.customer.firstName ?? '—',
    middleName: account.customer.middleName ?? '—',
    salesInvoiceNo: ledger.saleReference ?? '—',
    siDate: fmtDate(ledger.saleDate),
    // One row per item: a sale of several items is one ledger, and the paper
    // card lists every one of them.
    units: account.unitItems.map((unitItem) => ({
      brand: unitItem.brand ?? '—',
      type: unitItem.itemType ?? '—',
      model: unitItem.modelNumber ?? '—',
      serial: unitItem.serialNumber ?? '—',
    })),
    agent: account.sellingAgent?.name ?? '—',
    commission:
      options.showCommission === true
        ? {
            salesCommission: Number(account.salesCommission ?? 0)
              ? fmt(account.salesCommission ?? 0)
              : '—',
            smi: Number(account.salesSmi ?? 0) ? fmt(account.salesSmi ?? 0) : '—',
          }
        : null,
    collector: account.collector
      ? `${account.collector.stubNumber} — ${account.collector.name}`
      : 'Unassigned',
    fmi: fmtDate(ledger.firstInstallmentDate),
    lcp: fmt(account.listedCashPrice),
    down: fmt(account.downPayment),
    amtFinanced: fmt(account.amountFinanced),
    instDiff: fmt(account.interestDifferential),
    // WIP / SSC / … — or "Price Override" when the sale's price was overridden.
    scheme: ledgerScheme(ledger),
    mi: fmt(account.monthlyInstallment),
    term: `${account.termMonths} months`,
    branch: account.branch?.name ?? '—',
    pn: fmt(account.pnv),
    ic: fmt(account.insuranceCharge ?? 0),
    totalPrice: fmt(account.totalPrice),
    // Oct 29 UAT CL-01 — the customer's phone on the printed ledger.
    phone: account.customer?.phone || '—',
    totals: {
      totalPayments: fmt(account.totalPayments),
      totalPenalty: '—',
      penaltyBalance: fmt(account.penalty),
      totalRebates: fmt(account.totalRebates),
      totalBilling: fmt(account.totalBilling),
      requiredDp: fmt(account.downPayment),
      dpBalance: fmt(account.dpBalance),
      totAmtDue: fmt(account.totalDue),
      totAmtOut: fmt(account.currentBalance),
    },
    rows,
  })
}

/**
 * Docket #88 — "As Credit & Collection staff, I must be able to print a
 * cash-sale ledger in the installment account format". The same paper form
 * as buildCustomerLedgerHtml(), its boxes read off the cash sale itself
 * (CustomerLedger.cashSale, sent when the ledger is narrowed to one cash
 * sale). What only an installment account has — down payment, amount
 * financed, MI, term, PN, IC, collector, FMI, required DP, DP balance — reads
 * "—", the way the on-screen account cards read them on a cash sale. Rows and
 * totals are the cash sale's own, as the screen shows them.
 */
export function buildCashSaleLedgerHtml(
  ledger: CustomerLedger,
  cashSale: CashSaleCard,
  options: { showCommission?: boolean } = {}
): string {
  const { customer, rows, totals } = ledger
  const fmt = paperFormMoney
  const none = '—'
  const sale = fmt(cashSale.listedCashPrice)

  return buildPaperFormLedgerHtml({
    documentRef: cashSale.salesInvoiceNumber,
    lastName: cashSale.customerName.lastName ?? customer.name,
    firstName: cashSale.customerName.firstName ?? none,
    middleName: cashSale.customerName.middleName ?? none,
    salesInvoiceNo: cashSale.salesInvoiceNumber,
    siDate: paperFormDate(cashSale.saleDate),
    units: cashSale.units.map((unit) => ({
      brand: unit.brand ?? none,
      type: unit.itemType ?? none,
      model: unit.modelNumber ?? none,
      serial: unit.serialNumber ?? none,
    })),
    agent: cashSale.agent ?? none,
    commission:
      options.showCommission === true
        ? {
            salesCommission: Number(cashSale.salesCommission ?? 0)
              ? fmt(cashSale.salesCommission ?? 0)
              : none,
            smi: Number(cashSale.salesSmi ?? 0) ? fmt(cashSale.salesSmi ?? 0) : none,
          }
        : null,
    collector: none,
    fmi: none,
    lcp: sale,
    down: none,
    amtFinanced: none,
    instDiff: none,
    scheme: cashSale.scheme ?? none,
    mi: none,
    term: none,
    branch: cashSale.branch ?? none,
    pn: none,
    ic: none,
    totalPrice: sale,
    phone: customer.phone || none,
    totals: {
      totalPayments: fmt(totals.totalPaid),
      totalPenalty: none,
      penaltyBalance: none,
      totalRebates: fmt(totals.totalRebates),
      totalBilling: fmt(totals.totalBilled),
      requiredDp: none,
      dpBalance: none,
      totAmtDue: fmt(totals.totalDue ?? 0),
      totAmtOut: fmt(totals.outstanding),
    },
    rows,
  })
}

const paperFormMoney = (n: number | string) =>
  Number(n).toLocaleString('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  })
const paperFormDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'

/** Every box of the paper "Customer Ledger" form, already formatted — what
 * buildPaperFormLedgerHtml() lays out. An installment account fills it from
 * the account (buildCustomerLedgerHtml), a cash sale from the sale
 * (buildCashSaleLedgerHtml, Docket #88). */
interface PaperFormLedger {
  /** In the window title: the account number, or the cash sale's SI. */
  documentRef: string
  lastName: string
  firstName: string
  middleName: string
  salesInvoiceNo: string
  siDate: string
  units: { brand: string; type: string; model: string; serial: string }[]
  agent: string
  /** The agent's pay, only for a viewer who may see it; null leaves it off. */
  commission: { salesCommission: string; smi: string } | null
  collector: string
  fmi: string
  lcp: string
  down: string
  amtFinanced: string
  instDiff: string
  scheme: string
  mi: string
  term: string
  branch: string
  pn: string
  ic: string
  totalPrice: string
  phone: string
  totals: {
    totalPayments: string
    totalPenalty: string
    penaltyBalance: string
    totalRebates: string
    totalBilling: string
    requiredDp: string
    dpBalance: string
    totAmtDue: string
    totAmtOut: string
  }
  rows: InstallmentLedgerRow[]
}

function buildPaperFormLedgerHtml(form: PaperFormLedger): string {
  const { rows } = form
  const fmt = paperFormMoney
  const fmtDate = paperFormDate
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const cell = (label: string, value: string, colspan = 1) =>
    `<td colspan="${colspan}"><p class="cell-value">${esc(value)}</p><p class="cell-label">${esc(label)}</p></td>`

  // The paper form's Total Payments/Penalty/Rebates/Billing/etc. block is
  // plain italic "Label : value" text below the bordered grid, not more
  // boxed cells — mixing it into table.form-grid was what made that row's
  // column count (and so its alignment against every other row) inconsistent.
  const totalLine = (label: string, value: string) =>
    `<p class="totals-line"><span class="totals-label">${esc(label)}</span> : <span class="totals-value">${esc(value)}</span></p>`

  const ledgerRows = rows
    .map(
      (r) => `<tr>
        <td>${fmtDate(r.date)}</td>
        <td class="mono">${esc(r.ref)}</td>
        <td class="right">${r.instLabel ? esc(r.instLabel) : r.inst > 0 ? r.inst : '—'}</td>
        <td>${esc(r.description + ledgerNoteSuffix(r.note))}</td>
        <td class="right">${r.debit > 0 ? fmt(r.debit) : '—'}</td>
        <td class="right">${r.credit > 0 ? fmt(r.credit) : '—'}</td>
        <td class="right">${fmt(r.due)}</td>
        <td class="right"><strong>${fmt(r.outstanding)}</strong></td>
        ${penaltyCellsHtml(r, fmt)}
      </tr>`
    )
    .join('')
  // A "Bill" row's debit is shown for legibility but never added into
  // outstanding (see InstallmentLedgerRow.displayOnly) — the amount is
  // already recognized via the upfront lump Sale debit, so this footer must
  // skip it too, or it double-counts against the on-screen ledger's own Total.
  const billableRows = rows.filter((r) => !r.displayOnly)
  const ledgerTotalRow =
    rows.length > 0
      ? `<tr class="total-row">
        <td colspan="4"><strong>Total</strong></td>
        <td class="right"><strong>${fmt(billableRows.reduce((sum, r) => sum + r.debit, 0))}</strong></td>
        <td class="right"><strong>${fmt(billableRows.reduce((sum, r) => sum + r.credit, 0))}</strong></td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
      </tr>`
      : ''

  return `<!DOCTYPE html><html><head><title>Customer Ledger — ${esc(form.documentRef)}</title><style>
    body { font-family: Arial, sans-serif; padding: 18px; color: #111; font-size: 11px; }
    .letterhead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
    .letterhead h1 { font-size: 16px; margin: 0; text-decoration: underline; }
    .letterhead .doc-label { font-size: 12px; font-weight: 700; }
    table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 2px; }
    table.form-grid td { border: 1px solid #333; padding: 2px 6px; vertical-align: top; line-height: 1.2; }
    .cell-value { margin: 0; font-weight: 700; font-size: 11px; }
    .cell-label { margin: 0; color: #555; font-size: 9px; }
    .split-cell { display: flex; gap: 8px; }
    .split-cell-divider { border-left: 1px solid #ccc; padding-left: 8px; }
    .totals { display: flex; width: 100%; margin: 4px 0 8px; }
    .totals-col { flex: 1; }
    .totals-line { margin: 1px 0; font-style: italic; font-size: 10.5px; }
    .totals-label { display: inline-block; min-width: 92px; }
    .totals-value { font-style: normal; font-weight: 700; }
    h2 { font-size: 11px; font-weight: 700; margin: 8px 0 3px; color: #444; border-bottom: 1px solid #ddd; padding-bottom: 2px; }
    table.ledger { width: 100%; border-collapse: collapse; margin-top: 2px; }
    table.ledger th, table.ledger td { border: 1px solid #ccc; padding: 3px 6px; font-size: 10.5px; line-height: 1.2; }
    table.ledger th { background: #f5f5f5; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 9px; }
    tr.total-row td { border-top: 2px solid #333; background: #f5f5f5; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="letterhead">
      <h1>NIG Marketing Corporation</h1>
      <span class="doc-label">Customer Ledger</span>
    </div>

    <table class="form-grid">
      <tr>
        ${cell('Lastname', form.lastName)}
        ${cell('Firstname', form.firstName)}
        ${cell('Middle', form.middleName)}
        <td>
          <div class="split-cell">
            <div>
              <p class="cell-value">${esc(form.salesInvoiceNo)}</p>
              <p class="cell-label">Sales Invoice No.</p>
            </div>
            <div class="split-cell-divider">
              <p class="cell-value">${esc(form.siDate)}</p>
              <p class="cell-label">SI Date</p>
            </div>
          </div>
        </td>
      </tr>
      ${form.units
        .map(
          (unit) => `<tr>
        ${cell('Brand', unit.brand)}
        ${cell('Type', unit.type)}
        ${cell('Model', unit.model)}
        ${cell('Serial', unit.serial)}
      </tr>`
        )
        .join('')}
      ${
        form.commission
          ? `<tr>
        ${cell('Agent', form.agent, 2)}
        ${cell('Sales Commission', form.commission.salesCommission)}
        ${cell('SMI', form.commission.smi)}
      </tr>
      <tr>
        ${cell('Collector', form.collector, 2)}
        ${cell('FMI', form.fmi, 2)}
      </tr>`
          : `<tr>
        ${cell('Agent', form.agent)}
        ${cell('Collector', form.collector, 2)}
        ${cell('FMI', form.fmi)}
      </tr>`
      }
      <tr>
        ${cell('LCP', form.lcp)}
        ${cell('Down', form.down)}
        ${cell('Amt. Financed', form.amtFinanced)}
        ${cell('Inst. Diff.', form.instDiff)}
      </tr>
      <tr>
        ${cell('Scheme', form.scheme)}
        ${cell('MI', form.mi)}
        ${cell('Term', form.term)}
        ${cell('Branch', form.branch)}
      </tr>
      <tr>
        ${cell('PN', form.pn)}
        ${cell('IC', form.ic)}
        ${cell('Total Price', form.totalPrice)}
        ${cell('Phone', form.phone)}
      </tr>
    </table>

    <div class="totals">
      <div class="totals-col">
        ${totalLine('Total Payments', form.totals.totalPayments)}
        ${totalLine('Total Penalty', form.totals.totalPenalty)}
        ${totalLine('Penalty Balance', form.totals.penaltyBalance)}
      </div>
      <div class="totals-col">
        ${totalLine('Total Rebates', form.totals.totalRebates)}
        ${totalLine('Total Billing', form.totals.totalBilling)}
        ${totalLine('Required DP', form.totals.requiredDp)}
      </div>
      <div class="totals-col">
        ${totalLine('DP Balance', form.totals.dpBalance)}
        ${totalLine('Tot. Amt. Due', form.totals.totAmtDue)}
        ${totalLine('Tot. Amt. Out', form.totals.totAmtOut)}
      </div>
    </div>

    <h2>Ledger</h2>
    <table class="ledger">
      <thead>
        <tr>
          <th>Date</th><th>Ref</th><th class="right">Inst.</th><th>Description</th>
          <th class="right">Debit</th><th class="right">Credit</th><th class="right">Due</th><th class="right">Outstanding</th><th class="right">Penalty</th><th class="right">Penalty Bal.</th>
        </tr>
      </thead>
      <tbody>${ledgerRows || '<tr><td colspan="10" style="text-align:center;color:#999">No ledger activity yet.</td></tr>'}</tbody>
      <tfoot>${ledgerTotalRow}</tfoot>
    </table>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printCustomerLedgerDocument(
  ledger: InstallmentLedger,
  options: { showCommission?: boolean } = {}
): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildCustomerLedgerHtml(ledger, options))
  win.document.close()
}

/**
 * Unified per-customer ledger print (CustomerLedgerView.tsx) — same
 * Date/Ref/Inst./Description/Debit/Credit/Due/Outstanding row table and
 * total-row footer as buildCustomerLedgerHtml() above, but a simpler header:
 * this ledger merges installment, charge, and cash sales for one customer,
 * so there's no single sale/item/agent/financing-scheme to show in the
 * paper-form-style grid — those fields don't apply across sources. See
 * CustomerService.getCustomerLedger()'s doc comment for what's merged.
 */
export function buildUnifiedCustomerLedgerHtml(ledger: CustomerLedger): string {
  const { customer, items, rows, totals } = ledger

  const fmt = (n: number | string) =>
    Number(n).toLocaleString('en-PH', {
      style: 'currency',
      currency: 'PHP',
      minimumFractionDigits: 2,
    })
  const fmtDate = (v: string) => new Date(v).toLocaleDateString('en-PH', { timeZone: MANILA_TZ })
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  // Scheme column — each sale's Price Use (WIP, SSC, …) or "Price Override" on its
  // own row, same as the on-screen all-purchases ledger.
  const showScheme = rows.some((r) => r.scheme)
  const ledgerRows = rows
    .map(
      (r) => `<tr>
        <td>${fmtDate(r.date)}</td>
        <td class="mono">${esc(r.ref)}</td>
        <td class="right">${r.instLabel ? esc(r.instLabel) : r.inst > 0 ? r.inst : '—'}</td>
        <td>${esc(r.description + ledgerNoteSuffix(r.note))}</td>
        ${showScheme ? `<td>${esc(r.scheme ?? '')}</td>` : ''}
        <td class="right">${r.debit > 0 ? fmt(r.debit) : '—'}</td>
        <td class="right">${r.credit > 0 ? fmt(r.credit) : '—'}</td>
        <td class="right">${fmt(r.due)}</td>
        <td class="right"><strong>${fmt(r.outstanding)}</strong></td>
        ${penaltyCellsHtml(r, fmt)}
      </tr>`
    )
    .join('')
  // A "Bill" row's debit is shown for legibility but never added into
  // outstanding (see InstallmentLedgerRow.displayOnly) — the amount is
  // already recognized via the upfront lump Sale debit, so this footer must
  // skip it too, or it double-counts against the on-screen ledger's own Total.
  const billableRows = rows.filter((r) => !r.displayOnly)
  const ledgerTotalRow =
    rows.length > 0
      ? `<tr class="total-row">
        <td colspan="${showScheme ? 5 : 4}"><strong>Total</strong></td>
        <td class="right"><strong>${fmt(billableRows.reduce((sum, r) => sum + r.debit, 0))}</strong></td>
        <td class="right"><strong>${fmt(billableRows.reduce((sum, r) => sum + r.credit, 0))}</strong></td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
      </tr>`
      : ''
  const itemRows = items
    .map(
      (item) => `<tr>
        <td>${fmtDate(item.date)}</td>
        <td class="mono">${esc(item.ref)}</td>
        <td>${esc(item.itemLabel)}</td>
      </tr>`
    )
    .join('')

  return `<!DOCTYPE html><html><head><title>Customer Ledger — ${esc(customer.customerCode)}</title><style>
    body { font-family: Arial, sans-serif; padding: 18px; color: #111; font-size: 11px; }
    .letterhead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
    .letterhead h1 { font-size: 16px; margin: 0; text-decoration: underline; }
    .letterhead .doc-label { font-size: 12px; font-weight: 700; }
    .customer-info { margin-bottom: 8px; }
    .customer-info p { margin: 1px 0; }
    .totals { display: flex; width: 100%; margin: 4px 0 8px; }
    .totals-col { flex: 1; }
    .totals-line { margin: 1px 0; font-style: italic; font-size: 10.5px; }
    .totals-label { display: inline-block; min-width: 92px; }
    .totals-value { font-style: normal; font-weight: 700; }
    h2 { font-size: 11px; font-weight: 700; margin: 8px 0 3px; color: #444; border-bottom: 1px solid #ddd; padding-bottom: 2px; }
    table.items, table.ledger { width: 100%; border-collapse: collapse; margin-top: 2px; }
    table.items th, table.items td, table.ledger th, table.ledger td { border: 1px solid #ccc; padding: 3px 6px; font-size: 10.5px; line-height: 1.2; }
    table.items th, table.ledger th { background: #f5f5f5; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 9px; }
    tr.total-row td { border-top: 2px solid #333; background: #f5f5f5; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="letterhead">
      <h1>NIG Marketing Corporation</h1>
      <span class="doc-label">Customer Ledger</span>
    </div>

    <div class="customer-info">
      <p><strong>${esc(customer.name)}</strong> (${esc(customer.customerCode)})</p>
      <p>${esc(customer.email ?? '—')} · ${esc(customer.phone ?? '—')}</p>
    </div>

    <div class="totals">
      <div class="totals-col">${totalLineHtml('Total Billed', fmt(totals.totalBilled))}</div>
      <div class="totals-col">${totalLineHtml('Total Paid', fmt(totals.totalPaid))}</div>
      <div class="totals-col">${totalLineHtml('Total Rebates', fmt(totals.totalRebates))}</div>
      ${
        (totals.totalVipCoupons ?? 0) > 0
          ? `<div class="totals-col">${totalLineHtml('VIP Coupons', fmt(totals.totalVipCoupons ?? 0))}</div>`
          : ''
      }
      <div class="totals-col">${totalLineHtml('Outstanding', fmt(totals.outstanding))}</div>
      ${
        // Oct 29 UAT CL-03 — Total Amount Due on this printout too.
        totals.totalDue != null
          ? `<div class="totals-col">${totalLineHtml('Total Amount Due', fmt(totals.totalDue))}</div>`
          : ''
      }
    </div>

    ${
      items.length > 0
        ? `<h2>Items Purchased</h2>
    <table class="items">
      <thead><tr><th>Date</th><th>Ref</th><th>Item</th></tr></thead>
      <tbody>${itemRows}</tbody>
    </table>`
        : ''
    }

    <h2>Ledger</h2>
    <table class="ledger">
      <thead>
        <tr>
          <th>Date</th><th>Ref</th><th class="right">Inst.</th><th>Description</th>
          ${showScheme ? '<th>Scheme</th>' : ''}
          <th class="right">Debit</th><th class="right">Credit</th><th class="right">Due</th><th class="right">Outstanding</th><th class="right">Penalty</th><th class="right">Penalty Bal.</th>
        </tr>
      </thead>
      <tbody>${ledgerRows || '<tr><td colspan="10" style="text-align:center;color:#999">No ledger activity yet.</td></tr>'}</tbody>
      <tfoot>${ledgerTotalRow}</tfoot>
    </table>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

/** Docket NIG #116 — a printed ledger row's Penalty (charged, or a minus
 * for penalty paid) and Penalty Bal. cells, as on screen. The penalty is
 * never in Due or Outstanding. */
function penaltyCellsHtml(r: InstallmentLedgerRow, fmt: (n: number) => string): string {
  const charged = r.penaltyCharge ?? 0
  const paid = r.penaltyPaid ?? 0
  const penalty = charged > 0 ? fmt(charged) : paid > 0 ? `−${fmt(paid)}` : '—'
  return `<td class="right">${penalty}</td><td class="right">${fmt(r.penaltyBalance ?? 0)}</td>`
}

function totalLineHtml(label: string, value: string): string {
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  return `<p class="totals-line"><span class="totals-label">${esc(label)}</span> : <span class="totals-value">${esc(value)}</span></p>`
}

export function printUnifiedCustomerLedgerDocument(ledger: CustomerLedger): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildUnifiedCustomerLedgerHtml(ledger))
  win.document.close()
}

/**
 * AR Aging Report — replicates a legacy "AGING OF ACCOUNTS RECEIVABLE"
 * spreadsheet the client maintained by hand (prisma/data/Aging_Accounts
 * Receivable - Final_Aging.csv), sourced from this system's own
 * InstallmentAccount data via installmentAccountsApi.agingReport(). Grouped
 * Branch -> Collector (the legacy sheet's Area/Area Supervisor/Operation
 * grouping has no equivalent in this schema). The legend below is
 * transcribed verbatim from the source file's own header rows, including
 * the Hiligaynon glosses — that's the client's own wording, not ours.
 *
 * OVER (OVER-30 amount) always renders "—" — no penalty/days-overdue rule
 * exists yet to compute it from; deferred rather than guessed. NO ARS
 * renders "—" (not 0) for a pre-backfill account whose nextDueDate hasn't
 * been set yet — flagged as needing review, not silently reported as current.
 */
export function buildAgingReportHtml(report: AgingReportResponse): string {
  const fmt = (n: number | string | null) =>
    n === null
      ? '—'
      : Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtInt = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-PH'))
  const fmtDate = (v: string | null | undefined) =>
    v ? new Date(v).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const columns = [
    '#',
    'br',
    'SI No.',
    'SI Date',
    'Customer Name',
    'Address',
    'Type',
    'Term',
    'MI',
    'FMI Date',
    'DP',
    'DP Bal',
    'OB',
    'MI DUE',
    'pnlty',
    'NO ARS',
    'MOS RUN',
    "TOTAL PAY'T",
    'TOTAL PRICE',
    'Tot Price %',
    'LCP',
    'NOT MVG',
    'Last CR Date',
    'Last CR Number',
    'Last CR Amount',
    'OVER',
  ]
  // Every numeric column right-aligns its header to match its cells; text/
  // date columns stay left-aligned.
  const rightAlignedColumns = new Set([
    '#',
    'Term',
    'MI',
    'DP',
    'DP Bal',
    'OB',
    'MI DUE',
    'pnlty',
    'NO ARS',
    'MOS RUN',
    "TOTAL PAY'T",
    'TOTAL PRICE',
    'Tot Price %',
    'LCP',
    'NOT MVG',
    'Last CR Amount',
    'OVER',
  ])

  const row = (
    r: (typeof report.branches)[number]['collectors'][number]['rows'][number],
    n: number
  ) => `<tr>
    <td class="right">${n}</td>
    <td>${esc(r.branchName)}</td>
    <td class="mono">${esc(r.siNo)}</td>
    <td>${fmtDate(r.siDate)}</td>
    <td>${esc(r.customerName)}</td>
    <td>${esc(r.address ?? '—')}</td>
    <td>${esc(r.type ?? '—')}</td>
    <td class="right">${r.term ?? '—'}</td>
    <td class="right">${fmt(r.mi)}</td>
    <td>${fmtDate(r.fmiDate)}</td>
    <td class="right">${fmt(r.dp)}</td>
    <td class="right">${fmt(r.dpBal)}</td>
    <td class="right">${fmt(r.ob)}</td>
    <td class="right">${fmt(r.miDue)}</td>
    <td class="right">${fmt(r.pnlty)}</td>
    <td class="right">${fmtInt(r.noArs)}</td>
    <td class="right">${r.mosRun}</td>
    <td class="right">${fmt(r.totalPayt)}</td>
    <td class="right">${fmt(r.totalPrice)}</td>
    <td class="right">${r.totPricePercent}%</td>
    <td class="right">${fmt(r.lcp)}</td>
    <td class="right">${r.notMvg}</td>
    <td>${fmtDate(r.lastOrDate)}</td>
    <td class="mono">${esc(r.lastOrLastnum ?? '—')}</td>
    <td class="right">${fmt(r.lastOrAmt)}</td>
    <td class="right">${fmt(r.over)}</td>
  </tr>`

  const subtotalRow = (
    label: string,
    s: (typeof report.branches)[number]['subtotal']
  ) => `<tr class="subtotal">
    <td colspan="10">${esc(label)} (${s.count})</td>
    <td class="right">${fmt(s.dp)}</td>
    <td></td>
    <td class="right">${fmt(s.ob)}</td>
    <td class="right">${fmt(s.miDue)}</td>
    <td class="right">${fmt(s.pnlty)}</td>
    <td></td>
    <td class="right">${fmt(s.totalPayt)}</td>
    <td class="right">${fmt(s.totalPrice)}</td>
    <td colspan="6"></td>
    <td class="right">${fmt(s.lcp)}</td>
  </tr>`

  const branchSections = report.branches
    .map((branch) => {
      const collectorSections = branch.collectors
        .map((collector) => {
          let n = 0
          const rows = collector.rows.map((r) => row(r, ++n)).join('')
          const heading = [collector.areaCode ?? collector.area, collector.collectorLabel]
            .filter(Boolean)
            .join(' - ')
          const supervisor = collector.supervisorName
            ? ` · Supervisor: ${esc(collector.supervisorName)}`
            : ''
          return `<tr class="group-header"><td colspan="${columns.length}">Collector: ${esc(heading)}${supervisor}</td></tr>${rows}${subtotalRow('Collector subtotal', collector.subtotal)}`
        })
        .join('')
      return `<tr class="group-header branch"><td colspan="${columns.length}">AREA: ${esc(branch.branchName)}</td></tr>${collectorSections}${subtotalRow('Branch subtotal', branch.subtotal)}`
    })
    .join('')

  return `<!DOCTYPE html><html><head><title>AR Aging Report</title><style>
    body { font-family: Arial, sans-serif; padding: 14px; color: #111; font-size: 9.5px; }
    .letterhead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; }
    .letterhead h1 { font-size: 15px; margin: 0; text-decoration: underline; }
    .letterhead .doc-label { font-size: 11px; font-weight: 700; }
    .legend { border: 1px solid #ccc; padding: 4px 8px; margin-bottom: 8px; font-size: 8.5px; color: #333; }
    .legend p { margin: 1px 0; }
    h2 { font-size: 12px; margin: 4px 0; }
    table.aging { width: 100%; border-collapse: collapse; }
    table.aging th, table.aging td { border: 1px solid #ccc; padding: 2px 4px; line-height: 1.2; white-space: nowrap; }
    table.aging th { background: #f5f5f5; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 8px; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    tr.group-header td { background: #ececec; font-weight: 700; }
    tr.group-header.branch td { background: #ddd; font-weight: 700; text-transform: uppercase; }
    tr.subtotal td { background: #fafafa; font-weight: 700; font-style: italic; }
    .grand-total { margin-top: 8px; font-weight: 700; }
    @media print { body { padding: 0; } button { display: none; } @page { size: landscape; } }
  </style></head><body>
    <div class="letterhead">
      <h1>NIG Marketing Corporation</h1>
      <span class="doc-label">AGING OF ACCOUNTS RECEIVABLE — As of ${fmtDate(report.asOf)}</span>
    </div>

    <div class="legend">
      <p><strong>LCP</strong> - List Cash Price · <strong>AF</strong> - Amount Financed (LCP - Down payment) · <strong>ID</strong> - Installment Differential (Total Price - LCP)</p>
      <p><strong>PNV</strong> - Promissory Note Value (MI * Terms) · <strong>Total Price</strong> - PNV + Downpayment · Early closure formula: =ID/Terms x Mos Run + LCP - Total Pay't</p>
      <p><strong>NO ARS</strong> - Number of months the customer's account is past due (pila ka bulan ang due ni customer)</p>
      <p><strong>MOS RUN</strong> - Number of months that have elapsed since the invoice date (pila ka bulan ang nagdalagan halin pagkwa ni customer)</p>
      <p><strong>NOT MVG</strong> - Number of months since the customer's last payment (pila ka bulan halin sang last nga bayad ni customer)</p>
      <p><strong>OVER</strong> - not yet computed — pending a documented penalty/days-overdue rule, deferred from this pass.</p>
    </div>

    <table class="aging">
      <thead><tr>${columns.map((c) => `<th${rightAlignedColumns.has(c) ? ' class="right"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${branchSections || `<tr><td colspan="${columns.length}" style="text-align:center;color:#999">No active accounts.</td></tr>`}</tbody>
    </table>

    <p class="grand-total">Grand Total (${report.grandTotal.count} accounts): TOTAL PAY'T ${fmt(report.grandTotal.totalPayt)} · TOTAL PRICE ${fmt(report.grandTotal.totalPrice)} · OB ${fmt(report.grandTotal.ob)}</p>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printAgingReportDocument(report: AgingReportResponse): void {
  const win = window.open('', '_blank', 'width=1400,height=850')
  if (!win) return
  win.document.write(buildAgingReportHtml(report))
  win.document.close()
}

/**
 * "Print per collector" — one page per collector in the shape of the client's
 * collector aging sheet: a CAT / Area / customer table sorted by category
 * then area, a Grand Total row, and blank ONE ON ONE / ACTION TAKEN / PTP
 * columns the collector fills in by hand in the field.
 *
 * Area is the account's own stored area (InstallmentAccount.area). The sheet's
 * "COUNTA of Last OR Date" column is reproduced as 1/0 (has a last OR or not).
 */
export function buildCollectorAgingHtml(report: AgingReportResponse): string {
  const fmt = (n: number | null) =>
    n === null
      ? ''
      : Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  type Row = AgingReportResponse['branches'][number]['collectors'][number]['rows'][number]
  const barangay = (r: Row) => (r.accountArea ?? '').trim().toUpperCase()
  const headers = [
    'CAT',
    'Area',
    'Customer Name',
    'SI No.',
    'Term',
    'MI',
    'OB',
    'MI DUE',
    'LCP',
    "TOTAL PAY'T",
    'Last OR Count',
    'Last OR Amt',
    'NOT MVG',
    'NO ARS',
    'ONE ON ONE',
    'ACTION TAKEN',
    'PTP DATE',
    'PTP AMT',
  ]
  const numeric = new Set([4, 5, 6, 7, 8, 9, 10, 11, 12, 13])

  const pages = report.branches.flatMap((branch) =>
    branch.collectors.map((collector) => {
      const rows = collector.categories.flatMap((cat) =>
        [...cat.rows]
          .sort(
            (a, b) =>
              barangay(a).localeCompare(barangay(b)) || a.customerName.localeCompare(b.customerName)
          )
          .map(
            (r) => `<tr>
    <td>${cat.category ?? ''}</td>
    <td>${esc(barangay(r))}</td>
    <td>${esc(r.customerName)}</td>
    <td>${esc(r.siNo)}</td>
    <td class="right">${r.term ?? ''}</td>
    <td class="right">${fmt(r.mi)}</td>
    <td class="right">${fmt(r.ob)}</td>
    <td class="right">${fmt(r.miDue)}</td>
    <td class="right">${fmt(r.lcp)}</td>
    <td class="right">${fmt(r.totalPayt)}</td>
    <td class="right">${r.lastOrDate ? 1 : 0}</td>
    <td class="right">${fmt(r.lastOrAmt)}</td>
    <td class="right">${r.notMvg}</td>
    <td class="right">${r.noArs ?? ''}</td>
    <td></td><td></td><td></td><td></td>
  </tr>`
          )
      )
      const s = collector.subtotal
      const lastOrCount = collector.rows.filter((r) => r.lastOrDate).length
      const title = [collector.areaCode ?? collector.area, collector.collectorLabel]
        .filter(Boolean)
        .join(' - ')
      return `<section>
    <div class="letterhead">
      <h1>${esc(title)}</h1>
      <span class="doc-label">${esc(branch.branchName)}${collector.supervisorName ? ` · Supervisor: ${esc(collector.supervisorName)}` : ''}</span>
    </div>
    <table class="aging">
      <thead><tr>${headers.map((h, i) => `<th${numeric.has(i) ? ' class="right"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('')}
        <tr class="subtotal"><td colspan="6">Grand Total (${s.count})</td>
          <td class="right">${fmt(s.ob)}</td><td class="right">${fmt(s.miDue)}</td>
          <td class="right">${fmt(s.lcp)}</td><td class="right">${fmt(s.totalPayt)}</td>
          <td class="right">${lastOrCount}</td><td colspan="8"></td></tr>
      </tbody>
    </table>
  </section>`
    })
  )

  return `<!DOCTYPE html><html><head><title>AR Aging — Per Collector</title><style>
    body { font-family: Arial, sans-serif; padding: 14px; color: #111; font-size: 9.5px; }
    section { page-break-after: always; }
    section:last-of-type { page-break-after: auto; }
    .letterhead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
    .letterhead h1 { font-size: 15px; margin: 0; }
    .letterhead .doc-label { font-size: 11px; font-weight: 700; }
    table.aging { width: 100%; border-collapse: collapse; }
    table.aging th, table.aging td { border: 1px solid #999; padding: 3px 4px; line-height: 1.2; white-space: nowrap; height: 14px; }
    table.aging th { background: #f5f5f5; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 8px; }
    td.right, th.right { text-align: right; }
    tr.subtotal td { background: #fafafa; font-weight: 700; }
    @media print { body { padding: 0; } button { display: none; } @page { size: landscape; } }
  </style></head><body>
    ${pages.join('') || '<p style="text-align:center;color:#999">No active accounts.</p>'}
    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printCollectorAgingDocument(report: AgingReportResponse): void {
  const win = window.open('', '_blank', 'width=1400,height=850')
  if (!win) return
  win.document.write(buildCollectorAgingHtml(report))
  win.document.close()
}

/**
 * "Print raw data" — the flat, one-row-per-account counterpart to
 * buildAgingReportHtml's grouped legacy form. Same row set as the export's
 * Detail sheet (aging-report.workbook.ts), just rendered for the browser:
 * no branch/collector banners or subtotals, so it pastes cleanly into a
 * spreadsheet instead of reproducing the client's paper form.
 */
export function buildAgingRawDataHtml(report: AgingReportResponse): string {
  const fmt = (n: number | string | null) =>
    n === null
      ? '—'
      : Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtDate = (v: string | null | undefined) =>
    v ? new Date(v).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  // Same columns, same order as the client's RAW aging sheet. Columns this
  // system has no data for (Operation, UNIT, BILLING, penp, MI PAY, TNA, TNAC,
  // item, status, Serial Number, Rebate, Agent, Co Maker and the account
  // classification columns) are kept so the sheet lines up, but print blank.
  const columns = [
    'CAT',
    'Year/Month',
    'Collector',
    'Area',
    'Coll_Code_IAS',
    'Coll_Code',
    'Coll_Code_collector',
    'Operation',
    'Area Supervisor',
    'br',
    'SI No.',
    'SI Date',
    'Customer Name',
    'Address',
    'UNIT',
    'Type',
    'Term',
    'MI',
    'FMI Date',
    'DP',
    'DP Bal',
    'PNV',
    'OB',
    'NYD',
    'totdue',
    'UNCOLL',
    'MI DUE',
    'BILLING',
    'pnlty',
    'penp',
    'current',
    'day30',
    'day60',
    'day90',
    'NO ARS',
    'MOS RUN',
    "TOTAL PAY'T",
    'TOTAL PRICE',
    'Tot Price %',
    'LCP',
    'LCP %',
    'MI PAY',
    'TNA',
    'TNAC',
    'item',
    'status',
    'NOT MVG',
    'Last OR Date',
    'Last ORlastnum',
    'Last ORAmt',
    'OVER 30',
    'Serial Number',
    'Rebate',
    'Agent',
    'Co Maker',
    'Months Run',
    '',
    'Acct Classification Official',
    'Acct Class Arrears',
    'Acct Class Not Moving',
  ]
  const rightAlignedColumns = new Set([
    'Term',
    'MI',
    'DP',
    'DP Bal',
    'PNV',
    'OB',
    'NYD',
    'totdue',
    'UNCOLL',
    'MI DUE',
    'pnlty',
    'current',
    'day30',
    'day60',
    'day90',
    'NO ARS',
    'MOS RUN',
    "TOTAL PAY'T",
    'TOTAL PRICE',
    'Tot Price %',
    'LCP',
    'LCP %',
    'NOT MVG',
    'Last ORAmt',
    'OVER 30',
    'Months Run',
  ])
  const fmtDash = (v: string | null | undefined) =>
    v
      ? new Date(v)
          .toLocaleDateString('en-US', {
            timeZone: MANILA_TZ,
            month: '2-digit',
            day: '2-digit',
            year: 'numeric',
          })
          .replace(/\//g, '-')
      : ''
  const money = (n: number | null | undefined) =>
    n === null || n === undefined
      ? ''
      : Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  // The sheet's MOS RUN / "Months Run" pair: time elapsed from the SI date to
  // the report date, as "1 Years 9 Months 24 Days", with MOS RUN that same
  // span rounded UP to whole months (16 Days → 1, 1y 9m 24d → 22).
  const elapsedSince = (from: string | null | undefined, to: string) => {
    if (!from) return { label: '', mosRun: '' as string | number }
    // Calendar parts of each Manila day, so the host's clock can't shift them.
    const [ay, am, ad] = manilaDateOf(from).split('-').map(Number)
    const [by, bm, bd] = manilaDateOf(to).split('-').map(Number)
    let months = (by - ay) * 12 + (bm - am)
    let days = bd - ad
    if (days < 0) {
      months -= 1
      days += new Date(Date.UTC(by, bm - 1, 0)).getUTCDate()
    }
    if (months < 0) return { label: '', mosRun: 0 as string | number }
    const parts = [
      Math.floor(months / 12) > 0 ? `${Math.floor(months / 12)} Years` : '',
      months % 12 > 0 ? `${months % 12} Months` : '',
      days > 0 ? `${days} Days` : '',
    ].filter(Boolean)
    return {
      label: parts.join(' ') || '0 Days',
      mosRun: (months + (days > 0 ? 1 : 0)) as string | number,
    }
  }
  const yearMonth = manilaMonthOf(report.asOf).replace('-', '_')

  const rows = report.branches.flatMap((branch) =>
    branch.collectors.flatMap((collector) => {
      // collectorLabel is "Ajuy — Gallendo Edgardo"; the sheet wants the bare name.
      const name = collector.collectorLabel.split(' — ').pop() ?? ''
      const underscored = name.replace(/ /g, '_')
      return collector.rows.map((r) => {
        const elapsed = elapsedSince(r.siDate, report.asOf)
        const bucketCol = (...b: (typeof r.bucket)[]) => (b.includes(r.bucket) ? money(r.ob) : '')
        const cells: (string | number)[] = [
          r.category ?? '',
          yearMonth,
          underscored,
          r.accountArea ?? '',
          collector.areaCode ?? '',
          collector.area ?? '',
          collector.area ? `${collector.area}_${underscored}` : underscored,
          r.operation ?? '',
          (collector.supervisorName ?? '').replace(/ /g, '_'),
          r.branchCode,
          r.siNo,
          fmtDash(r.siDate),
          r.customerName,
          r.address ?? '',
          r.sheet?.unit ?? '',
          r.type ?? '',
          r.term ?? '',
          money(r.mi),
          fmtDash(r.fmiDate),
          money(r.dp),
          money(r.dpBal),
          money(r.pnv),
          money(r.ob),
          money(r.notYetDue),
          money(r.totalDue),
          money(r.uncollected),
          money(r.miDue),
          money(r.miDue),
          money(r.pnlty),
          money(r.sheet?.penp),
          bucketCol('current'),
          bucketCol('1_30'),
          bucketCol('31_60'),
          bucketCol('61_90', '90_plus'),
          r.noArs ?? '',
          elapsed.mosRun,
          money(r.totalPayt),
          money(r.totalPrice),
          `${r.totPricePercent}%`,
          money(r.lcp),
          r.lcp && r.lcp > 0 ? `${Math.round((r.totalPayt / r.lcp) * 100)}%` : '',
          money(r.sheet?.miPay),
          r.sheet?.tna ?? '',
          r.sheet?.tnac ?? '',
          r.sheet?.itemGroup ?? '',
          r.sheet?.statusLabel ?? '',
          r.notMvg,
          fmtDash(r.lastOrDate),
          r.lastOrLastnum ?? '',
          money(r.lastOrAmt),
          r.over ?? '',
          r.sheet?.serialNumber ?? '',
          money(r.sheet?.rebate),
          r.sheet?.agentName ?? '',
          r.sheet?.coMakerName ?? '',
          elapsed.label,
          '',
          r.sheet?.acctClassOfficial ?? '',
          r.sheet?.acctClassArrears ?? '',
          r.sheet?.acctClassNotMoving ?? '',
        ]
        return `<tr>${cells
          .map(
            (v, i) =>
              `<td${rightAlignedColumns.has(columns[i]) ? ' class="right"' : ''}>${esc(v)}</td>`
          )
          .join('')}</tr>`
      })
    })
  )

  return `<!DOCTYPE html><html><head><title>AR Aging — Raw Data</title><style>
    body { font-family: Arial, sans-serif; padding: 14px; color: #111; font-size: 9.5px; }
    .letterhead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
    .letterhead h1 { font-size: 15px; margin: 0; text-decoration: underline; }
    .letterhead .doc-label { font-size: 11px; font-weight: 700; }
    table.aging { width: 100%; border-collapse: collapse; }
    table.aging th, table.aging td { border: 1px solid #ccc; padding: 2px 4px; line-height: 1.2; white-space: nowrap; }
    table.aging th { background: #f5f5f5; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 8px; }
    td.right, th.right { text-align: right; }
    td.mono { font-family: "Courier New", monospace; }
    .grand-total { margin-top: 8px; font-weight: 700; }
    @media print { body { padding: 0; } button { display: none; } @page { size: landscape; } }
  </style></head><body>
    <div class="letterhead">
      <h1>NIG Marketing Corporation</h1>
      <span class="doc-label">AR AGING — RAW DATA — As of ${fmtDate(report.asOf)}</span>
    </div>

    <table class="aging">
      <thead><tr>${columns.map((c) => `<th${rightAlignedColumns.has(c) ? ' class="right"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('') || `<tr><td colspan="${columns.length}" style="text-align:center;color:#999">No active accounts.</td></tr>`}</tbody>
    </table>

    <p class="grand-total">Grand Total (${report.grandTotal.count} accounts): TOTAL PAY'T ${fmt(report.grandTotal.totalPayt)} · TOTAL PRICE ${fmt(report.grandTotal.totalPrice)} · OB ${fmt(report.grandTotal.ob)}</p>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printAgingRawDataDocument(report: AgingReportResponse): void {
  const win = window.open('', '_blank', 'width=1400,height=850')
  if (!win) return
  win.document.write(buildAgingRawDataHtml(report))
  win.document.close()
}

/**
 * The AR document, in the client's own Collection Receipt shape (their
 * existing system's AR document, which is what they asked this to look
 * like): customer + address left, Date/Reference centre, enterprise right,
 * an uppercase description line, then a numbered Account/Total table.
 *
 * Shares the client's account-table layout, but NOT its identity: this
 * prints the invoice — what is owed — so it is titled "AR Invoice" and its
 * totals row reads "Amount Billed". It was titled "Collection Receipt", the
 * same as buildCollectionReceiptHtml(), which meant printing a ₱12,597.31
 * invoice produced paper claiming ₱12,597.31 had been received. Its single
 * account row is the receivable being billed — customer, invoice number and
 * due date — not a settled application.
 *
 * No VAT line: the client's AR document doesn't carry one (removed on their
 * instruction). ARInvoice.taxAmount is still stored and still posts an
 * Output VAT leg — it just isn't shown here.
 */
export function buildARInvoiceHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const inv = doc.document as Record<string, unknown>
  const customer = inv.customer as { name?: string; address?: string; taxId?: string } | undefined
  const enterprise = doc.enterprise

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const totalAmount = Number(inv.totalAmount ?? 0)
  const accountLine = `Accounts Receivable — ${esc(customer?.name) || '—'} — ${esc(inv.invoiceNumber)} — ${fmtDate(inv.dueDate)}`

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; text-transform: uppercase; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 16px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .info .meta { text-align: right; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .description { font-weight: 700; text-transform: uppercase; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; }
    td.num, th.num { width: 34px; text-align: center; }
    tr.total-row td { font-weight: 700; text-align: right; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>AR Invoice</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(customer?.name) || '—'}</p>
        ${customer?.address ? `<p class="party-address">${esc(customer.address)}</p>` : ''}
        ${customer?.taxId ? `<p class="party-address">TIN: ${esc(customer.taxId)}</p>` : ''}
      </div>
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(inv.invoiceDate)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${esc(inv.invoiceNumber)}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${inv.description ? `<p class="description">${esc(inv.description)}</p>` : ''}

    <table>
      <thead>
        <tr><th class="num">#</th><th>Account</th><th class="right">Total</th></tr>
      </thead>
      <tbody>
        <tr><td class="num">1</td><td>${accountLine}</td><td class="right">${fmt(totalAmount)}</td></tr>
        <tr class="total-row"><td colspan="2">Amount Billed</td><td class="right">${fmt(totalAmount)}</td></tr>
      </tbody>
    </table>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printARInvoiceDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildARInvoiceHtml(data))
  win.document.close()
}

/**
 * Bespoke letterhead layout for the AP Bill print/download — same
 * typographic family as buildARInvoiceHtml() (AP Bill and AR Invoice are
 * structural mirrors: payable vs receivable) instead of
 * printInventoryDocument()'s bare generic shell this used before. Titled
 * "Purchase Invoice" to match the client's own paper document — distinct
 * from "AP Invoices", which stays the module's name everywhere else in the
 * app (nav, list header, page title).
 *
 * No per-line tax column: this schema only tracks tax at the bill level
 * (APBill.taxAmount), not per goods-receipt-line/item, so — unlike the
 * client's reference invoice — tax only appears in the totals block.
 *
 * That block is ordered so it reconciles top to bottom: APBill.totalAmount
 * is VAT-exclusive (subtotal + taxAmount), so Input VAT is an addend above
 * Total, not an "includes VAT" note below it; and withholding sits under
 * Total with the payments, since it never reduced totalAmount — receive()
 * counts it into amountPaid instead (it goes to the BIR, not the supplier),
 * which is exactly how it reaches Balance due.
 */
export function buildAPBillHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const bill = doc.document as Record<string, unknown>
  const supplier = bill.supplier as { name?: string; address?: string; taxId?: string } | undefined
  const purchaseOrder = bill.purchaseOrder as { code?: string } | null
  const goodsReceipts = (bill.goodsReceipts as Record<string, unknown>[] | undefined) ?? []
  const payments = (bill.payments as Record<string, unknown>[] | undefined) ?? []
  const enterprise = doc.enterprise
  // Scenario 43 Part B — only a general/non-PO bill (no goods-receipt item
  // lines) needs the Account breakdown table; a PO-linked bill's item table
  // below is already more informative than a single account row.
  const effectiveExpenseAccount = bill.effectiveExpenseAccount as { name?: string } | null

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const totalAmount = Number(bill.totalAmount ?? 0)
  const amountPaid = Number(bill.amountPaid ?? 0)
  const withholdingAmount = Number(bill.withholdingAmount ?? 0)
  const outstanding = totalAmount - amountPaid

  const rrCodes = Array.from(new Set(goodsReceipts.map((r) => r.code).filter(Boolean)))

  const rows = goodsReceipts
    .flatMap((r) => {
      const lines = (r.lines as Record<string, unknown>[] | undefined) ?? []
      return lines.map((l) => {
        const item = l.item as { name?: string } | null
        const qty = Number(l.quantityReceived ?? 0)
        const unitCost = Number(l.unitCost ?? 0)
        return `<tr>
          <td>${esc(item?.name) || '—'}</td>
          <td class="right">${qty}</td>
          <td class="right">${fmt(unitCost)}</td>
          <td class="right">${fmt(qty * unitCost)}</td>
        </tr>`
      })
    })
    .join('')

  const paymentRows = payments
    .map((p) => {
      const ref = (p.chequeNumber as string) || (p.reference as string) || ''
      const label = ref
        ? `Payment — CK#${esc(ref)} — ${fmtDate(p.paymentDate)}`
        : `Payment — ${fmtDate(p.paymentDate)}`
      return `<tr><td class="label">${label}</td><td class="value">- ${fmt(Number(p.amount ?? 0))}</td></tr>`
    })
    .join('')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 20px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .info .meta { text-align: right; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .rr-note { font-weight: 700; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; }
    .total-wrap { display: flex; justify-content: flex-end; margin-top: 12px; }
    .total-wrap table { width: auto; border: none; }
    .total-wrap td { padding: 5px 10px; border: none; border-bottom: 1px solid #eee; }
    .total-wrap td.label { text-align: right; }
    .total-wrap td.value { text-align: right; min-width: 140px; }
    .total-wrap tr.strong td { font-weight: 700; border-top: 1px solid #999; border-bottom: none; }
    .total-wrap tr.balance td { font-weight: 700; border-top: 2px solid #333; border-bottom: 2px solid #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Purchase Invoice</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(supplier?.name)}</p>
        <p class="party-address">${esc(supplier?.address) || '—'}</p>
      </div>
      <div class="meta">
        <p class="meta-label">Invoice date</p>
        <p class="meta-value">${fmtDate(bill.billDate)}</p>
        <p class="meta-label">Due date</p>
        <p class="meta-value">${fmtDate(bill.dueDate)}</p>
        <p class="meta-label">SI number</p>
        <p class="meta-value">${bill.billNumber ? esc(bill.billNumber) : 'Pending SI #'}</p>
        ${purchaseOrder ? `<p class="meta-label">Order number</p><p class="meta-value">${esc(purchaseOrder.code)}</p>` : ''}
        <p class="meta-label">PAYEE'S TIN:</p>
        <p class="meta-value">${esc(supplier?.taxId) || '—'}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${rrCodes.length ? `<p class="rr-note">RR# ${rrCodes.map(esc).join(', ')}</p>` : ''}

    ${
      rows
        ? `<table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="right">Qty</th>
          <th class="right">Unit price</th>
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`
        : `<table>
      <thead>
        <tr>
          <th>Account</th>
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${effectiveExpenseAccount?.name ? esc(effectiveExpenseAccount.name) : '—'}</td>
          <td class="right">${fmt(totalAmount)}</td>
        </tr>
      </tbody>
    </table>`
    }

    <div class="total-wrap">
      <table>
        <tr><td class="label">Sub-total</td><td class="value">${fmt(Number(bill.subtotal ?? 0))}</td></tr>
        <tr><td class="label">Input VAT</td><td class="value">${fmt(Number(bill.taxAmount ?? 0))}</td></tr>
        <tr class="strong"><td class="label">Total</td><td class="value">${fmt(totalAmount)}</td></tr>
        ${withholdingAmount > 0 ? `<tr><td class="label">Withholding tax</td><td class="value">- ${fmt(withholdingAmount)}</td></tr>` : ''}
        ${paymentRows}
        <tr class="balance"><td class="label">Balance due</td><td class="value">${fmt(outstanding)}</td></tr>
      </table>
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printAPBillDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildAPBillHtml(data))
  win.document.close()
}

/**
 * The AP payment voucher as a printable page.
 *
 * Mirrors VoucherDocument.tsx — the same blocks in the same order with the same
 * wording — because the printed paper used to drift from the voucher on screen
 * (an older Account / SI / Total table, a Source of Funds grid, no payee address
 * or TIN) and read as a different, uglier document. The signature blocks and the
 * acknowledgment are the one thing the page does not carry: they are lines for a
 * pen, so they are printed here and nowhere else. Change one, change the other.
 *
 * Two envelopes reach it: a disbursement (one cheque, every invoice it settled)
 * and a legacy per-bill payment (its own share only).
 */
export function buildAPPaymentVoucherHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const p = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  const prettyMethod = (m: unknown) =>
    String(m ?? '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()) || '—'

  // A disbursement sends `totalAmount` + `account`; a single payment sends
  // `amount` + `effectiveExpenseAccount`.
  const account = (p.effectiveExpenseAccount ?? p.account) as { name?: string } | null

  // What this voucher settled, not what left the bank: withholding is settled
  // against the invoice but never leaves it.
  const withholding = Number(p.withholdingAmount ?? 0)
  const amount = Number(p.amount ?? p.totalAmount ?? 0) + withholding
  // Deductions never leave the bank either: they are held back from the supplier
  // and credited to the account each was mapped to. Total less withholding and
  // deductions is what was actually paid.
  type Deduction = {
    account?: { number?: string | null; name?: string | null } | null
    supplier?: string | null
    description?: string | null
    amount?: number | null
  }
  const deductions: Deduction[] = Array.isArray(p.deductions) ? (p.deductions as Deduction[]) : []
  const deductionsTotal = Number(p.deductionsTotal ?? 0)
  // Input VAT inside the invoices' total — informational, never taken off.
  const vat = Number(p.vatAmount ?? 0)
  const netPaid = amount - withholding - deductionsTotal

  const reference = p.chequeNumber
    ? `CK#${esc(p.chequeNumber)}`
    : p.reference
      ? esc(p.reference)
      : '—'

  type Inv = {
    billNumber?: string | null
    description?: string | null
    amount?: number
    // What this voucher claims of the invoice's withholding — the row prints
    // amount + this, the invoice's own figure, so the table adds up to Total.
    withholdingAmount?: number
  }
  const invoices: Inv[] =
    Array.isArray(p.invoices) && p.invoices.length
      ? (p.invoices as Inv[])
      : [
          {
            billNumber: p.billNumber as string | null,
            description: p.description as string | null,
            amount,
          },
        ]
  const siNumbers = Array.from(new Set(invoices.map((i) => i.billNumber).filter(Boolean)))
  const showInvoiceSi = invoices.length > 1
  const showInvoiceDescription = invoices.length > 1
  const voucherDescription = p.notes ? String(p.notes) : null

  type Src = {
    method?: unknown
    reference?: unknown
    description?: unknown
    amount?: unknown
    bankAccount?: { name?: string; accountNumber?: string } | null
  }
  const sources: Src[] =
    Array.isArray(p.sources) && p.sources.length
      ? (p.sources as Src[])
      : p.method
        ? [
            {
              method: p.method,
              reference: p.chequeNumber ?? p.reference,
              description: p.description,
            },
          ]
        : []
  const isSplitFunding = sources.length > 1

  const sourceBlocks = sources
    .map((src, i) => {
      const bank = src.bankAccount
      const bankLabel = bank?.name
        ? bank.accountNumber
          ? `${bank.name} — ${bank.accountNumber}`
          : bank.name
        : null
      const rows: [string, string][] = [['Method', prettyMethod(src.method)]]
      if (bankLabel) rows.push(['Bank Account', bankLabel])
      if (src.description) rows.push(['Description', String(src.description)])
      if (isSplitFunding) rows.push(['Amount', fmt(Number(src.amount ?? 0))])
      return `<div class="src${i > 0 ? ' src-next' : ''}">${rows
        .map(
          ([label, value]) =>
            `<div class="kv"><span class="k">${esc(label)}</span><span>${esc(value)}</span></div>`
        )
        .join('')}</div>`
    })
    .join('')

  const accountRows = invoices
    .map(
      (inv) => `<tr>
          <td>${esc(account?.name || '—')}</td>
          ${showInvoiceSi ? `<td>${esc(inv.billNumber || '—')}</td>` : ''}
          ${showInvoiceDescription ? `<td>${esc(inv.description || '—')}</td>` : ''}
          <td class="right">${fmt(Number(inv.amount ?? 0) + Number(inv.withholdingAmount ?? 0))}</td>
        </tr>`
    )
    .join('')

  // Deductions sit in the same table, under the account they come off: the
  // invoices are settled in full and these are credited back, so they read as
  // negatives and the table nets to Amount paid.
  const deductionRows = deductions
    .map((d) => {
      const accountLabel = d.account
        ? [d.account.number, d.account.name].filter(Boolean).join(' — ')
        : '—'
      // The payee is already in the header, so a supplier is named only when the
      // deduction is taken from someone else.
      const other = d.supplier && d.supplier !== p.payee ? d.supplier : null
      const note = [d.description, other].filter(Boolean).join(' · ')
      return `<tr>
          <td>${esc(accountLabel)}${
            !showInvoiceDescription && note
              ? `<br><span style="font-size:11.5px;color:#666">Deduction · ${esc(note)}</span>`
              : ''
          }</td>
          ${showInvoiceSi ? '<td>—</td>' : ''}
          ${showInvoiceDescription ? `<td>${esc(note || 'Deduction')}</td>` : ''}
          <td class="right">${fmt(-Number(d.amount ?? 0))}</td>
        </tr>`
    })
    .join('')

  // Total, the tax lines and Amount paid close the same table. Total is what the invoices
  // come to; the withholding is taken off it, and so are the deductions listed
  // above; the VAT is already inside it, so it is shown but never subtracted.
  const footSpan = 1 + (showInvoiceSi ? 1 : 0) + (showInvoiceDescription ? 1 : 0)
  const closingRows = `<tr class="foot"><td colspan="${footSpan}">Total</td><td class="right">${fmt(amount)}</td></tr>
        <tr><td colspan="${footSpan}">Less: Withholding tax</td><td class="right">${fmt(withholding)}</td></tr>
        <tr class="muted"><td colspan="${footSpan}">Input VAT (included in Total)</td><td class="right">${fmt(vat)}</td></tr>
        <tr class="foot net"><td colspan="${footSpan}">Amount paid</td><td class="right">${fmt(netPaid)}</td></tr>`

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Poppins, Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; color: #1d0f38; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 80px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 8px; }
    .info > div { flex: 1; }
    .info .meta { text-align: right; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; color: #1d0f38; }
    .party-address { margin: 4px 0 0; color: #333; white-space: pre-line; }
    .meta-label { font-weight: 700; margin: 0 0 2px; color: #1d0f38; }
    .meta-value { margin: 0 0 12px; color: #333; }
    .section-label { font-weight: 700; margin: 20px 0 6px; color: #1d0f38; }
    .src-next { margin-top: 10px; border-top: 1px solid #eee; padding-top: 10px; }
    .kv { display: flex; gap: 16px; padding: 2px 0; }
    .kv .k { width: 128px; flex-shrink: 0; font-weight: 700; color: #1d0f38; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f3f4f6; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; font-variant-numeric: tabular-nums; }
    tr.foot td { font-weight: 700; }
    tr.net td { background: #f9fafb; }
    tr.muted td { color: #666; }
    .signatures { margin-top: 40px; display: flex; gap: 40px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    .ack { margin-top: 48px; text-align: center; }
    .ack-line { display: inline-block; border-bottom: 1px solid #333; width: 320px; margin: 0 4px; }
    .ack-line.short { width: 120px; }
    .ack-caption { margin-top: 4px; font-size: 11px; color: #666; text-align: center; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Payment</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(p.payee) || '—'}</p>
        ${p.payeeAddress ? `<p class="party-address">${esc(p.payeeAddress)}</p>` : ''}
      </div>
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(p.paymentDate ?? p.voucherDate)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${reference}</p>
        <p class="meta-label">VOUCHER #</p>
        <p class="meta-value">${p.voucherNumber ? esc(p.voucherNumber) : '—'}</p>
        <p class="meta-label">Supplier Invoice</p>
        <p class="meta-value">${siNumbers.length ? esc(siNumbers.join(', ')) : 'Pending Supplier Invoice'}</p>
        ${p.payeeTin ? `<p class="meta-label">PAYEE'S TIN:</p><p class="meta-value">${esc(p.payeeTin)}</p>` : ''}
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName) || '—'}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${sourceBlocks ? `<p class="section-label">Source of Funds</p>${sourceBlocks}` : ''}
    ${
      voucherDescription
        ? `<div class="kv" style="margin-top:16px"><span class="k">Description</span><span>${esc(voucherDescription)}</span></div>`
        : ''
    }

    <p class="section-label">Account Details</p>
    <table>
      <thead>
        <tr>
          <th>Account</th>
          ${showInvoiceSi ? '<th>Supplier Invoice</th>' : ''}
          ${showInvoiceDescription ? '<th>Description</th>' : ''}
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>${accountRows}${deductionRows}${closingRows}</tbody>
    </table>

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Prepared By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Certified By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Approved By:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <p class="ack">Acknowledged receipt of payment from ${esc(enterprise?.companyLegalName)}:</p>
    <p class="ack" style="margin-top:24px">
      <span class="ack-line"></span>/<span class="ack-line short"></span>
    </p>
    <p class="ack-caption">Printed Name and Signature / Date &amp; Time</p>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printAPPaymentVoucherDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildAPPaymentVoucherHtml(data))
  win.document.close()
}

/**
 * The Expense screen's own payment voucher — same letterhead/signature/
 * acknowledgment family as buildAPPaymentVoucherHtml() above, matching the
 * client's own paper voucher. Differences from the AP one are all things
 * that document actually shows and the AP payment doesn't: the payee's
 * address and TIN, the "PAYMENT FOR …" reference line, and a real
 * multi-row Account/Description/Total table (an expense has N lines; an AP
 * payment settles a single bill).
 */
export function buildExpenseVoucherHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const e = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise

  // A cash advance liquidated against its receipts can net to zero or below:
  // the paper then records change handed back, not a payment.
  const total = Number(e.totalAmount ?? 0)
  const isLiquidation =
    total <= 0 && ((e.lines ?? []) as { amount?: number }[]).some((l) => Number(l.amount) < 0)
  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  // Zero-padded MM/DD/YYYY rather than the unpadded en-PH default the other
  // print documents use — the client's paper voucher this replaces prints
  // dates that way (e.g. 06/20/2026).
  const fmtDate = (v: unknown) =>
    v
      ? new Date(v as string).toLocaleDateString('en-US', {
          timeZone: MANILA_TZ,
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
        })
      : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const lines = (e.lines ?? []) as {
    account?: string
    description?: string
    total?: number
    withholdingTaxCode?: string | null
    withholdingAtc?: string | null
  }[]
  // Withheld from the payee and owed to the BIR: the paper voucher shows it
  // under the amount, with the code (and ATC, once the accountant supplies the
  // list) it was withheld at, and the net that was actually paid out.
  const withheld = Number(e.withholdingAmount ?? 0)
  const withholdingCodes = [
    ...new Set(
      lines
        .filter((l) => l.withholdingTaxCode)
        .map((l) =>
          l.withholdingAtc ? `${l.withholdingTaxCode} · ${l.withholdingAtc}` : l.withholdingTaxCode
        )
    ),
  ].join(', ')
  const payments = (e.payments ?? []) as {
    paymentMethod?: string
    reference?: string | null
    amount?: number
    bankAccount?: string | null
  }[]
  const sourceOfFund = e.sourceOfFund as { name?: string; accountNumber?: string } | null
  const sourceOfFundLabel = sourceOfFund?.name
    ? sourceOfFund.accountNumber
      ? `${sourceOfFund.name} — ${sourceOfFund.accountNumber}`
      : sourceOfFund.name
    : null
  const paidFor = (e.paidFor ?? []) as string[]

  // Every payment method's reference, so a split payment prints each
  // check/OR number rather than just the first. Once an entry is split the
  // reference alone is ambiguous, so each row also carries its method and
  // amount — a single-payment voucher stays as terse as the paper original.
  const split = payments.length > 1
  const reference =
    payments
      .map((p) => {
        const ref = p.reference ? esc(p.reference) : '—'
        if (!split) return p.reference ? ref : ''
        const method = esc(p.paymentMethod ?? '').replace(/_/g, ' ')
        return `${method} ${fmt(Number(p.amount ?? 0))} (${ref})`
      })
      .filter(Boolean)
      .join(split ? '<br />' : ', ') || '—'

  // Where the money came from: one block per payment method, so a split
  // payment lists each funding source. Mirrors the AP voucher's layout.
  const prettyMethod = (m: unknown) =>
    String(m ?? '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()) || '—'
  const sourceBlocks = payments
    .map((p) => {
      const rows: [string, string][] = [['Method', prettyMethod(p.paymentMethod)]]
      const bank = sourceOfFundLabel ?? p.bankAccount
      if (bank) rows.push(['Bank Account', bank])
      if (split) rows.push(['Amount', fmt(Number(p.amount ?? 0))])
      return `<div class="kv-group">${rows
        .map(
          ([k, v]) =>
            `<div class="kv"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`
        )
        .join('')}</div>`
    })
    .join('')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 16px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta { text-align: right; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .description { font-weight: 700; text-transform: uppercase; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; }
    tr.total-row td { font-weight: 700; }
    .section-label { font-weight: 700; margin: 24px 0 8px; color: #1e1b4b; }
    .kv { display: flex; gap: 16px; padding: 2px 0; }
    .kv .k { width: 128px; flex-shrink: 0; font-weight: 700; }
    .kv .v { color: #374151; }
    .kv-group + .kv-group { margin-top: 10px; padding-top: 10px; border-top: 1px solid #f3f4f6; }
    table.totals { margin: 12px 0 0 auto; width: auto; min-width: 280px; }
    table.totals td { border: 0; border-bottom: 1px solid #f3f4f6; text-align: right; padding: 5px 10px; }
    table.totals td:first-child { white-space: nowrap; }
    table.totals tr.grand td { border-top: 1px solid #999; border-bottom: 0; font-weight: 700; }
    .signatures { margin-top: 40px; display: flex; gap: 40px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    .ack { margin-top: 48px; text-align: center; }
    .ack-line { display: inline-block; border-bottom: 1px solid #333; width: 320px; margin: 0 4px; }
    .ack-line.short { width: 120px; }
    .ack-caption { margin-top: 4px; font-size: 11px; color: #666; text-align: center; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>${isLiquidation ? 'Cash Advance Liquidation' : 'Payment'}</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(e.payee) || '—'}</p>
        ${e.payeeAddress ? `<p class="party-address">${esc(e.payeeAddress)}</p>` : ''}
      </div>
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(e.expenseDate)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${reference}</p>
        ${
          e.payeeTin
            ? `<p class="meta-label">PAYEE'S TIN:</p><p class="meta-value">${esc(e.payeeTin)}</p>`
            : ''
        }
        <p class="meta-label">VOUCHER #</p>
        <p class="meta-value">${e.voucherNumber ? esc(e.voucherNumber) : '—'}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${
      paidFor.length
        ? `<p class="description">Payment for ${paidFor.map((n) => esc(n)).join(', ')}.</p>`
        : e.description
          ? `<p class="description">${esc(e.description)}</p>`
          : ''
    }

    ${sourceBlocks ? `<p class="section-label">Source of Funds</p>${sourceBlocks}` : ''}

    <p class="section-label">Account Details</p>
    <table>
      <thead>
        <tr><th>Account</th><th>Description</th><th class="right">Total</th></tr>
      </thead>
      <tbody>
        ${lines
          .map(
            (l) => `<tr>
          <td>${l.account ? esc(l.account) : '—'}</td>
          <td>${l.description ? esc(l.description) : ''}</td>
          <td class="right">${fmt(Number(l.total ?? 0))}</td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>
    <table class="totals">
      <tbody>
        ${
          isLiquidation
            ? `<tr class="grand"><td>${total < 0 ? 'Change returned' : 'Nothing to pay or return'}</td><td>${fmt(Math.abs(total))}</td></tr>`
            : withheld > 0
              ? `<tr><td>Amount</td><td>${fmt(Number(e.totalAmount ?? 0))}</td></tr>
        <tr><td>Less: withholding tax${withholdingCodes ? ` (${esc(withholdingCodes)})` : ''}</td><td>(${fmt(withheld)})</td></tr>
        <tr class="grand"><td>Net amount paid</td><td>${fmt(Number(e.netPayable ?? Number(e.totalAmount ?? 0) - withheld))}</td></tr>`
              : `<tr><td>Amount paid</td><td>${fmt(Number(e.totalAmount ?? 0))}</td></tr>
        <tr class="grand"><td>Total</td><td>${fmt(Number(e.totalAmount ?? 0))}</td></tr>`
        }
      </tbody>
    </table>

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Prepared By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Certified By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Approved By:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <p class="ack">Acknowledged receipt of payment from ${esc(enterprise?.companyLegalName)}:</p>
    <p class="ack" style="margin-top:24px">
      <span class="ack-line"></span>/<span class="ack-line short"></span>
    </p>
    <p class="ack-caption">Printed Name and Signature / Date &amp; Time</p>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printExpenseVoucherDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildExpenseVoucherHtml(data))
  win.document.close()
}

/**
 * Employee Cash Loan voucher — same letterhead/Account-table/signatures/
 * acknowledgment family as buildExpenseVoucherHtml (Scenario 52 revision 2:
 * this replaced a bespoke receipt-tape-style print with no company
 * letterhead). Adds a Disbursement line (method/bank/reference) and, below
 * the Account table, either the EMPLOYEE amortization Schedule or the OTHER
 * loan's Ledger (disbursement + payments, running balance) — the one thing
 * this document type needs that a plain payment voucher doesn't.
 */
export function buildEmployeeCashLoanVoucherHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const l = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v ? new Date(v as string).toLocaleDateString('en-PH', { timeZone: MANILA_TZ }) : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const prettyMethod = (m: unknown) =>
    String(m ?? '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()) || '—'

  const isOther = l.borrowerType === 'OTHER'
  const principal = Number(l.principal ?? 0)
  const totalInterest = Number(l.totalInterest ?? 0)
  const totalReceivable = Number(l.totalReceivable ?? 0)

  const accountRows = [
    `<tr><td>Loans to Officers and Employees</td><td>Principal</td><td class="right">${fmt(principal)}</td></tr>`,
    ...(totalInterest > 0
      ? [
          `<tr><td>Unearned Interest Income</td><td>Deferred interest</td><td class="right">${fmt(totalInterest)}</td></tr>`,
        ]
      : []),
  ].join('')

  const payments = (l.payments ?? []) as {
    paymentDate: string
    amount: number
    referenceNumber?: string | null
  }[]

  const addendumLabel = 'Ledger'
  const addendumHead =
    '<tr><th>Date</th><th>Description</th><th class="right">Amount</th><th class="right">Balance</th></tr>'
  const addendumRows = isOther
    ? (() => {
        let running = totalReceivable
        const rows = [
          `<tr><td>${fmtDate(l.loanDate)}</td><td>Loan disbursed</td><td class="right">${fmt(totalReceivable)}</td><td class="right">${fmt(running)}</td></tr>`,
        ]
        for (const p of payments) {
          running = Math.round((running - Number(p.amount)) * 100) / 100
          rows.push(
            `<tr><td>${fmtDate(p.paymentDate)}</td><td>${p.referenceNumber ? `Payment (${esc(p.referenceNumber)})` : 'Payment'}</td><td class="right">${fmt(Number(p.amount))}</td><td class="right">${fmt(running)}</td></tr>`
          )
        }
        return rows.join('')
      })()
    : ''

  return `<!DOCTYPE html><html><head><title>${esc(l.loanNumber)}</title><style>
    @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
    body { font-family: 'Poppins', Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; color: #1e1b4b; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 16px; }
    .info > div { flex: 1; }
    .info .meta { text-align: right; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; color: #1e1b4b; }
    .party-address { margin: 0; color: #374151; }
    .meta-label { font-weight: 700; margin: 0 0 2px; color: #1e1b4b; }
    .meta-value { margin: 0 0 12px; color: #374151; }
    .description { font-weight: 700; margin: 0 0 16px; }
    .section-label { font-weight: 700; margin: 24px 0 8px; color: #1e1b4b; }
    .kv { display: flex; gap: 16px; padding: 2px 0; }
    .kv .k { width: 128px; flex-shrink: 0; font-weight: 700; color: #1e1b4b; }
    .kv .v { color: #374151; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d1d5db; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f3f4f6; text-align: left; font-weight: 700; color: #1e1b4b; }
    td.right, th.right { text-align: right; }
    .totals { margin: 12px 0 0 auto; width: 280px; }
    .totals td { border: 0; border-bottom: 1px solid #f3f4f6; text-align: right; padding: 5px 10px; }
    .totals tr.grand td { border-top: 1px solid #9ca3af; border-bottom: 0; font-weight: 700; }
    .signatures { margin-top: 40px; display: flex; gap: 40px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    .ack { margin-top: 48px; text-align: center; }
    .ack-line { display: inline-block; border-bottom: 1px solid #333; width: 320px; margin: 0 4px; }
    .ack-line.short { width: 120px; }
    .ack-caption { margin-top: 4px; font-size: 11px; color: #666; text-align: center; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Employee Cash Loan</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="party-name">${esc(l.borrowerLabel) || '—'}</p>
        ${isOther ? '<p class="party-address">Others (non-employee)</p>' : ''}
      </div>
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(l.loanDate)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${l.referenceNumber ? esc(l.referenceNumber) : '—'}</p>
        <p class="meta-label">LOAN #</p>
        <p class="meta-value">${esc(l.loanNumber)}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${l.note ? `<p class="description">${esc(l.note)}</p>` : ''}

    <p class="section-label" style="margin-top:20px">Source of Funds</p>
    <div class="kv"><span class="k">Method</span><span class="v">${esc(prettyMethod(l.disbursementMethod))}</span></div>
    ${l.bankAccountName ? `<div class="kv"><span class="k">Bank / Cash Account</span><span class="v">${esc(l.bankAccountName)}</span></div>` : ''}
    ${l.referenceNumber ? `<div class="kv"><span class="k">Reference</span><span class="v">${esc(l.referenceNumber)}</span></div>` : ''}

    <p class="section-label">Account Details</p>
    <table>
      <thead>
        <tr><th>Account</th><th>Description</th><th class="right">Total</th></tr>
      </thead>
      <tbody>${accountRows}</tbody>
    </table>
    <table class="totals">
      <tbody>
        <tr class="grand"><td>Total Amount Receivable</td><td>${fmt(totalReceivable)}</td></tr>
      </tbody>
    </table>

    ${
      addendumRows
        ? `<p class="section-label">${addendumLabel}</p>
    <table>
      <thead>${addendumHead}</thead>
      <tbody>${addendumRows}</tbody>
    </table>`
        : ''
    }

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">${isOther ? 'Borrower' : 'Employee'} Signature:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Cashier Signature:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <p class="ack">Acknowledged receipt of loan proceeds from ${esc(enterprise?.companyLegalName)}:</p>
    <p class="ack" style="margin-top:24px">
      <span class="ack-line"></span>/<span class="ack-line short"></span>
    </p>
    <p class="ack-caption">Printed Name and Signature / Date &amp; Time</p>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printEmployeeCashLoanVoucherDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildEmployeeCashLoanVoucherHtml(data))
  win.document.close()
}

/**
 * Scenario 61 — the Inter-Account Transfer voucher. Same letterhead/
 * signature family as buildExpenseVoucherHtml() above; the body is the one
 * thing a transfer has that an expense doesn't: a From and a To account,
 * each with its own amount leg, instead of a payee and N expense lines.
 *
 * The client's mark-up (2026-10-12): no From/To block up top (the table's
 * two legs already say it), no Clearing Date (a back-end field, not paper),
 * and no "Journal entry" footnote.
 */
export function buildInterAccountTransferVoucherHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const t = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  // Zero-padded MM/DD/YYYY, same as the expense voucher's paper original.
  const fmtDate = (v: unknown) =>
    v
      ? new Date(v as string).toLocaleDateString('en-US', {
          timeZone: MANILA_TZ,
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
        })
      : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  type Bank = { name?: string; bankName?: string; accountNumber?: string; accountType?: string }
  const source = (t.source ?? {}) as Bank
  const destination = (t.destination ?? {}) as Bank
  const amount = Number(t.amount ?? 0)
  // Scenario 72 — a voided transfer still prints (the paper trail stays whole),
  // stamped VOID with the reason so nobody books it by mistake.
  // Scenario 72 Part 6 — shown only when the transfer is tagged with a branch.
  const branch = (t.branch ?? null) as { name?: string } | null
  const isVoid = t.status === 'VOID'
  const bankLine = (b: Bank) =>
    [b.bankName, b.accountNumber ? `Acct # ${b.accountNumber}` : null, b.accountType]
      .filter(Boolean)
      .map((v) => esc(v))
      .join(' · ')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 16px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta { text-align: right; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .description { font-weight: 700; text-transform: uppercase; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; }
    .sub { color: #666; font-size: 11.5px; }
    .void-banner { border: 2px solid #b91c1c; color: #b91c1c; padding: 8px 14px; margin: 0 0 16px; font-weight: 700; }
    .void-banner span { display: block; font-weight: 400; margin-top: 2px; }
    tr.total-row td { font-weight: 700; }
    .signatures { margin-top: 40px; display: flex; gap: 40px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Inter-Account Transfer${isVoid ? ' — VOID' : ''}</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(t.date)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${t.reference ? esc(t.reference) : '—'}</p>
        <p class="meta-label">VOUCHER #</p>
        <p class="meta-value">${esc(t.transferNumber)}</p>
        ${
          branch?.name
            ? `<p class="meta-label">Branch / Location</p>
        <p class="meta-value">${esc(branch.name)}</p>`
            : ''
        }
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    ${
      isVoid
        ? `<div class="void-banner">VOID — journal entry reversed${t.voidedAt ? ` on ${fmtDate(t.voidedAt)}` : ''}${t.voidReason ? `<span>Reason: ${esc(t.voidReason)}</span>` : ''}</div>`
        : ''
    }
    ${t.description ? `<p class="description">${esc(t.description)}</p>` : ''}

    <table>
      <thead>
        <tr><th>Account</th><th>Description</th><th class="right">Debit</th><th class="right">Credit</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${esc(destination.name)}<div class="sub">${bankLine(destination)}</div></td>
          <td>Transfer in from ${esc(source.name)}</td>
          <td class="right">${fmt(amount)}</td>
          <td class="right"></td>
        </tr>
        <tr>
          <td>${esc(source.name)}<div class="sub">${bankLine(source)}</div></td>
          <td>Transfer out to ${esc(destination.name)}</td>
          <td class="right"></td>
          <td class="right">${fmt(amount)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2">Total</td>
          <td class="right">${fmt(amount)}</td>
          <td class="right">${fmt(amount)}</td>
        </tr>
      </tbody>
    </table>

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Prepared By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Certified By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Approved By:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printInterAccountTransferVoucherDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildInterAccountTransferVoucherHtml(data))
  win.document.close()
}

/**
 * Scenario 61 Part C — a Journal Voucher for any posted journal entry: the
 * bank adjusting entry and unidentified bank credit vouchers the client asked
 * for (each with its Voucher Control No.), and a reprint from any entry's
 * detail page. Same letterhead/signature family as the expense and
 * inter-account transfer vouchers above; the body is the entry's own
 * Account / Description / Debit / Credit lines.
 */
export function buildJournalVoucherHtml(data: unknown, title = 'Journal Voucher'): string {
  const doc = data as PrintDocumentEnvelope
  const e = doc.document as Record<string, unknown>
  const enterprise = doc.enterprise
  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 })
  const fmtDate = (v: unknown) =>
    v
      ? new Date(v as string).toLocaleDateString('en-US', {
          timeZone: MANILA_TZ,
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
        })
      : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  const lines = (e.lines ?? []) as {
    account?: string | null
    description?: string | null
    debit?: number
    credit?: number
  }[]
  const cell = (n?: number) => (n ? fmt(Number(n)) : '')

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .info { display: flex; gap: 28px; margin-bottom: 16px; }
    .info > div { flex: 1; }
    .info .enterprise { border-left: 1px solid #ccc; padding-left: 28px; }
    .party-name { font-weight: 700; margin: 0 0 4px; }
    .party-address { margin: 0; color: #333; }
    .meta { text-align: right; }
    .meta-label { font-weight: 700; margin: 0 0 2px; }
    .meta-value { margin: 0 0 12px; }
    .description { font-weight: 700; text-transform: uppercase; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 7px 10px; font-size: 12.5px; }
    th { background: #f5f5f5; text-align: left; font-weight: 700; }
    td.right, th.right { text-align: right; }
    tr.total-row td { font-weight: 700; }
    .signatures { margin-top: 40px; display: flex; gap: 40px; }
    .sig-block { flex: 1; }
    .sig-label { font-weight: 700; margin: 0 0 32px; }
    .sig-line { border-bottom: 1px solid #333; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>${esc(title)}</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    <div class="info">
      <div class="party">
        <p class="meta-label">Particulars</p>
        <p class="party-address">${esc(e.description) || '—'}</p>
        ${e.sourceDocumentNo ? `<p class="meta-label" style="margin-top:12px">Source</p><p class="party-address">${esc(e.sourceDocumentNo)}</p>` : ''}
      </div>
      <div class="meta">
        <p class="meta-label">Date</p>
        <p class="meta-value">${fmtDate(e.date)}</p>
        <p class="meta-label">Reference</p>
        <p class="meta-value">${e.reference ? esc(e.reference) : '—'}</p>
        <p class="meta-label">VOUCHER CONTROL NO.</p>
        <p class="meta-value">${e.voucherControlNo ? esc(e.voucherControlNo) : '—'}</p>
      </div>
      <div class="enterprise">
        <p class="party-name">${esc(enterprise?.companyLegalName)}</p>
        <p class="party-address">${esc(enterprise?.address) || '—'}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr><th>Account</th><th>Description</th><th class="right">Debit</th><th class="right">Credit</th></tr>
      </thead>
      <tbody>
        ${lines
          .map(
            (l) => `<tr>
          <td>${l.account ? esc(l.account) : '—'}</td>
          <td>${l.description ? esc(l.description) : ''}</td>
          <td class="right">${cell(l.debit)}</td>
          <td class="right">${cell(l.credit)}</td>
        </tr>`
          )
          .join('')}
        <tr class="total-row">
          <td colspan="2">Total</td>
          <td class="right">${fmt(Number(e.totalDebit ?? 0))}</td>
          <td class="right">${fmt(Number(e.totalCredit ?? 0))}</td>
        </tr>
      </tbody>
    </table>

    <div class="signatures">
      <div class="sig-block">
        <p class="sig-label">Prepared By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Certified By:</p>
        <div class="sig-line"></div>
      </div>
      <div class="sig-block">
        <p class="sig-label">Approved By:</p>
        <div class="sig-line"></div>
      </div>
    </div>

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printJournalVoucherDocument(data: unknown, title?: string): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildJournalVoucherHtml(data, title))
  win.document.close()
}

/**
 * The Collection Receipt as the customer receives it.
 *
 * A receipt records MONEY RECEIVED, so every figure here is about the
 * payment: what was collected, how, against which invoice, and the balance
 * it leaves. The invoice total appears only as context for that balance —
 * printing it as the document's own total (which this did, via the shared
 * account-table layout) makes a ₱2,600 collection read as a ₱12,597.31 one.
 *
 * Deliberately NOT the account-table shape buildARInvoiceHtml() uses: that
 * one prints a receivable being billed, this one prints cash taken in. They
 * looked identical before, which is precisely what made them confusable.
 */
export function buildCollectionReceiptHtml(data: unknown): string {
  const doc = data as PrintDocumentEnvelope
  const r = doc.document as Record<string, unknown>
  const customer = r.customer as { name?: string; address?: string; taxId?: string } | undefined
  const enterprise = doc.enterprise

  const fmt = (n: number) =>
    n.toLocaleString('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 })
  const longDate = (v: unknown) =>
    v
      ? new Date(v as string).toLocaleDateString('en-PH', {
          timeZone: MANILA_TZ,
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '—'
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

  const amountReceived = Number(r.amountReceived ?? 0)
  // A receipt combined from several applications (one payment across several
  // dues) settles several invoices, each with its own running balance — so it
  // gets a per-invoice APPLIED TO list and no single account summary.
  const lines = r.lines as { accountLine: string; amount: number }[] | undefined
  const grouped = !!lines && lines.length > 0

  const row = (label: string, value: string) =>
    `<div class="row"><span class="label">${esc(label)}</span><span class="value">${value}</span></div>`
  const section = (title: string, body: string) =>
    `<div class="section"><p class="section-title">${esc(title)}</p>${body}</div>`

  const paymentDetails = [
    r.paymentType ? row('Payment Type', esc(r.paymentType)) : '',
    row('Amount Received', fmt(amountReceived)),
    row('Payment Method', esc(r.method) || '—'),
    row('Reference No.', esc(r.reference || r.receiptNumber) || '—'),
    Number(r.withholdingAmount ?? 0) > 0
      ? row('Withholding (2307)', fmt(Number(r.withholdingAmount)))
      : '',
    Number(r.rebateAmount ?? 0) > 0 ? row('Rebate applied', fmt(Number(r.rebateAmount))) : '',
    Number(r.vipCouponAmount ?? 0) > 0
      ? row('VIP Coupon applied', fmt(Number(r.vipCouponAmount)))
      : '',
    Number(r.penaltyAmount ?? 0) > 0 ? row('Late Payment', fmt(Number(r.penaltyAmount))) : '',
  ].join('')

  const appliedTo = grouped
    ? lines!.map((l) => row(l.accountLine, fmt(l.amount))).join('')
    : [
        row('AR Invoice', esc(r.invoiceNumber) || '—'),
        r.invoiceAmount != null ? row('Invoice Amount', fmt(Number(r.invoiceAmount))) : '',
        // Only when captured at checkout — an always-empty line trains people
        // to stop reading it.
        r.relatedDeliveryReceipt ? row('Related DO', esc(r.relatedDeliveryReceipt)) : '',
        r.relatedSalesInvoice ? row('Sales Invoice', esc(r.relatedSalesInvoice)) : '',
      ].join('')

  const accountSummary =
    !grouped && r.previousBalance != null && r.remainingBalance != null
      ? section(
          'Account Summary',
          [
            r.invoiceAmount != null ? row('Invoice Amount', fmt(Number(r.invoiceAmount))) : '',
            row('Previous Balance', fmt(Number(r.previousBalance))),
            row('Amount Received', fmt(amountReceived)),
            `<div class="row grand"><span>Remaining Balance</span><span class="value">${fmt(Number(r.remainingBalance))}</span></div>`,
          ].join('')
        )
      : ''

  return `<!DOCTYPE html><html><head><title>${esc(doc.documentNumber)}</title><style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #111; font-size: 13px; }
    h1 { font-size: 26px; margin: 0; text-transform: uppercase; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
    .brand-logo { height: 160px; width: auto; object-fit: contain; }
    .row { display: flex; justify-content: space-between; gap: 24px; padding: 3px 0; }
    .label { color: #444; }
    .value { text-align: right; font-weight: 600; }
    .section { border-top: 1px solid #ccc; margin-top: 14px; padding-top: 10px; }
    .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; margin: 0 0 6px; }
    .row.grand { border-top: 1px solid #ccc; margin-top: 6px; padding-top: 6px; font-weight: 700; }
    .received { border-top: 1px solid #ccc; margin-top: 14px; padding-top: 10px; display: flex; justify-content: space-between; gap: 24px; font-weight: 700; }
    .received .amount { font-size: 15px; }
    .words { margin: 4px 0 0; font-style: italic; color: #444; font-size: 12px; }
    .footer { border-top: 1px solid #ccc; margin-top: 22px; padding-top: 10px; font-size: 11px; color: #666; }
    @media print { body { padding: 0; } button { display: none; } }
  </style></head><body>
    <div class="top">
      <h1>Collection Receipt</h1>
      <img class="brand-logo" src="${window.location.origin}/nig-logo.png" alt="NIG logo" />
    </div>

    ${row('Customer', esc(customer?.name) || '—')}
    ${row('Receipt No.', esc(r.receiptNumber || doc.documentNumber) || '—')}
    ${row('Date', longDate(r.paymentDate))}

    ${section('Payment Details', paymentDetails)}
    ${section('Applied To', appliedTo)}
    ${accountSummary}

    <div class="received">
      <span>Amount Received</span>
      <span class="value amount">${fmt(amountReceived)}</span>
    </div>
    ${r.amountInWords ? `<p class="words">${esc(r.amountInWords)}</p>` : ''}

    ${
      enterprise?.companyLegalName
        ? `<p class="footer">${esc(enterprise.companyLegalName)}${enterprise.address ? ` &middot; ${esc(enterprise.address)}` : ''}</p>`
        : ''
    }

    <button onclick="window.print()" style="margin:16px 0;padding:6px 16px;background:#6d28d9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:13px">Print</button>
  </body></html>`
}

export function printCollectionReceiptDocument(data: unknown): void {
  const win = window.open('', '_blank', 'width=950,height=750')
  if (!win) return
  win.document.write(buildCollectionReceiptHtml(data))
  win.document.close()
}

// Scenario 57 — Acknowledgement Receipt has no HTML print builder here.
// AcknowledgementReceiptDetail.tsx renders the letterhead sheet directly
// (twice — Acknowledgement Receipt and, per developer decision 2026-09-21,
// a second "Collection Receipt"-titled copy of the same data below it) and
// downloads each with downloadElementAsPdf() (src/libs/print/htmlToPdf.ts)
// for a real .pdf file, rather than the window.open()+window.print() "Save
// as PDF" pattern every other document builder in this file uses.
