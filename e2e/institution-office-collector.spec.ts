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
  deleteCustomers,
  openCustomSelect,
  pickCartPriceUse,
  pickCheckoutSession,
} from './utils'

// Institutional (business) customers, Private and Government, are assigned to
// the OFFICE collector when a POS installment sale creates their account, even
// where a field collector covers their barangay. Everyone else is assigned by
// coverage. The assignment rules are covered by backend/test/pos-institution-
// office-collector.e2e-spec.ts; this spec drives the till and reads the
// Collector column back, as an AR Clerk would.

const PREFIX = 'E2E Office'
const BRANCH = 'Bago'
const ITEM_PRICE = 12000
// A Basco, Batanes barangay no other fixture uses.
const BARANGAY = '020901014'

type Fixtures = {
  itemId: string
  itemName: string
  priceUseTypeId: string
  priceUseTypeName: string
  branchId: string
  fieldCollectorId: string
  fieldCollectorCode: string
}

type Buyer = {
  label: string
  customerType: 'business' | 'individual'
  businessCategory?: 'government' | 'private'
}

let fx: Fixtures
const createdCustomerIds: string[] = []

const ownerRequest = (
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string
): Promise<APIRequestContext> =>
  playwright.request.newContext({ baseURL, storageState: 'e2e/.auth/business-owner.json' })

async function send<T>(
  request: APIRequestContext,
  method: 'get' | 'post' | 'patch',
  url: string,
  data?: object
): Promise<T> {
  const res = await request[method](url, data ? { data } : undefined)
  expect(res.ok(), `${method} ${url}: ${await res.text()}`).toBeTruthy()
  return (await res.json()) as T
}

async function createStockedItem(
  request: APIRequestContext,
  branchId: string
): Promise<{ id: string; name: string }> {
  const stamp = Date.now()
  const anyItem = await send<{ data: { baseUnit: { id: string } }[] }>(
    request,
    'get',
    '/api/inventory/items?limit=1'
  )
  const item = await send<{ id: string; name: string }>(request, 'post', '/api/inventory/items', {
    sku: `E2E-OFC-${stamp}`,
    name: `${PREFIX} Item ${stamp}`,
    baseUnitId: anyItem.data[0].baseUnit.id,
    isSerialTracked: false,
    sellingPrice: ITEM_PRICE,
  })
  await request.post(`/api/inventory/items/${item.id}/submit`)
  await request.post(`/api/inventory/items/${item.id}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${item.id}/approve`, { data: {} })

  const warehouses = await send<{ data: { id: string; branchId: string | null }[] }>(
    request,
    'get',
    '/api/inventory/warehouses?limit=200'
  )
  const adjustment = await send<{ id: string }>(request, 'post', '/api/inventory/adjustments', {
    warehouseId: warehouses.data.find((w) => w.branchId === branchId)!.id,
    adjustmentDate: new Date().toISOString().slice(0, 10),
    reasonCode: 'found',
    notes: 'E2E office collector fixture stock',
    lines: [{ itemId: item.id, expectedQty: 0, actualQty: 20 }],
  })
  for (const step of ['confirm', 'investigate', 'approve']) {
    await send(request, 'patch', `/api/inventory/adjustments/${adjustment.id}/${step}`)
  }
  return item
}

async function createPriceUse(
  request: APIRequestContext,
  itemId: string
): Promise<{ id: string; name: string }> {
  const stamp = Date.now()
  const priceUse = await send<{ id: string; name: string }>(
    request,
    'post',
    '/api/inventory/price-use-types',
    { name: `${PREFIX} PU ${stamp}` }
  )
  const list = await send<{ id: string }>(request, 'post', '/api/inventory/price-lists', {
    name: `${PREFIX} List ${stamp}`,
    priceUseTypeId: priceUse.id,
  })
  await send(request, 'post', `/api/inventory/price-lists/${list.id}/items`, {
    items: [{ itemId, price: ITEM_PRICE }],
  })
  await send(request, 'post', `/api/inventory/price-lists/${list.id}/approve`, {})
  return priceUse
}

