import {
  test,
  expect,
  type APIRequestContext,
  type Page,
  type PlaywrightWorkerArgs,
} from '@playwright/test'
import {
  gotoReady,
  fillStable,
  sweepE2ECustomers,
  sweepE2EPriceLists,
  sweepE2EPriceUseTypes,
  deleteCustomers,
  openCustomSelect,
  pickCartPriceUse,
  pickCheckoutSession,
} from './utils'

// Scenario 71 Part 2 — typing an in-house installment plan at checkout: months,
// down payment, monthly installment and the first due date (FMI), with no
// Financing Term, rate card or 10% floor behind it. The backend rules and the
// posted schedule are covered by backend/test/pos-typed-installment-plan
// .e2e-spec.ts; this spec covers the panel that drives them, the preset, the
// reason section it brings in, and one real sale read back through the API.
// Case IDs (PO2-F…) match docs/scenario-71-price-override-end-of-day-review-plan.md.
//
// The seed leaves nothing sellable that also has a price, so this spec builds
// its own item, Price Use and price list (see createFixtures), as the other
// checkout specs do.

const PREFIX = 'E2E TypedPlan'
const BRANCH = 'Bago'
const ITEM_PRICE = 12000
// What the unpriced item's catalogue record says — never on a price list, so the
// till still shows it as "No price" until the cashier overrides it.
const UNPRICED_LIST_PRICE = 3000

type Fixtures = {
  itemId: string
  itemName: string
  /** A second item that is on the application's price list but is rung up under
   * `noListPriceUseName` (a Price Use with no list at all) — so the till shows
   * "No price — Override", like INSTALLATION on the live till. */
  unpricedItemId: string
  unpricedItemName: string
  noListPriceUseName: string
  noListPriceUseId: string
  priceUseTypeName: string
  priceUseTypeId: string
  priceListId: string
  branchId: string
}

let fx: Fixtures
const createdCustomerIds: string[] = []

async function ownerRequest(
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string
): Promise<APIRequestContext> {
  return playwright.request.newContext({
    baseURL,
    storageState: 'e2e/.auth/business-owner.json',
  })
}

