import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { fillStable, gotoReady } from './utils'

/**
 * Docket #106 — "filter invoices by type (cash or installment)" on POS →
 * Reports → Sales Reports → Sales Report, for reconciliation. A refund is
 * filed under its sale's invoice type (it used to be cash whatever the sale
 * was), so an installment sale and its refund net to nothing under the
 * Installment filter. Cases are IT-F##.
 *
 * Builds its own item once (no serials, 200 on hand at Bago, on a WIP price
 * list of its own, so a credit application can price it) and sells units of
 * it for cash, on an in-house plan, through a TPF partner and as a mixed sale.
 * The installment refund goes through the Transactions screen's own Refund
 * button; the others send that button's exact request. Sales and the item
 * are left in place, as in the other POS specs (no hard delete exists).
 */

const PREFIX = 'E2E D106'
const ITEM_PRICE = 1500

type Unit = { itemId: string; itemName: string; price: number }
type Report = { rows: Record<string, unknown>[] }

const manilaToday = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

let createdCustomerId: string | undefined
let fixtureItem: Unit

test.beforeAll(async ({ playwright }, testInfo) => {
  const request = await playwright.request.newContext({
    baseURL: testInfo.project.use.baseURL!,
    storageState: 'e2e/.auth/business-owner.json',
  })
  fixtureItem = await createFixtureItem(request)
  await request.dispose()
})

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

