import { execSync } from 'child_process'
import path from 'path'
import { expect, test, type Page } from '@playwright/test'
import { AGING_TEMPLATE_HEADERS } from '../src/schema/crm/aging-load'
import {
  createInstallmentPlan,
  createPlanFixtures,
  deletePlanFixtures,
  dueRow,
  ensureOpenSession,
  openCustomerOnCollections,
  OWNER_STATE,
  type PlanFixtures,
} from './collections-plan'
import { gotoReady, loginAs } from './utils'

// The AR "Edit customer account" screen, reached from the Edit button on the
// customer ledger: who sees it, what the dropdowns hold, the form's checks,
// Credit and Debit Memos (with printing), statuses, collector, remarks,
// attachments, restructure (ledger, account page, Collections) and a loaded
// aging-sheet account.
//
// Run on its own, one worker:
//   npx playwright test ar-edit-customer-account --workers=1
//
// The tests run in order and share two POS plans, so run the whole file.

const PREFIX = 'E2E AR Edit'
const PASSWORD = process.env.E2E_ROLE_PASSWORD ?? 'dev-prominent-enterprise-2026'
const AR_CLERK = 'technova.al-ar-clerks@test.com'
const AR_HEAD = 'technova.al-ar-head@test.com'

type Account = {
  id: string
  customerId: string
  customerName: string
  accountNumber: string
}

type Context = {
  outstanding: number
  account: { monthlyInstallment: number; status: string; arStatus: string | null }
  memos: { memoNumber: string }[]
}

type AccountRecord = { ppd: string | number | null; rebateEligible?: boolean }

let fx: PlanFixtures
let memoPlan: Account
let restructurePlan: Account

const peso = (n: number): string =>
  `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const round2 = (n: number): number => Math.round(n * 100) / 100

function monthsAhead(months: number): string {
  const now = new Date()
  return new Date(Date.UTC(now.getFullYear(), now.getMonth() + months, 15))
    .toISOString()
    .slice(0, 10)
}

/** The technova.al-* logins, one per Access Levels role, on the test database. */
function createRoleAccounts(): void {
  const env: NodeJS.ProcessEnv = { ...process.env, DOTENV_CONFIG_PATH: '.env.test' }
  // Left in, a shell's own DATABASE_URL would win over .env.test.
  delete env.DATABASE_URL
  execSync('npx ts-node -r tsconfig-paths/register scripts/create-access-level-test-accounts.ts', {
    cwd: path.resolve(process.cwd(), '../backend'),
    env,
    stdio: 'pipe',
    timeout: 240_000,
  })
}

async function contextOf(page: Page, a: Account): Promise<Context> {
  const res = await page.request.get(`/api/crm/installment-accounts/${a.id}/ar-edit`)
  expect(res.ok(), await res.text()).toBeTruthy()
  return res.json()
}

async function recordOf(page: Page, a: Account): Promise<AccountRecord> {
  const res = await page.request.get(`/api/crm/installment-accounts/${a.id}`)
  expect(res.ok(), await res.text()).toBeTruthy()
  return res.json()
}

async function planFor(page: Page, label: string): Promise<Account> {
  const customer = await createInstallmentPlan(page, fx, label)
  const res = await page.request.get(`/api/crm/installment-accounts?customerId=${customer.id}`)
  const rows = (await res.json()).data as { id: string; accountNumber: string }[]
  expect(rows).toHaveLength(1)
  return {
    id: rows[0].id,
    accountNumber: rows[0].accountNumber,
    customerId: customer.id,
    customerName: customer.name,
  }
}

async function openEdit(page: Page, a: Account): Promise<void> {
  await gotoReady(page, `/crm/installment-accounts/${a.id}/adjust`)
  await expect(page.getByRole('heading', { name: `Edit ${a.accountNumber}` })).toBeVisible({
    timeout: 60_000,
  })
}

async function openLedger(page: Page, a: Account): Promise<void> {
  await gotoReady(page, `/crm/customers/${a.customerId}/ledger?transactionId=acct:${a.id}`)
  await expect(page.getByTestId('existing-ledger')).toBeVisible({ timeout: 60_000 })
}

const pickAdjustment = (page: Page, name: string): Promise<void> =>
  page.getByRole('radio', { name }).click()

const amount = (page: Page, line = 1) => page.getByLabel(`Amount ${line}`, { exact: true })

const optionsOf = async (page: Page, label: string): Promise<string[]> =>
  (await page.getByLabel(label).locator('option').allTextContents()).map((t) => t.trim())

/** A row of the read-only account summary. */
const summaryValue = (page: Page, label: string) =>
  page
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${escaped(label)}$`) }) })
    .locator('dd')

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const saved = (page: Page) => page.getByText('Changes saved.')