async function ensureOpenSession(request: APIRequestContext, branchId: string): Promise<void> {
  const terminals = await send<{ id: string; status: string }[]>(
    request,
    'get',
    `/api/pos/terminals?branchId=${branchId}`
  )
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = await send<{ id: string }[]>(
    request,
    'get',
    `/api/pos/sessions?terminalId=${terminal.id}&status=open`
  )
  if (open.length) return
  await send(request, 'post', '/api/pos/sessions/open', {
    terminalId: terminal.id,
    openingCash: 1000,
  })
}

async function createFixtures(request: APIRequestContext): Promise<Fixtures> {
  const branches = await send<{ data: { id: string; name: string }[] }>(
    request,
    'get',
    '/api/branches?limit=200'
  )
  const branchId = branches.data.find((b) => b.name === BRANCH)!.id
  const item = await createStockedItem(request, branchId)
  const priceUse = await createPriceUse(request, item.id)
  const fieldCollectorCode = `E2EOF${Date.now().toString().slice(-8)}`
  const collector = await send<{ id: string }>(request, 'post', '/api/crm/collectors', {
    stubNumber: fieldCollectorCode,
    name: `${PREFIX} Field Collector`,
    areaBarangayCodes: [BARANGAY],
  })
  await ensureOpenSession(request, branchId)
  return {
    itemId: item.id,
    itemName: item.name,
    priceUseTypeId: priceUse.id,
    priceUseTypeName: priceUse.name,
    branchId,
    fieldCollectorId: collector.id,
    fieldCollectorCode,
  }
}

/** A customer living where the field collector covers, with a co-maker. */
async function createBuyer(
  request: APIRequestContext,
  buyer: Buyer
): Promise<{ id: string; name: string; coMakers: { id: string }[] }> {
  const stamp = Date.now()
  const customer = await send<{ id: string; name: string; coMakers: { id: string }[] }>(
    request,
    'post',
    '/api/crm/customers',
    {
      name: `${PREFIX} ${buyer.label} ${stamp}`,
      customerType: buyer.customerType,
      ...(buyer.businessCategory ? { businessCategory: buyer.businessCategory } : {}),
      ...(buyer.businessCategory === 'private' ? { businessType: 'corporation' } : {}),
      ...(buyer.customerType === 'business' ? { taxId: '000-000-000-000' } : {}),
      barangayCode: BARANGAY,
      phone: `0917${stamp.toString().slice(-7)}`,
      coMakers: [
        { name: `${PREFIX} Co-Maker`, relationship: 'Sibling', contactNumber: '09171112222' },
      ],
    }
  )
  createdCustomerIds.push(customer.id)
  return customer
}

/** Draft, one ID document, submit (which approves it). */
async function approveApplication(
  request: APIRequestContext,
  customer: { id: string; coMakers: { id: string }[] }
): Promise<void> {
  const application = await send<{ id: string }>(request, 'post', '/api/credit/applications', {
    branchId: fx.branchId,
    applicantCustomerId: customer.id,
    coMakerId: customer.coMakers[0].id,
    priceUseTypeId: fx.priceUseTypeId,
    items: [{ itemId: fx.itemId }],
  })
  const upload = await request.post('/api/files/upload', {
    multipart: {
      file: { name: 'id.txt', mimeType: 'text/plain', buffer: Buffer.from('fake id') },
    },
  })
  const file = (await upload.json()) as { id: string }
  await send(request, 'post', `/api/credit/applications/${application.id}/documents`, {
    fileId: file.id,
    documentType: 'applicant_id',
  })
  await send(request, 'patch', `/api/credit/applications/${application.id}/submit`)
}

