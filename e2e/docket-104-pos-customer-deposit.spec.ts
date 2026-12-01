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
  pickCartPriceUse,
  pickCheckoutSession,
} from './utils'

// Docket NIG #104 — a cashier pays a sale from the customer's unapplied deposit
// at POS Checkout. Picking a customer with a deposit shows a green "Customer
// deposit available" box; the Payment section offers "Apply Customer Deposit ·
// ₱X", capped at what is due now. Applied, it leaves only the rest for Cash or
// Card; when it covers everything the button reads "Complete sale and issue
// invoice". The deposit is recorded as a customer_deposit payment.
//
// Checkout posts through Next server actions, so what was recorded is read back
// through the API by the sale's Sales Invoice No. (as pos-checkout-mixed-payment
// does). The in-house down payment and the void/refund paths are covered by the
// backend e2e (test/docket-104-pos-customer-deposit.e2e-spec.ts).
//
// A deposit is a New Receipt, which the API cannot delete: each test uses its
// own customer, and the receipts stay until the next test-DB reset.
//
// Run (one file, one worker):
//   npx playwright test e2e/docket-104-pos-customer-deposit.spec.ts --workers=1

const PREFIX = 'E2E D104Deposit'
const BRANCH = 'Bago'
const ITEM_PRICE = 8000

type Fixtures = {
  itemId: string
  itemName: string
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
      sku: `E2E-D104-${stamp}`,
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
      notes: 'E2E Docket 104 fixture stock',
      lines: [{ itemId: item.id, expectedQty: 0, actualQty: 50 }],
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
  const listRes = await request.post('/api/inventory/price-lists', {
    data: { name: `${PREFIX} List ${stamp}`, priceUseTypeId: priceUseType.id },
  })
  expect(listRes.ok(), await listRes.text()).toBeTruthy()
  const priceList = await listRes.json()
  const itemsRes = await request.post(`/api/inventory/price-lists/${priceList.id}/items`, {
    data: { items: [{ itemId: item.id, price: ITEM_PRICE }] },
  })
  expect(itemsRes.ok(), await itemsRes.text()).toBeTruthy()
  const approveRes = await request.post(`/api/inventory/price-lists/${priceList.id}/approve`, {
    data: {},
  })
  expect(approveRes.ok(), await approveRes.text()).toBeTruthy()

  return {
    itemId: item.id,
    itemName,
    priceUseTypeName,
    priceUseTypeId: priceUseType.id,
    priceListId: priceList.id,
    branchId,
  }
}

