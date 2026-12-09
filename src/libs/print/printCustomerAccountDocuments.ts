import { MANILA_TZ, manilaToday } from '@/src/libs/format/manila-date'
import type { Customer, CustomerAccountSummary } from '@/src/schema/crm/types'

// Statement of Account / Demand Letter — printed from a customer's Active
// accounts card (ticket, 2026-12-09). Same window-and-print approach as
// printDeliveryReceipt.ts. Both documents cover every account passed in,
// combined into one printout (not one per account) — confirmed with the
// client. Account-level detail is summary-only: no itemized payment history
// (CR#s, "less payment" lines), which is beyond what this pass covers.

/** The client's own printed letterhead and payment channels (reference
 * screenshots, 2026-12-09). Edit here if these change; nothing else in the
 * app reads them. */
const COMPANY = {
  name: 'NIG MARKETING',
  tagline: 'appliance · furniture · aircon · computer',
  legalName: 'NIG Marketing Corporation',
  addressLine: 'Mabini Street, Iloilo City 5000',
  /** Same address, without the zip — how the Demand Letter's body paragraph
   * gives it (the letterhead block above it keeps the zip). */
  addressShort: 'Mabini Street, Iloilo City',
  branchAddressLine: '#32 Mabini St., Iloilo City',
  phone: 'Tel. No. 336-2961',
  branchPhone: '336-2961 to 63',
  email: 'cic.ar.nigmktg@gmail.com',
  contactNumbers: ['09686852813', '09173030344'],
}

const BANK_ACCOUNTS: { bank: string; label: string; value: string }[] = [
  { bank: 'BPI', label: 'Account no.', value: '9225-8098-92' },
  { bank: 'BDO', label: 'Account no.', value: '003380008973' },
  { bank: 'Metrobank', label: 'Account no.', value: '299-7-29950831-1' },
]
const GCASH_ACCOUNT_NAME = 'NIG MARKETING'
const PALAWAN_ACCOUNT_NAME = 'NIG MARKETING CORPORATION'
const PALAWAN_ACCOUNT_NO = '0917-3030344'

const esc = (v: unknown): string =>
  String(v ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!
  )

const num = (v: unknown): number => Number(v ?? 0) || 0
const round2 = (n: number): number => Math.round(n * 100) / 100

