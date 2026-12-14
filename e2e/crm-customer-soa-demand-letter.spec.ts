import { test, expect, type Page } from '@playwright/test'
import { gotoReady } from './utils'

// NIG ticket (2026-12-09) — "As a branch staff, I want to view the customer
// profile as the interface given, and also I want to print [a Statement of
// Account and a Demand Letter]." Covers:
//  - the Active accounts card on the customer profile (Invoice #, Unit, Due
//    date, Term, Months run, % paid, Outstanding balance, Amount due)
//  - the combined Statement of Account print (itemized per-account history,
//    Summary by account, Amount due / penalty / Total due, reminder, payment
//    channels, Prepared by / Received By)
//  - the combined Demand Letter print (only past-due accounts, penalty
//    wording, salutation by customer type, signatory taken from the
//    account's own assigned collector) — disabled when nothing is overdue.
//
// Penalty is deliberately left at 0 throughout: PATCHing an account's
// penalty upward posts a real GL journal entry
// (installment-account.service.ts's `update()`, MAPPING_KEYS.PENALTY_INCOME)
// that this suite has no business depending on — it only needs the printed
// wording and the arithmetic (Total = Amount due + Penalty) to hold, which a
// 0 penalty still proves. Backend correctness for the live-balance figures
// themselves (a POS schedule's real 5% late rule, the ledger-event-sourced
// payment lines) is covered by installment-account.service's own specs.

const STAMP = Date.now()
let createdCustomerId: string | undefined

/** Same formatting the print templates use (en-PH, comma thousands, 2dp) —
 * plain .toFixed(2) silently drops the thousands separator and would read
 * "12440.00" against the page's actual "12,440.00". */
const fmtPeso = (n: number): string =>
  n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

test.afterEach(async ({ page }) => {
  if (createdCustomerId) {
    await page.request.delete(`/api/crm/customers/${createdCustomerId}`)
    createdCustomerId = undefined
  }
})

/** A hand-entered installment account, force-set to a known outstanding
 * balance/amount due via the Update endpoint — the create endpoint always
 * opens a fresh account at zero currentBalance/totalDue, so this is the
 * only deterministic way to get a specific "amount due" for a test. */
async function createAccount(
  page: Page,
  customerId: string,
  opts: { accountNumber: string; currentBalance: number; totalDue: number }
): Promise<{ id: string; totalPrice: number; monthlyInstallment: number }> {
  const createRes = await page.request.post('/api/crm/installment-accounts', {
    data: {
      accountNumber: opts.accountNumber,
      customerId,
      listedCashPrice: 20000,
      downPayment: 2000,
      termMonths: 12,
      miFactor: 0.09,
    },
  })
  expect(createRes.ok(), await createRes.text()).toBeTruthy()
  const created = await createRes.json()

  const patchRes = await page.request.patch(`/api/crm/installment-accounts/${created.id}`, {
    data: {
      currentBalance: opts.currentBalance,
      totalDue: opts.totalDue,
    },
  })
  expect(patchRes.ok(), await patchRes.text()).toBeTruthy()

  return {
    id: created.id as string,
    totalPrice: Number(created.totalPrice),
    monthlyInstallment: Number(created.monthlyInstallment),
  }
}

test('Active accounts card shows the Excel-sheet fields for an overdue account', async ({
  page,
}) => {
  const customerRes = await page.request.post('/api/crm/customers', {
    data: {
      name: `E2E SOA Dela Cruz ${STAMP}`,
      firstName: 'E2E SOA',
      lastName: `DelaCruz${STAMP}`,
      customerType: 'individual',
      phone: `0917${STAMP.toString().slice(-7)}`,
      address: 'Brgy. Test, Iloilo City',
    },
  })
  const customer = await customerRes.json()
  createdCustomerId = customer.id

  await createAccount(page, customer.id, {
    accountNumber: `E2E-SOA-${STAMP}`,
    currentBalance: 9000,
    totalDue: 1500,
  })

  await gotoReady(page, `/crm/customers/${customer.id}`)

  const card = page.getByTestId('active-accounts')
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(card).toContainText('Active accounts (1)')
  await expect(card).toContainText(`E2E-SOA-${STAMP}`)
  await expect(card).toContainText('12 mo.')
  await expect(card).toContainText('0 of 12')
  await expect(card).toContainText('9,000.00')
  await expect(card).toContainText('1,500.00')

  await expect(
    page.getByRole('button', { name: /Statement of account \(1 account\)/ })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Demand letter \(1 account\)/ })).toBeVisible()
})

