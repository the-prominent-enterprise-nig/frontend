/**
 * Docket NIG #122 — the Withholding Log.
 *
 * One line per withholding of a completed cash sale to an Institutional customer
 * (Docket #121), with the invoice's BIR 2307 status, Head Office's Verified tick
 * and Remarks. The backend rules (who may do what, the reversal rows) are covered
 * by backend/test/pos-withholding-log.e2e-spec.ts; this spec drives the screens as
 * each role: the Branch cashier marks a 2307 received from the customer's invoice
 * in CRM, Head Office AR verifies and remarks, the accountant reads, and an
 * undo goes through a request that only Head Office AR decides.
 *
 * Needs the seeded Bago branch and its cashier, manager and Accountant logins
 * (technova.b1.cashier@test.com, technova.b1.manager@test.com,
 * technova.accounting@test.com), another branch's cashier
 * (technova.b2.cashier@test.com) and an AR Head login (e2e.arhead@test.com — no
 * seed creates one; give it the AR Head role and no branch).
 *
 * Self-cleaning for customers; the completed sales are left (a sale is never
 * deleted, only voided), like the other checkout specs.
 */
import {
  test,
  expect,
  request as pwRequest,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test'
import { fillAllStable, gotoReady } from './utils'

const PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'dev-prominent-enterprise-2026'
const CASHIER = 'technova.b1.cashier@test.com'
const MANAGER = 'technova.b1.manager@test.com'
const ACCOUNTANT = 'technova.accounting@test.com'
const OTHER_BRANCH_CASHIER = 'technova.b2.cashier@test.com'
const AR_HEAD = process.env.E2E_AR_HEAD_EMAIL ?? 'e2e.arhead@test.com'

/** Signs a role in, patiently. `loginAs` clicks as soon as the page loads and gives
 * each try three seconds, which a cold or busy dev server cannot meet. This waits
 * for the form to hydrate first, and gives a try 25 seconds. */
async function signIn(page: Page, email: string): Promise<void> {
  await expect(async () => {
    await gotoReady(page, '/login')
    // React marks a DOM node with __reactProps once it has hydrated it. Until then
    // a click submits the plain HTML form (a GET that puts the password in the
    // address) instead of the login handler.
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

const STAMP = Date.now()
const SI_A = `SI-WL-A-${STAMP}`
const SI_B = `SI-WL-B-${STAMP}`
const CUSTOMER_NAME = `E2E NIG122 Institution ${STAMP}`

/** Set E2E_SHOTS_DIR to keep a screenshot of each stop for a look. */
const SHOTS = process.env.E2E_SHOTS_DIR
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
}

type Sale = { id: string; total: number; withheld: number }
let customerId = ''
let saleA: Sale // income tax + VAT: two lines
let saleB: Sale // income tax: one line

async function unwrap<T>(res: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T[]> {
  expect(res.ok(), await res.text()).toBeTruthy()
  const body = await res.json()
  return (Array.isArray(body) ? body : (body.data ?? [])) as T[]
}

async function ok<T>(
  res: Awaited<ReturnType<APIRequestContext['post']>>,
  what: string
): Promise<T> {
  expect(res.ok(), `${what}: ${await res.text()}`).toBeTruthy()
  return (await res.json()) as T
}

/** Closes a session declaring exactly the expected cash, so no manager override
 * is needed: the first try learns the difference from the refusal. */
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

/** Rings up and pays one withholding sale. Null when the item has no stock
 * left (every run of this spec sells a few), so the caller can try the next. */
async function trySeedSale(
  request: APIRequestContext,
  sessionId: string,
  item: { id: string; name: string },
  si: string,
  withholdings: object[]
): Promise<Sale | null> {
  const price = 5000
  const res = await request.post('/api/pos/transactions', {
    data: {
      sessionId,
      customerId,
      salesInvoiceNumber: si,
      subtotal: price,
      totalAmount: price,
      currency: 'PHP',
      lines: [{ itemId: item.id, itemName: item.name, quantity: 1, unitPrice: price }],
      withholdings,
    },
  })
  if (!res.ok() && /Insufficient stock/i.test(await res.text())) return null
  const sale = await ok<{ id: string; totalAmount: string | number; withholdingTotal: string }>(
    res,
    `sale ${si}`
  )
  const total = Number(sale.totalAmount)
  const withheld = Number(sale.withholdingTotal)
  await ok(
    await request.post(`/api/pos/transactions/${sale.id}/payments`, {
      data: { paymentMethod: 'cash', amount: Math.round((total - withheld) * 100) / 100 },
    }),
    `pay ${si}`
  )
  return { id: sale.id, total, withheld }
}

/** Reads "₱1,234.50" or "-₱20.00" as a number. */
const money = (s: string): number => {
  const neg = /-|−|\(/.test(s)
  const n = Number(s.replace(/[^0-9.]/g, ''))
  return neg ? -n : n
}

const rowsFor = (page: Page, si: string): Locator =>
  page.getByTestId('withholding-row').filter({ hasText: si })

/** Searches the log for one invoice and waits for the table to narrow to it.
 * Retried on the OUTCOME, not the typed value: a hydration reset can wipe the
 * box after its value was checked, and the table then never filters. */
async function searchFor(page: Page, si: string, rows: number): Promise<void> {
  const search = page.getByTestId('withholding-search')
  await expect(async () => {
    await search.fill(si)
    await expect(page.getByTestId('withholding-row')).toHaveCount(rows, { timeout: 3_000 })
  }).toPass({ timeout: 25_000 })
}

async function openLogAndSearch(page: Page, si: string, rows: number): Promise<void> {
  await gotoReady(page, '/pos/withholding-log')
  await expect(page.getByTestId('withholding-log')).toBeVisible({ timeout: 30_000 })
  await searchFor(page, si, rows)
}

const ledgerOf = (sale: Sale) => `/pos/customers/${customerId}/ledger?transactionId=cash:${sale.id}`

test.describe.serial('Withholding Log (Docket NIG #122)', () => {
  test.describe.configure({ timeout: 120_000 })

  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(240_000)
    // The Business Owner builds the fixtures through the API.
    const request = await pwRequest.newContext({
      baseURL,
      storageState: 'e2e/.auth/business-owner.json',
    })
    try {
      const branches = await unwrap<{ id: string; name: string }>(
        await request.get('/api/branches?limit=200')
      )
      const bago = branches.find((b) => b.name === 'Bago')
      if (!bago) throw new Error('No Bago branch')
      const terminals = await unwrap<{ id: string; branchId: string | null }>(
        await request.get('/api/pos/terminals?limit=200')
      )
      const terminal = terminals.find((t) => t.branchId === bago.id)
      if (!terminal) throw new Error('No Bago terminal')
      const open = await unwrap<{ id: string; terminalId: string }>(
        await request.get('/api/pos/sessions?status=open&limit=50')
      )
      for (const s of open.filter((s) => s.terminalId === terminal.id)) {
        await closeAtExpected(request, s.id)
      }
      const session = await ok<{ id: string }>(
        await request.post('/api/pos/sessions/open', {
          data: { terminalId: terminal.id, openingCash: 0 },
        }),
        'open session'
      )

      const items = await unwrap<{ id: string; name: string; isSerialTracked: boolean }>(
        await request.get('/api/inventory/items?limit=200')
      )
      const candidates = items.filter((i) => !i.isSerialTracked).slice(0, 40)
      if (candidates.length === 0) throw new Error('No non-serial-tracked item')

      const customer = await ok<{ id: string }>(
        await request.post('/api/crm/customers', {
          data: {
            name: CUSTOMER_NAME,
            customerType: 'business',
            businessCategory: 'private',
            businessType: 'corporation',
            taxId: '000-000-000-000',
            phone: `0917${String(STAMP).slice(-7)}`,
          },
        }),
        'create customer'
      )
      customerId = customer.id

      // The first item with stock at Bago takes both sales.
      let a: Sale | null = null
      let item = candidates[0]
      for (const candidate of candidates) {
        a = await trySeedSale(request, session.id, candidate, SI_A, [
          { type: 'income_tax', rate: 2 },
          { type: 'vat', rate: 5 },
        ])
        if (a) {
          item = candidate
          break
        }
      }
      if (!a) throw new Error('No item with stock at Bago to sell')
      saleA = a
      const b = await trySeedSale(request, session.id, item, SI_B, [
        { type: 'income_tax', rate: 1 },
      ])
      if (!b) throw new Error(`${item.name} ran out of stock between the two sales`)
      saleB = b
    } finally {
      await request.dispose()
    }
  })

  test.afterAll(async ({ baseURL }) => {
    const request = await pwRequest.newContext({
      baseURL,
      storageState: 'e2e/.auth/business-owner.json',
    })
    if (customerId) await request.delete(`/api/crm/customers/${customerId}`).catch(() => {})
    await request.dispose()
  })

  // Each role signs in for itself; nobody here rides the Business Owner's session.
  test.use({ storageState: { cookies: [], origins: [] } })

  test('WL-01: a Branch cashier finds the tab after Customers and reads their own sales as Pending', async ({
    page,
  }) => {
    await signIn(page, CASHIER)
    await gotoReady(page, '/pos/credit-collections')
    const tabs = page.getByRole('navigation').getByRole('link')
    await expect(page.getByRole('link', { name: 'Withholding Log' }).first()).toBeVisible({
      timeout: 30_000,
    })
    // After Collections, Credit Applications and Customers.
    const labels = (await tabs.allInnerTexts()).map((t) => t.trim())
    const order = ['Collections', 'Customers', 'Withholding Log'].map((l) => labels.indexOf(l))
    expect(
      order.every((i) => i >= 0),
      labels.join(' | ')
    ).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))

    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    // Two types share the invoice, in the ticket's columns.
    const text = (await rowsFor(page, SI_A).allInnerTexts()).join('\n')
    expect(text).toContain('Income tax')
    expect(text).toContain('VAT')
    expect(text).toContain(CUSTOMER_NAME)
    expect(text).toContain('Bago')
    for (const chip of await rowsFor(page, SI_A).getByTestId('status-chip').allInnerTexts()) {
      expect(chip).toBe('Pending 2307')
    }
    // Read-only for a cashier: no Verified tick to give, no Remarks to write.
    for (const box of await rowsFor(page, SI_A).getByTestId('verified-checkbox').all()) {
      await expect(box).toBeDisabled()
      await expect(box).not.toBeChecked()
    }
    await expect(rowsFor(page, SI_A).getByTestId('remarks-input')).toHaveCount(0)
    // The total is the sum of the lines.
    const amounts = (await rowsFor(page, SI_A).getByTestId('amount-cell').allInnerTexts()).map(
      money
    )
    expect(amounts.reduce((s, n) => s + n, 0)).toBeCloseTo(saleA.withheld, 2)
    await expect(page.getByTestId('footer-total-withheld')).toContainText(
      new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(saleA.withheld)
    )
    await shot(page, 'wl-01-cashier-log')
  })

  test('WL-02: a manager reads the invoice in CRM but has no "2307 received" button', async ({
    page,
  }) => {
    await signIn(page, MANAGER)
    await gotoReady(page, ledgerOf(saleA))
    const panel = page.getByTestId('withholding-panel')
    await expect(panel).toBeVisible({ timeout: 30_000 })
    await expect(panel).toContainText(SI_A)
    await expect(page.getByTestId('withholding-panel-status')).toHaveText('Pending 2307')
    // The viewer's permissions load after the panel does, and a button would
    // only appear once they have: give it that time before saying it is absent.
    await page.waitForTimeout(2_500)
    await expect(page.getByTestId('receive-2307')).toHaveCount(0)
    await expect(page.getByTestId('request-2307-edit')).toHaveCount(0)
    await shot(page, 'wl-02-manager-ledger')
  })

  test('WL-03: the Branch cashier marks the 2307 received from the invoice; it cannot be undone there', async ({
    page,
  }) => {
    await signIn(page, CASHIER)
    // An invoice no. in the log opens the customer's ledger on that sale.
    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    await rowsFor(page, SI_A).first().getByTestId('invoice-link').click()
    await expect(page.getByTestId('withholding-panel')).toBeVisible({ timeout: 30_000 })

    // Asks first: it is one way.
    await page.getByTestId('receive-2307').click()
    await expect(page.getByTestId('receive-2307-confirm')).toContainText(
      'only Head Office can take it back'
    )
    await shot(page, 'wl-03-confirm')
    await page.getByTestId('receive-2307-yes').click()

    await expect(page.getByTestId('withholding-panel-status')).toHaveText('2307 received', {
      timeout: 20_000,
    })
    await expect(page.getByTestId('receive-2307')).toHaveCount(0)
    await expect(page.getByTestId('request-2307-edit')).toBeVisible()
    await shot(page, 'wl-03-received')

    // Every line of the invoice moved together, and the other invoice did not.
    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    for (const chip of await rowsFor(page, SI_A).getByTestId('status-chip').allInnerTexts()) {
      expect(chip).toBe('2307 received')
    }
    await searchFor(page, SI_B, 1)
    await expect(rowsFor(page, SI_B)).toHaveCount(1, { timeout: 20_000 })
    await expect(rowsFor(page, SI_B).getByTestId('status-chip')).toHaveText('Pending 2307')
  })

  test("WL-04: another branch's cashier sees none of it", async ({ page }) => {
    await signIn(page, OTHER_BRANCH_CASHIER)
    await openLogAndSearch(page, SI_A, 0)
    await expect(page.getByTestId('withholding-empty')).toBeVisible({ timeout: 20_000 })
    await expect(rowsFor(page, SI_A)).toHaveCount(0)
  })

  test('WL-05: Head Office AR ticks Verified only after the 2307 is received, and writes Remarks', async ({
    page,
  }) => {
    await signIn(page, AR_HEAD)
    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    const first = rowsFor(page, SI_A).first()
    const box = first.getByTestId('verified-checkbox')
    await expect(box).toBeEnabled()
    await box.check()
    await expect(box).toBeChecked()

    const remarks = rowsFor(page, SI_A).nth(1).getByTestId('remarks-input')
    await remarks.fill('Certificate checked against the invoice')
    await remarks.blur()

    // Both survive a reload.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    await expect(rowsFor(page, SI_A).first().getByTestId('verified-checkbox')).toBeChecked()
    await expect(rowsFor(page, SI_A).nth(1).getByTestId('remarks-input')).toHaveValue(
      'Certificate checked against the invoice'
    )
    await shot(page, 'wl-05-ar-head-verified')

    // The other invoice is still Pending: nothing to verify yet.
    await searchFor(page, SI_B, 1)
    await expect(rowsFor(page, SI_B)).toHaveCount(1, { timeout: 20_000 })
    await expect(rowsFor(page, SI_B).getByTestId('verified-checkbox')).toBeDisabled()
    // Remarks do not wait on the 2307.
    await expect(rowsFor(page, SI_B).getByTestId('remarks-input')).toBeEnabled()

    // The Verified filter and the pending count.
    await searchFor(page, SI_A, 2)
    await page.getByRole('radio', { name: 'Verified', exact: true }).click()
    await expect(rowsFor(page, SI_A)).toHaveCount(1, { timeout: 20_000 })
  })

  test('WL-06: the accountant reads the log and cannot change it', async ({ page }) => {
    await signIn(page, ACCOUNTANT)
    // The accountant holds only the log: the hub opens straight on it.
    await gotoReady(page, '/pos/credit-collections')
    await expect(page).toHaveURL(/\/pos\/withholding-log/, { timeout: 30_000 })
    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    for (const box of await rowsFor(page, SI_A).getByTestId('verified-checkbox').all()) {
      await expect(box).toBeDisabled()
    }
    await expect(rowsFor(page, SI_A).getByTestId('remarks-input')).toHaveCount(0)
    // Not theirs to decide.
    await gotoReady(page, '/pos/withholding-edit-requests')
    await expect(page).toHaveURL(/\/403/, { timeout: 30_000 })
  })

  test('WL-07: the cashier asks Head Office to undo it, with a reason', async ({ page }) => {
    await signIn(page, CASHIER)
    await gotoReady(page, ledgerOf(saleA))
    await expect(page.getByTestId('withholding-panel-status')).toHaveText('2307 received', {
      timeout: 30_000,
    })
    await page.getByTestId('request-2307-edit').click()
    await expect(page.getByTestId('request-2307-edit-page')).toBeVisible({ timeout: 30_000 })

    // No reason, no request.
    const submit = page.getByTestId('request-2307-submit')
    await expect(submit).toBeDisabled()
    await page.getByTestId('request-2307-reason').fill('The certificate was for another invoice')
    await expect(submit).toBeEnabled()
    await shot(page, 'wl-07-request-form')
    await submit.click()

    await expect(page).toHaveURL(/\/pos\/withholding-edit-requests/, { timeout: 30_000 })
    const row = page.getByTestId('edit-request-row').filter({ hasText: SI_A })
    await expect(row).toHaveCount(1, { timeout: 20_000 })
    await expect(row).toContainText('The certificate was for another invoice')
    await expect(row).toContainText('pending')
    // The cashier cannot decide it.
    await expect(page.getByTestId('approve-request')).toHaveCount(0)

    // The status has not moved, and the ledger says it is waiting.
    await gotoReady(page, ledgerOf(saleA))
    await expect(page.getByTestId('withholding-request-open')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('withholding-panel-status')).toHaveText('2307 received')
    await expect(page.getByTestId('request-2307-edit')).toHaveCount(0)
  })

  test('WL-08: Head Office AR approves; the invoice is Pending again, Verified is cleared, and the cashier can mark it again', async ({
    page,
  }) => {
    await signIn(page, AR_HEAD)
    await gotoReady(page, '/pos/withholding-edit-requests')
    const row = page.getByTestId('edit-request-row').filter({ hasText: SI_A })
    await expect(row).toHaveCount(1, { timeout: 30_000 })
    await shot(page, 'wl-08-requests')
    await row.getByTestId('approve-request').click()
    await page.getByTestId('decision-note').fill('OK, re-check the certificate')
    await page.getByTestId('confirm-decision').click()
    // It leaves Pending; the Approved tab keeps it with the decision.
    await expect(row).toHaveCount(0, { timeout: 20_000 })
    await page.getByRole('radio', { name: 'Approved', exact: true }).click()
    const decided = page.getByTestId('edit-request-row').filter({ hasText: SI_A })
    await expect(decided).toHaveCount(1, { timeout: 20_000 })
    await expect(decided).toContainText('OK, re-check the certificate')

    await openLogAndSearch(page, SI_A, 2)
    await expect(rowsFor(page, SI_A)).toHaveCount(2, { timeout: 20_000 })
    for (const chip of await rowsFor(page, SI_A).getByTestId('status-chip').allInnerTexts()) {
      expect(chip).toBe('Pending 2307')
    }
    for (const box of await rowsFor(page, SI_A).getByTestId('verified-checkbox').all()) {
      await expect(box).not.toBeChecked()
      await expect(box).toBeDisabled()
    }

    await page.context().clearCookies()
    await signIn(page, CASHIER)
    await gotoReady(page, ledgerOf(saleA))
    await expect(page.getByTestId('withholding-request-decided')).toContainText('approved', {
      timeout: 30_000,
    })
    await expect(page.getByTestId('receive-2307')).toBeVisible()
  })

  test('WL-09: a voided sale keeps its lines, gains reversal lines, and nets the total to zero', async ({
    page,
    baseURL,
  }) => {
    // The Business Owner voids sale B (a request, then its approval).
    const request = await pwRequest.newContext({
      baseURL,
      storageState: 'e2e/.auth/business-owner.json',
    })
    const submit = await ok<{ id: string }>(
      await request.post(`/api/pos/transactions/${saleB.id}/void-request`, {
        data: { reason: 'Docket NIG #122 e2e' },
      }),
      'void request'
    )
    await ok(
      await request.post(`/api/pos/return-refund-requests/${submit.id}/approve`, {
        data: { reviewNotes: 'Docket NIG #122 e2e' },
      }),
      'approve void'
    )
    await request.dispose()

    await signIn(page, AR_HEAD)
    await openLogAndSearch(page, SI_B, 2)
    await expect(rowsFor(page, SI_B)).toHaveCount(2, { timeout: 20_000 })
    await expect(page.getByTestId('reversal-tag')).toHaveCount(1)
    const amounts = (await rowsFor(page, SI_B).getByTestId('amount-cell').allInnerTexts()).map(
      money
    )
    expect(amounts.reduce((s, n) => s + n, 0)).toBeCloseTo(0, 2)
    expect(Math.min(...amounts)).toBeLessThan(0)
    // No longer outstanding: it leaves the Pending list.
    await page.getByRole('radio', { name: 'Pending 2307', exact: true }).click()
    await expect(rowsFor(page, SI_B)).toHaveCount(0, { timeout: 20_000 })
    await shot(page, 'wl-09-void')
    // (A voided sale is not on the customer's ledger at all, so the cashier's
    // panel has nothing to show for it; a sale returned in full stays on the
    // ledger and reads "Voided / returned" — covered in the backend e2e.)
  })
})
