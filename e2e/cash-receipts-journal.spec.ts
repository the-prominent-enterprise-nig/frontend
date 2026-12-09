/**
 * Docket NIG #109 — the Cash Receipts Journal under Cash & Receipts.
 *
 * Every collection of the days chosen, across branches, in one table, with the
 * cards, the Branch / Stub / Method / Date filters, Export, and — for Head Office
 * only — an Edit on every line. The backend rules (what each source contributes,
 * who may edit, the audit entry, the date that never moves) are covered by
 * backend/test/pos-cash-receipts-journal.e2e-spec.ts; this spec drives the
 * screens as the owner, a Branch cashier and a Branch Manager.
 *
 * Seeds its own New Receipts through the API (the other sources need a sale and
 * a collection, which the backend spec writes straight to the DB) and leaves
 * them, like the other receipt specs: a recorded receipt is cancelled, not
 * deleted.
 *
 * Needs the seeded Bago and Binalbagan branches and logins
 * technova.b1.cashier@test.com and technova.b1.manager@test.com.
 */
import { test, expect, type Page } from '@playwright/test'
import { fillAllStable, gotoReady, pickSearchableOption } from './utils'

const PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'dev-prominent-enterprise-2026'
const CASHIER = 'technova.b1.cashier@test.com'
const MANAGER = 'technova.b1.manager@test.com'

const STAMP = Date.now()
const PAYOR_BAGO = `E2E J109 Bago ${STAMP}`
const PAYOR_BAGO_CHEQUE = `E2E J109 Bago Cheque ${STAMP}`
const PAYOR_OTHER = `E2E J109 Other ${STAMP}`

/** Set E2E_SHOTS_DIR to keep a screenshot of each stop for a look. */
const SHOTS = process.env.E2E_SHOTS_DIR
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
}

/** Signs a role in, patiently: waits for the login form to hydrate first, so a
 * click never submits the plain HTML form. */
async function signIn(page: Page, email: string): Promise<void> {
  await expect(async () => {
    await gotoReady(page, '/login')
    await page.waitForFunction(
      () => {
        const button = document.querySelector('button[type="submit"]')
        return !!button && Object.keys(button).some((k) => k.startsWith('__reactProps'))
      },
      undefined,
      { timeout: 40_000 }
    )
    await fillAllStable([
      { locator: page.locator('#email'), value: email },
      { locator: page.locator('#password'), value: PASSWORD },
    ])
    await page.click('button[type="submit"]')
    await expect(page).toHaveURL((url) => !/\/login(\?|$)/.test(url.pathname + url.search), {
      timeout: 25_000,
    })
  }).toPass({ timeout: 80_000 })
}

let bagoId = ''
let otherBranchId = ''
let otherBranchName = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ request }) => {
  const res = await request.get('/api/branches?limit=200')
  expect(res.ok(), await res.text()).toBeTruthy()
  const body = await res.json()
  const branches = (Array.isArray(body) ? body : (body.data ?? [])) as {
    id: string
    name: string
  }[]
  const bago = branches.find((b) => b.name === 'Bago')
  const other = branches.find((b) => b.name === 'Binalbagan')
  expect(bago && other, 'seeded branches Bago and Binalbagan').toBeTruthy()
  bagoId = bago!.id
  otherBranchId = other!.id
  otherBranchName = other!.name

  const seed = async (payerName: string, branchId: string, amount: number, method: string) => {
    const r = await request.post('/api/accounting/acknowledgement-receipts', {
      data: {
        payerName,
        amount,
        paymentDate: new Date().toISOString(),
        receiptType: 'COLLECTION',
        method,
        branchId,
        ...(method === 'CHECK' ? { clearedType: 'LATER_DATE' } : {}),
      },
    })
    expect(r.ok(), `${payerName}: ${await r.text()}`).toBeTruthy()
  }
  await seed(PAYOR_BAGO, bagoId, 321, 'CASH')
  await seed(PAYOR_BAGO_CHEQUE, bagoId, 654, 'CHECK')
  await seed(PAYOR_OTHER, otherBranchId, 987, 'CASH')
})

const rowFor = (page: Page, payor: string) =>
  page.getByTestId('journal-row').filter({ has: page.getByText(payor, { exact: true }) })

