import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { fillStable, gotoReady } from './utils'

/**
 * Docket #106 — "filter invoices by type (cash or installment)" on POS →
 * Reports → Sales Reports → Sales Report, for reconciliation. A refund is
 * filed under its sale's invoice type (it used to be cash whatever the sale
 * was), so an installment sale and its refund net to nothing under the
 * Installment filter. Case IDs (IT-F##) match
 * DOCKET_106_SALES_REPORT_INVOICE_TYPE_IMPLEMENTATION.md.
 *
 * Sells two units of DOWELL STF3238 (on the WIP price list, stocked at Bago):
 * one for cash, one on an in-house plan, and refunds the plan with the
 * Transactions screen's own Refund button.
 */

const PREFIX = 'E2E D106'
const ITEM = 'STF3238'

type Unit = { itemId: string; itemName: string; serialNumberId: string; price: number }
type Report = { rows: Record<string, unknown>[] }

const manilaToday = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

let createdCustomerId: string | undefined

test.afterEach(async ({ page }) => {
  if (createdCustomerId) await page.request.delete(`/api/crm/customers/${createdCustomerId}`)
  createdCustomerId = undefined
})

async function json<T>(request: APIRequestContext, url: string): Promise<T> {
  const res = await request.get(url)
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as T
}

async function bagoSession(request: APIRequestContext): Promise<{ id: string; branchId: string }> {
  const branches = await json<{ data: { id: string; name: string }[] }>(
    request,
    '/api/branches?limit=200'
  )
  const branchId = branches.data.find((b) => b.name === 'Bago')!.id
  const terminals = await json<{ id: string; status: string }[]>(
    request,
    `/api/pos/terminals?branchId=${branchId}`
  )
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = await json<{ id: string }[]>(
    request,
    `/api/pos/sessions?terminalId=${terminal.id}&status=open`
  )
  if (open.length) return { id: open[0].id, branchId }
  const res = await request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return { id: ((await res.json()) as { id: string }).id, branchId }
}

/** Two in-stock units of the fan at Bago, priced as checkout prices them. */
async function twoUnits(request: APIRequestContext, branchId: string): Promise<Unit[]> {
  const found = await json<{ data: { id: string; itemId: string }[] }>(
    request,
    `/api/inventory/serial-numbers?branchIds=${branchId}&status=in_stock&search=${ITEM}&limit=50`
  )
  expect(found.data.length, `${ITEM} units in stock at Bago`).toBeGreaterThanOrEqual(2)
  const item = await json<{ id: string; name: string; sellingPrice: string }>(
    request,
    `/api/inventory/items/${found.data[0].itemId}`
  )
  const price = Number(item.sellingPrice) >= 100 ? Number(item.sellingPrice) : 1050
  return found.data.slice(-2).map((u) => ({
    itemId: item.id,
    itemName: item.name,
    serialNumberId: u.id,
    price,
  }))
}