test('prints a combined Statement of Account with the itemized breakdown and totals', async ({
  page,
}) => {
  const customerRes = await page.request.post('/api/crm/customers', {
    data: {
      name: `E2E SOA Santos ${STAMP}`,
      firstName: 'E2E SOA',
      lastName: `Santos${STAMP}`,
      customerType: 'individual',
      phone: `0918${STAMP.toString().slice(-7)}`,
      address: 'Brgy. Statement, Iloilo City',
    },
  })
  const customer = await customerRes.json()
  createdCustomerId = customer.id

  const accountNumber = `E2E-SOA2-${STAMP}`
  const account = await createAccount(page, customer.id, {
    accountNumber,
    currentBalance: 9000,
    totalDue: 1500,
  })
  const totalPayments = fmtPeso(account.totalPrice - 9000)

  await gotoReady(page, `/crm/customers/${customer.id}`)
  await expect(page.getByTestId('active-accounts')).toBeVisible({ timeout: 20_000 })

  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: /Statement of account/ }).click()
  const popup = await popupPromise
  await expect(popup.locator('h1')).toContainText('Statement of Account', { timeout: 20_000 })

  const html = await popup.content()
  expect(html).toContain(customer.name)
  expect(html).toContain('Brgy. Statement, Iloilo City')
  expect(html).toContain(customer.customerCode)
  expect(html).toContain('1 active account')
  expect(html).toContain(`SI#${accountNumber}`)
  expect(html).toContain(`Down: P ${fmtPeso(2000)}`)
  expect(html).toContain(`Monthly: P ${fmtPeso(account.monthlyInstallment)}`)
  expect(html).toContain('Term: 12 months')
  expect(html).toMatch(/Less payment:.*\(Down payment\)/)
  expect(html).toContain('TOTAL PAYMENTS')
  expect(html).toContain(totalPayments)
  expect(html).toContain('Summary by account')
  expect(html).toContain('9,000.00')
  expect(html).toContain('1,500.00')
  expect(html).toContain('Penalty (5% per due, 15+ days late)')
  // Penalty is 0 here (see file header) — Total due then equals Amount due.
  expect(html).toContain('Total due as of')
  const amountDueCount = (html.match(/1,500\.00/g) ?? []).length
  expect(amountDueCount).toBeGreaterThanOrEqual(2) // Amount due row + Total due row
  expect(html).toContain('Reminder:')
  expect(html).toContain('Bank transfer')
  expect(html).toContain('Gcash Biller')
  expect(html).toContain('Palawan')
  expect(html).toContain('Prepared by:')
  expect(html).toContain('Accounts Receivable')
  expect(html).toContain('Received By:')
  expect(html).toContain('Signature Over Printed Name &amp; Date')
})