const fmtPeso = (v: unknown): string =>
  num(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const fmtDate = (v: unknown): string =>
  v
    ? new Date(v as string).toLocaleDateString('en-US', {
        month: '2-digit',
        day: '2-digit',
        year: 'numeric',
        timeZone: MANILA_TZ,
      })
    : '—'

const BASE_CSS = `
  * { box-sizing: border-box; }
  /* Extra top padding on screen only — clears the fixed Print button (top:
     20px, ~36px tall), which otherwise overlaps the SOA's right-aligned
     brand block. Printing drops back to the plain 36px via @media print
     below, since the button itself is hidden there. */
  body { font-family: Poppins, Arial, sans-serif; color: #17171c; padding: 64px 44px 36px; font-size: 12.5px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; }
  h1 { font-size: 22px; font-weight: 700; margin: 0; color: #1f2a5c; }
  .brand { text-align: right; font-size: 11px; color: #3d3d4a; line-height: 1.5; }
  .brand b { font-size: 15px; color: #b42318; }
  .brand .tagline { color: #1f4e9c; }
  .brand .addr { color: #17171c; margin-top: 6px; }
  .rule { border: 0; border-top: 2px solid #1f4e9c; margin: 14px 0 18px; }
  .meta { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
  .meta b { font-size: 13.5px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th, td { border: 1px solid #c9c9d3; padding: 7px 9px; text-align: left; }
  th { background: #eef0f6; font-weight: 700; font-size: 11px; text-transform: uppercase; }
  td.r, th.r { text-align: right; }
  td.c, th.c { text-align: center; }
  tr.subtotal td { background: #eef0f6; font-weight: 700; }
  td.term { color: #1f4e9c; }
  td.date-cell { font-weight: 700; }
  .totals-table { width: 340px; margin-left: auto; margin-top: 14px; }
  .totals-table td { border: none; padding: 3px 0; }
  .totals-table td.r { font-weight: 600; }
  .totals-table tr.grand td { border-top: 2px solid #17171c; padding-top: 7px; font-weight: 700; font-size: 13.5px; }
  .totals-table tr.grand td.r { background: #fde047; padding: 4px 8px; }
  .penalty { color: #b42318; }
  .note { margin-top: 20px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 6px; padding: 10px 14px; font-size: 11.5px; color: #7c2d12; }
  .reminder { margin-top: 24px; font-size: 11.5px; }
  .reminder p { margin: 4px 0 0 24px; font-style: italic; color: #b42318; }
  .channels { margin-top: 18px; display: flex; gap: 56px; flex-wrap: wrap; font-size: 11.5px; }
  .channels .head { text-decoration: underline; font-weight: 700; color: #b42318; margin-bottom: 4px; }
  .channels .head.second { margin-top: 10px; }
  .verify { margin-top: 10px; font-size: 11px; color: #5b21b6; font-style: italic; }
  .soa-sigs { display: flex; gap: 60px; margin-top: 40px; }
  .soa-sigs .col { flex: 1; }
  .soa-sigs .line { border-top: 1px solid #17171c; width: 220px; margin-top: 40px; }
  .soa-sigs b { display: block; margin-top: 4px; font-size: 12.5px; }
  .soa-sigs .caption { margin-top: 4px; font-size: 11px; color: #5b5b6b; }
  .sigs { display: flex; gap: 28px; margin-top: 44px; }
  .sig { flex: 1; text-align: center; border-top: 1px solid #17171c; padding-top: 6px; }
  .sig b { display: block; font-size: 12.5px; }
  .sig span { font-size: 10.5px; color: #5b5b6b; }
  .print-btn { position: fixed; top: 20px; right: 24px; padding: 7px 18px; background: #5b21b6; color: #fff; border: 0; border-radius: 6px; cursor: pointer; font-size: 13px; box-shadow: 0 2px 6px rgba(0,0,0,.2); z-index: 1000; }
  /* Demand Letter — a formal centered letterhead, distinct from the SOA's
     colored-title one, matching the client's own printed form. */
  .letter-header { text-align: center; }
  .letter-header h1 { margin: 0; font-size: 17px; font-weight: 700; color: #17171c; }
  .letter-header p { margin: 2px 0 0; font-size: 11.5px; font-style: italic; color: #3d3d4a; }
  .letter-date { text-align: right; font-style: italic; font-weight: 700; margin: 22px 0 18px; }
  .letter-addressee { margin-bottom: 16px; }
  .letter-addressee b { display: block; }
  .letter-body { padding-left: 40px; }
  .letter-sig-block { margin-top: 56px; width: 260px; }
  .letter-sig-block .line { border-top: 1px solid #17171c; margin-bottom: 6px; }
  .letter-sig-block b { display: block; font-size: 12.5px; }
  .letter-sig-block span { font-size: 11px; color: #5b5b6b; }
  .letter-received-line { margin-top: 36px; width: 260px; border-top: 1px solid #17171c; }
  @page { size: A4; margin: 0; }
  @media print {
    body { padding: 14mm 16mm; }
    .print-btn { display: none; }
  }
`

function letterhead(title: string): string {
  return `<div class="top">
    <h1>${esc(title)}</h1>
    <div class="brand">
      <b>${esc(COMPANY.name)}</b>
      <div class="tagline">${esc(COMPANY.tagline)}</div>
      <div class="addr">${esc(COMPANY.branchAddressLine)}<br/>${esc(COMPANY.branchPhone)}<br/>${esc(COMPANY.email)}</div>
    </div>
  </div>
  <hr class="rule" />`
}

function customerMeta(customer: Customer, asOfLabel: string, accountCount?: number): string {
  const idLabel =
    customer.customerType === 'employee' && customer.employeeNumber === customer.customerCode
      ? 'Employee ID'
      : 'Customer ID'
  return `<div class="meta">
    <div>
      <b>${esc(customer.name)}</b><br/>
      ${customer.address ? `${esc(customer.address)}<br/>` : ''}
      ${idLabel}: ${esc(customer.customerCode)}${accountCount ? ` · ${accountCount} active ${accountCount === 1 ? 'account' : 'accounts'}` : ''}
    </div>
    <div style="text-align:right;font-weight:700">${esc(asOfLabel)}</div>
  </div>`
}

function paymentChannels(): string {
  return `<div class="channels">
    <div>
      <div class="head">Bank transfer</div>
      ${BANK_ACCOUNTS.map(
        (a) => `<div>${esc(a.bank)} ${esc(a.label)}: <b>${esc(a.value)}</b></div>`
      ).join('')}
    </div>
    <div>
      <div class="head">Gcash Biller</div>
      <div>Account name: <b>${esc(GCASH_ACCOUNT_NAME)}</b></div>
      <div class="head second">Palawan</div>
      <div>Account name: <b>${esc(PALAWAN_ACCOUNT_NAME)}</b></div>
      <div>Account No.: <b>${esc(PALAWAN_ACCOUNT_NO)}</b></div>
    </div>
  </div>
  <p class="verify">*Send Proof of Payment via Messenger 'NIG Marketing Appliance &amp; Furniture' or 'Secretarial Iloilo' Facebook account for payment verification.</p>`
}

function openWindow(html: string): void {
  const win = window.open('', '_blank', 'width=1000,height=800')
  if (!win) return
  win.document.write(html)
  win.document.close()
}

function page(title: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${esc(title)}</title><style>${BASE_CSS}</style></head><body>
    ${body}
    <button class="print-btn" onclick="window.print()">Print</button>
  </body></html>`
}

// ─── Statement of Account ──────────────────────────────────────────────────

/** "Mr./Ms. <Last name>" only makes sense addressed to a person — a business
 * or institution customer (or one whose name wasn't split into parts) gets
 * addressed by its name instead, with no Mr./Ms. prefix. */
function demandSalutation(customer: Customer): string {
  const isPerson =
    customer.customerType === 'individual' ||
    customer.customerType === 'employee' ||
    customer.customerType === 'self_employed'
  if (isPerson && customer.lastName) return `Mr./Ms. ${customer.lastName}`
  return customer.name
}

/** "SALA SET, LED TV and SALA SET" — plain join reads as a bare list; the
 * reference letter always closes it with "and" before the last item. */
function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** One CustomerAccountSummary.paymentLines row, as the SOA's own wording:
 * "Less payment: <ref> <date> (Down payment)", "Prior payments (not
 * itemized)", "CR# <ref> <date>" — a label this pass has no dedicated
 * wording for (a rebate, an early-settlement credit) falls back to its raw
 * ledger description. */
function paymentLineLabel(line: CustomerAccountSummary['paymentLines'][number]): string {
  switch (line.kind) {
    case 'down_payment':
      return `Less payment: ${line.ref ?? ''} ${fmtDate(line.date)} (Down payment)`.trim()
    case 'prior_unitemized':
      return 'Prior payments (not itemized)'
    case 'payment':
      return `CR# ${line.ref ?? ''} ${fmtDate(line.date)}`.trim()
    default:
      return [line.label, line.ref, line.date ? fmtDate(line.date) : null].filter(Boolean).join(' ')
  }
}