async function createCustomer(
  request: APIRequestContext,
  label: string,
  deposit?: number
): Promise<{ id: string; name: string }> {
  const name = `${PREFIX} ${label} ${Date.now()}`
  const res = await request.post('/api/crm/customers', {
    data: { name, customerType: 'individual', phone: `0917${Date.now().toString().slice(-7)}` },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const customer = await res.json()
  createdCustomerIds.push(customer.id)
  if (deposit) {
    const receiptRes = await request.post('/api/accounting/acknowledgement-receipts', {
      data: {
        receiptType: 'COLLECTION',
        branchId: fx.branchId,
        paymentDate: new Date().toISOString().slice(0, 10),
        payerName: name,
        customerId: customer.id,
        reference: `CR-D104-${label}-${Date.now()}`,
        amount: deposit,
        creditEntry: 'CUSTOMER_DEPOSIT',
      },
    })
    expect(receiptRes.ok(), await receiptRes.text()).toBeTruthy()
  }
  return { id: customer.id, name }
}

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

/** A cash sale in the cart for a customer (with a deposit when asked). */
async function readyCashSale(
  page: Page,
  label: string,
  salesInvoiceNumber: string,
  deposit?: number
) {
  const customer = await createCustomer(page.request, label, deposit)
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, BRANCH)
  await addItem(page)
  await selectCustomer(page, customer.name)
  await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
  return customer
}

const confirm = (page: Page) =>
  page.getByRole('button', {
    name: /Confirm Sale|Underpaid by|Complete sale and issue invoice/,
  })
const applyButton = (page: Page) => page.getByTestId('apply-customer-deposit')

async function paymentsOf(request: APIRequestContext, salesInvoiceNumber: string) {
  const res = await request.get('/api/pos/transactions', { params: { search: salesInvoiceNumber } })
  const body = await res.json()
  const [sale] = (
    (body.data ?? body) as { id: string; salesInvoiceNumber: string | null }[]
  ).filter((t) => t.salesInvoiceNumber === salesInvoiceNumber)
  const detail = await (await request.get(`/api/pos/transactions/${sale.id}`)).json()
  return (detail.payments as { paymentMethod: string; amount: string }[]).map((p) => ({
    method: p.paymentMethod,
    amount: Number(p.amount),
  }))
}

async function availableDeposit(request: APIRequestContext, customerId: string) {
  const res = await request.get(`/api/accounting/customer-deposits/customers/${customerId}`)
  return Number((await res.json()).available)
}

test.describe('POS Checkout — apply a customer deposit (Docket #104)', () => {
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
      await request.delete(`/api/inventory/items/${fx.itemId}`).catch(() => {})
    }
    await request.dispose()
  })

  test('D104-F01: the green box shows the deposit once the customer is picked; none without one', async ({
    page,
  }) => {
    await readyCashSale(page, 'F01', `SI-D104F01-${Date.now()}`, 21510)
    const box = page.getByTestId('customer-deposit-available')
    await expect(box).toBeVisible({ timeout: 15_000 })
    await expect(box).toContainText('Customer deposit available')
    await expect(box).toContainText('unapplied')
    await expect(page.getByTestId('customer-deposit-amount')).toHaveText('₱21,510.00')
    await expect(applyButton(page)).toHaveText('Apply Customer Deposit · ₱8,000.00')

    await readyCashSale(page, 'F01none', `SI-D104F01N-${Date.now()}`)
    await expect(page.getByTestId('customer-deposit-available')).toHaveCount(0)
    await expect(applyButton(page)).toHaveCount(0)
  })

  test('D104-F02: a cash sale fully covered — Still to collect ₱0.00, "Complete sale and issue invoice", one customer_deposit payment', async ({
    page,
  }) => {
    const salesInvoiceNumber = `SI-D104F02-${Date.now()}`
    const customer = await readyCashSale(page, 'F02', salesInvoiceNumber, 21510)
    await applyButton(page).click()
    await expect(applyButton(page)).toHaveText('Customer deposit applied · ₱8,000.00')
    await expect(page.getByTestId('customer-deposit-applied')).toHaveText('₱8,000.00')
    await expect(page.getByTestId('customer-deposit-balance-after')).toHaveText('₱13,510.00')
    await expect(page.getByTestId('deposit-still-to-collect')).toHaveText('Still to collect ₱0.00')
    await expect(page.getByTestId('confirm-total-note')).toContainText('Sale covered by deposit')
    // No cash row is opened for a sale the deposit pays in full.
    await expect(page.getByLabel('Amount received')).toHaveCount(0)

    await expect(confirm(page)).toHaveText('Complete sale and issue invoice')
    await confirm(page).click()
    await expect(page.getByText('Sale Complete').or(page.getByText(/Sale completed/i))).toBeVisible(
      {
        timeout: 30_000,
      }
    )
    // The receipt names the deposit; it is not "financed / billed to account".
    await expect(page.getByTestId('success-customer-deposit-line')).toContainText(
      'Customer deposit'
    )
    await expect(page.getByTestId('success-customer-deposit-line')).toContainText('−₱8,000.00')
    await expect(page.getByText(/Financed \/ billed to account/)).toHaveCount(0)
    expect(await paymentsOf(page.request, salesInvoiceNumber)).toEqual([
      { method: 'customer_deposit', amount: 8000 },
    ])
    expect(await availableDeposit(page.request, customer.id)).toBe(13510)

    // The CRM Deposits card lists the use at POS against the sale.
    await gotoReady(page, `/crm/customers/${customer.id}`)
    await expect(page.getByTestId('deposit-unapplied')).toHaveText('₱13,510.00', {
      timeout: 15_000,
    })
    const draw = page.getByTestId('deposit-pos-draw-row')
    await expect(draw).toHaveCount(1)
    await expect(draw).toContainText('₱8,000.00')
    await expect(draw).toContainText(salesInvoiceNumber)
    await expect(draw).toContainText('Applied')
  })

  test('D104-F03: a smaller deposit is used in full and the rest is paid in cash', async ({
    page,
  }) => {
    const salesInvoiceNumber = `SI-D104F03-${Date.now()}`
    const customer = await readyCashSale(page, 'F03', salesInvoiceNumber, 3000)
    await expect(applyButton(page)).toHaveText('Apply Customer Deposit · ₱3,000.00')
    await applyButton(page).click()
    await expect(page.getByTestId('customer-deposit-payment')).toContainText(
      'Collect the remaining ₱5,000.00 by Cash or Card below.'
    )
    await fillStable(page.getByLabel('Amount received'), '5000')
    await expect(page.getByTestId('collection-status')).toHaveText('Fully collected')
    await confirm(page).click()
    await expect(page.getByText('Sale Complete').or(page.getByText(/Sale completed/i))).toBeVisible(
      {
        timeout: 30_000,
      }
    )
    await expect(page.getByTestId('success-customer-deposit-line')).toContainText('−₱3,000.00')
    const payments = await paymentsOf(page.request, salesInvoiceNumber)
    expect(payments).toHaveLength(2)
    expect(payments).toEqual(
      expect.arrayContaining([
        { method: 'customer_deposit', amount: 3000 },
        { method: 'cash', amount: 5000 },
      ])
    )
    expect(await availableDeposit(page.request, customer.id)).toBe(0)
  })

  test('D104-F04: tapping the applied deposit again takes it off — the full amount is due again', async ({
    page,
  }) => {
    await readyCashSale(page, 'F04', `SI-D104F04-${Date.now()}`, 21510)
    await applyButton(page).click()
    await expect(page.getByLabel('Amount received')).toHaveCount(0)
    await applyButton(page).click()
    await expect(applyButton(page)).toHaveText('Apply Customer Deposit · ₱8,000.00')
    await expect(page.getByLabel('Amount received')).toBeVisible()
    await expect(page.getByTestId('confirm-total-note')).not.toContainText('deposit')
  })

  test('D104-F05: Reserve mode offers no deposit button', async ({ page }) => {
    await readyCashSale(page, 'F05', `SI-D104F05-${Date.now()}`, 21510)
    await expect(applyButton(page)).toBeVisible()
    await page
      .getByRole('button', { name: /^Reserve/ })
      .first()
      .click()
    await expect(applyButton(page)).toHaveCount(0)
  })

  test('D104-F06: a TPF cart offers no deposit button and the box says why', async ({ page }) => {
    await readyCashSale(page, 'F06', `SI-D104F06-${Date.now()}`, 21510)
    await expect(applyButton(page)).toBeVisible()
    await expect(page.getByTestId('customer-deposit-blocked')).toHaveCount(0)

    await page.getByRole('button', { name: 'Installment', exact: true }).click()
    await page.getByRole('button', { name: 'TPF Installment' }).click()
    await expect(page.getByTestId('customer-deposit-blocked')).toHaveText(
      "Can't be used on a TPF sale."
    )
    await expect(page.getByTestId('customer-deposit-available')).toBeVisible()
    await expect(applyButton(page)).toHaveCount(0)
  })
})