async function createFixtures(request: APIRequestContext): Promise<Fixtures> {
  const stamp = Date.now()

  const anyItemRes = await request.get('/api/inventory/items?limit=1')
  const baseUnitId = ((await anyItemRes.json()).data ?? [])[0].baseUnit.id as string

  const itemName = `${PREFIX} Item ${stamp}`
  const itemRes = await request.post('/api/inventory/items', {
    data: {
      sku: `E2E-PO71-${stamp}`,
      name: itemName,
      baseUnitId,
      isSerialTracked: false,
      sellingPrice: ITEM_PRICE,
    },
  })
  expect(itemRes.ok(), await itemRes.text()).toBeTruthy()
  const item = await itemRes.json()
  await request.post(`/api/inventory/items/${item.id}/submit`)
  await request.post(`/api/inventory/items/${item.id}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${item.id}/approve`, { data: {} })

  const unpricedItemName = `${PREFIX} Unpriced ${stamp}`
  const unpricedRes = await request.post('/api/inventory/items', {
    data: {
      sku: `E2E-PO71U-${stamp}`,
      name: unpricedItemName,
      baseUnitId,
      isSerialTracked: false,
      sellingPrice: UNPRICED_LIST_PRICE,
    },
  })
  expect(unpricedRes.ok(), await unpricedRes.text()).toBeTruthy()
  const unpricedItem = await unpricedRes.json()
  await request.post(`/api/inventory/items/${unpricedItem.id}/submit`)
  await request.post(`/api/inventory/items/${unpricedItem.id}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${unpricedItem.id}/approve`, { data: {} })

  const branches = ((await (await request.get('/api/branches?limit=200')).json()).data ?? []) as {
    id: string
    name: string
  }[]
  const branchId = branches.find((b) => b.name === BRANCH)!.id
  const warehouses = ((await (await request.get('/api/inventory/warehouses?limit=200')).json())
    .data ?? []) as { id: string; branchId: string | null }[]
  const warehouse = warehouses.find((w) => w.branchId === branchId)!

  const adjustRes = await request.post('/api/inventory/adjustments', {
    data: {
      warehouseId: warehouse.id,
      adjustmentDate: new Date().toISOString().slice(0, 10),
      reasonCode: 'found',
      notes: 'E2E price override fixture stock',
      lines: [
        { itemId: item.id, expectedQty: 0, actualQty: 50 },
        { itemId: unpricedItem.id, expectedQty: 0, actualQty: 50 },
      ],
    },
  })
  expect(adjustRes.ok(), await adjustRes.text()).toBeTruthy()
  const adjustment = await adjustRes.json()
  for (const step of ['confirm', 'investigate', 'approve']) {
    const stepRes = await request.patch(`/api/inventory/adjustments/${adjustment.id}/${step}`)
    expect(stepRes.ok(), await stepRes.text()).toBeTruthy()
  }

  const priceUseTypeName = `${PREFIX} PU ${stamp}`
  const putRes = await request.post('/api/inventory/price-use-types', {
    data: { name: priceUseTypeName },
  })
  expect(putRes.ok(), await putRes.text()).toBeTruthy()
  const priceUseType = await putRes.json()

  const noListPriceUseName = `${PREFIX} PU NoList ${stamp}`
  const noListRes = await request.post('/api/inventory/price-use-types', {
    data: { name: noListPriceUseName },
  })
  expect(noListRes.ok(), await noListRes.text()).toBeTruthy()
  const noListPriceUse = await noListRes.json()

  const listRes = await request.post('/api/inventory/price-lists', {
    data: { name: `${PREFIX} List ${stamp}`, priceUseTypeId: priceUseType.id },
  })
  expect(listRes.ok(), await listRes.text()).toBeTruthy()
  const priceList = await listRes.json()
  const itemsRes = await request.post(`/api/inventory/price-lists/${priceList.id}/items`, {
    data: {
      items: [
        { itemId: item.id, price: ITEM_PRICE },
        // On the list so a credit application can take it; the till rings it up
        // under noListPriceUse below, which has no list, so it shows as unpriced.
        { itemId: unpricedItem.id, price: UNPRICED_LIST_PRICE },
      ],
    },
  })
  expect(itemsRes.ok(), await itemsRes.text()).toBeTruthy()
  const approveRes = await request.post(`/api/inventory/price-lists/${priceList.id}/approve`, {
    data: {},
  })
  expect(approveRes.ok(), await approveRes.text()).toBeTruthy()

  return {
    itemId: item.id,
    itemName,
    unpricedItemId: unpricedItem.id,
    unpricedItemName,
    noListPriceUseName,
    noListPriceUseId: noListPriceUse.id,
    priceUseTypeName,
    priceUseTypeId: priceUseType.id,
    priceListId: priceList.id,
    branchId,
  }
}

async function ensureOpenSession(request: APIRequestContext, branchId: string): Promise<void> {
  const terminals = (await (
    await request.get('/api/pos/terminals', { params: { branchId } })
  ).json()) as { id: string; status: string }[]
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = (await (
    await request.get('/api/pos/sessions', { params: { terminalId: terminal.id, status: 'open' } })
  ).json()) as { id: string }[]
  // Reused rather than closed: closing needs the declared cash to match the
  // expected amount, so a rerun would otherwise fail.
  if (open.length) return
  await request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
}

async function openCheckout(page: Page): Promise<void> {
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, BRANCH)
}

async function addItem(page: Page): Promise<void> {
  const search = page.getByPlaceholder('Search by name or serial')
  await expect(search).toBeVisible({ timeout: 15_000 })
  await search.fill(fx.itemName)
  const card = page
    .getByRole('button')
    .filter({ has: page.getByText(fx.itemName, { exact: true }) })
  await expect(card.first()).toBeVisible({ timeout: 15_000 })
  await card.first().click()
  await pickCartPriceUse(page, fx.priceUseTypeName)
}

async function selectCustomer(page: Page, name: string): Promise<void> {
  const input = page.getByPlaceholder('Search by name or phone…')
  await input.click()
  await fillStable(input, name)
  await page.getByRole('button', { name: new RegExp(name) }).click()
}

const exceptionSection = (page: Page) => page.getByTestId('price-override-exception')

/** draft → submit (which approves it), through the app's own API as the
 * Business Owner, scoped to the fixture item and priced under its Price Use. */