/** One account's full itemized block: the header row (date/invoice/unit/
 * amount/balance), its Model/Down/Monthly/Term particulars, every payment
 * line, then a bold TOTAL PAYMENTS row. TOTAL PAYMENTS is totalPrice less
 * currentBalance — not a sum of the payment lines — so it always agrees
 * with the Balance already shown, even if a credit this pass doesn't have
 * its own wording for (kind 'other') is missing from the list above it. */
function accountItemizedRows(a: CustomerAccountSummary): string {
  const totalPayments = round2(a.totalPrice - a.currentBalance)
  // The contract's own terms (Model/Down/Monthly/Term) read left, flush with
  // "One (1) unit…" above them; what's actually been paid against it —
  // every payment line and the TOTAL PAYMENTS label — reads right, matching
  // the client's own printed form.
  const particularRow = (particulars: string, payment?: number) =>
    `<tr><td></td><td></td><td>${particulars}</td><td class="r"></td><td class="r">${payment != null ? fmtPeso(payment) : ''}</td><td class="r"></td></tr>`
  const paymentRow = (particulars: string, payment?: number) =>
    `<tr><td></td><td></td><td class="r">${particulars}</td><td class="r"></td><td class="r">${payment != null ? fmtPeso(payment) : ''}</td><td class="r"></td></tr>`

  return `<tr>
      <td class="mono date-cell">${fmtDate(a.saleDate)}</td>
      <td class="mono">SI#${esc(a.invoiceNumber)}</td>
      <td>One (1) unit ${esc(a.unitLabel)}</td>
      <td class="r">${fmtPeso(a.totalPrice)}</td>
      <td class="r"></td>
      <td class="r">${fmtPeso(a.currentBalance)}</td>
    </tr>
    ${a.unitDescription ? particularRow(`Model: ${esc(a.unitDescription)}`) : ''}
    ${particularRow(`Down: P ${fmtPeso(a.downPayment)}`)}
    ${particularRow(`Monthly: P ${fmtPeso(a.monthlyInstallment)}`)}
    <tr><td></td><td></td><td class="term">Term: ${a.termMonths} months</td><td class="r"></td><td class="r"></td><td class="r"></td></tr>
    ${a.paymentLines.map((l) => paymentRow(esc(paymentLineLabel(l)), l.amount)).join('')}
    <tr class="subtotal"><td></td><td></td><td class="r">TOTAL PAYMENTS</td><td class="r"></td><td class="r">${fmtPeso(totalPayments)}</td><td class="r"></td></tr>`
}