async function saveStatus(page: Page, status: string): Promise<void> {
  await page.getByLabel('Status').selectOption({ label: status })
  // The banner of an earlier save may still be up, so wait for this request.
  const response = page.waitForResponse(
    (r) => r.url().includes('/ar-edit') && r.request().method() === 'PATCH'
  )
  await page.getByRole('button', { name: 'Save changes' }).click()
  expect((await response).ok()).toBeTruthy()
  await expect(saved(page)).toBeVisible({ timeout: 30_000 })
}

/** Catches what Print would write into its new window. */
async function catchPrint(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __printed: string; open: () => unknown }
    w.__printed = ''
    w.open = () => ({
      document: {
        write: (html: string) => {
          w.__printed = html
        },
        close: () => {},
      },
    })
  })
}

const printed = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { __printed: string }).__printed)

test.describe.configure({ mode: 'serial' })
test.setTimeout(240_000)
// The dev server compiles a page on its first visit, which is slow on a small machine.
test.use({ navigationTimeout: 150_000 })

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(480_000)
  createRoleAccounts()
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    storageState: OWNER_STATE,
  })
  const page = await context.newPage()
  fx = await createPlanFixtures(page.request, PREFIX)
  await ensureOpenSession(page.request, fx.branchId)
  memoPlan = await planFor(page, 'MEMO')
  restructurePlan = await planFor(page, 'RESTRUCTURE')
  await context.close()
})

test.afterAll(async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    storageState: OWNER_STATE,
  })
  await deletePlanFixtures(context.request, fx)
  await context.close()
})

test.describe('the Edit button and who may use it', () => {
  test('the Business Owner goes from the ledger to the edit screen', async ({ page }) => {
    await openLedger(page, memoPlan)
    const ledger = page.getByTestId('existing-ledger')
    await expect(ledger.getByRole('link', { name: 'Financing setup' })).toBeVisible()
    await ledger.getByRole('link', { name: 'Edit', exact: true }).click()

    await expect(page.getByRole('heading', { name: `Edit ${memoPlan.accountNumber}` })).toBeVisible(
      { timeout: 60_000 }
    )
    await expect(page.getByText(/Account summary \(set at creation/)).toBeVisible()
    await expect(summaryValue(page, 'Customer')).toHaveText(memoPlan.customerName)
    const { outstanding, account } = await contextOf(page, memoPlan)
    await expect(summaryValue(page, 'Monthly installment (MI)')).toHaveText(
      peso(account.monthlyInstallment)
    )
    await expect(page.getByText('Total amt outstanding').locator('..')).toContainText(
      peso(outstanding)
    )
  })

  test.describe('other roles', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test('an AR Clerk has the Edit button and can save', async ({ page }) => {
      await loginAs(page, AR_CLERK, PASSWORD)
      await openLedger(page, memoPlan)
      const ledger = page.getByTestId('existing-ledger')
      await expect(ledger.getByRole('link', { name: 'Financing setup' })).toHaveCount(0)
      await ledger.getByRole('link', { name: 'Edit', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: `Edit ${memoPlan.accountNumber}` })
      ).toBeVisible({ timeout: 60_000 })

      await page.getByLabel('Remarks').fill('Saved by the AR clerk')
      await page.getByRole('button', { name: 'Save changes' }).click()
      await expect(saved(page)).toBeVisible({ timeout: 30_000 })
      await expect(page.getByLabel('Remarks')).toHaveValue('Saved by the AR clerk')
    })

    test('the AR Head has no Edit button and is turned away', async ({ page }) => {
      await loginAs(page, AR_HEAD, PASSWORD)
      await openLedger(page, memoPlan)
      await expect(
        page.getByTestId('existing-ledger').getByRole('link', { name: 'Edit', exact: true })
      ).toHaveCount(0)

      await gotoReady(page, `/crm/installment-accounts/${memoPlan.id}/adjust`)
      await expect(page).toHaveURL(/\/403/, { timeout: 30_000 })
    })
  })
})