async function customer(request: APIRequestContext, stamp: number) {
  const res = await request.post('/api/crm/customers', {
    data: {
      name: `${PREFIX} Buyer ${stamp}`,
      customerType: 'individual',
      phone: '09170001066',
      creditLimit: 500000,
      coMakers: [
        { name: `${PREFIX} Co-Maker`, relationship: 'Spouse', contactNumber: '09171110106' },
      ],
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const body = (await res.json()) as { id: string; coMakers: { id: string }[] }
  createdCustomerId = body.id
  return body
}

function saleLine(unit: Unit, extra: Record<string, unknown> = {}) {
  return {
    itemId: unit.itemId,
    itemName: unit.itemName,
    quantity: 1,
    unitPrice: unit.price,
    serialNumberId: unit.serialNumberId,
    ...extra,
  }
}

async function postSale(
  request: APIRequestContext,
  data: Record<string, unknown>
): Promise<string> {
  const res = await request.post('/api/pos/transactions', { data: { currency: 'PHP', ...data } })
  expect(res.ok(), await res.text()).toBeTruthy()
  return ((await res.json()) as { id: string }).id
}

/** An approved credit application for the unit, raised and decided through the API. */
async function approvedApplication(
  request: APIRequestContext,
  input: { branchId: string; customer: { id: string; coMakers: { id: string }[] }; unit: Unit }
): Promise<string> {
  const appRes = await request.post('/api/credit/applications', {
    data: {
      branchId: input.branchId,
      applicantCustomerId: input.customer.id,
      coMakerId: input.customer.coMakers[0].id,
      items: [{ itemId: input.unit.itemId }],
    },
  })
  expect(appRes.ok(), await appRes.text()).toBeTruthy()
  const app = (await appRes.json()) as { id: string; items: { id: string }[] }
  await request.patch(`/api/credit/applications/${app.id}/submit`)
  const after = await json<{ status: string }>(request, `/api/credit/applications/${app.id}`)
  if (after.status !== 'approved') {
    await request.post(`/api/credit/applications/${app.id}/investigation/start`)
    await request.post(`/api/credit/applications/${app.id}/investigation`, {
      data: { affordabilityOutcome: 'recommend_approve', notes: 'E2E fixture' },
    })
    const decided = await request.patch(`/api/credit/applications/${app.id}/decide`, {
      data: { approveItemIds: app.items.map((i) => i.id), declineItemIds: [] },
    })
    expect(decided.ok(), await decided.text()).toBeTruthy()
  }
  return app.id
}

/** A cash sale and an in-house installment sale, on the same customer. */
async function twoSales(request: APIRequestContext, stamp: number) {
  const session = await bagoSession(request)
  const [cashUnit, planUnit] = await twoUnits(request, session.branchId)
  const buyer = await customer(request, stamp)
  const si = {
    cash: `${PREFIX.replace(' ', '-')}-${stamp}-C`,
    plan: `${PREFIX.replace(' ', '-')}-${stamp}-I`,
  }
  await postSale(request, {
    sessionId: session.id,
    customerId: buyer.id,
    salesInvoiceNumber: si.cash,
    subtotal: cashUnit.price,
    totalAmount: cashUnit.price,
    lines: [saleLine(cashUnit)],
  })
  const terms = await json<
    { id: string; termMonths: number }[] | { data: { id: string; termMonths: number }[] }
  >(request, '/api/pos/financing-terms')
  const term = (Array.isArray(terms) ? terms : terms.data).find((t) => t.termMonths === 3)!
  const planId = await postSale(request, {
    sessionId: session.id,
    customerId: buyer.id,
    invoiceType: 'installment',
    salesInvoiceNumber: si.plan,
    financingTermId: term.id,
    creditApplicationId: await approvedApplication(request, {
      branchId: session.branchId,
      customer: buyer,
      unit: planUnit,
    }),
    subtotal: planUnit.price,
    totalAmount: planUnit.price,
    lines: [saleLine(planUnit, { downPayment: Math.round(planUnit.price * 0.25 * 100) / 100 })],
  })
  return { si, planId }
}

/** The Transactions screen's Refund button, then a manager's approval. */
async function refundWithTheButton(page: Page, si: string, saleId: string): Promise<void> {
  await gotoReady(page, '/pos/transactions')
  await fillStable(page.getByPlaceholder('Search…'), si)
  await page.locator('tbody tr', { hasText: si }).first().click()
  await page.getByRole('button', { name: 'Refund', exact: true }).click()
  await page.getByPlaceholder('e.g. Customer returned item').fill(`${PREFIX} refund`)
  const session = page.locator('select').filter({ hasText: 'Select a session' })
  if ((await session.count()) && !(await session.inputValue())) {
    await session.selectOption({ index: 1 })
  }
  await page.getByRole('button', { name: 'Submit Refund Request' }).click()
  await expect(page.getByText('Refund submitted').first()).toBeVisible({ timeout: 20_000 })

  const pending = await json<
    | { id: string; originalTransactionId?: string }[]
    | { data: { id: string; originalTransactionId?: string }[] }
  >(page.request, '/api/pos/return-refund-requests/pending')
  const request = (Array.isArray(pending) ? pending : pending.data).find(
    (r) => r.originalTransactionId === saleId
  )
  expect(request, 'the refund request is pending').toBeTruthy()
  const approved = await page.request.post(
    `/api/pos/return-refund-requests/${request!.id}/approve`,
    { data: {} }
  )
  expect(approved.ok(), await approved.text()).toBeTruthy()
}

async function openReport(page: Page, query: string): Promise<void> {
  await gotoReady(page, `/pos/reports?${query}`)
  await expect(page.getByRole('heading', { name: 'Sales Reports' })).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.getByText('…', { exact: true })).toHaveCount(0, { timeout: 30_000 })
}

async function pickInvoiceType(page: Page, option: string): Promise<void> {
  const input = page.getByLabel('Invoice Type', { exact: true })
  await expect(async () => {
    await input.click()
    await input.fill(option)
    await page
      .getByTestId('searchable-select-option')
      .filter({ hasText: new RegExp(`^${option}$`) })
      .click({ timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 30_000 })
}

/** This run's rows on screen, as text. */
async function rowsOf(page: Page, stamp: number): Promise<string[]> {
  await page.waitForTimeout(1_500)
  return (await page.locator('tbody tr', { hasText: String(stamp) }).allInnerTexts()).map((t) =>
    t.replace(/\s+/g, ' ')
  )
}

async function linesUnder(page: Page, invoiceType: string, stamp: number) {
  const today = manilaToday()
  const report = await json<Report>(
    page.request,
    `/api/pos/reports/sales/lines?startDate=${today}&endDate=${today}&limit=200&invoiceType=${invoiceType}`
  )
  return report.rows.filter((r) => String(r.customerFirstName ?? '').includes(String(stamp)))
}

test.describe('POS Sales Report — Invoice Type filter (Docket #106)', () => {
  test.use({ viewport: { width: 1600, height: 900 } })

  test('IT-F01: the Sales Report tab has the Invoice Type filter with the Transactions list’s choices; the other tabs don’t', async ({
    page,
  }) => {
    await openReport(page, 'tab=report')
    const input = page.getByLabel('Invoice Type', { exact: true })
    await expect(input).toBeVisible()
    await input.click()
    const options = page.getByTestId('searchable-select-option')
    for (const label of ['Cash', 'Charge', 'All installment', 'In-house', 'TPF']) {
      await expect(options.filter({ hasText: new RegExp(`^${label}$`) })).toBeVisible()
    }
    // A unit row is never "mixed"; only a whole sale can be.
    await expect(options.filter({ hasText: /^Mixed$/ })).toHaveCount(0)
    await page.keyboard.press('Escape')

    await page.getByRole('tab', { name: 'Dashboard' }).click()
    await expect(page.getByLabel('Invoice Type', { exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Sales per Branch' }).click()
    await expect(page.getByLabel('Invoice Type', { exact: true })).toHaveCount(0)
  })

  test('IT-F02 / IT-F03: a refunded installment sale stays installment, and the filter splits cash from installment', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const stamp = Date.now()
    const { si, planId } = await twoSales(page.request, stamp)
    await refundWithTheButton(page, si.plan, planId)

    // Installment: the sale and its refund — the refund filed under the sale's
    // type (it used to be cash) — netting to nothing.
    const installment = await linesUnder(page, 'installment', stamp)
    expect(installment.map((r) => [r.invoiceType, r.isRefund])).toEqual([
      ['installment', false],
      ['installment', true],
    ])
    expect(installment.reduce((sum, r) => sum + Number(r.lcp), 0)).toBeCloseTo(0, 2)
    expect(await linesUnder(page, 'installment_inhouse', stamp)).toHaveLength(2)
    expect(await linesUnder(page, 'installment_tpf', stamp)).toHaveLength(0)
    // Cash: only the cash sale — no refund dragged across from the plan.
    expect((await linesUnder(page, 'cash', stamp)).map((r) => r.salesInvoiceNumber)).toEqual([
      si.cash,
    ])

    // The same on screen.
    const today = manilaToday()
    await openReport(page, `tab=report&from=${today}&to=${today}`)
    expect(await rowsOf(page, stamp)).toHaveLength(3)

    await pickInvoiceType(page, 'All installment')
    const planRows = await rowsOf(page, stamp)
    expect(planRows).toHaveLength(2)
    for (const row of planRows) expect(row).toContain(' installment ')
    expect(planRows.some((r) => r.includes(si.cash))).toBe(false)

    await pickInvoiceType(page, 'Cash')
    const cashRows = await rowsOf(page, stamp)
    expect(cashRows).toHaveLength(1)
    expect(cashRows[0]).toContain(si.cash)

    await pickInvoiceType(page, 'TPF')
    expect(await rowsOf(page, stamp)).toHaveLength(0)

    // Clear brings every row back.
    await page.getByRole('button', { name: 'Clear filters' }).click()
    expect(await rowsOf(page, stamp)).toHaveLength(3)
  })

  test('IT-F04: Export to Excel follows the filter and names it on the Parameters sheet', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const stamp = Date.now()
    const { si } = await twoSales(page.request, stamp)
    const today = manilaToday()
    await openReport(page, `tab=report&from=${today}&to=${today}`)
    await pickInvoiceType(page, 'Cash')

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.getByRole('button', { name: /Export to Excel/ }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/sales-report.*\.xlsx$/)
    const book = XLSX.read(readFileSync(await download.path()))
    const cells = Object.values(book.Sheets)
      .flatMap((sheet) => XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 }))
      .map((row) => row.map(String).join(' | '))
    expect(cells.some((row) => /Invoice Type \| Cash/.test(row))).toBe(true)
    expect(cells.some((row) => row.includes(si.cash))).toBe(true)
    expect(cells.some((row) => row.includes(si.plan))).toBe(false)
  })
})