async function createApprovedApplication(
  request: APIRequestContext,
  branchId: string,
  extraItemIds: string[] = []
): Promise<{ customer: { id: string; name: string }; applicationNumber: string }> {
  const stamp = Date.now()
  const name = `${PREFIX} Applicant ${stamp}`
  const customerRes = await request.post('/api/crm/customers', {
    data: {
      name,
      customerType: 'individual',
      phone: `0917${stamp.toString().slice(-7)}`,
      coMakers: [
        { name: `${PREFIX} Co-Maker`, relationship: 'Sibling', contactNumber: '09171112222' },
      ],
    },
  })
  expect(customerRes.ok(), await customerRes.text()).toBeTruthy()
  const customer = await customerRes.json()
  createdCustomerIds.push(customer.id)

  const appRes = await request.post('/api/credit/applications', {
    data: {
      branchId,
      applicantCustomerId: customer.id,
      coMakerId: customer.coMakers[0].id,
      priceUseTypeId: fx.priceUseTypeId,
      items: [{ itemId: fx.itemId }, ...extraItemIds.map((itemId) => ({ itemId }))],
    },
  })
  expect(appRes.ok(), await appRes.text()).toBeTruthy()
  const application = await appRes.json()

  const uploadRes = await request.post('/api/files/upload', {
    multipart: {
      file: { name: 'id.txt', mimeType: 'text/plain', buffer: Buffer.from('fake id') },
    },
  })
  const file = await uploadRes.json()
  const steps: [string, string, object?][] = [
    [
      'post',
      `/api/credit/applications/${application.id}/documents`,
      { fileId: file.id, documentType: 'applicant_id' },
    ],
    // Submitting approves it (PR #256) — there is no investigation or decision left.
    ['patch', `/api/credit/applications/${application.id}/submit`],
  ]
  for (const [method, url, data] of steps) {
    const res = await (method === 'post'
      ? request.post(url, { data })
      : request.patch(url, { data }))
    expect(res.ok(), `${method} ${url}: ${await res.text()}`).toBeTruthy()
  }
  return {
    customer: { id: customer.id, name },
    applicationNumber: application.applicationNumber as string,
  }
}