/** Sells the fixture item to the customer on installment, at the till. */
async function sellOnInstallment(page: Page, customerName: string): Promise<void> {
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, BRANCH)

  const search = page.getByPlaceholder('Search by name or serial')
  await expect(search).toBeVisible({ timeout: 30_000 })
  await search.fill(fx.itemName)
  const card = page
    .getByRole('button')
    .filter({ has: page.getByText(fx.itemName, { exact: true }) })
  await expect(card.first()).toBeVisible({ timeout: 15_000 })
  await card.first().click()
  await pickCartPriceUse(page, fx.priceUseTypeName)

  const customer = page.getByPlaceholder('Search by name or phone…')
  await customer.click()
  await fillStable(customer, customerName)
  await page.getByRole('button', { name: new RegExp(customerName) }).click()

  await page.getByRole('button', { name: 'Installment', exact: true }).click()
  const term = page.getByRole('combobox', { name: 'Select a term…' })
  await expect(term).toBeVisible({ timeout: 15_000 })
  await openCustomSelect(term)
  await page.getByRole('listbox').getByRole('option').first().click()

  await fillStable(page.getByLabel('Sales Invoice No.'), `SI-OFC-${Date.now()}`)
  await page
    .getByTestId('dp-payment-mode-toggle')
    .getByRole('button', { name: 'Cash', exact: true })
    .click()
  await fillStable(page.getByLabel('Amount received'), String(ITEM_PRICE / 10))
  await fillStable(page.getByPlaceholder('CR Number'), `CR-OFC-${Date.now()}`)

  // Not clickStable — this submits a real sale.
  await page.getByRole('button', { name: /Create Installment Plan/ }).click()
  await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
    timeout: 30_000,
  })
}

/** The Installment Accounts row for the customer's one account. */
async function expectCollectorOnList(
  page: Page,
  customerId: string,
  collectorCode: string
): Promise<void> {
  const accounts = await send<{ data: { accountNumber: string }[] }>(
    page.request,
    'get',
    `/api/crm/installment-accounts?customerId=${customerId}`
  )
  expect(accounts.data).toHaveLength(1)
  const { accountNumber } = accounts.data[0]

  await gotoReady(page, '/crm/installment-accounts')
  await fillStable(page.getByPlaceholder('Search account number…'), accountNumber)
  const row = page.getByRole('row').filter({ hasText: accountNumber })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row.getByRole('cell').nth(3)).toContainText(collectorCode)
}

test.describe('Institutional accounts are assigned to the OFFICE collector', () => {
  test.beforeAll(async ({ playwright }, testInfo) => {
    testInfo.setTimeout(120_000)
    const request = await ownerRequest(playwright, testInfo.project.use.baseURL!)
    fx = await createFixtures(request)
    await request.dispose()
  })

  test.afterAll(async ({ playwright }, testInfo) => {
    const request = await ownerRequest(playwright, testInfo.project.use.baseURL!)
    await deleteCustomers(request, createdCustomerIds)
    if (fx) await request.delete(`/api/crm/collectors/${fx.fieldCollectorId}`)
    await request.dispose()
  })

  test('IOF-01: a Government institution is assigned to OFFICE, with no credit application', async ({
    page,
  }) => {
    test.setTimeout(150_000)
    const customer = await createBuyer(page.request, {
      label: 'Government',
      customerType: 'business',
      businessCategory: 'government',
    })

    await sellOnInstallment(page, customer.name)

    await expectCollectorOnList(page, customer.id, 'OFFICE')
  })

  test('IOF-02: a Private institution is assigned to OFFICE', async ({ page }) => {
    test.setTimeout(150_000)
    const customer = await createBuyer(page.request, {
      label: 'Private',
      customerType: 'business',
      businessCategory: 'private',
    })
    await approveApplication(page.request, customer)

    await sellOnInstallment(page, customer.name)

    await expectCollectorOnList(page, customer.id, 'OFFICE')
  })

  test('IOF-03: an individual is still assigned to the collector covering the barangay', async ({
    page,
  }) => {
    test.setTimeout(150_000)
    const customer = await createBuyer(page.request, {
      label: 'Individual',
      customerType: 'individual',
    })
    await approveApplication(page.request, customer)

    await sellOnInstallment(page, customer.name)

    await expectCollectorOnList(page, customer.id, fx.fieldCollectorCode)
  })
})