/**
 * One combined Statement of Account covering every active account passed
 * in, matching the client's own printed form: each account's full itemized
 * history (down payment, every dated payment with its OR/CR#, an imported
 * account's pre-import lump sum), a Summary by account table, the combined
 * Amount Due / penalty / Total Due, a reminder note and the payment
 * channels.
 */
export function buildStatementOfAccountHtml(
  customer: Customer,
  accounts: CustomerAccountSummary[]
): string {
  const totalOutstanding = accounts.reduce((t, a) => t + a.currentBalance, 0)
  const totalAmountDue = accounts.reduce((t, a) => t + a.totalDue, 0)
  const totalPenalty = accounts.reduce((t, a) => t + a.penalty, 0)
  const totalDueWithPenalty = totalAmountDue + totalPenalty

  const itemizedRows = accounts.map(accountItemizedRows).join('')

  const summaryRows = accounts
    .map(
      (a) => `<tr>
        <td class="mono">SI#${esc(a.invoiceNumber)}</td>
        <td class="r">${fmtPeso(a.currentBalance)}</td>
        <td class="r">${fmtPeso(a.totalDue)}</td>
      </tr>`
    )
    .join('')

  const body = `<section>
    ${letterhead('Statement of Account')}
    ${customerMeta(
      customer,
      new Date().toLocaleDateString('en-US', {
        month: 'long',
        day: '2-digit',
        year: 'numeric',
        timeZone: MANILA_TZ,
      }),
      accounts.length
    )}
    <table>
      <thead><tr>
        <th>Date</th><th>NIG Invoice#</th><th>Particulars</th>
        <th class="r">Amount</th><th class="r">Payment</th><th class="r">Balance</th>
      </tr></thead>
      <tbody>${itemizedRows || '<tr><td colspan="6" style="text-align:center;color:#888">No active accounts.</td></tr>'}</tbody>
    </table>
    <p style="margin-top:22px">Thank you for your business.</p>
    <table>
      <thead><tr><th>Summary by account</th><th class="r">Outstanding balance</th><th class="r">Amount due</th></tr></thead>
      <tbody>
        ${summaryRows}
        <tr class="subtotal"><td>All accounts</td><td class="r">${fmtPeso(totalOutstanding)}</td><td class="r">${fmtPeso(totalAmountDue)}</td></tr>
      </tbody>
    </table>
    <table class="totals-table">
      <tr><td>Amount due</td><td class="r">${fmtPeso(totalAmountDue)}</td></tr>
      <tr><td class="penalty">Penalty (5% per due, 15+ days late)</td><td class="r penalty">${fmtPeso(totalPenalty)}</td></tr>
      <tr class="grand"><td>Total due as of ${esc(fmtDate(manilaToday()))}</td><td class="r">${fmtPeso(totalDueWithPenalty)}</td></tr>
    </table>
    <div class="reminder">
      <b>Reminder:</b>
      <p>If the amount stated above does not coincide with your records, please do not hesitate to inform us. You may call us using these numbers: ${COMPANY.contactNumbers.join(' or ')}</p>
    </div>
    ${paymentChannels()}
    <div class="soa-sigs">
      <div class="col">
        <p style="margin:0">Prepared by:</p>
        <div class="line"></div>
        <p class="caption">Accounts Receivable</p>
      </div>
      <div class="col">
        <p style="margin:0">Received By:</p>
        <div class="line"></div>
        <p class="caption">Signature Over Printed Name &amp; Date</p>
        <p style="margin-top:16px;font-size:11px">Contact No.: <span style="display:inline-block;width:140px;border-bottom:1px solid #17171c">&nbsp;</span></p>
      </div>
    </div>
  </section>`

  return page(`Statement of Account — ${customer.name}`, body)
}

export function printStatementOfAccount(
  customer: Customer,
  accounts: CustomerAccountSummary[]
): void {
  openWindow(buildStatementOfAccountHtml(customer, accounts))
}

// ─── Final Demand Letter ───────────────────────────────────────────────────

/**
 * One combined Final Demand covering every PAST-DUE active account (totalDue
 * > 0) — accounts current on their schedule carry nothing to demand and are
 * left off. Returns null when the customer has nothing overdue, so the
 * caller can disable the action instead of printing an empty demand.
 */