async function ok<T>(res: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(res.ok(), await res.text()).toBeTruthy()
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

/** An item of the spec's own: approved, 200 on hand at Bago, on a WIP price
 * list (credit applications are priced from a price list only). */
async function createFixtureItem(request: APIRequestContext): Promise<Unit> {
  const stamp = Date.now()
  const anyItem = await json<{ data: { baseUnit: { id: string } }[] }>(
    request,
    '/api/inventory/items?limit=1'
  )
  const itemName = `${PREFIX} Item ${stamp}`
  const item = await ok<{ id: string }>(
    await request.post('/api/inventory/items', {
      data: {
        sku: `E2E-D106-${stamp}`,
        name: itemName,
        baseUnitId: anyItem.data[0].baseUnit.id,
        isSerialTracked: false,
        sellingPrice: ITEM_PRICE,
      },
    })
  )
  for (const step of ['submit', 'confirm-accounting', 'approve']) {
    await request.post(`/api/inventory/items/${item.id}/${step}`, { data: {} })
  }

  const { branchId } = await bagoSession(request)
  const warehouses = await json<{ data: { id: string; branchId: string | null }[] }>(
    request,
    '/api/inventory/warehouses?limit=200'
  )
  const adjustment = await ok<{ id: string }>(
    await request.post('/api/inventory/adjustments', {
      data: {
        warehouseId: warehouses.data.find((w) => w.branchId === branchId)!.id,
        adjustmentDate: manilaToday(),
        reasonCode: 'found',
        notes: `${PREFIX} fixture stock`,
        lines: [{ itemId: item.id, expectedQty: 0, actualQty: 200 }],
      },
    })
  )
  for (const step of ['confirm', 'investigate', 'approve']) {
    await ok(await request.patch(`/api/inventory/adjustments/${adjustment.id}/${step}`))
  }

  const priceUses = await json<
    { id: string; name: string }[] | { data: { id: string; name: string }[] }
  >(request, '/api/pos/catalog/price-use-types')
  const wip = (Array.isArray(priceUses) ? priceUses : priceUses.data).find((t) => t.name === 'WIP')!
  const list = await ok<{ id: string }>(
    await request.post('/api/inventory/price-lists', {
      data: { name: `${PREFIX} List ${stamp}`, priceUseTypeId: wip.id },
    })
  )
  await ok(
    await request.post(`/api/inventory/price-lists/${list.id}/items`, {
      data: { items: [{ itemId: item.id, price: ITEM_PRICE }] },
    })
  )
  await ok(await request.post(`/api/inventory/price-lists/${list.id}/approve`, { data: {} }))
  return { itemId: item.id, itemName, price: ITEM_PRICE }
}

/** Two units of the spec's own item (one sale line each). */
async function twoUnits(): Promise<Unit[]> {
  return [fixtureItem, fixtureItem]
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
  const [cashUnit, planUnit] = await twoUnits()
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
  // It picks the session itself only when the branch has exactly one open;
  // the list loads after the window opens, so wait for it before choosing.
  const session = page.locator('select').filter({ hasText: 'Select a session' })
  await expect(session).toBeVisible({ timeout: 20_000 })
  if (!(await session.inputValue())) await session.selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Submit Refund Request' }).click()
  await expect(page.getByText('Refund submitted').first()).toBeVisible({ timeout: 20_000 })
  await approveRefundOf(page.request, saleId)
}

/** A manager approves the pending refund of `saleId`. */
async function approveRefundOf(request: APIRequestContext, saleId: string): Promise<void> {
  const pending = await json<
    | { id: string; originalTransactionId?: string }[]
    | { data: { id: string; originalTransactionId?: string }[] }
  >(request, '/api/pos/return-refund-requests/pending')
  const found = (Array.isArray(pending) ? pending : pending.data).find(
    (r) => r.originalTransactionId === saleId
  )
  expect(found, 'the refund request is pending').toBeTruthy()
  const approved = await request.post(`/api/pos/return-refund-requests/${found!.id}/approve`, {
    data: {},
  })
  expect(approved.ok(), await approved.text()).toBeTruthy()
}

type SaleLine = {
  itemId: string
  itemName: string
  sku?: string | null
  quantity: number
  unitPrice: number
  discountAmount?: number
  taxAmount?: number
}

/** The same request the Refund button sends (TransactionDetail.tsx,
 * RefundModal) — items and amounts only, no invoice type — then approval. */
async function refundLikeTheButton(
  request: APIRequestContext,
  sessionId: string,
  saleId: string
): Promise<void> {
  const sale = await json<{
    customerId: string
    subtotal: number
    totalAmount: number
    discountTotal?: number
    taxTotal?: number
    lines: SaleLine[]
  }>(request, `/api/pos/transactions/${saleId}`)
  const res = await request.post('/api/pos/transactions', {
    data: {
      sessionId,
      transactionType: 'refund',
      originalTransactionId: saleId,
      customerId: sale.customerId,
      subtotal: sale.subtotal,
      totalAmount: sale.totalAmount,
      discountAmount: sale.discountTotal,
      taxAmount: sale.taxTotal,
      currency: 'PHP',
      reason: `${PREFIX} refund`,
      lines: sale.lines.map((l) => ({
        itemId: l.itemId,
        itemName: l.itemName,
        sku: l.sku ?? undefined,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        taxAmount: l.taxAmount,
      })),
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  await approveRefundOf(request, saleId)
}

/** A sale a TPF partner finances, approved the way the counter does when it is
 * held for a manager. */
async function tpfSale(request: APIRequestContext, stamp: number) {
  const session = await bagoSession(request)
  const [unit] = await twoUnits()
  const buyer = await customer(request, stamp)
  const provider = await request.post('/api/pos/tpf-providers', {
    data: { name: `${PREFIX} Partner ${stamp}` },
  })
  expect(provider.ok(), await provider.text()).toBeTruthy()
  const res = await request.post('/api/pos/transactions', {
    data: {
      sessionId: session.id,
      customerId: buyer.id,
      salesInvoiceNumber: `E2E-D106-${stamp}-T`,
      subtotal: unit.price,
      totalAmount: unit.price,
      currency: 'PHP',
      tpfProviderId: ((await provider.json()) as { id: string }).id,
      tpfReferenceNumber: `E2E-D106-TPF-${stamp}`,
      tpfDownPaymentReferenceNumber: `E2E-D106-DP-${stamp}`,
      lines: [
        saleLine(unit, {
          invoiceType: 'installment',
          installmentProvider: 'tpf',
          downPayment: Math.ceil(unit.price * 0.1),
        }),
      ],
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const body = (await res.json()) as { id: string; status: string; releaseFormRequestId?: string }
  if (body.status !== 'pending_approval') return { sessionId: session.id, saleId: body.id }
  const approved = await request.post(
    `/api/pos/release-form-requests/${body.releaseFormRequestId}/approve`,
    { data: { reviewNotes: 'E2E TPF approval' } }
  )
  expect(approved.ok(), await approved.text()).toBeTruthy()
  const created = (await approved.json()) as { createdTransactionId: string }
  return { sessionId: session.id, saleId: created.createdTransactionId }
}

/** One sale with a cash line and an in-house installment line (two units of
 * the same model, so the refund has to tell two same-looking lines apart). */
async function mixedSale(request: APIRequestContext, stamp: number) {
  const session = await bagoSession(request)
  const [cashUnit, planUnit] = await twoUnits()
  const buyer = await customer(request, stamp)
  const terms = await json<
    { id: string; termMonths: number }[] | { data: { id: string; termMonths: number }[] }
  >(request, '/api/pos/financing-terms')
  const term = (Array.isArray(terms) ? terms : terms.data).find((t) => t.termMonths === 3)!
  const saleId = await postSale(request, {
    sessionId: session.id,
    customerId: buyer.id,
    salesInvoiceNumber: `E2E-D106-${stamp}-M`,
    creditApplicationId: await approvedApplication(request, {
      branchId: session.branchId,
      customer: buyer,
      unit: planUnit,
    }),
    subtotal: cashUnit.price + planUnit.price,
    totalAmount: cashUnit.price + planUnit.price,
    lines: [
      saleLine(cashUnit, { invoiceType: 'cash' }),
      saleLine(planUnit, {
        invoiceType: 'installment',
        financingTermId: term.id,
        downPayment: Math.round(planUnit.price * 0.25 * 100) / 100,
      }),
    ],
  })
  return { sessionId: session.id, saleId }
}

const typesOf = (rows: Record<string, unknown>[]) =>
  rows.map((r) => `${r.invoiceType}${r.isRefund ? ' refund' : ''}`).sort()
const netLcp = (rows: Record<string, unknown>[]) => rows.reduce((sum, r) => sum + Number(r.lcp), 0)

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

/** The Invoice Type cell of every row on the current page of the table. */
async function invoiceTypesOnScreen(page: Page): Promise<string[]> {
  await page.waitForTimeout(1_500)
  const headers = await page.locator('thead th').allInnerTexts()
  const column = headers.findIndex((h) => h.trim() === 'Invoice Type')
  expect(column, 'the Invoice Type column').toBeGreaterThanOrEqual(0)
  const cells = await page.locator(`tbody tr td:nth-child(${column + 1})`).allInnerTexts()
  return cells.map((c) => c.trim())
}

/** The "Units sold" total of the Sales Report tab. */
async function unitsSold(page: Page): Promise<number> {
  await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 30_000 })
  const value = page
    .getByRole('tabpanel')
    .getByText('Units sold', { exact: true })
    .locator('xpath=following-sibling::div[1]')
  return Number((await value.innerText()).replace(/[^0-9.-]/g, ''))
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

  test('IT-F07: "Clear filters" on another tab leaves the Sales Report’s Invoice Type choice alone', async ({
    page,
  }) => {
    await openReport(page, 'tab=report')
    await pickInvoiceType(page, 'Cash')

    // On the Dashboard the choice is hidden; a Type filter there is cleared.
    await page.getByRole('tab', { name: 'Dashboard' }).click()
    const type = page.getByPlaceholder('All types')
    await type.click()
    await page.getByTestId('searchable-select-option').first().click()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Sales Report' }).click()
    await expect(page.getByLabel('Invoice Type', { exact: true })).toHaveValue('Cash')
  })

  test('IT-F08: a link with an Invoice Type the filter does not offer loads the report; a valid one is applied', async ({
    page,
  }) => {
    // "mixed" is the Transactions list's choice, not the Sales Report's: the
    // backend refuses it, so it must not be sent.
    await openReport(page, 'tab=report&invoiceType=mixed')
    await expect(page.getByLabel('Invoice Type', { exact: true })).toHaveValue('')
    await expect(page.getByText('Could not load sales for these filters')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Export to Excel/ })).toBeEnabled()

    await openReport(page, 'tab=report&invoiceType=cash')
    await expect(page.getByLabel('Invoice Type', { exact: true })).toHaveValue('Cash')
    await expect(page.getByText('Could not load sales for these filters')).toHaveCount(0)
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

    // On screen: once a choice is picked, every row the table shows is of that
    // type, and the totals follow (the rows themselves are checked above).
    const today = manilaToday()
    await openReport(page, `tab=report&from=${today}&to=${today}`)
    const all = await unitsSold(page)
    for (const [choice, type] of [
      ['All installment', 'installment'],
      ['Cash', 'cash'],
    ] as const) {
      await pickInvoiceType(page, choice)
      const types = await invoiceTypesOnScreen(page)
      expect(types.length, `${choice} shows rows`).toBeGreaterThan(0)
      expect(new Set(types)).toEqual(new Set([type]))
      // The totals are the filter's own, as the server counts them.
      const report = await json<{ totals: { units: number } }>(
        page.request,
        `/api/pos/reports/sales/lines?startDate=${today}&endDate=${today}&limit=1&invoiceType=${type}`
      )
      await expect.poll(() => unitsSold(page), { timeout: 20_000 }).toBe(report.totals.units)
    }

    // Clear brings every row back.
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect.poll(() => unitsSold(page), { timeout: 20_000 }).toBe(all)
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

  test('IT-F05: a refunded TPF sale is filed as TPF installment and nets to nothing under TPF', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const stamp = Date.now()
    const { sessionId, saleId } = await tpfSale(page.request, stamp)
    await refundLikeTheButton(page.request, sessionId, saleId)

    const tpf = await linesUnder(page, 'installment_tpf', stamp)
    expect(typesOf(tpf)).toEqual(['installment', 'installment refund'])
    expect(netLcp(tpf)).toBeCloseTo(0, 2)
    expect(await linesUnder(page, 'installment_inhouse', stamp)).toHaveLength(0)
    expect(await linesUnder(page, 'cash', stamp)).toHaveLength(0)
  })

  test('IT-F06: a refunded mixed sale refunds each line under its own type', async ({ page }) => {
    test.setTimeout(240_000)
    const stamp = Date.now()
    const { sessionId, saleId } = await mixedSale(page.request, stamp)
    await refundLikeTheButton(page.request, sessionId, saleId)

    const cash = await linesUnder(page, 'cash', stamp)
    const plan = await linesUnder(page, 'installment', stamp)
    expect(typesOf(cash)).toEqual(['cash', 'cash refund'])
    expect(typesOf(plan)).toEqual(['installment', 'installment refund'])
    expect(netLcp(cash)).toBeCloseTo(0, 2)
    expect(netLcp(plan)).toBeCloseTo(0, 2)
  })
})
