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
  pickFromSearchCombobox,
} from './utils'

// Docket NIG #105 — a credit application with an override price, down payment
// and monthly installment, and the till showing that price when the application
// is picked. Backend rules: backend/test/credit-application-financing
// .e2e-spec.ts (CP-01…10).

const PREFIX = 'E2E CustomPrice'
const BRANCH = 'Bago'
const LIST_PRICE = 18630
const CUSTOM_PRICE = 20000
const DOWN = 8000
const MONTHLY = 1000

type Fixtures = {
  itemId: string
  itemName: string
  /** Has the item at LIST_PRICE — what the till shows normally. */
  listedUseName: string
  listedUseId: string
  /** No price list at all, like PROMO in the ticket's screenshot. */
  unlistedUseId: string
  unlistedUseName: string
  priceListId: string
  branchId: string
  termId: string
  /** Docket NIG #116 — a typed price needs a reason (and a note). */
  reasonId: string
}

let fx: Fixtures
const createdCustomerIds: string[] = []

const ownerRequest = (
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string
): Promise<APIRequestContext> =>
  playwright.request.newContext({ baseURL, storageState: 'e2e/.auth/business-owner.json' })

async function ok(res: { ok(): boolean; text(): Promise<string>; json(): Promise<unknown> }) {
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as Record<string, unknown>
}

async function createFixtures(request: APIRequestContext): Promise<Fixtures> {
  const stamp = Date.now()
  const anyItem = await (await request.get('/api/inventory/items?limit=1')).json()
  const itemName = `${PREFIX} TV ${stamp}`
  const item = await ok(
    await request.post('/api/inventory/items', {
      data: {
        sku: `E2E-105-${stamp}`,
        name: itemName,
        baseUnitId: anyItem.data[0].baseUnit.id,
        isSerialTracked: false,
        sellingPrice: LIST_PRICE,
      },
    })
  )
  const itemId = item.id as string
  await request.post(`/api/inventory/items/${itemId}/submit`)
  await request.post(`/api/inventory/items/${itemId}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${itemId}/approve`, { data: {} })

  const branches = (await (await request.get('/api/branches?limit=200')).json()).data as {
    id: string
    name: string
  }[]
  const branchId = branches.find((b) => b.name === BRANCH)!.id
  const warehouses = (await (await request.get('/api/inventory/warehouses?limit=200')).json())
    .data as { id: string; branchId: string | null }[]
  const adjustment = await ok(
    await request.post('/api/inventory/adjustments', {
      data: {
        warehouseId: warehouses.find((w) => w.branchId === branchId)!.id,
        adjustmentDate: new Date().toISOString().slice(0, 10),
        reasonCode: 'found',
        notes: 'E2E custom price fixture stock',
        lines: [{ itemId, expectedQty: 0, actualQty: 50 }],
      },
    })
  )
  for (const step of ['confirm', 'investigate', 'approve']) {
    await ok(await request.patch(`/api/inventory/adjustments/${adjustment.id}/${step}`))
  }

  const priceUse = (name: string) =>
    request.post('/api/inventory/price-use-types', { data: { name } }).then(ok)
  const listedUseName = `${PREFIX} PU ${stamp}`
  const unlistedUseName = `${PREFIX} PU NoList ${stamp}`
  const listed = await priceUse(listedUseName)
  const unlisted = await priceUse(unlistedUseName)
  const priceList = await ok(
    await request.post('/api/inventory/price-lists', {
      data: { name: `${PREFIX} List ${stamp}`, priceUseTypeId: listed.id },
    })
  )
  await ok(
    await request.post(`/api/inventory/price-lists/${priceList.id}/items`, {
      data: { items: [{ itemId, price: LIST_PRICE }] },
    })
  )
  await ok(await request.post(`/api/inventory/price-lists/${priceList.id}/approve`, { data: {} }))

  const terms = (await (
    await request.get('/api/pos/financing-terms/active', { params: { branchId } })
  ).json()) as { id: string; termMonths: number }[]

  return {
    itemId,
    itemName,
    listedUseName,
    listedUseId: listed.id as string,
    unlistedUseId: unlisted.id as string,
    unlistedUseName,
    priceListId: priceList.id as string,
    branchId,
    termId: terms.find((t) => t.termMonths === 12)!.id,
    reasonId: (
      (await (
        await request.get('/api/pos/override-reasons', { params: { activeOnly: 'true' } })
      ).json()) as { id: string }[]
    )[0].id,
  }
}