export function buildDemandLetterHtml(
  customer: Customer,
  accounts: CustomerAccountSummary[]
): string | null {
  const overdue = accounts.filter((a) => a.totalDue > 0)
  if (overdue.length === 0) return null

  const totalOverdue = overdue.reduce((t, a) => t + a.totalDue, 0)
  const totalOutstanding = overdue.reduce((t, a) => t + a.currentBalance, 0)
  const totalPenalty = overdue.reduce((t, a) => t + a.penalty, 0)
  const totalDemanded = totalOverdue + totalPenalty

  const rows = overdue
    .map(
      (a) => `<tr>
        <td class="mono">${esc(a.invoiceNumber)}</td>
        <td>${esc(a.unitLabel)}</td>
        <td class="r">${fmtPeso(a.totalDue)}</td>
        <td class="r">${fmtPeso(a.currentBalance)}</td>
      </tr>`
    )
    .join('')

  const unitList = joinWithAnd(overdue.map((a) => a.unitLabel))
  const salutation = demandSalutation(customer)
  // The signatory is whoever is assigned to collect on the account the
  // customer is most behind on, not a fixed name — different branches have
  // different collectors. Null (no line printed) when that account has none
  // assigned, e.g. an unbranched "OFFICE" account.
  const signatory = [...overdue].sort((a, b) => b.totalDue - a.totalDue)[0]?.collectorName ?? null
  const dateLabel = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric',
    timeZone: MANILA_TZ,
  })

  const body = `<section>
    <div class="letter-header">
      <h1>${esc(COMPANY.legalName)}</h1>
      <p>${esc(COMPANY.addressLine)}</p>
      <p>${esc(COMPANY.phone)}</p>
    </div>
    <p class="letter-date">${esc(dateLabel)}</p>
    <div class="letter-addressee">
      <b>${esc(customer.name)}</b>
      ${customer.address ? esc(customer.address) : ''}
    </div>
    <table>
      <thead><tr><th>Account</th><th>Unit</th><th class="r">Overdue</th><th class="r">Outstanding balance</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th>Total</th><th></th><th class="r">${fmtPeso(totalOverdue)}</th><th class="r">${fmtPeso(totalOutstanding)}</th></tr></tfoot>
    </table>
    <table class="totals-table">
      <tr><td class="penalty">Penalty (5% per due, 15+ days late)</td><td class="r penalty">${fmtPeso(totalPenalty)}</td></tr>
      <tr class="grand"><td>Total Amount Demanded</td><td class="r">${fmtPeso(totalDemanded)}</td></tr>
    </table>
    <h2 style="text-align:center;margin-top:28px;letter-spacing:1px">FINAL DEMAND</h2>
    <p>Dear ${esc(salutation)}:</p>
    <div class="letter-body">
      <p>This is to inform you that your outstanding account${overdue.length > 1 ? 's' : ''} for <u>${esc(unitList)}</u> listed above, amounting to <u>P ${fmtPeso(totalDemanded)}</u> in our favor, inclusive of penalty, have long been due and demandable.</p>
      <p>We have repeatedly made demands on you to pay the said account${overdue.length > 1 ? 's' : ''}, but until date, the same remain${overdue.length > 1 ? '' : 's'} unpaid.</p>
      <p>Kindly settle your said obligation${overdue.length > 1 ? 's' : ''} to ${esc(COMPANY.legalName)}, ${esc(COMPANY.addressShort)} within five (5) days from receipt hereof, otherwise, we shall refer your account${overdue.length > 1 ? 's' : ''} to our legal counsel for necessary legal actions to protect our interest.</p>
    </div>
    <p style="margin-top:24px">Very truly yours,</p>
    <p style="margin:0">${esc(COMPANY.legalName)}</p>
    <div class="letter-sig-block">
      <div class="line"></div>
      ${signatory ? `<b>${esc(signatory)}</b>` : ''}
      <span>Credit and Collection Manager</span>
    </div>
    <p style="margin-top:40px">Received by:</p>
    <div class="letter-received-line"></div>
    <p style="margin-top:20px;font-size:11px">Cc: Legal Counsel</p>
    <p style="margin:2px 0;font-size:11px">Files: File No. <span style="display:inline-block;width:160px;border-bottom:1px solid #17171c">&nbsp;</span></p>
    <p style="margin:0;font-size:11px">\\ Legal Notice 1</p>
  </section>`

  return page(`Final Demand — ${customer.name}`, body)
}

export function printDemandLetter(customer: Customer, accounts: CustomerAccountSummary[]): boolean {
  const html = buildDemandLetterHtml(customer, accounts)
  if (!html) return false
  openWindow(html)
  return true
}