test('prints a Demand Letter for an individual customer, addressed Mr./Ms. <last name>', async ({
  page,
}) => {
  const lastName = `Reyes${STAMP}`
  const customerRes = await page.request.post('/api/crm/customers', {
    data: {
      name: `E2E Demand ${lastName}`,
      firstName: 'E2E Demand',
      lastName,
      customerType: 'individual',
      phone: `0919${STAMP.toString().slice(-7)}`,
    },
  })
  const customer = await customerRes.json()
  createdCustomerId = customer.id

  const accountNumber = `E2E-DL1-${STAMP}`
  await createAccount(page, customer.id, {
    accountNumber,
    currentBalance: 9000,
    totalDue: 1500,
  })

  await gotoReady(page, `/crm/customers/${customer.id}`)
  await expect(page.getByTestId('active-accounts')).toBeVisible({ timeout: 20_000 })

  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: /Demand letter \(1 account\)/ }).click()
  const popup = await popupPromise
  await expect(popup.locator('h2')).toContainText('FINAL DEMAND', { timeout: 20_000 })

  const html = await popup.content()
  expect(html).toContain(`Dear Mr./Ms. ${lastName}:`)
  expect(html).toContain(accountNumber)
  expect(html).toContain('1,500.00')
  expect(html).toContain('9,000.00')
  expect(html).toContain('Penalty (5% per due, 15+ days late)')
  expect(html).toContain('Total Amount Demanded')
  expect(html).toContain('P 1,500.00') // penalty is 0, so the total demanded equals the overdue amount
  expect(html).toContain('Credit and Collection Manager')
  expect(html).toContain('Received by:')
  expect(html).toContain('Cc: Legal Counsel')
  expect(html).toContain('Legal Notice 1')
  // No barangay/collector coverage was set up for this customer, so the
  // account has no assigned collector — the signatory line stays blank
  // rather than printing a fixed company-wide name.
  await expect(popup.locator('.letter-sig-block b')).toHaveCount(0)
})

test('addresses an institution customer by its name, and signs with its auto-assigned Office collector', async ({
  page,
}) => {
  const institutionName = `E2E Demand Institution ${STAMP}`
  const customerRes = await page.request.post('/api/crm/customers', {
    data: {
      name: institutionName,
      customerType: 'business',
      businessCategory: 'private',
      businessType: 'corporation',
      companyName: institutionName,
      taxId: '000-000-000-000',
      phone: `0920${STAMP.toString().slice(-7)}`,
    },
  })
  const customer = await customerRes.json()
  createdCustomerId = customer.id

  await createAccount(page, customer.id, {
    accountNumber: `E2E-DL2-${STAMP}`,
    currentBalance: 5000,
    totalDue: 800,
  })

  await gotoReady(page, `/crm/customers/${customer.id}`)
  await expect(page.getByTestId('active-accounts')).toBeVisible({ timeout: 20_000 })

  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: /Demand letter \(1 account\)/ }).click()
  const popup = await popupPromise
  await expect(popup.locator('h2')).toContainText('FINAL DEMAND', { timeout: 20_000 })

  const html = await popup.content()
  expect(html).toContain(`Dear ${institutionName}:`)
  expect(html).not.toContain(`Mr./Ms. ${institutionName}`)
  // Institutional accounts auto-assign the office collector (no field
  // collector covers a business's own address) — the signatory names it.
  await expect(popup.locator('.letter-sig-block b')).toContainText('OFFICE')
})

test('disables the Demand Letter button when nothing is overdue', async ({ page }) => {
  const customerRes = await page.request.post('/api/crm/customers', {
    data: {
      name: `E2E SOA Current ${STAMP}`,
      firstName: 'E2E SOA',
      lastName: `Current${STAMP}`,
      customerType: 'individual',
      phone: `0921${STAMP.toString().slice(-7)}`,
    },
  })
  const customer = await customerRes.json()
  createdCustomerId = customer.id

  // No patch needed — a freshly created account's totalDue defaults to 0,
  // i.e. nothing is yet demandable.
  await createAccount(page, customer.id, {
    accountNumber: `E2E-NODUE-${STAMP}`,
    currentBalance: 18000,
    totalDue: 0,
  })

  await gotoReady(page, `/crm/customers/${customer.id}`)
  await expect(page.getByTestId('active-accounts')).toBeVisible({ timeout: 20_000 })

  const demandButton = page.getByRole('button', { name: /Demand letter \(0 accounts\)/ })
  await expect(demandButton).toBeVisible()
  await expect(demandButton).toBeDisabled()
  await expect(
    page.getByRole('button', { name: /Statement of account \(1 account\)/ })
  ).toBeEnabled()
})