test('Head Office: the tab sits between New Receipts and Collected Funds History, and the page shows every branch', async ({
  page,
}) => {
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(page.getByTestId('cash-receipts-journal')).toBeVisible({ timeout: 30_000 })

  const tabs = page.getByRole('navigation', { name: 'POS section tabs' }).first()
  const labels = await tabs.getByRole('link').allInnerTexts()
  const at = labels.findIndex((l) => l.includes('Cash Receipts Journal'))
  expect(at).toBeGreaterThan(-1)
  expect(labels[at - 1]).toContain('New Receipts')
  expect(labels[at + 1]).toContain('Collected Funds History')

  await expect(page.getByTestId('journal-banner')).toContainText('all branches are shown')
  await expect(page.getByTestId('journal-banner')).toContainText('Edits are logged')
  // No branch is locked: the filter is open.
  await expect(page.getByTestId('branch-locked')).toHaveCount(0)

  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 20_000 })
  await expect(rowFor(page, PAYOR_OTHER)).toBeVisible()
  await expect(rowFor(page, PAYOR_BAGO)).toContainText('Other receipt')
  await expect(rowFor(page, PAYOR_BAGO)).toContainText('Bago')
  await expect(rowFor(page, PAYOR_BAGO_CHEQUE)).toContainText('Cheque')
  // The table's columns, in the ticket's order.
  const heads = (await page.getByTestId('journal-table').locator('thead th').allInnerTexts()).map(
    (h) => h.trim().toLowerCase()
  )
  expect(heads).toEqual([
    'date',
    'receipt no.',
    'stub',
    'source',
    'payor',
    'branch',
    'cashier',
    'method',
    'amount',
    'actions',
  ])
  await shot(page, 'journal-head-office')
  if (SHOTS)
    await page.getByTestId('journal-table').screenshot({ path: `${SHOTS}/journal-table.png` })
})

test('the cards add up exactly the rows shown, and each day has its total', async ({ page }) => {
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 30_000 })

  const money = (s: string) => Number(s.replace(/[^0-9.-]/g, ''))
  // This compares the cards with the rows on screen, so it needs them all on one
  // page (paging itself is covered by the backend spec).
  await expect(page.getByTestId('journal-paging')).toHaveCount(0)
  const amounts = (await page.getByTestId('cell-amount').allInnerTexts()).map(money)
  const sum = Math.round(amounts.reduce((a, b) => a + b, 0) * 100) / 100
  expect(money(await page.getByTestId('card-total').locator('p').nth(1).innerText())).toBe(sum)
  // The day total under the last row is the same figure.
  expect(money(await page.getByTestId('day-total-amount').first().innerText())).toBe(sum)
  // The three cards below it add up to the total (this seed has no other tender).
  const part = async (id: string) =>
    money(await page.getByTestId(id).locator('p').nth(1).innerText())
  expect(
    Math.round(
      ((await part('card-cash')) + (await part('card-ewallet')) + (await part('card-cheque'))) * 100
    ) / 100
  ).toBe(sum)
  expect(await part('card-cheque')).toBeGreaterThanOrEqual(654)
})

test('filters: Source, Branch, Stub (Office and the branch’s collectors), Method and Date', async ({
  page,
}) => {
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 30_000 })

  // Source tabs.
  await page.getByTestId('source-credit_collection').click()
  await expect(rowFor(page, PAYOR_BAGO)).toHaveCount(0)
  await page.getByTestId('source-other_receipt').click()
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible()
  await page.getByTestId('source-all').click()

  // Branch.
  await pickSearchableOption(page, 'Branch', otherBranchName)
  await expect(rowFor(page, PAYOR_OTHER)).toBeVisible()
  await expect(rowFor(page, PAYOR_BAGO)).toHaveCount(0)
  for (const cell of await page.getByTestId('cell-branch').allInnerTexts()) {
    expect(cell).toBe(otherBranchName)
  }
  // Stub: Office is always there.
  await page.getByLabel('Stub', { exact: true }).click()
  await expect(
    page.getByTestId('searchable-select-option').filter({ hasText: /^Office$/ })
  ).toBeVisible()
  await page.keyboard.press('Escape')

  // Method.
  await pickSearchableOption(page, 'Branch', 'Bago')
  await pickSearchableOption(page, 'Method', 'Cheque')
  await expect(rowFor(page, PAYOR_BAGO_CHEQUE)).toBeVisible()
  await expect(rowFor(page, PAYOR_BAGO)).toHaveCount(0)

  // Date: yesterday holds none of today's receipts; Custom range opens the calendar.
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO_CHEQUE)).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('date-yesterday').click()
  await expect(rowFor(page, PAYOR_BAGO_CHEQUE)).toHaveCount(0)
  // Custom range opens one calendar: the first click starts the range, the
  // second ends it, and the table follows.
  await page.getByTestId('date-custom').click()
  await expect(page.getByTestId('date-range-calendar')).toBeVisible()
  await expect(page.getByTestId('calendar-hint')).toContainText('first day')
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
  const firstOfMonth = `${today.slice(0, 7)}-01`
  await page.getByTestId(`cal-day-${firstOfMonth}`).click()
  await expect(page.getByTestId('calendar-hint')).toContainText('last day')
  await page.getByTestId(`cal-day-${today}`).click()
  await expect(page.getByTestId('date-range-calendar')).toHaveCount(0)
  await expect(page.getByTestId('date-caption')).toContainText('–')
  await expect(rowFor(page, PAYOR_BAGO_CHEQUE)).toBeVisible()
  for (const id of ['today', 'yesterday', 'week', 'month', 'last_month', 'custom']) {
    await expect(page.getByTestId(`date-${id}`)).toBeVisible()
  }
})