/** Docket NIG #116 — the item row's "Override price": type the price, Apply. */
async function overrideTo(page: Page, price: number): Promise<void> {
  const button = page.getByTestId('credit-application-override-button-0')
  if (await button.count()) await button.click()
  else
    await page
      .getByTestId('credit-application-override-price-0')
      .getByRole('button', { name: 'Change' })
      .click()
  const editor = page.getByTestId('credit-application-override-editor-0')
  await editor.getByLabel('Override price').fill(String(price))
  await editor.getByRole('button', { name: 'Apply' }).click()
}

/** The item row once overridden reads the typed price. */
const overriddenRow = (page: Page) => page.getByTestId('credit-application-override-price-0')

async function ensureOpenSession(request: APIRequestContext, branchId: string): Promise<void> {
  const terminals = (await (
    await request.get('/api/pos/terminals', { params: { branchId } })
  ).json()) as { id: string; status: string }[]
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = (await (
    await request.get('/api/pos/sessions', { params: { terminalId: terminal.id, status: 'open' } })
  ).json()) as { id: string }[]
  if (open.length) return
  await request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
}

async function createCustomer(request: APIRequestContext): Promise<{ id: string; name: string }> {
  const stamp = Date.now()
  const name = `${PREFIX} Applicant ${stamp}`
  const customer = await ok(
    await request.post('/api/crm/customers', {
      data: { name, customerType: 'individual', phone: `0917${stamp.toString().slice(-7)}` },
    })
  )
  createdCustomerIds.push(customer.id as string)
  return { id: customer.id as string, name }
}

const inDays = (days: number): string => {
  const d = new Date(Date.now() + days * 86_400_000)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
}

/** An approved application: the override one, or (custom = false) a plain one. */
async function approvedApplication(
  request: APIRequestContext,
  customerId: string,
  custom: boolean
): Promise<string> {
  const application = await ok(
    await request.post('/api/credit/applications', {
      data: {
        branchId: fx.branchId,
        applicantCustomerId: customerId,
        priceUseTypeId: custom ? fx.unlistedUseId : fx.listedUseId,
        items: [{ itemId: fx.itemId, ...(custom ? { customPrice: CUSTOM_PRICE } : {}) }],
        ...(custom ? { overrideReasonId: fx.reasonId, overrideNote: 'E2E override' } : {}),
        financingTermId: fx.termId,
        downPayment: custom ? DOWN : 2000,
        ...(custom ? { manualMonthlyInstallment: MONTHLY, firstDueDate: inDays(30) } : {}),
      },
    })
  )
  await ok(await request.patch(`/api/credit/applications/${application.id}/submit`))
  return application.applicationNumber as string
}

const cartRow = (page: Page) => page.locator('tr', { hasText: fx.itemName })
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
const typedPanel = (page: Page) => page.getByTestId('typed-plan')

async function startSale(page: Page, customerName: string): Promise<void> {
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, BRANCH)
  const search = page.getByPlaceholder('Search by name or serial')
  await expect(search).toBeVisible({ timeout: 15_000 })
  await search.fill(fx.itemName)
  const card = page
    .getByRole('button')
    .filter({ has: page.getByText(fx.itemName, { exact: true }) })
  await expect(card.first()).toBeVisible({ timeout: 15_000 })
  await card.first().click()
  await pickCartPriceUse(page, fx.listedUseName)
  // The normal price, before any application.
  await expect(cartRow(page)).toContainText(peso(LIST_PRICE), { timeout: 15_000 })
  const input = page.getByPlaceholder('Search by name or phone…')
  await input.click()
  await fillStable(input, customerName)
  await page.getByRole('button', { name: new RegExp(customerName) }).click()
}

