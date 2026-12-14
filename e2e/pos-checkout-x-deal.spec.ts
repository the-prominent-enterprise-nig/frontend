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
  loginAs,
  pickCartPriceUse,
  pickCheckoutSession,
} from './utils'

// Scenario 67 — X-Deal (barter) at POS checkout. The backend rules (cart
// shape, ₱0 down payment, no credit application, reference required) are
// covered by backend/test/pos-x-deal-checkout.e2e-spec.ts; this spec covers
// the checkout UI that drives them, plus the X-DEAL badge wherever the sale
// and its installment account are listed. Case IDs (XD-F…) match
// docs/scenario-67-x-deal-transaction-plan.md.
//
// The seed leaves nothing sellable that also has a price, so this spec builds
// its own: a fresh non-serial item, stocked at Bago, priced on a dedicated
// Price Use + price list of its own (never the shared WIP list — adding an
// item to an active list reverts it to pending).

const PREFIX = 'E2E XDeal'
const BRANCH = 'Bago'
const ITEM_PRICE = 12000
const DEV_PASSWORD = 'dev-prominent-enterprise-2026'
const BAGO_CASHIER_EMAIL = 'technova.b1.cashier@test.com'
const OWNER_EMAIL = 'technova.owner@test.com'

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
      sku: `E2E-XDEAL-${stamp}`,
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
      notes: 'E2E X-Deal fixture stock',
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
  extra: Record<string, unknown> = {}
): Promise<{ id: string; name: string }> {
  const name = `${PREFIX} ${label} ${Date.now()}`
  const res = await request.post('/api/crm/customers', {
    data: {
      name,
      customerType: 'individual',
      phone: `0917${Date.now().toString().slice(-7)}`,
      ...extra,
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const customer = await res.json()
  createdCustomerIds.push(customer.id)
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
  // Reused rather than closed: closing needs the declared cash to match the
  // expected amount (or a manager override), so a rerun would otherwise fail.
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

// The term picker is the custom <Select> (Scenario 64): a combobox button,
// labelled with its placeholder until a term is picked.
async function pickFirstTerm(page: Page): Promise<void> {
  const termPicker = page.getByRole('combobox', { name: 'Select a term…' })
  await expect(termPicker).toBeVisible({ timeout: 10_000 })
  await openCustomSelect(termPicker)
  await page.getByRole('listbox').getByRole('option').first().click()
}

const xDealCheckbox = (page: Page) => page.getByTestId('x-deal-checkbox')
const xDealReference = (page: Page) => page.getByTestId('x-deal-reference')

test.describe('POS Checkout — X-Deal (Scenario 67)', () => {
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

  test('XD-F01: the X-Deal checkbox only appears once a customer is selected', async ({ page }) => {
    const customer = await createCustomer(page.request, 'F01')
    await openCheckout(page)
    await addItem(page)

    await expect(xDealCheckbox(page)).toHaveCount(0)
    await selectCustomer(page, customer.name)
    await expect(xDealCheckbox(page)).toBeVisible()
    await expect(xDealCheckbox(page)).not.toBeChecked()
    await expect(xDealReference(page)).toHaveCount(0)
  })

  test('XD-F02 / XD-F07: ticking X-Deal forces inhouse installment, starts the down payment at ₱0 (optional, Scenario 68), hides the credit application and locks Cash and TPF', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F02')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)

    await xDealCheckbox(page).check()

    await expect(xDealReference(page)).toBeVisible()
    await expect(page.getByText('X-Deal — no credit application required.')).toBeVisible()
    await expect(page.getByText('Approved Credit Application', { exact: true })).toHaveCount(0)
    await expect(page.getByTestId('dp-payment-mode-toggle')).toHaveCount(0)

    await expect(page.getByRole('button', { name: 'Cash', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'TPF Installment', exact: true })).toBeDisabled()
    await expect(
      page.getByRole('button', { name: 'Inhouse Installment', exact: true })
    ).toBeEnabled()

    await pickFirstTerm(page)
    const downPayment = page.getByTestId('x-deal-down-payment')
    await expect(downPayment).toContainText('X-Deal · optional')
    await expect(downPayment.getByLabel('X-Deal cash portion')).toHaveValue('')
    await expect(downPayment).toContainText('Cash portion')
    await expect(downPayment).toContainText(
      'The X-Deal credit memo clears the whole sale when it is approved.'
    )
    await expect(page.getByText(/Nothing to collect for the items at checkout/)).toBeVisible()
  })

  test('Docket #117: an institution needs no credit application, an individual still does', async ({
    page,
  }) => {
    const none = page.getByText('Institution — no credit application required.')
    const required = page.getByText('Approved Credit Application', { exact: true })
    for (const institution of [true, false]) {
      const customer = await createCustomer(
        page.request,
        `D117 ${institution}`,
        institution
          ? {
              customerType: 'business',
              taxId: '000-000-000-000',
              businessCategory: 'private',
              businessType: 'corporation',
            }
          : {}
      )
      await openCheckout(page)
      await addItem(page)
      await selectCustomer(page, customer.name)
      await page.getByRole('button', { name: 'Installment', exact: true }).click()
      await expect(institution ? none : required).toBeVisible({ timeout: 15_000 })
      await expect(institution ? required : none).toHaveCount(0)
    }
  })

  test('XD-F03: Confirm is blocked without a reference, including a whitespace-only one', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F03')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await pickFirstTerm(page)
    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-XDF03-${Date.now()}`)

    let posted = false
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/pos/transactions')) posted = true
    })

    for (const value of ['', '   ']) {
      await xDealReference(page).fill(value)
      const confirm = page.getByRole('button', { name: 'Enter the X-Deal reference' })
      await expect(confirm).toBeVisible()
      await confirm.click()
      await expect(page.getByText('Enter the X-Deal reference.', { exact: true })).toBeVisible()
    }
    expect(posted).toBe(false)
  })

  test('XD-F04: unticking restores the credit application, the down-payment method and the payment-mode choices', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F04')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)

    await xDealCheckbox(page).check()
    await pickFirstTerm(page)
    await expect(page.getByTestId('x-deal-down-payment')).toBeVisible()

    await xDealCheckbox(page).uncheck()

    await expect(xDealReference(page)).toHaveCount(0)
    await expect(page.getByText('Approved Credit Application', { exact: true })).toBeVisible()
    await expect(page.getByTestId('dp-payment-mode-toggle')).toBeVisible()
    await expect(page.getByTestId('x-deal-down-payment')).toHaveCount(0)
    // (The first Cash is the Payment Mode one; the down-payment method has its own.)
    await expect(page.getByRole('button', { name: 'Cash', exact: true }).first()).toBeEnabled()
    await expect(page.getByRole('button', { name: 'TPF Installment', exact: true })).toBeEnabled()

    // A down-payment method picked before ticking X-Deal stops showing its
    // pickers while X-Deal is on, and is still chosen once it's unticked.
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await expect(page.getByTestId('cash-sub-mode-toggle')).toBeVisible()
    await xDealCheckbox(page).check()
    await expect(page.getByTestId('cash-sub-mode-toggle')).toHaveCount(0)
    await xDealCheckbox(page).uncheck()
    await expect(page.getByTestId('cash-sub-mode-toggle')).toBeVisible()
  })

  test('XD-F05: X-Deal and Employee Appliance Loan cannot both be on', async ({ page }) => {
    const customer = await createCustomer(page.request, 'F05', {
      customerType: 'employee',
      employeeNumber: `EMP-XDF05-${Date.now()}`,
    })
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)

    const employeeLoan = page.getByRole('checkbox', { name: /Employee Appliance Loan/ })
    // Auto-checked for an employee-tagged customer.
    await expect(employeeLoan).toBeChecked()

    await xDealCheckbox(page).check()
    await expect(employeeLoan).not.toBeChecked()

    await employeeLoan.check()
    await expect(xDealCheckbox(page)).not.toBeChecked()
  })

  test('XD-F06: changing the customer resets the X-Deal and its reference', async ({ page }) => {
    const first = await createCustomer(page.request, 'F06a')
    const second = await createCustomer(page.request, 'F06b')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, first.name)
    await xDealCheckbox(page).check()
    await xDealReference(page).fill('XD-REF-F06')

    await page.getByRole('button', { name: 'Clear customer' }).click()
    await selectCustomer(page, second.name)

    await expect(xDealCheckbox(page)).not.toBeChecked()
    await xDealCheckbox(page).check()
    await expect(xDealReference(page)).toHaveValue('')
  })

  test('XD-F09: X-Deal is unavailable offline', async ({ page }) => {
    const customer = await createCustomer(page.request, 'F09')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)

    await page.context().setOffline(true)
    try {
      await expect(xDealCheckbox(page)).toBeDisabled()
      await expect(page.getByText('Unavailable offline')).toBeVisible()
    } finally {
      await page.context().setOffline(false)
    }
    await expect(xDealCheckbox(page)).toBeEnabled()
  })

  test('XD-F10 / XD-F11: a double-clicked Confirm posts one X-Deal, badged on the success screen, the transactions list and detail, and the installment ledger', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F11')
    const reference = `XD-REF-F11-${Date.now()}`
    const salesInvoiceNumber = `SI-XDF11-${Date.now()}`

    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await xDealReference(page).fill(reference)
    await pickFirstTerm(page)
    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)

    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /Create Installment Plan/ }).dblclick()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByTestId('x-deal-badge')).toBeVisible()

    // XD-F10 — exactly one sale.
    const listRes = await page.request.get('/api/pos/transactions', {
      params: { search: salesInvoiceNumber },
    })
    const listBody = await listRes.json()
    const sales = (
      (listBody.data ?? listBody) as {
        id: string
        salesInvoiceNumber: string | null
        isXDeal: boolean
        xDealReference: string | null
      }[]
    ).filter((t) => t.salesInvoiceNumber === salesInvoiceNumber)
    expect(sales).toHaveLength(1)
    expect(sales[0].isXDeal).toBe(true)
    expect(sales[0].xDealReference).toBe(reference)

    // Transactions list + detail.
    await gotoReady(page, '/pos/transactions')
    const row = page.locator('tr', { hasText: salesInvoiceNumber })
    // Re-type until the row shows: on a cold dev-server compile the list can
    // still be hydrating when the first fill lands, which wipes the search.
    await expect(async () => {
      await fillStable(page.getByPlaceholder('Search…'), salesInvoiceNumber)
      await expect(row).toBeVisible({ timeout: 5_000 })
    }).toPass({ timeout: 45_000 })
    await expect(row.getByTestId('x-deal-badge')).toBeVisible()
    await row.click()
    await expect(page.getByText('X-Deal Reference', { exact: true })).toBeVisible({
      timeout: 10_000,
    })
    await expect(page.getByText(reference, { exact: true })).toBeVisible()

    // Installment ledger.
    const accountsRes = await page.request.get('/api/crm/installment-accounts', {
      params: { customerId: customer.id },
    })
    const accountsBody = await accountsRes.json()
    const accounts = (accountsBody.data ?? accountsBody) as {
      id: string
      customerId: string
      isXDeal: boolean
    }[]
    const account = accounts.find((a) => a.customerId === customer.id)!
    expect(account.isXDeal).toBe(true)
    await gotoReady(page, `/crm/customers/${customer.id}/installments/${account.id}`)
    await expect(page.getByTestId('x-deal-badge')).toBeVisible({ timeout: 15_000 })
  })

  test('XD-F08: a parked X-Deal resumes as an X-Deal with its reference, and completes', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F08')
    const reference = `XD-REF-F08-${Date.now()}`
    const parkLabel = `${PREFIX} park ${Date.now()}`

    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await xDealReference(page).fill(reference)
    await pickFirstTerm(page)

    await page.getByRole('button', { name: 'Park Sale' }).first().click()
    await page.getByPlaceholder('e.g. Customer waiting on size').fill(parkLabel)
    await page.getByRole('button', { name: 'Park Sale' }).last().click()
    await expect(page.getByTestId('x-deal-panel')).toHaveCount(0, { timeout: 10_000 })

    await gotoReady(page, '/pos/parked-sales')
    const parkedRow = page.locator('tr, li, div').filter({ hasText: parkLabel }).last()
    await expect(parkedRow).toBeVisible({ timeout: 15_000 })
    await parkedRow.getByRole('button', { name: /Resume/ }).click()

    await expect(page).toHaveURL(/\/pos\/checkout/, { timeout: 15_000 })
    await pickCheckoutSession(page, BRANCH)

    await expect(xDealCheckbox(page)).toBeChecked({ timeout: 15_000 })
    await expect(xDealReference(page)).toHaveValue(reference)

    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-XDF08-${Date.now()}`)
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 45_000,
    })
    await expect(page.getByTestId('x-deal-badge')).toBeVisible()
  })

  // Skipped, not deleted: Scenario 71 retired the release-form hold for in-house
  // installment, and an X-Deal is one, so a cashier's X-Deal posts at once and
  // there is nothing to review. What replaced it is covered by the backend
  // specs XD-S13 and XP-A01 (pos-x-deal-checkout.e2e-spec.ts). The X-Deal note
  // in the Review dialog only shows for a request that was already held.
  test.skip('XD-F19: an X-Deal held for approval is marked as one in Release Approvals and its Review dialog', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'F19')
    const reference = `XD-F19-${Date.now()}`

    // A cashier's installment sale is held for approval; the owner's isn't.
    await page.context().clearCookies()
    await loginAs(page, BAGO_CASHIER_EMAIL, DEV_PASSWORD)
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await pickFirstTerm(page)
    await xDealReference(page).fill(reference)
    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-XDF19-${Date.now()}`)
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Pending Approval', { exact: true })).toBeVisible({
      timeout: 45_000,
    })

    await page.context().clearCookies()
    await loginAs(page, OWNER_EMAIL, DEV_PASSWORD)
    await gotoReady(page, '/pos/release-approvals')
    const row = page.locator('tr', { hasText: customer.name })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await expect(row.getByTestId('x-deal-badge')).toBeVisible()
    await row.getByRole('button', { name: 'Review' }).click()
    await expect(page.getByTestId('review-x-deal-note')).toContainText(reference)
    await expect(page.getByTestId('review-x-deal-note')).toContainText(
      'no credit application by design'
    )
    await expect(page.getByTestId('review-x-deal-note')).toContainText(
      'Nothing paid at the counter'
    )

    // Leave nothing pending for the next run.
    const pending = (await (
      await page.request.get('/api/pos/release-form-requests/pending')
    ).json()) as { id: string; cartSnapshot?: { xDealReference?: string } }[] | { data: never[] }
    const list = Array.isArray(pending) ? pending : ((pending as { data?: unknown[] }).data ?? [])
    for (const r of list as { id: string; cartSnapshot?: { xDealReference?: string } }[]) {
      // Any XD-F19 hold, including one an earlier failed run left behind.
      if (r.cartSnapshot?.xDealReference?.startsWith('XD-F19-')) {
        await page.request.post(`/api/pos/release-form-requests/${r.id}/reject`, {
          data: { reviewNotes: 'E2E XD-F19 cleanup' },
        })
      }
    }
  })

  // ─────────── Scenario 68 — part paid now, the memo with the sale ───────────

  test('XP-F01: a down payment on an X-Deal brings back the Cash / Card choice; paid by check it posts with the check number and the sale settles itself', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'XPF01')
    const salesInvoiceNumber = `SI-XPF01-${Date.now()}`
    const cr = `CR-XPF01-${Date.now()}`

    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await xDealReference(page).fill(`XD-REF-XPF01-${Date.now()}`)
    await pickFirstTerm(page)
    await expect(page.getByTestId('dp-payment-mode-toggle')).toHaveCount(0)

    await fillStable(page.getByLabel('X-Deal cash portion'), '3000')
    await expect(page.getByTestId('x-deal-down-payment')).toContainText(
      'is cleared by the X-Deal credit memo'
    )
    const dpToggle = page.getByTestId('dp-payment-mode-toggle')
    await expect(dpToggle).toBeVisible()
    await dpToggle.getByRole('button', { name: 'Cash', exact: true }).click()
    await page
      .getByTestId('cash-sub-mode-toggle')
      .getByRole('button', { name: 'Check', exact: true })
      .click()
    await fillStable(page.getByLabel('Check Number'), '0012345')

    await fillStable(page.getByLabel('Sales Invoice No.'), salesInvoiceNumber)
    await fillStable(page.getByLabel('Amount received'), '3000')
    await fillStable(page.getByRole('textbox', { name: /^CR Number/ }), cr)

    // The Owner may approve, so it completes here.
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 30_000,
    })
    await expect(page.getByTestId('success-x-deal-note')).toBeVisible()

    const list = await (
      await page.request.get('/api/pos/transactions', { params: { search: salesInvoiceNumber } })
    ).json()
    const [sale] = (
      (list.data ?? list) as { id: string; salesInvoiceNumber: string | null }[]
    ).filter((t) => t.salesInvoiceNumber === salesInvoiceNumber)
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    const tx = detail.data ?? detail
    expect(tx.payments).toHaveLength(1)
    expect(tx.payments[0]).toMatchObject({
      paymentMethod: 'cash',
      checkNumber: '0012345',
      referenceNumber: cr,
    })
    expect(Number(tx.payments[0].amount)).toBe(3000)

    const memos = (
      await (
        await page.request.get('/api/credit-memos', { params: { customerId: customer.id } })
      ).json()
    ).items as { type: string; status: string; amount: number }[]
    const memo = memos.find((m) => m.type === 'x_deal' && m.status === 'ISSUED')
    expect(memo).toBeTruthy()
  })

  test('XP-F02: a down payment of the whole sale is refused — that is a cash sale, not an X-Deal', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'XPF02')
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await xDealReference(page).fill(`XD-REF-XPF02-${Date.now()}`)
    await pickFirstTerm(page)
    await fillStable(page.getByLabel('X-Deal cash portion'), String(ITEM_PRICE))
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-XPF02-${Date.now()}`)
    await fillStable(page.getByLabel('Amount received'), String(ITEM_PRICE))
    await fillStable(page.getByRole('textbox', { name: /^CR Number/ }), `CR-XPF02-${Date.now()}`)

    let posted = false
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/pos/transactions')) posted = true
    })
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(
      page.getByText(
        "An X-Deal's cash portion must be less than the sale total — a sale paid in full is not an X-Deal."
      )
    ).toBeVisible()
    expect(posted).toBe(false)
  })

  // Skipped, not deleted — see XD-F19: a cashier's in-house X-Deal is no longer
  // held (Scenario 71), so there is no pending screen or approver. Its backend
  // counterpart is XP-A01 in pos-x-deal-checkout.e2e-spec.ts.
  test.skip('XP-F03: a cashier X-Deal with a down payment is held; the pending screen and the approver both see the part paid and that the memo comes on approval', async ({
    page,
  }) => {
    const customer = await createCustomer(page.request, 'XPF03')
    const reference = `XD-XPF03-${Date.now()}`
    const cr = `CR-XPF03-${Date.now()}`

    await page.context().clearCookies()
    await loginAs(page, BAGO_CASHIER_EMAIL, DEV_PASSWORD)
    await openCheckout(page)
    await addItem(page)
    await selectCustomer(page, customer.name)
    await xDealCheckbox(page).check()
    await pickFirstTerm(page)
    await xDealReference(page).fill(reference)
    await fillStable(page.getByLabel('X-Deal cash portion'), '2000')
    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-XPF03-${Date.now()}`)
    await fillStable(page.getByLabel('Amount received'), '2000')
    await fillStable(page.getByRole('textbox', { name: /^CR Number/ }), cr)
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Pending Approval', { exact: true })).toBeVisible({
      timeout: 45_000,
    })
    await expect(page.getByTestId('pending-x-deal-note')).toContainText(
      'the X-Deal credit memo is issued automatically'
    )

    await page.context().clearCookies()
    await loginAs(page, OWNER_EMAIL, DEV_PASSWORD)
    await gotoReady(page, '/pos/release-approvals')
    const row = page.locator('tr', { hasText: customer.name })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await row.getByRole('button', { name: 'Review' }).click()
    const note = page.getByTestId('review-x-deal-note')
    await expect(note).toContainText('₱2,000.00 was paid at the counter as the cash portion')
    await expect(note).toContainText(`CR ${cr}`)
    await expect(note).toContainText('issues the X-Deal credit memo for the rest')

    // Leave nothing pending for the next run.
    const pending = (await (
      await page.request.get('/api/pos/release-form-requests/pending')
    ).json()) as { id: string; cartSnapshot?: { xDealReference?: string } }[] | { data: never[] }
    const list = Array.isArray(pending) ? pending : ((pending as { data?: unknown[] }).data ?? [])
    for (const r of list as { id: string; cartSnapshot?: { xDealReference?: string } }[]) {
      if (r.cartSnapshot?.xDealReference?.startsWith('XD-XPF03-')) {
        await page.request.post(`/api/pos/release-form-requests/${r.id}/reject`, {
          data: { reviewNotes: 'E2E XP-F03 cleanup' },
        })
      }
    }
  })
})
