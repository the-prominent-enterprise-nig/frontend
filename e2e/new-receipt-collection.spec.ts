import { test, expect, type Page } from '@playwright/test'
import { fillStable, gotoReady } from './utils'

// Docket NIG #90 — the simplified New Receipt form for a Collection.
//
// What the money does once saved (a customer's receivable takes it off ONE aging
// account, Customer Deposits / Advances records a deposit, any other account is
// posted straight to) is proved against the real database in the
// backend's test/acknowledgement-receipts-credit-entry.e2e-spec.ts. These
// check the screen: the fields, their order, what is gone, and what each
// payer can choose — and that editing a receipt is the same form.

let createdCustomerId: string | undefined

test.afterEach(async ({ page }) => {
  if (createdCustomerId) {
    await page.request.delete(`/api/crm/customers/${createdCustomerId}`)
    createdCustomerId = undefined
  }
})

/** Opens New Receipt and switches it to Collection. Received in starts on
 * Cash on Hand once the bank list has loaded, which is the sign the form is
 * ready to be filled. */
async function openCollection(page: Page) {
  await gotoReady(page, '/pos/collections/acknowledgement/new')
  // The click can land before hydration, so each try is short and repeated.
  await expect(async () => {
    await page.locator('form input').first().click({ timeout: 3_000 })
    await page
      .getByTestId('searchable-select-option')
      .filter({ hasText: 'Collection' })
      .first()
      .click({ timeout: 3_000 })
    await expect(page.getByRole('heading', { name: 'New Collection Receipt' })).toBeVisible({
      timeout: 2_000,
    })
  }).toPass({ timeout: 30_000 })
  await expect(page.getByLabel('Received in', { exact: true })).toHaveValue('Cash on Hand', {
    timeout: 20_000,
  })
}

const REMOVED = [
  'Cleared',
  'Clear Date',
  'Received in account',
  'Subsidy',
  'Withholding Tax',
  'Sales Invoice No.',
  'Net amount',
]

test('a Collection shows only the asked-for fields, in the asked-for order', async ({ page }) => {
  await openCollection(page)
  const text = await page.locator('form').innerText()
  const order = [
    'Receipt Type',
    'Branch',
    'Date',
    'Reference',
    'Payer name',
    'Description',
    'Payment method',
    'Received in',
    'Credit entry',
    'Amount',
  ]
  const at = order.map((label) => text.indexOf(label))
  expect(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]))).toBe(true)
  for (const gone of REMOVED) expect(text).not.toContain(gone)
  await expect(page.getByRole('button', { name: 'Save receipt' })).toBeVisible()
})

test('an Acknowledgement receipt keeps the full form', async ({ page }) => {
  await gotoReady(page, '/pos/collections/acknowledgement/new')
  const form = page.locator('form')
  for (const kept of REMOVED) await expect(form).toContainText(kept)
})

test('saving with required fields blank shows an error under each and saves nothing', async ({
  page,
}) => {
  await openCollection(page)
  await page.getByRole('button', { name: 'Save receipt' }).click()
  for (const message of [
    'Branch is required.',
    'Reference is required.',
    'Payer name is required.',
    'Credit entry is required.',
    'Amount is required.',
  ]) {
    await expect(page.getByText(message)).toBeVisible()
  }
  await expect(page).toHaveURL(/acknowledgement\/new/)
})

/** Picks an option of a searchable field by its label. */
async function pick(page: Page, field: string, option: string) {
  await page.getByLabel(field, { exact: true }).click()
  await page.getByTestId('searchable-select-option').filter({ hasText: option }).first().click()
}

/** A Chart of Accounts account's id, by its number. */
async function accountId(page: Page, number: string): Promise<string> {
  const res = await page.request.get('/api/accounts/options')
  const accounts = (await res.json()) as { id: string; number: string }[]
  return accounts.find((a) => a.number === number)!.id
}

test('Credit entry lists Chart of Accounts accounts, without MI and Customer deposit', async ({
  page,
}) => {
  await openCollection(page)
  await page.getByLabel('Credit entry', { exact: true }).click()
  const options = page.getByTestId('searchable-select-option')
  await expect(options.filter({ hasText: '1-01-100 — Accounts Receivable' })).toHaveCount(1)
  await expect(options.filter({ hasText: '2-01-040 — Customer Deposits / Advances' })).toHaveCount(
    1
  )
  await expect(options.filter({ hasText: 'Monthly instalment' })).toHaveCount(0)
  await expect(options.filter({ hasText: /^Customer deposit$/ })).toHaveCount(0)
  // A section heading is not an account.
  await expect(options.filter({ hasText: '1-01-000' })).toHaveCount(0)
})

test('Sub-account appears for an account that has any, and is required', async ({ page }) => {
  await openCollection(page)
  const sub = page.getByLabel('Sub-account', { exact: true })
  await pick(page, 'Credit entry', '2-01-040')
  await expect(sub).toHaveCount(0)

  await pick(page, 'Credit entry', '1-01-100')
  await expect(sub).toBeVisible()
  await page.getByRole('button', { name: 'Save receipt' }).click()
  await expect(page.getByText('Sub-account is required.')).toBeVisible()

  await pick(page, 'Sub-account', '1-01-110')
  await expect(page.getByText('Sub-account is required.')).toHaveCount(0)
})