const goInstallment = (page: Page) =>
  page.getByRole('button', { name: 'Installment', exact: true }).click()

async function pickApplication(page: Page, from: RegExp | string, to: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: from })
  await openCustomSelect(trigger)
  await page.getByRole('option').filter({ hasText: to }).click()
}

/** Finishes the installment sale on screen and reads the posted line back. */
async function completeSaleAndCheck(page: Page): Promise<void> {
  const section = page.getByTestId('price-override-exception')
  await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
  await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
  await fillStable(
    section.getByLabel('Note for the price override or typed terms'),
    'Price from the credit application'
  )
  const salesInvoiceNumber = `SI-105-${Date.now()}`
  await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
  await page
    .getByTestId('dp-payment-mode-toggle')
    .getByRole('button', { name: 'Cash', exact: true })
    .click()
  await fillStable(page.getByLabel('Amount received'), String(DOWN))
  await fillStable(page.getByPlaceholder('CR Number'), `CR-105-${Date.now()}`)
  await page.getByRole('button', { name: /Create Installment Plan/ }).click()
  await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
    timeout: 30_000,
  })

  const list = await (
    await page.request.get('/api/pos/transactions', { params: { search: salesInvoiceNumber } })
  ).json()
  const sale = ((list.data ?? list) as { id: string; salesInvoiceNumber: string | null }[]).find(
    (t) => t.salesInvoiceNumber === salesInvoiceNumber
  )!
  const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
  expect(Number(detail.lines[0].unitPrice)).toBe(CUSTOM_PRICE)
  // Recorded as an override, with who made it and the list price it replaced —
  // what the override log reads.
  expect(detail.lines[0].priceOverrideBy).toBeTruthy()
  expect(Number(detail.lines[0].listUnitPrice)).toBe(LIST_PRICE)
  expect(Number(detail.lines[0].manualMonthlyInstallment)).toBe(MONTHLY)
}