test.describe('dropdowns and form checks', () => {
  test('Status, Category and Collector hold the expected choices', async ({ page }) => {
    await openEdit(page, memoPlan)

    expect(await optionsOf(page, 'Status')).toEqual([
      'Active',
      'Closed Account',
      'Repo',
      'Remedial',
      'Skip Trace',
      'Restructure',
      'Repair',
      'Small Claims',
      'Write Off',
    ])
    expect(await optionsOf(page, 'Category')).toEqual(['A', 'B', 'D'])
    await page.getByLabel('Status').selectOption({ label: 'Repo' })
    await expect(
      page.getByText('Account has undergone repossession of the financed unit.')
    ).toBeVisible()
    await expect(page.getByLabel('New monthly (₱)')).toHaveCount(0)
  })

  test('each memo kind has its own reasons and number', async ({ page }) => {
    await openEdit(page, memoPlan)
    await expect(page.getByLabel('Reason')).toHaveCount(0)

    await pickAdjustment(page, 'Credit Memo (CM)')
    await expect(page.getByLabel('Memo no.')).toHaveValue(/^CMHO\d{4}-\d{3,} \(auto\)$/)
    await expect(page.getByLabel('Memo no.')).toBeDisabled()
    expect(await optionsOf(page, 'Reason')).toEqual([
      'Palawan Pay',
      'Sales Return',
      'EC Pay',
      'Palawan',
      'Withholding Tax',
      'Ex-Deal',
      'Discount',
      'Closed Account',
      'Payment from Return Unit',
      'VIP Coupon',
      'Price Adjustment',
      'Restructured Account',
      'Pull Out',
      'Write Off',
    ])

    await pickAdjustment(page, 'Debit Memo (DM)')
    await expect(page.getByLabel('Memo no.')).toHaveValue(/^DMHO/)
    expect(await optionsOf(page, 'Reason')).toEqual([
      'Returned Check',
      'Other Income',
      'Delivery Charge',
      'Payment to New Account',
      'Price Adjustment',
      'Redeemed',
      'For Restructured',
    ])

    await pickAdjustment(page, 'No adjustment')
    await expect(page.getByLabel('Reason')).toHaveCount(0)
  })

  test('lines add up, follow the reason and are checked before saving', async ({ page }) => {
    await openEdit(page, memoPlan)
    const { outstanding } = await contextOf(page, memoPlan)
    await pickAdjustment(page, 'Credit Memo (CM)')

    const particulars = page.getByLabel('Particulars 1', { exact: true })
    await expect(particulars).toHaveValue('Palawan Pay')
    await page.getByLabel('Reason').selectOption({ label: 'Discount' })
    await expect(particulars).toHaveValue('Discount')
    await expect(page.getByRole('button', { name: 'Remove line 1' })).toBeDisabled()

    await page.getByRole('button', { name: 'Save and issue CM' }).click()
    await expect(page.getByText('Enter at least one amount')).toBeVisible()

    await amount(page).fill('100')
    await expect(page.getByText('Enter at least one amount')).toHaveCount(0)
    await page.getByRole('button', { name: 'Add line' }).click()
    await amount(page, 2).fill('50.50')
    await expect(page.getByText(peso(150.5), { exact: true }).first()).toBeVisible()
    await expect(page.getByText(peso(outstanding - 150.5), { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Remove line 2' }).click()
    await expect(amount(page, 2)).toHaveCount(0)

    await page.getByRole('button', { name: 'Use full outstanding' }).click()
    await expect(amount(page)).toHaveValue(outstanding.toFixed(2))

    await amount(page).fill(String(outstanding + 1))
    await expect(
      page.getByText('A Credit Memo cannot be more than the outstanding balance.')
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save and issue CM' })).toBeDisabled()
  })
})

test.describe('Credit and Debit Memos', () => {
  test('a CM is issued, printed and shown on the ledger', async ({ page }) => {
    await openEdit(page, memoPlan)
    const before = (await contextOf(page, memoPlan)).outstanding

    await pickAdjustment(page, 'Credit Memo (CM)')
    await page.getByLabel('Reason').selectOption({ label: 'Discount' })
    await amount(page).fill('500')
    await page.getByRole('button', { name: 'Save and issue CM' }).click()

    const banner = page.getByText(/Saved\. CMHO\S+ was issued\./)
    await expect(banner).toBeVisible({ timeout: 30_000 })
    const memoNumber = (await banner.innerText()).match(/CMHO\d{4}-\d+/)![0]
    expect((await contextOf(page, memoPlan)).outstanding).toBe(round2(before - 500))
    await expect(page.getByText('Total amt outstanding').locator('..')).toContainText(
      peso(before - 500)
    )
    // The form starts over on the saved figures.
    await expect(page.getByRole('radio', { name: 'No adjustment' })).toBeChecked()

    const history = page.locator('section').filter({ hasText: 'Memos issued on this account' })
    await expect(history.getByRole('listitem').filter({ hasText: memoNumber })).toContainText(
      peso(500)
    )
    await catchPrint(page)
    await history.getByRole('button', { name: 'Print' }).first().click()
    const html = await printed(page)
    for (const text of [
      'Credit Memo',
      memoNumber,
      memoPlan.accountNumber,
      'Reason: Discount',
      peso(500),
    ]) {
      expect(html).toContain(text)
    }

    await openLedger(page, memoPlan)
    await expect(page.getByRole('row').filter({ hasText: memoNumber })).toContainText(
      'Credit Memo — Discount'
    )
    await expect(page.getByTestId('total-amt-outstanding')).toContainText(peso(before - 500))
  })

  test('a DM raises the balance and shows on the ledger', async ({ page }) => {
    await openEdit(page, memoPlan)
    const before = (await contextOf(page, memoPlan)).outstanding

    await pickAdjustment(page, 'Debit Memo (DM)')
    await page.getByLabel('Reason').selectOption({ label: 'Delivery Charge' })
    await amount(page).fill('250')
    await page.getByRole('button', { name: 'Save and issue DM' }).click()

    const banner = page.getByText(/Saved\. DMHO\S+ was issued\./)
    await expect(banner).toBeVisible({ timeout: 30_000 })
    const memoNumber = (await banner.innerText()).match(/DMHO\d{4}-\d+/)![0]
    expect((await contextOf(page, memoPlan)).outstanding).toBe(round2(before + 250))

    await openLedger(page, memoPlan)
    await expect(page.getByRole('row').filter({ hasText: memoNumber })).toContainText(
      'Debit Memo — Delivery Charge'
    )
    await expect(page.getByTestId('total-amt-outstanding')).toContainText(peso(before + 250))
  })
})

test.describe('status, collector, category, remarks and attachments', () => {
  test('they are saved and still there after a reload', async ({ page }) => {
    const stub = `E2EARE${String(Date.now()).slice(-8)}`
    const name = `E2E AR Edit Collector ${stub}`
    const made = await page.request.post('/api/crm/collectors', {
      data: { stubNumber: stub, name },
    })
    expect(made.ok(), await made.text()).toBeTruthy()
    await openEdit(page, memoPlan)

    await page.getByLabel('Collector', { exact: true }).fill(stub)
    await page.getByTestId('searchable-select-option').filter({ hasText: name }).click()
    await page.getByLabel('Category').selectOption('B')
    await page.getByLabel('Remarks').fill('E2E follow-up note')
    await saveStatus(page, 'Skip Trace')

    await openEdit(page, memoPlan)
    await expect(page.getByLabel('Collector', { exact: true })).toHaveValue(`${stub} — ${name}`)
    await expect(page.getByLabel('Status')).toHaveValue('skip_trace')
    await expect(page.getByLabel('Category')).toHaveValue('B')
    await expect(page.getByLabel('Remarks')).toHaveValue('E2E follow-up note')
    await expect(summaryValue(page, 'Collector')).toHaveText(name)

    await openLedger(page, memoPlan)
    await expect(page.getByTestId('existing-ledger').getByText('Skip Trace')).toBeVisible()
  })

  test('Closed Account, Write Off and back to Active', async ({ page }) => {
    await openEdit(page, memoPlan)

    await saveStatus(page, 'Closed Account')
    expect((await contextOf(page, memoPlan)).account).toMatchObject({
      status: 'closed',
      arStatus: null,
    })
    await openEdit(page, memoPlan)
    await saveStatus(page, 'Write Off')
    expect((await contextOf(page, memoPlan)).account.status).toBe('written_off')
    await openEdit(page, memoPlan)
    await expect(page.getByLabel('Status')).toHaveValue('write_off')
    await saveStatus(page, 'Active')
    expect((await contextOf(page, memoPlan)).account.status).toBe('active')
  })

  test('a supporting document can be attached and cannot be removed', async ({ page }) => {
    await openEdit(page, memoPlan)
    const file = {
      name: 'e2e-signed-request.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n%%EOF'),
    }
    await page.locator('input[type="file"]').setInputFiles(file)
    await expect(page.getByRole('link', { name: file.name })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Remove attachment' })).toHaveCount(0)

    await openEdit(page, memoPlan)
    await expect(page.getByRole('link', { name: file.name })).toBeVisible()
  })
})

test.describe('restructure', () => {
  test('wrong terms are refused with a message', async ({ page }) => {
    await openEdit(page, restructurePlan)
    const { outstanding, account } = await contextOf(page, restructurePlan)
    await page.getByLabel('Status').selectOption({ label: 'Restructure' })

    await expect(page.getByLabel('New monthly (₱)')).toHaveValue(String(account.monthlyInstallment))
    await expect(page.getByLabel('New due date')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Enter a new' })).toBeVisible()

    await page
      .getByLabel('New monthly (₱)')
      .fill((Math.ceil((outstanding / 5) * 100) / 100).toFixed(2))
    await page.getByLabel('New term (months)').fill('2')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(
      page.getByText(
        'The new monthly installment and term do not cover the outstanding balance exactly.'
      )
    ).toBeVisible({ timeout: 30_000 })
    expect((await contextOf(page, restructurePlan)).account.arStatus).toBeNull()
  })

  test('the new terms show on the edit screen, ledger and account page', async ({ page }) => {
    await openEdit(page, restructurePlan)
    const { outstanding, account } = await contextOf(page, restructurePlan)
    const oldPpd = Number((await recordOf(page, restructurePlan)).ppd ?? 0)
    const monthly = Math.ceil((outstanding / 5) * 100) / 100

    await page.getByLabel('Status').selectOption({ label: 'Restructure' })
    await page.getByLabel('New monthly (₱)').fill(monthly.toFixed(2))
    await page.getByLabel('New due date').fill(monthsAhead(2))
    await page.getByLabel('New term (months)').fill('5')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(saved(page)).toBeVisible({ timeout: 30_000 })

    // Terms are asked once.
    await expect(page.getByLabel('Status')).toHaveValue('restructure')
    await expect(page.getByLabel('New monthly (₱)')).toHaveCount(0)

    const record = await recordOf(page, restructurePlan)
    const ppd = round2((monthly * oldPpd) / account.monthlyInstallment)
    expect(Number(record.ppd ?? 0)).toBe(ppd)
    await expect(summaryValue(page, 'Monthly installment (MI)')).toHaveText(peso(monthly))
    await expect(summaryValue(page, 'Term')).toHaveText('5 months')
    await expect(summaryValue(page, 'Rebate')).toHaveText(
      peso(record.rebateEligible === false ? 0 : ppd)
    )

    await openLedger(page, restructurePlan)
    const ledger = page.getByTestId('existing-ledger')
    await expect(ledger.getByText('Restructured', { exact: true })).toBeVisible()
    await expect(page.getByTestId('months-running-text')).toContainText('of 5')
    await expect(page.getByTestId('total-amt-outstanding')).toContainText(peso(outstanding))

    await gotoReady(page, `/crm/installment-accounts/${restructurePlan.id}`)
    await expect(page.getByRole('heading', { name: restructurePlan.accountNumber })).toBeVisible({
      timeout: 60_000,
    })
    await expect(page.getByText('Restructured', { exact: true }).first()).toBeVisible()
  })

  test('POS Collections bills the new installments', async ({ page }) => {
    const { account } = await contextOf(page, restructurePlan)
    await openCustomerOnCollections(page, restructurePlan.customerName)

    await expect(page.getByText(`5 mo · Monthly ${peso(account.monthlyInstallment)}`)).toBeVisible({
      timeout: 30_000,
    })
    await expect(dueRow(page, 1)).toContainText(peso(account.monthlyInstallment))
    await expect(dueRow(page, 6)).toHaveCount(0)
  })
})

test.describe('a loaded (aging-sheet) account', () => {
  const stamp = Date.now()
  const SI = `E2EARE${stamp}`
  const LETTERS = String(stamp).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)])
  const CUSTOMER = `E2E AREDIT ${LETTERS}`

  /** mm-dd-yyyy, `months` before this one. */
  function sheetDate(months: number): string {
    const now = new Date()
    const d = new Date(now.getFullYear(), now.getMonth() - months, 15)
    return `${String(d.getMonth() + 1).padStart(2, '0')}-15-${d.getFullYear()}`
  }

  function sheet(): Buffer {
    const cells: Record<string, string> = {
      CAT: 'A',
      br: 'AJB',
      'SI No.': SI,
      'SI Date': sheetDate(4),
      'Customer Name': CUSTOMER,
      Term: '12',
      MI: '1000',
      'FMI Date': sheetDate(3),
      DP: '1000',
      PNV: '12000',
      OB: '9000',
      NYD: '8000',
      totdue: '1000',
      UNCOLL: '1000',
      'MI DUE': '1000',
      'NO ARS': '1',
      'MOS RUN': '4',
      "TOTAL PAY'T": '3000',
      LCP: '10000',
      UNIT: 'E2E TEST UNIT',
      Type: 'LED TV',
    }
    const row = new Array<string>(60).fill('')
    for (const [header, value] of Object.entries(cells)) {
      const at = AGING_TEMPLATE_HEADERS.indexOf(header)
      expect(at, header).toBeGreaterThanOrEqual(0)
      row[at] = value
    }
    return Buffer.from([AGING_TEMPLATE_HEADERS.join(','), row.join(',')].join('\n'))
  }

  async function loadAccount(page: Page): Promise<Account> {
    await gotoReady(page, '/crm/installment-accounts/load-aging')
    // A file picked before the page has hydrated is dropped, so it is repeated.
    await expect(async () => {
      await page.setInputFiles('[data-testid="aging-load-input"]', {
        name: 'aging.csv',
        mimeType: 'text/csv',
        buffer: sheet(),
      })
      await expect(page.getByText(/sales? read/)).toBeVisible({ timeout: 6_000 })
    }).toPass({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Load 1 account/ }).click()
    await expect(page.getByTestId('aging-load-done')).toBeVisible({ timeout: 60_000 })
    const found = await page.request.get(`/api/crm/installment-accounts?search=${SI}`)
    const rows = (await found.json()).data as Omit<Account, 'customerName'>[]
    expect(rows).toHaveLength(1)
    return { ...rows[0], customerName: CUSTOMER }
  }

  test('a CM comes off its balance and shows on its ledger', async ({ page }) => {
    const loaded = await loadAccount(page)
    await openEdit(page, loaded)
    const before = (await contextOf(page, loaded)).outstanding

    await pickAdjustment(page, 'Credit Memo (CM)')
    await page.getByLabel('Reason').selectOption({ label: 'Discount' })
    await amount(page).fill('500')
    await page.getByRole('button', { name: 'Save and issue CM' }).click()
    const banner = page.getByText(/Saved\. CMHO\S+ was issued\./)
    await expect(banner).toBeVisible({ timeout: 30_000 })
    const memoNumber = (await banner.innerText()).match(/CMHO\d{4}-\d+/)![0]
    expect((await contextOf(page, loaded)).outstanding).toBe(round2(before - 500))

    await openLedger(page, loaded)
    await expect(page.getByRole('row').filter({ hasText: memoNumber })).toContainText(
      'Credit Memo — Discount'
    )
    await expect(page.getByTestId('total-amt-outstanding')).toContainText(peso(before - 500))
  })
})