test('the Edit button stays at the side while the table scrolls sideways', async ({ page }) => {
  // Narrow enough that the table has to scroll sideways.
  await page.setViewportSize({ width: 900, height: 700 })
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 30_000 })

  const scroller = page
    .getByTestId('journal-table')
    .locator('xpath=ancestor::div[contains(@class,"overflow-x-auto")][1]')
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)

  const edit = page.getByTestId('journal-edit').first()
  for (const left of [0, 99999]) {
    await scroller.evaluate((el, x) => (el.scrollLeft = x), left)
    const box = (await edit.boundingBox())!
    const area = (await scroller.boundingBox())!
    // Inside the scrolling area whichever end the table is scrolled to.
    expect(box.x).toBeGreaterThanOrEqual(area.x)
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width + 1)
  }
  // The other columns really did move: at the far end the Date column has scrolled
  // out past the left edge of the table, while Edit has not gone with it.
  const dateBox = (await page.getByTestId('cell-date').first().boundingBox())!
  const area = (await scroller.boundingBox())!
  expect(dateBox.x + dateBox.width).toBeLessThanOrEqual(area.x + 1)
})

test('Export downloads the filtered journal as a workbook', async ({ page }) => {
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 30_000 })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('journal-export').getByRole('button', { name: 'Export' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(
    /^cash-receipts-journal-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.xlsx$/
  )
  // An .xlsx is a zip archive; its contents are checked by the backend's spec.
  const bytes = (await import('node:fs')).readFileSync(await download.path())
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
  expect(bytes.length).toBeGreaterThan(2000)
})

test('Head Office edits a line: the new payor shows, and it stays on its day with the same day total', async ({
  page,
}) => {
  await gotoReady(page, '/pos/cash-receipts-journal')
  await expect(rowFor(page, PAYOR_BAGO)).toBeVisible({ timeout: 30_000 })
  const before = rowFor(page, PAYOR_BAGO)
  const dateBefore = await before.getByTestId('cell-date').innerText()
  const totalBefore = await page.getByTestId('card-total').locator('p').nth(1).innerText()

  await before.getByTestId('journal-edit').click()
  await expect(page.getByTestId('journal-edit-page')).toBeVisible({ timeout: 30_000 })
  // The facts it will not change.
  await expect(page.getByTestId('fact-date')).toContainText(dateBefore)
  await expect(page.getByTestId('fact-amount')).toContainText('321.00')
  await expect(page.getByTestId('edit-note')).toContainText('keeps its day')
  await shot(page, 'journal-edit-page')

  // Nothing to save without a change and a reason.
  await expect(page.getByTestId('edit-save')).toBeDisabled()
  const fixed = `${PAYOR_BAGO} fixed`
  await page.getByTestId('edit-payor').fill(fixed)
  await expect(page.getByTestId('edit-save')).toBeDisabled()
  await page.getByTestId('edit-reason').fill('Payor was misspelt on the receipt')
  await expect(page.getByTestId('edit-save')).toBeEnabled()
  await page.getByTestId('edit-save').click()

  await expect(page).toHaveURL(/\/pos\/cash-receipts-journal$/, { timeout: 30_000 })
  const after = rowFor(page, fixed)
  await expect(after).toBeVisible({ timeout: 20_000 })
  // It keeps the date it was created, and today's total is what it was.
  await expect(after.getByTestId('cell-date')).toHaveText(dateBefore)
  await expect(page.getByTestId('card-total').locator('p').nth(1)).toHaveText(totalBefore)
})