test.describe('Docket NIG #105 — override price on a credit application', () => {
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
    await request.dispose()
  })

  test('CAP-F01: an item with no price list is saved with a custom price, down and monthly', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request)
    await gotoReady(
      page,
      `/pos/credit-applications/new?applicantCustomerId=${customer.id}&applicantName=${encodeURIComponent(customer.name)}`
    )

    await pickFromSearchCombobox(
      page,
      'Search item by name, SKU, or model number…',
      fx.itemName,
      fx.itemName,
      fx.itemName
    )

    // Docket NIG #116 — a new application no longer starts on WIP (CR-BR, else
    // the item's lowest in-house price), so the box is found by its test id.
    await openCustomSelect(page.getByTestId('price-use-select'))
    await page.getByRole('option', { name: fx.unlistedUseName }).click()
    await openCustomSelect(page.getByRole('combobox', { name: 'Select a term' }))
    await page.getByRole('option', { name: '12 months' }).first().click()
    await expect(page.getByText(/not on an active\s+price list/)).toBeVisible()

    await overrideTo(page, CUSTOM_PRICE)
    // Docket NIG #116 — and say why.
    await page.locator('#override-reason').selectOption(fx.reasonId)
    await page.locator('#override-note').fill('E2E override')
    await expect(page.getByText(/not on an active\s+price list/)).toHaveCount(0)
    await page.locator('input[name="downPayment"]').fill(String(DOWN))

    // Short of the price: said so under the box, before anything is sent.
    await page.getByTestId('manual-monthly-input').fill('500')
    await expect(page.getByText(/less than the ₱20,000.00 price/)).toBeVisible()
    await page.getByTestId('manual-monthly-input').fill(String(MONTHLY))
    await expect(page.getByText(/less than the ₱20,000.00 price/)).toHaveCount(0)
    await expect(page.getByText('PNV (monthly x term)')).toBeVisible()
    // LCP follows the custom price on its own.
    await expect(page.locator('input[name="lcp"]')).toHaveValue(String(CUSTOM_PRICE))

    await page.locator('input[name="firstDueDate"]').fill(inDays(30))
    await openCustomSelect(page.getByRole('combobox', { name: 'Where it was collected…' }))
    await page.getByRole('option', { name: 'Branch' }).click()
    await openCustomSelect(
      page.locator(
        "xpath=//label[contains(., 'Applicant is unit user')]/following::button[@role='combobox'][1]"
      )
    )
    await page.getByRole('option', { name: 'Yes' }).click()
    await page.getByRole('checkbox', { name: /Paper form fully complete/ }).check()
    await page.getByRole('button', { name: 'Submit Application' }).click()

    await expect(page).toHaveURL(/\/pos\/credit-applications\/[0-9a-f-]{36}/, { timeout: 30_000 })
    await expect(page.getByTestId('credit-application-detail-overridden')).toBeVisible()
    await expect(page.getByText('(typed)')).toBeVisible()
  })

  test('CAP-F02: picking the application at the till replaces the normal price, and the sale posts', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request)
    await approvedApplication(page.request, customer.id, true)
    await startSale(page, customer.name)
    await goInstallment(page)

    // One approved application: the till picks it, and its price replaces the list's.
    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 15_000 })
    const panel = typedPanel(page)
    await expect(panel.getByLabel('Typed months')).toHaveValue('12')
    await expect(panel.getByLabel('Typed down payment')).toHaveValue(/^8000(\.00)?$/)
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(/^1000(\.00)?$/)
    await expect(panel.getByLabel('First due date')).toHaveValue(inDays(30))
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)

    await completeSaleAndCheck(page)
  })

  test('CAP-F03: removing, switching or going to cash puts the normal price back', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request)
    const plain = await approvedApplication(page.request, customer.id, false)
    const custom = await approvedApplication(page.request, customer.id, true)
    await startSale(page, customer.name)
    await goInstallment(page)

    // Two to choose from: nothing changes until one is picked.
    await expect(
      page.getByRole('combobox', { name: 'Select an approved application…' })
    ).toBeVisible({ timeout: 15_000 })
    await expect(cartRow(page)).toContainText(peso(LIST_PRICE))

    await pickApplication(page, 'Select an approved application…', custom)
    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE))
    await expect(typedPanel(page)).toBeVisible()

    await pickApplication(page, new RegExp(custom), plain)
    await expect(cartRow(page)).toContainText(peso(LIST_PRICE))
    await expect(typedPanel(page)).toHaveCount(0)

    await pickApplication(page, new RegExp(plain), custom)
    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE))

    // What the cashier changes afterwards stands.
    await typedPanel(page).getByLabel('Typed monthly installment').fill('1100')
    await typedPanel(page).getByLabel('Typed months').click()
    await expect(typedPanel(page).getByLabel('Typed monthly installment')).toHaveValue(
      /^1100(\.00)?$/
    )

    await page.getByRole('button', { name: 'Cash', exact: true }).first().click()
    await expect(cartRow(page)).toContainText(peso(LIST_PRICE))
    await expect(cartRow(page)).not.toContainText(peso(CUSTOM_PRICE))
  })

  test('CAP-F04: an override made at the till goes onto the new application form', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request)
    await startSale(page, customer.name)
    await goInstallment(page)
    await cartRow(page).getByTestId('override-price').click()
    await expect(page.getByRole('heading', { name: 'Price Override' })).toBeVisible()
    await page.getByLabel('New unit price').fill(String(CUSTOM_PRICE))
    await page.getByRole('button', { name: 'Apply Override' }).click()
    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE))

    await page.getByRole('button', { name: 'New credit application' }).click()
    await expect(page).toHaveURL(/\/pos\/credit-applications\/new/, { timeout: 30_000 })
    await expect(overriddenRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 15_000 })
  })

  test('CAP-F05: "Continue to sale" builds the cart at the override price', async ({ page }) => {
    const customer = await createCustomer(page.request)
    const number = await approvedApplication(page.request, customer.id, true)
    const found = await (
      await page.request.get('/api/credit/applications', { params: { search: number } })
    ).json()
    await gotoReady(page, `/pos/credit-applications/${found.data[0].id}`)
    await page.getByRole('button', { name: 'Continue to sale' }).first().click()
    await expect(page).toHaveURL(/\/pos\/checkout/, { timeout: 30_000 })
    await pickCheckoutSession(page, BRANCH)

    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 30_000 })
    const panel = typedPanel(page)
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(/^1000(\.00)?$/)
    await expect(panel.getByLabel('Typed down payment')).toHaveValue(/^8000(\.00)?$/)
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
  })

  test('CAP-F06: a draft is edited with its override price and monthly', async ({ page }) => {
    const customer = await createCustomer(page.request)
    const draft = await ok(
      await page.request.post('/api/credit/applications', {
        data: {
          branchId: fx.branchId,
          applicantCustomerId: customer.id,
          priceUseTypeId: fx.unlistedUseId,
          items: [{ itemId: fx.itemId, customPrice: CUSTOM_PRICE }],
          overrideReasonId: fx.reasonId,
          overrideNote: 'E2E override',
          financingTermId: fx.termId,
          downPayment: DOWN,
          manualMonthlyInstallment: MONTHLY,
        },
      })
    )
    await gotoReady(page, `/pos/credit-applications/${draft.id}`)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(overriddenRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 10_000 })
    await expect(page.getByTestId('manual-monthly-input')).toHaveValue(String(MONTHLY))

    await overrideTo(page, 26000)
    await page.getByTestId('manual-monthly-input').fill('1500')
    await page.getByRole('button', { name: /^Save/ }).click()
    await expect(page.getByRole('button', { name: 'Save Changes' })).toHaveCount(0, {
      timeout: 20_000,
    })

    const saved = await (await page.request.get(`/api/credit/applications/${draft.id}`)).json()
    expect(Number(saved.requestedAmount)).toBe(26000)
    expect(Number(saved.items[0].customPrice)).toBe(26000)
    expect(Number(saved.manualMonthlyInstallment)).toBe(1500)
    expect(Number(saved.downPayment)).toBe(DOWN)
  })

  test('CAP-F07: a parked sale comes back and shows the override price again', async ({ page }) => {
    const customer = await createCustomer(page.request)
    await approvedApplication(page.request, customer.id, true)
    await startSale(page, customer.name)
    await goInstallment(page)
    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 15_000 })

    const label = `${PREFIX} park ${Date.now()}`
    await page.getByRole('button', { name: 'Park Sale' }).first().click()
    await page.getByPlaceholder('e.g. Customer waiting on size').fill(label)
    await page.getByRole('button', { name: 'Park Sale' }).last().click()
    await expect(cartRow(page)).toHaveCount(0, { timeout: 15_000 })

    await gotoReady(page, '/pos/parked-sales')
    const parked = page.locator('tr, li, div').filter({ hasText: label }).last()
    await parked.getByRole('button', { name: /Resume/ }).click()
    await expect(page).toHaveURL(/\/pos\/checkout/, { timeout: 30_000 })
    await pickCheckoutSession(page, BRANCH)

    await expect(cartRow(page)).toContainText(peso(CUSTOM_PRICE), { timeout: 30_000 })
    const panel = typedPanel(page)
    await expect(panel.getByLabel('Typed monthly installment')).toHaveValue(/^1000(\.00)?$/, {
      timeout: 20_000,
    })
    await expect(panel.getByLabel('Typed down payment')).toHaveValue(/^8000(\.00)?$/)
    await expect(page.getByTestId('typed-plan-problem')).toHaveCount(0)
    await completeSaleAndCheck(page)
  })
})
