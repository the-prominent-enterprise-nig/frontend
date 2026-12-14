/** The printed Credit / Debit Memo for an installment account. */
import type { AccountMemoRecord } from '@/src/schema/crm/account-adjustment'

export interface AccountMemoHeader {
  customerName: string
  address: string | null
  accountNumber: string
  saleReference: string | null
}

const esc = (value: string): string => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const peso = (n: number): string =>
  `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Manila',
  })

const STYLE = `
  body { font-family: Arial, sans-serif; color: #111; padding: 32px; font-size: 13px; }
  h1 { margin: 0 0 4px; font-size: 20px; text-transform: uppercase; }
  .meta { display: flex; justify-content: space-between; gap: 24px; margin: 20px 0; }
  .meta div { line-height: 1.7; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #555; padding: 7px 9px; text-align: left; }
  .amount { text-align: right; width: 160px; }
  .signs { display: flex; justify-content: space-between; gap: 32px; margin-top: 64px; }
  .signs div { flex: 1; border-top: 1px solid #111; padding-top: 6px; text-align: center; }
`

export function buildAccountMemoHtml(memo: AccountMemoRecord, header: AccountMemoHeader): string {
  const title = memo.kind === 'CM' ? 'Credit Memo' : 'Debit Memo'
  const rows = memo.lines
    .map((l) => `<tr><td>${esc(l.particulars)}</td><td class="amount">${peso(l.amount)}</td></tr>`)
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(memo.memoNumber)}</title>
<style>${STYLE}</style></head><body>
<h1>${title}</h1>
<div class="meta">
  <div>
    <strong>${esc(header.customerName)}</strong><br>
    ${esc(header.address ?? '')}<br>
    Account: ${esc(header.accountNumber)}<br>
    Invoice no.: ${esc(header.saleReference ?? '—')}
  </div>
  <div>
    Memo no.: <strong>${esc(memo.memoNumber)}</strong><br>
    Date: ${day(memo.memoDate)}<br>
    Reason: ${esc(memo.reason ?? '—')}
  </div>
</div>
<table>
  <thead><tr><th>Particulars</th><th class="amount">Amount</th></tr></thead>
  <tbody>${rows}
    <tr><th>Total</th><th class="amount">${peso(memo.amount)}</th></tr>
  </tbody>
</table>
<div class="signs"><div>Prepared by</div><div>Approved by</div><div>Received by</div></div>
<script>window.onload = function () { window.print() }</script>
</body></html>`
}

export function printAccountMemo(memo: AccountMemoRecord, header: AccountMemoHeader): void {
  const win = window.open('', '_blank', 'width=850,height=700')
  if (!win) return
  win.document.write(buildAccountMemoHtml(memo, header))
  win.document.close()
}
