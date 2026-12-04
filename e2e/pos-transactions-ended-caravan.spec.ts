import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { gotoReady, fillStable, createSellableItem, deleteItem, deleteCustomers } from './utils'

// Alyssa (NIG, 2026-12-01): "once the Caravan is closed, does it disappear
// from the transactions list? … how can we reconcile the transaction against
// the paper invoice, since we usually receive the paper invoice late?"
//
// A caravan's register is stored on its host branch, so its sales read as the
// host in the Transactions list, and once the caravan ended or was closed it
// dropped out of the Branch filter — no way to pull up just its sales. Now
// caravans have their own searchable Caravan filter (they pile up, so they
// stay out of Branch), ended and closed ones included and marked Ended, and a
// caravan sale names the caravan, with its host underneath.
//
// Setup goes through the API like pos-transactions-branch-filter-page.spec.ts.

const HOST = 'Bago'

interface Branch {
  id: string
  name: string
}

const createdCustomerIds: string[] = []
let item: { id: string; name: string; sellingPrice: number } | undefined

test.afterAll(async ({ request }) => {
  await deleteCustomers(request, createdCustomerIds)
  if (item) await deleteItem(request, item.id)
})

/** A date in Manila, `offset` days from today, as the caravan API takes it. */
function manilaDate(offset: number): string {
  const d = new Date(Date.now() + offset * 86_400_000)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
}

async function hostBranch(request: APIRequestContext): Promise<Branch> {
  const branches = ((await (await request.get('/api/branches?limit=200')).json()).data ??
    []) as Branch[]
  return branches.find((b) => b.name === HOST)!
}