test('Aging account stays away for a customer who has none', async ({ page }) => {
  const name = `E2E Collection Receipt ${Date.now()}`
  const res = await page.request.post('/api/crm/customers', {
    data: { name, customerType: 'individual', phone: '09170007788' },
  })
  createdCustomerId = (await res.json()).id

  await openCollection(page)
  await page.getByText('Search customer…').first().click()
  await page.keyboard.type(name)
  await page.getByTestId('search-combobox-option').filter({ hasText: name }).first().click()
  await pick(page, 'Credit entry', '1-01-100')
  await pick(page, 'Sub-account', '1-01-110')
  await expect(page.getByLabel('Aging account', { exact: true })).toHaveCount(0)
})

test("a customer's receivable asks which aging account, and pays that one", async ({ page }) => {
  const name = `E2E Collection Receipt ${Date.now()}`
  const res = await page.request.post('/api/crm/customers', {
    data: { name, customerType: 'individual', phone: '09170007789' },
  })
  createdCustomerId = (await res.json()).id
  const receivableAccountId = await accountId(page, '1-01-110')
  await page.route('**/aging-accounts', (route) =>
    route.fulfill({
      json: [
        {
          id: 'aging-1',
          accountNumber: 'IA-2040CHAJ',
          siNo: '2040CHAJ',
          branchName: 'Pandan',
          outstanding: 12000,
          nextDueDate: '2026-12-05',
          receivableAccountId,
        },
      ],
    })
  )

  await openCollection(page)
  await pick(page, 'Branch', '')
  await fillStable(page.getByPlaceholder('e.g. CRPMIB004512'), 'CR-E2E-1')
  await page.getByText('Search customer…').first().click()
  await page.keyboard.type(name)
  await page.getByTestId('search-combobox-option').filter({ hasText: name }).first().click()
  await pick(page, 'Credit entry', '1-01-100')
  const aging = page.getByLabel('Aging account', { exact: true })
  await expect(aging).toHaveCount(0)
  await pick(page, 'Sub-account', '1-01-110')
  await fillStable(page.getByPlaceholder('0.00'), '1500')
  await page.getByRole('button', { name: 'Save receipt' }).click()
  await expect(page.getByText('Aging account is required.')).toBeVisible()

  await pick(page, 'Aging account', '2040CHAJ')
  // Stopped here: the aging account is made up, so the server would refuse it.
  await page.route('**/api/accounting/acknowledgement-receipts', (route) => route.abort())
  const [sent] = await Promise.all([
    page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/acknowledgement-receipts')
    ),
    page.getByRole('button', { name: 'Save receipt' }).click(),
  ])
  expect(sent.postDataJSON()).toMatchObject({
    creditEntry: 'MONTHLY_INSTALMENT',
    installmentAccountId: 'aging-1',
    amount: 1500,
  })
  expect(sent.postDataJSON().accountId).toBeUndefined()
})

test('editing a Collection opens the same form, and moves its credit entry', async ({ page }) => {
  const created = await page.request.post('/api/accounting/acknowledgement-receipts', {
    data: {
      payerName: `E2E edit ${Date.now()}`,
      amount: 640,
      paymentDate: '2026-10-30',
      receiptType: 'COLLECTION',
      accountId: await accountId(page, '7-01-090'),
    },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()

  await gotoReady(page, `/pos/collections/acknowledgement/view?id=${id}&action=edit`)
  await expect(page.getByRole('heading', { name: 'Edit Collection Receipt' })).toBeVisible({
    timeout: 20_000,
  })
  const credit = page.getByLabel('Credit entry', { exact: true })
  await expect(credit).toHaveValue(/^7-01-090/)
  await pick(page, 'Credit entry', '1-01-100')
  await pick(page, 'Sub-account', '1-01-140')
  await fillStable(page.getByTestId('receipt-edit-reason'), 'Wrong account')
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(id) && r.request().method() === 'PATCH'),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  expect(saved.status()).toBe(200)

  // Back on the receipt, and open for another edit on the new account.
  await expect(page.getByText('1-01-140').first()).toBeVisible()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByLabel('Sub-account', { exact: true })).toHaveValue(/^1-01-140/)
})

test('Payment method and Received in follow each other', async ({ page }) => {
  await openCollection(page)
  const method = page.getByLabel('Payment method', { exact: true })
  const receivedIn = page.getByLabel('Received in', { exact: true })
  await expect(method).toHaveValue('Cash')

  await pick(page, 'Payment method', 'Card')
  await expect(receivedIn).toHaveValue(/^1-01-043/)
  // GCash, Maya and others all take QR, so which one is asked.
  await pick(page, 'Payment method', 'QR')
  await expect(receivedIn).toHaveValue('')
  await pick(page, 'Received in', '1-01-048')
  await expect(method).toHaveValue('Bank Transfer')
  await pick(page, 'Payment method', 'Check')
  await expect(receivedIn).toHaveValue('Cash on Hand')
})

test('the New Receipts buttons sit on the right of the title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await gotoReady(page, '/pos/collections/acknowledgement')
  const title = await page.getByRole('heading', { name: 'New Receipts' }).boundingBox()
  const button = await page.getByRole('button', { name: 'New Receipts' }).boundingBox()
  expect(button!.x).toBeGreaterThan(900)
  expect(button!.y).toBeLessThan(title!.y + title!.height + 20)
})