const typedPlan = (page: Page) => page.getByTestId('typed-plan')
const todayPlus = (days: number, months = 0): string => {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setMonth(d.getMonth() + months)
  d.setDate(d.getDate() + days)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Opens checkout with the fixture item on an in-house installment line, the
 * applicant selected and their approved application picked — the state a typed
 * plan starts from. */
async function startInstallmentSale(
  page: Page,
  extraItemIds: string[] = []
): Promise<{ customer: { id: string; name: string } }> {
  const { customer, applicationNumber } = await createApprovedApplication(
    page.request,
    fx.branchId,
    extraItemIds
  )
  await openCheckout(page)
  await addItem(page)
  await selectCustomer(page, customer.name)
  await page.getByRole('button', { name: 'Installment', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Select a term…' })).toBeVisible({
    timeout: 10_000,
  })
  // With a single approved application the till picks it on its own; with
  // several (or none picked yet) the cashier does.
  const picked = page.getByRole('combobox', { name: new RegExp(applicationNumber) })
  const picker = page.getByRole('combobox', { name: 'Select an approved application…' })
  await expect(picked.or(picker)).toBeVisible({ timeout: 15_000 })
  if (await picker.isVisible()) {
    await openCustomSelect(picker)
    await page.getByRole('option').filter({ hasText: applicationNumber }).click()
  }
  await expect(picked).toBeVisible({ timeout: 10_000 })
  return { customer }
}

test.describe('POS Checkout — typed installment plan (Scenario 71 Part 2)', () => {
  test.beforeAll(async ({ playwright }, testInfo) => {
    const request = await ownerRequest(playwright, testInfo.project.use.baseURL!)
    await sweepE2ECustomers(request, PREFIX)
    await sweepE2EPriceLists(request, PREFIX)
    await sweepE2EPriceUseTypes(request, PREFIX)
    fx = await createFixtures(request)
    await ensureOpenSession(request, fx.branchId)
    await request.dispose()
  })

  test.afterAll(async ({ playwright }, testInfo) => {
    const request = await ownerRequest(playwright, testInfo.project.use.baseURL!)
    await deleteCustomers(request, createdCustomerIds)
    if (fx) {
      await request.delete(`/api/inventory/price-lists/${fx.priceListId}`).catch(() => {})
      await request.delete(`/api/inventory/price-use-types/${fx.priceUseTypeId}`).catch(() => {})
      await request.delete(`/api/inventory/price-use-types/${fx.noListPriceUseId}`).catch(() => {})
      await request.delete(`/api/inventory/items/${fx.itemId}`).catch(() => {})
      await request.delete(`/api/inventory/items/${fx.unpricedItemId}`).catch(() => {})
    }
    await request.dispose()
  })

  test('PO2-F01: "Type the terms yourself" swaps the term picker for a typed panel seeded from the row, and brings in the reason section', async ({
    page,
  }) => {
    await startInstallmentSale(page)
    await expect(typedPlan(page)).toHaveCount(0)
    await expect(exceptionSection(page)).toHaveCount(0)

    await page.getByTestId('type-terms').click()

    const panel = typedPlan(page)
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Manual')
    // Seeded: a 12-month plan that covers the sale, first due a month out.
    await expect(panel.getByLabel('Typed months')).toHaveValue('12')
    await expect(panel.getByLabel('First due date')).toHaveValue(todayPlus(0, 1))
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
    await expect(page.getByTestId('typed-plan-summary')).toContainText('× 12')
    // The Financing Term picker and the 10% floor are gone.
    await expect(page.getByRole('combobox', { name: 'Select a term…' })).toHaveCount(0)
    await expect(page.getByText(/10% default|Fixed at 10%/)).toHaveCount(0)

    const section = exceptionSection(page)
    await expect(section).toBeVisible()
    await expect(section).toContainText('Typed Installment Terms')
  })

  test('PO2-F02: a plan that does not cover the sale, a bad month count and a past date are each called out, and "Use it" fixes the installment', async ({
    page,
  }) => {
    await startInstallmentSale(page)
    await page.getByTestId('type-terms').click()
    const panel = typedPlan(page)
    const problem = page.getByTestId('typed-plan-problem')

    await panel.getByLabel('Typed months').fill('0')
    await expect(problem).toContainText('whole number from 1 to 60')
    await panel.getByLabel('Typed months').fill('61')
    await expect(problem).toContainText('whole number from 1 to 60')

    await panel.getByLabel('Typed months').fill('12')
    await panel.getByLabel('Typed monthly installment').fill('100')
    await expect(problem).toContainText('do not cover the sale')

    // The suggestion that covers it takes the field to the exact amount.
    await page.getByTestId('use-covering-monthly').click()
    await expect(problem).toHaveCount(0)
    await expect(page.getByTestId('typed-plan-summary')).toBeVisible()

    await panel.getByLabel('First due date').fill(todayPlus(-3))
    await expect(problem).toContainText('cannot be in the past')
    await panel.getByLabel('First due date').fill(todayPlus(400))
    await expect(problem).toContainText('more than a year away')
  })

  test('PO2-F03: "50% down · balance in 60 days" fills the plan in one tap', async ({ page }) => {
    await startInstallmentSale(page)
    await page.getByTestId('sixty-day-plan').click()

    const panel = typedPlan(page)
    await expect(panel).toBeVisible()
    await expect(panel.getByLabel('Typed months')).toHaveValue('1')
    await expect(panel.getByLabel('Typed down payment')).toHaveValue('6000.00')
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue('6000.00')
    await expect(panel.getByLabel('First due date')).toHaveValue(todayPlus(60))
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
    await expect(page.getByTestId('typed-plan-summary')).toContainText('× 1')
    await expect(exceptionSection(page)).toBeVisible()
  })

  test('PO2-F04: "Use rate card values" goes back to the term picker, and the reason section goes away', async ({
    page,
  }) => {
    await startInstallmentSale(page)
    await page.getByTestId('type-terms').click()
    await expect(typedPlan(page)).toBeVisible()

    await page.getByTestId('use-rate-card').click()

    await expect(typedPlan(page)).toHaveCount(0)
    await expect(
      page.getByRole('combobox', { name: /months|Select a term…/ }).first()
    ).toBeVisible()
    await expect(exceptionSection(page)).toHaveCount(0)
  })

  test('PO2-F05: typed terms are dropped when the line goes to cash', async ({ page }) => {
    await startInstallmentSale(page)
    await page.getByTestId('type-terms').click()
    await expect(typedPlan(page)).toBeVisible()

    await page.getByRole('button', { name: 'Cash', exact: true }).first().click()
    await expect(typedPlan(page)).toHaveCount(0)
    await expect(exceptionSection(page)).toHaveCount(0)

    await page.getByRole('button', { name: 'Installment', exact: true }).click()
    await expect(typedPlan(page)).toHaveCount(0)
    await expect(page.getByTestId('type-terms')).toBeVisible()
  })

  test('PO2-F07: typing the terms of a row that already has a term picked starts from what it is quoting', async ({
    page,
  }) => {
    await startInstallmentSale(page)
    await openCustomSelect(page.getByRole('combobox', { name: 'Select a term…' }))
    const firstTerm = page.getByRole('listbox').getByRole('option').first()
    const quotedMonths = Number(((await firstTerm.textContent()) ?? '').match(/(\d+) months/)![1])
    await firstTerm.click()

    // The monthly the row quotes for that term (its markup included).
    const quote = page.getByText(/₱[\d,]+\.\d{2}\/mo/).first()
    await expect(quote).toBeVisible({ timeout: 10_000 })
    const quoted = ((await quote.textContent()) ?? '').match(/₱([\d,]+\.\d{2})\/mo/)![1]

    await page.getByTestId('type-terms').click()

    const panel = typedPlan(page)
    await expect(panel.getByLabel('Typed months')).toHaveValue(String(quotedMonths))
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(
      quoted.replace(/,/g, '')
    )
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
  })

  test('PO2-F06: a typed plan posts — the schedule has the typed months, installment and first due date, no Financing Term', async ({
    page,
  }) => {
    const { customer } = await startInstallmentSale(page)
    const salesInvoiceNumber = `SI-PO2F06-${Date.now()}`
    const fmi = todayPlus(45)

    await page.getByTestId('type-terms').click()
    const panel = typedPlan(page)
    // A small down payment (a friend of management). Never 0 on an in-house
    // plan since Scenario 80 (Oct 29 UAT POS-11).
    await panel.getByLabel('Typed down payment').fill('1200')
    await panel.getByLabel('Typed months').fill('3')
    await page.getByTestId('use-covering-monthly').click()
    await panel.getByLabel('First due date').fill(fmi)
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
    await expect(page.getByTestId('typed-plan-summary')).toContainText('₱3,600.00/mo × 3')

    const section = exceptionSection(page)
    await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
    await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
    await fillStable(
      section.getByLabel('Note for the price override or typed terms'),
      'Friend of the owner'
    )

    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await fillStable(page.getByLabel('Amount received'), '1200')
    await fillStable(page.getByPlaceholder('CR Number'), `CR-PO2F06-${Date.now()}`)

    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 25_000,
    })

    // What posted, read back through the API.
    const listRes = await page.request.get('/api/pos/transactions', {
      params: { search: salesInvoiceNumber },
    })
    const listBody = await listRes.json()
    const sale = (
      (listBody.data ?? listBody) as { id: string; salesInvoiceNumber: string | null }[]
    ).find((t) => t.salesInvoiceNumber === salesInvoiceNumber)!
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    expect(detail.exceptionNote).toBe('Friend of the owner')
    const line = detail.lines[0]
    expect(line.manualPlan).toBe(true)
    expect(line.financingTermId).toBeNull()
    expect(line.manualTermMonths).toBe(3)
    expect(Number(line.manualMonthlyInstallment)).toBe(3600)
    expect(Number(line.downPayment)).toBe(1200)
    expect(String(line.firstDueDate).slice(0, 10)).toBe(fmi)

    // The account the collectors see starts on the same date.
    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const account = (
      (accountsBody.data ?? accountsBody) as {
        customerId: string
        nextDueDate: string | null
      }[]
    ).find((a) => a.customerId === customer.id)!
    expect(String(account.nextDueDate).slice(0, 10)).toBe(fmi)
  })

  // Docket NIG #118 — the typed terms take a rebate too.
  test('PO2-F12: typed terms have a Rebate box, in the ticket’s order, and what is typed reaches the account', async ({
    page,
  }) => {
    const { customer } = await startInstallmentSale(page)
    const salesInvoiceNumber = `SI-PO2F12-${Date.now()}`

    await page.getByTestId('type-terms').click()
    const panel = typedPlan(page)
    const labels = await panel.locator('label').allInnerTexts()
    expect(labels.map((l) => l.replace(/[₱\s]+/g, ' ').trim())).toEqual([
      'Down payment',
      'Months',
      'Monthly installment',
      'Rebate per month',
      'First due date',
    ])

    await panel.getByLabel('Typed down payment').fill('1200')
    await panel.getByLabel('Typed months').fill('3')
    await page.getByTestId('use-covering-monthly').click()
    // No markup on this plan, so the automatic rebate is nothing.
    const rebate = panel.getByLabel('Typed rebate')
    await expect(rebate).toHaveValue('0.00')
    await rebate.fill('4000')
    await expect(page.getByTestId('typed-plan-problem')).toContainText(
      'cannot be more than the monthly installment'
    )
    await rebate.fill('150')
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)

    const section = exceptionSection(page)
    await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
    await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
    await fillStable(
      section.getByLabel('Note for the price override or typed terms'),
      'Rebate agreed with the owner'
    )
    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await fillStable(page.getByLabel('Amount received'), '1200')
    await fillStable(page.getByPlaceholder('CR Number'), `CR-PO2F12-${Date.now()}`)
    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 25_000,
    })

    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const listed = (
      (accountsBody.data ?? accountsBody) as { id: string; customerId: string }[]
    ).find((a) => a.customerId === customer.id)!
    const account = await (
      await page.request.get(`/api/crm/installment-accounts/${listed.id}`)
    ).json()
    expect(Number(account.ppd)).toBe(150)
  })

  // The live "lines.1.manualMonthlyInstallment must be a positive number" report
  // (Pandan, Mabini): INSTALLATION is rung up with no price, so while it is ₱0 the
  // typed monthly is shared out to it as 0.00; the override then prices it, but its
  // share stayed 0.00 and the server refused the line. The till only weighed the
  // plan's SUM, which the other line's share covered on its own.
  test('PO2-F09: an unpriced item priced by an override after the monthly was typed still gets a share of it, and the sale posts', async ({
    page,
  }) => {
    const { customer } = await startInstallmentSale(page, [fx.unpricedItemId])
    const salesInvoiceNumber = `SI-PO2F09-${Date.now()}`
    const fmi = todayPlus(45)
    const OVERRIDE_PRICE = 3000

    await page.getByTestId('type-terms').click()
    const panel = typedPlan(page)
    await expect(panel).toBeVisible()

    // The unpriced item joins the cart, still at ₱0 ("No price — Override").
    const search = page.getByPlaceholder('Search by name or serial')
    await search.fill(fx.unpricedItemName)
    const card = page
      .getByRole('button')
      .filter({ has: page.getByText(fx.unpricedItemName, { exact: true }) })
    await expect(card.first()).toBeVisible({ timeout: 15_000 })
    await card.first().click()
    const unpricedRow = page.locator('tr', { hasText: fx.unpricedItemName })
    await expect(unpricedRow).toBeVisible({ timeout: 10_000 })
    // Rung up under the Price Use that has no list: "No price — Override".
    await pickCartPriceUse(page, fx.noListPriceUseName, 1)
    const overrideButton = unpricedRow.getByText('No price — Override')
    await expect(overrideButton).toBeVisible({ timeout: 10_000 })

    // The cashier types a monthly that covers the whole sale (15,000) — while the
    // new item is still ₱0, so all of it is shared to the first line.
    await panel.getByLabel('Typed months').fill('12')
    await panel.getByLabel('Typed monthly installment').fill('1400')

    // Now the override prices the second line.
    await overrideButton.click()
    await expect(page.getByRole('heading', { name: 'Price Override' })).toBeVisible()
    await page.getByLabel('New unit price').fill(String(OVERRIDE_PRICE))
    await page.getByRole('button', { name: 'Apply Override' }).click()
    await expect(page.getByRole('heading', { name: 'Price Override' })).toHaveCount(0)
    await expect(unpricedRow.getByText('No price — Override')).toHaveCount(0)

    // The plan's monthly is still what was typed.
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(/^1400(\.00)?$/)
    await panel.getByLabel('First due date').fill(fmi)
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)

    const section = exceptionSection(page)
    await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
    await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
    await fillStable(
      section.getByLabel('Note for the price override or typed terms'),
      'Institutional — installation'
    )

    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    const downPayment = (await panel.getByLabel('Typed down payment').inputValue()).replace(
      /,/g,
      ''
    )
    if (Number(downPayment) > 0) {
      await page
        .getByTestId('dp-payment-mode-toggle')
        .getByRole('button', { name: 'Cash', exact: true })
        .click()
      await fillStable(page.getByLabel('Amount received'), downPayment)
      await fillStable(page.getByPlaceholder('CR Number'), `CR-PO2F09-${Date.now()}`)
    }

    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    // Before the fix this stopped at "lines.1.manualMonthlyInstallment must be a
    // positive number": the unpriced item's share of the monthly was still 0.00.
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 25_000,
    })

    // What posted: both lines are on the typed plan with a share above 0, adding
    // up to the monthly that was typed.
    const listRes = await page.request.get('/api/pos/transactions', {
      params: { search: salesInvoiceNumber },
    })
    const listBody = await listRes.json()
    const sale = (
      (listBody.data ?? listBody) as { id: string; salesInvoiceNumber: string | null }[]
    ).find((t) => t.salesInvoiceNumber === salesInvoiceNumber)!
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    expect(detail.lines).toHaveLength(2)
    const shares = (detail.lines as { manualMonthlyInstallment: string | number }[]).map((l) =>
      Number(l.manualMonthlyInstallment)
    )
    for (const share of shares) expect(share).toBeGreaterThan(0)
    expect(Math.round(shares.reduce((sum, n) => sum + n, 0) * 100) / 100).toBe(1400)
    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const account = (
      (accountsBody.data ?? accountsBody) as { customerId: string; nextDueDate: string | null }[]
    ).find((a) => a.customerId === customer.id)!
    expect(String(account.nextDueDate).slice(0, 10)).toBe(fmi)
  })

  // Pandan / Mabini, 2026-11-23, the second report: the Outdoor unit of a split
  // AC is overridden to ₱0.00 (its price sits on the Indoor unit). It stays on the
  // plan with nothing to pay, so its share of the monthly is 0.00 — which the server
  // used to refuse ("lines.1.manualMonthlyInstallment must be a positive number").
  async function sellWithZeroPricedSecondLine(
    page: Page,
    options: { secondRowPriceUse: string; tag: string }
  ): Promise<{
    lines: { manualMonthlyInstallment: string | number; unitPrice: string | number }[]
  }> {
    const { customer } = await startInstallmentSale(page, [fx.unpricedItemId])
    const salesInvoiceNumber = `SI-${options.tag}-${Date.now()}`
    const fmi = todayPlus(45)

    await page.getByTestId('type-terms').click()
    const panel = typedPlan(page)
    await expect(panel).toBeVisible()

    const search = page.getByPlaceholder('Search by name or serial')
    await search.fill(fx.unpricedItemName)
    const card = page
      .getByRole('button')
      .filter({ has: page.getByText(fx.unpricedItemName, { exact: true }) })
    await expect(card.first()).toBeVisible({ timeout: 15_000 })
    await card.first().click()
    const secondRow = page.locator('tr', { hasText: fx.unpricedItemName })
    await expect(secondRow).toBeVisible({ timeout: 10_000 })
    await pickCartPriceUse(page, options.secondRowPriceUse, 1)

    // The monthly is typed while the second line is still what it was.
    await panel.getByLabel('Typed months').fill('12')
    await panel.getByLabel('Typed monthly installment').fill('1400')

    // Then the second line is overridden to ₱0.00.
    const overrideButton = secondRow.getByText(/No price — Override|Override price/).first()
    await overrideButton.click()
    await expect(page.getByRole('heading', { name: 'Price Override' })).toBeVisible()
    await page.getByLabel('New unit price').fill('0')
    await page.getByRole('button', { name: 'Apply Override' }).click()
    await expect(page.getByRole('heading', { name: 'Price Override' })).toHaveCount(0)

    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(/^1400(\.00)?$/)
    await panel.getByLabel('First due date').fill(fmi)
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)

    const section = exceptionSection(page)
    await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
    await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
    await fillStable(
      section.getByLabel('Note for the price override or typed terms'),
      'Outdoor unit goes with the indoor unit'
    )

    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    const downPayment = (await panel.getByLabel('Typed down payment').inputValue()).replace(
      /,/g,
      ''
    )
    if (Number(downPayment) > 0) {
      await page
        .getByTestId('dp-payment-mode-toggle')
        .getByRole('button', { name: 'Cash', exact: true })
        .click()
      await fillStable(page.getByLabel('Amount received'), downPayment)
      await fillStable(page.getByPlaceholder('CR Number'), `CR-${options.tag}-${Date.now()}`)
    }

    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 25_000,
    })

    const listRes = await page.request.get('/api/pos/transactions', {
      params: { search: salesInvoiceNumber },
    })
    const listBody = await listRes.json()
    const sale = (
      (listBody.data ?? listBody) as { id: string; salesInvoiceNumber: string | null }[]
    ).find((t) => t.salesInvoiceNumber === salesInvoiceNumber)!
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()

    // The account the collectors see starts on the typed date, on the typed monthly.
    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const account = (
      (accountsBody.data ?? accountsBody) as { customerId: string; nextDueDate: string | null }[]
    ).find((a) => a.customerId === customer.id)!
    expect(String(account.nextDueDate).slice(0, 10)).toBe(fmi)
    return detail
  }

  const expectZeroLineHoldsNoShare = (detail: {
    lines: { manualMonthlyInstallment: string | number; unitPrice: string | number }[]
  }) => {
    expect(detail.lines).toHaveLength(2)
    const free = detail.lines.find((l) => Number(l.unitPrice) === 0)!
    const priced = detail.lines.find((l) => Number(l.unitPrice) > 0)!
    expect(Number(free.manualMonthlyInstallment)).toBe(0)
    expect(Number(priced.manualMonthlyInstallment)).toBe(1400)
  }

  test('PO2-F10: a line overridden to ₱0.00 stays on the typed plan with a ₱0 share, and the sale posts', async ({
    page,
  }) => {
    // Rung up as "No price — Override", then overridden to nothing.
    const detail = await sellWithZeroPricedSecondLine(page, {
      secondRowPriceUse: fx.noListPriceUseName,
      tag: 'PO2F10',
    })
    expectZeroLineHoldsNoShare(detail)
  })

  test('PO2-F11: a priced line that already holds a share gives it back when it is overridden to ₱0.00', async ({
    page,
  }) => {
    // Priced from the list first (so the monthly is shared to it), then overridden.
    const detail = await sellWithZeroPricedSecondLine(page, {
      secondRowPriceUse: fx.priceUseTypeName,
      tag: 'PO2F11',
    })
    expectZeroLineHoldsNoShare(detail)
  })

  // The FMI date is a field of its own: a plain rate-card plan takes it without
  // typing the plan, and so without the override's reason and note.
  test('PO2-F08: an FMI date entered on a rate-card plan posts — the schedule starts on it, and it is not an override', async ({
    page,
  }) => {
    const { customer } = await startInstallmentSale(page)
    const salesInvoiceNumber = `SI-PO2F08-${Date.now()}`
    const fmi = todayPlus(40)

    // A Financing Term, not a typed plan.
    await openCustomSelect(page.getByRole('combobox', { name: 'Select a term…' }))
    await page
      .getByRole('option', { name: /months/ })
      .first()
      .click()
    await expect(typedPlan(page)).toHaveCount(0)

    await fillStable(page.getByTestId('fmi-date-input'), fmi)
    await expect(page.getByTestId('fmi-date-note')).toContainText('First installment due')
    // No reason, no note: the date is not an override.
    await expect(exceptionSection(page)).toHaveCount(0)

    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    // The down payment (10% of the 12,000 item) is collected here.
    await fillStable(page.getByPlaceholder('0.00').first(), '1200')
    await fillStable(page.getByPlaceholder('CR Number'), `CR-PO2F08-${Date.now()}`)

    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 25_000,
    })

    // What posted, read back through the API: a rate-card plan, not a typed one,
    // with no reason or note on the sale...
    const listRes = await page.request.get('/api/pos/transactions', {
      params: { search: salesInvoiceNumber },
    })
    const listBody = await listRes.json()
    const sale = (
      (listBody.data ?? listBody) as { id: string; salesInvoiceNumber: string | null }[]
    ).find((t) => t.salesInvoiceNumber === salesInvoiceNumber)!
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    expect(detail.lines[0].manualPlan).toBeFalsy()
    expect(detail.lines[0].financingTermId).not.toBeNull()
    expect(detail.exceptionReasonId ?? null).toBeNull()
    expect(detail.exceptionNote ?? null).toBeNull()

    // ...and the account the collectors see starts on the entered date.
    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const account = (
      (accountsBody.data ?? accountsBody) as {
        customerId: string
        nextDueDate: string | null
      }[]
    ).find((a) => a.customerId === customer.id)!
    expect(String(account.nextDueDate).slice(0, 10)).toBe(fmi)
  })
})