async function createCaravan(
  request: APIRequestContext,
  input: { hostBranchId: string; eventName: string; location: string; from: number; to: number }
): Promise<{ id: string }> {
  const res = await request.post('/api/inventory/caravans', {
    data: {
      hostBranchId: input.hostBranchId,
      eventName: input.eventName,
      location: input.location,
      startDate: manilaDate(input.from),
      endDate: manilaDate(input.to),
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as { id: string }
}

/** Closes a session declaring exactly the expected cash (the first try learns
 * the difference from the refusal), as pos-checkout-session-picker does. */
async function closeAtExpected(request: APIRequestContext, sessionId: string): Promise<void> {
  const url = `/api/pos/sessions/${sessionId}/close`
  const first = await request.post(url, { data: { declaredClosingCash: 0 } })
  if (first.ok()) return
  const text = await first.text()
  const diff = Number(/by (-?[\d,]+(?:\.\d+)?)/.exec(text)?.[1]?.replace(/,/g, ''))
  expect(Number.isFinite(diff), text).toBeTruthy()
  const second = await request.post(url, { data: { declaredClosingCash: -diff } })
  expect(second.ok(), await second.text()).toBeTruthy()
}

async function pickBranch(page: Page, label: string): Promise<void> {
  await page.getByLabel('Branch', { exact: true }).click()
  await page.getByTestId('searchable-select-option').filter({ hasText: label }).first().click()
}

/** Types into the Caravan filter — it is searchable — and returns the option. */
async function findCaravan(page: Page, typed: string) {
  const box = page.getByLabel('Caravan', { exact: true })
  await box.click()
  await box.fill(typed)
  return page.getByTestId('searchable-select-option').filter({ hasText: typed })
}

test('a closed caravan stays in the Caravan filter, and its sale names the caravan with its host', async ({
  page,
}) => {
  const request = page.request
  const stamp = Date.now()
  const host = await hostBranch(request)
  item = await createSellableItem(request, {
    prefix: 'E2E Caravan Tx',
    branchName: HOST,
    sellingPrice: 1500,
  })
  const customer = await (
    await request.post('/api/crm/customers', {
      data: { name: `E2E Caravan Tx ${stamp}`, customerType: 'individual', phone: '09170006060' },
    })
  ).json()
  createdCustomerIds.push(customer.id)

  // A caravan running today, with its own register.
  const eventName = `E2E Caravan ${stamp}`
  const location = `E2E Plaza ${stamp}`
  const caravanLabel = `${location} — ${eventName}`
  const caravan = await createCaravan(request, {
    hostBranchId: host.id,
    eventName,
    location,
    from: 0,
    to: 2,
  })
  const terminalRes = await request.post('/api/pos/terminals', {
    data: {
      terminalCode: `E2E-CV-${stamp}`,
      name: `E2E Caravan Register ${stamp}`,
      branchId: caravan.id,
      status: 'active',
    },
  })
  expect(terminalRes.ok(), await terminalRes.text()).toBeTruthy()
  const terminal = (await terminalRes.json()) as { id: string; branchId: string }
  expect(terminal.branchId).toBe(host.id) // stored on the host

  const openRes = await request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
  expect(openRes.ok(), await openRes.text()).toBeTruthy()
  const session = (await openRes.json()) as { id: string }

  const saleNo = `CV-${stamp}`
  const txRes = await request.post('/api/pos/transactions', {
    data: {
      sessionId: session.id,
      customerId: customer.id,
      salesInvoiceNumber: saleNo,
      subtotal: item.sellingPrice,
      totalAmount: item.sellingPrice,
      currency: 'PHP',
      lines: [{ itemId: item.id, itemName: item.name, quantity: 1, unitPrice: item.sellingPrice }],
    },
  })
  expect(txRes.ok(), await txRes.text()).toBeTruthy()

  // The event wraps up: its register is closed out, then head office closes it.
  await closeAtExpected(request, session.id)
  const closeRes = await request.post(`/api/inventory/caravans/${caravan.id}/close`, { data: {} })
  expect(closeRes.ok(), await closeRes.text()).toBeTruthy()

  // Every other branch picker drops it…
  const plain = ((await (await request.get('/api/branches?limit=200')).json()).data ??
    []) as Branch[]
  expect(plain.some((b) => b.id === caravan.id)).toBe(false)

  // …the Transactions list still finds its sale, naming the caravan and host.
  await gotoReady(page, '/pos/transactions')
  await fillStable(page.getByPlaceholder('Search…'), saleNo)
  const row = page.locator('tbody tr', { hasText: saleNo })
  await expect(row).toBeVisible({ timeout: 15_000 })
  await expect(row).toContainText(caravanLabel)
  await expect(row).toContainText(`Hosted at ${HOST}`)

  // Caravans stay out of the Branch filter…
  await page.getByLabel('Branch', { exact: true }).click()
  await expect(page.getByTestId('searchable-select-option').first()).toBeVisible()
  await expect(
    page.getByTestId('searchable-select-option').filter({ hasText: eventName })
  ).toHaveCount(0)
  await page.keyboard.press('Escape')

  // …and have their own: type to find the closed caravan, marked Ended, and
  // it narrows to its sale.
  const option = await findCaravan(page, eventName)
  await expect(option).toContainText('Ended')
  await option.click()
  await expect(row).toBeVisible()
  await expect(page.getByLabel('Caravan', { exact: true })).toHaveValue(eventName)

  // Its host still includes it — the cash is the host's — and the host's
  // caravans are what the Caravan filter then offers.
  await pickBranch(page, HOST)
  await expect(row).toBeVisible()
  await expect(page.getByLabel('Caravan', { exact: true })).toHaveValue('')
  await expect(await findCaravan(page, eventName)).toBeVisible()
  await page.keyboard.press('Escape')

  // The transaction itself says where it was sold.
  await pickBranch(page, 'All branches')
  await page.getByRole('link', { name: saleNo }).click()
  const dialog = page.getByTestId('transaction-modal')
  await expect(dialog.getByText(`${caravanLabel} (hosted at ${HOST})`)).toBeVisible({
    timeout: 15_000,
  })
})

test('a caravan whose end date has passed stays in the Caravan filter, marked Ended, under its host only', async ({
  page,
}) => {
  const request = page.request
  const stamp = Date.now()
  const host = await hostBranch(request)
  const eventName = `E2E Ended Caravan ${stamp}`
  const caravan = await createCaravan(request, {
    hostBranchId: host.id,
    eventName,
    location: `E2E Grounds ${stamp}`,
    from: -3,
    to: -1,
  })

  const plain = ((await (await request.get('/api/branches?limit=200')).json()).data ??
    []) as Branch[]
  expect(plain.some((b) => b.id === caravan.id)).toBe(false)

  await gotoReady(page, '/pos/transactions')
  const option = await findCaravan(page, eventName)
  await expect(option).toBeVisible({ timeout: 15_000 })
  await expect(option).toContainText('Ended')
  await page.keyboard.press('Escape')

  // With another branch picked, the Caravan filter offers only that branch's.
  await pickBranch(page, 'Antique')
  await expect(await findCaravan(page, eventName)).toHaveCount(0)
})