test('Head Office corrects a New Receipt’s amount: the day total moves by the difference, the line keeps its day and its method', async ({
  page,
}) => {
  const money = (s: string) => Number(s.replace(/[^0-9.-]/g, ''))
  const card = async (id: string) =>
    money(await page.getByTestId(id).locator('p').nth(1).innerText())
  await gotoReady(page, '/pos/cash-receipts-journal')
  const row = rowFor(page, PAYOR_OTHER)
  await expect(row).toBeVisible({ timeout: 30_000 })
  const dateBefore = await row.getByTestId('cell-date').innerText()
  const methodBefore = await row.getByTestId('cell-method').innerText()
  const [totalBefore, cashBefore, ewalletBefore] = [
    await card('card-total'),
    await card('card-cash'),
    await card('card-ewallet'),
  ]

  await row.getByTestId('journal-edit').click()
  await expect(page.getByTestId('journal-edit-page')).toBeVisible({ timeout: 30_000 })
  // A New Receipt's amount can be corrected here; its method cannot (the books
  // follow where the money was received, not the method).
  await expect(page.getByTestId('edit-amount')).toHaveValue('987')
  await expect(page.getByLabel('Method', { exact: true })).toHaveCount(0)
  await page.getByTestId('edit-amount').fill('1000')
  await page.getByTestId('edit-reason').fill('Customer paid 1,000, not 987')
  await expect(page.getByTestId('edit-note')).toContainText('correction entry')
  await shot(page, 'journal-edit-new-receipt-amount')
  await page.getByTestId('edit-save').click()

  await expect(page).toHaveURL(/\/pos\/cash-receipts-journal$/, { timeout: 30_000 })
  const after = rowFor(page, PAYOR_OTHER)
  await expect(after).toBeVisible({ timeout: 20_000 })
  await expect(after.getByTestId('cell-amount')).toContainText('1,000.00')
  await expect(after.getByTestId('cell-date')).toHaveText(dateBefore)
  await expect(after.getByTestId('cell-method')).toHaveText(methodBefore)
  // The day total moved by the difference, in the card the method already put it in.
  expect(await card('card-total')).toBe(Math.round((totalBefore + 13) * 100) / 100)
  expect(await card('card-cash')).toBe(Math.round((cashBefore + 13) * 100) / 100)
  expect(await card('card-ewallet')).toBe(ewalletBefore)
})

for (const [who, email] of [
  ['Branch cashier', CASHIER],
  ['Branch Manager', MANAGER],
] as const) {
  test(`${who}: only their own branch, the Branch filter locked, and no Edit`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const page = await context.newPage()
    try {
      await signIn(page, email)
      await gotoReady(page, '/pos/cash-receipts-journal')
      await expect(page.getByTestId('cash-receipts-journal')).toBeVisible({ timeout: 30_000 })

      await expect(page.getByTestId('journal-banner')).toContainText(
        "You're viewing the Bago branch"
      )
      await expect(page.getByTestId('branch-locked')).toHaveText('Bago')
      await expect(rowFor(page, `${PAYOR_BAGO} fixed`)).toBeVisible({ timeout: 20_000 })
      await expect(rowFor(page, PAYOR_OTHER)).toHaveCount(0)
      for (const cell of await page.getByTestId('cell-branch').allInnerTexts()) {
        expect(cell).toBe('Bago')
      }
      // No Edit anywhere, and no Actions column.
      await expect(page.getByTestId('journal-edit')).toHaveCount(0)
      await expect(
        page.getByTestId('journal-table').locator('thead th', { hasText: 'Actions' })
      ).toHaveCount(0)
      await shot(page, `journal-${who.replace(/\s/g, '-').toLowerCase()}`)

      // The edit page itself is closed to them.
      await page.goto(
        '/pos/cash-receipts-journal/other_receipt/00000000-0000-0000-0000-000000000000'
      )
      await expect(page).toHaveURL(/\/403$/, { timeout: 20_000 })
    } finally {
      await context.close()
    }
  })
}
