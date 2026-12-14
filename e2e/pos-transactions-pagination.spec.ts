import { test, expect, type Page } from '@playwright/test'
import { gotoReady, fillStable } from './utils'

// POS → Sales Counter → Transactions shows 20 sales a page. The filters, the
// search and the SI / DR No. sort cover every sale, not just the page on
// screen, and the page is kept on a refresh like the filters are.
//
// Setup goes through the API: 22 cash sales at Bago, numbered 1 to 22, so the
// list is one full page and a page of two.

const PAGE_SIZE = 20
const SALES = PAGE_SIZE + 2
const stamp = Date.now()
const prefix = `PGN-${stamp}-`
let customerId: string | undefined

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000)
  const json = async (path: string, params?: Record<string, string>) =>
    (await request.get(path, { params })).json()
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data })
    expect(res.ok(), `${path}: ${await res.text()}`).toBeTruthy()
    return res.json()
  }

  const bago = (await json('/api/branches?limit=200')).data.find(
    (b: { name: string }) => b.name === 'Bago'
  )
  const baseUnitId = (await json('/api/inventory/items?limit=1')).data[0].baseUnit.id
  const item = await post('/api/inventory/items', {
    sku: `E2E-PGN-${stamp}`,
    name: `E2E Paging Item ${stamp}`,
    baseUnitId,
    isSerialTracked: false,
    sellingPrice: 1000,
  })
  // The owner's own items are approved on saving; these steps then don't apply.
  for (const step of ['submit', 'confirm-accounting', 'approve'])
    await request.post(`/api/inventory/items/${item.id}/${step}`, { data: {} })

  const warehouse = (await json('/api/inventory/warehouses?limit=200')).data.find(
    (w: { branchId: string | null }) => w.branchId === bago.id
  )
  const adjustment = await post('/api/inventory/adjustments', {
    warehouseId: warehouse.id,
    adjustmentDate: new Date().toISOString().slice(0, 10),
    reasonCode: 'found',
    notes: 'E2E paging fixture stock',
    lines: [{ itemId: item.id, expectedQty: 0, actualQty: SALES }],
  })
  for (const step of ['confirm', 'investigate', 'approve']) {
    const res = await request.patch(`/api/inventory/adjustments/${adjustment.id}/${step}`)
    expect(res.ok(), await res.text()).toBeTruthy()
  }

  const terminals = (await json('/api/pos/terminals', { branchId: bago.id })) as {
    id: string
    status: string
    caravanBranchId?: string | null
  }[]
  const terminal = terminals.find((t) => t.status === 'active' && !t.caravanBranchId)!
  const open = await json('/api/pos/sessions', { terminalId: terminal.id, status: 'open' })
  const sessionId =
    open[0]?.id ??
    (await post('/api/pos/sessions/open', { terminalId: terminal.id, openingCash: 1000 })).id

  customerId = (
    await post('/api/crm/customers', {
      name: `E2E Paging ${stamp}`,
      customerType: 'individual',
      phone: `0917${String(stamp).slice(-7)}`,
    })
  ).id
  for (let n = 1; n <= SALES; n++) {
    await post('/api/pos/transactions', {
      sessionId,
      customerId,
      salesInvoiceNumber: `${prefix}${n}`,
      subtotal: 1000,
      totalAmount: 1000,
      currency: 'PHP',
      lines: [{ itemId: item.id, itemName: item.name, quantity: 1, unitPrice: 1000 }],
    })
  }
})

test.afterAll(async ({ request }) => {
  if (customerId) await request.delete(`/api/crm/customers/${customerId}`)
})

// The dev-only TanStack button floats over the pager's Next.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '.tsqd-parent-container { display: none !important; }'
      document.head.appendChild(style)
    })
  })
})

const pager = (page: Page) => page.getByRole('navigation', { name: 'Table pagination' })
const next = (page: Page) => pager(page).getByRole('button', { name: 'Next' })
const previous = (page: Page) => pager(page).getByRole('button', { name: 'Previous' })
const rows = (page: Page) => page.locator('tbody tr')
const listed = async (page: Page): Promise<string[]> =>
  (await page.locator('tbody tr td:first-child').allInnerTexts()).map((s) =>
    s.trim().replace(prefix, '')
  )
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => String(from < to ? from + i : from - i))

async function openList(page: Page): Promise<void> {
  await gotoReady(page, '/pos/transactions')
  await fillStable(page.getByPlaceholder('Search…'), prefix)
  await expect(page.getByText(`Showing 1–20 of ${SALES} transactions`)).toBeVisible({
    timeout: 20_000,
  })
}

test('20 sales a page, newest first, and Next / Previous walk through the rest', async ({
  page,
}) => {
  await openList(page)
  await expect(rows(page)).toHaveCount(PAGE_SIZE)
  expect(await listed(page)).toEqual(numbers(22, 3))
  await expect(pager(page)).toContainText('Page 1 of 2')
  await expect(previous(page)).toBeDisabled()

  await next(page).click()
  await expect(page.getByText(`Showing 21–22 of ${SALES} transactions`)).toBeVisible()
  expect(await listed(page)).toEqual(['2', '1'])
  await expect(next(page)).toBeDisabled()
  // The pager is under the table; the new page starts in view.
  await expect(rows(page).first()).toBeInViewport()
  await page.screenshot({ path: 'test-results/pos-transactions-page-2.png' })

  await previous(page).click()
  await expect(rows(page)).toHaveCount(PAGE_SIZE)
})

test('sorting by SI / DR No. runs over every sale, and starts back on page 1', async ({ page }) => {
  await openList(page)
  await next(page).click()
  await expect(pager(page)).toContainText('Page 2 of 2')

  await page.getByTitle('Sort by SI / DR No.').click() // ascending
  await expect(pager(page)).toContainText('Page 1 of 2')
  await expect.poll(() => listed(page)).toEqual(numbers(1, 20))
  await next(page).click()
  await expect.poll(() => listed(page)).toEqual(['21', '22'])

  await page.getByTitle('Sort by SI / DR No.').click() // descending
  await expect.poll(() => listed(page)).toEqual(numbers(22, 3))
})

test('a search or a filter starts back on page 1, and one page of results has no pager', async ({
  page,
}) => {
  await openList(page)
  await next(page).click()
  await expect.poll(() => listed(page)).toEqual(['2', '1'])

  await fillStable(page.getByPlaceholder('Search…'), `${prefix}2`)
  await expect.poll(() => listed(page)).toEqual(['22', '21', '20', '2'])
  await expect(page.getByText('Showing 1–4 of 4 transactions')).toBeVisible()
  await expect(pager(page)).toHaveCount(0)

  await fillStable(page.getByPlaceholder('Search…'), prefix)
  await next(page).click()
  await expect(pager(page)).toContainText('Page 2 of 2')
  await page.getByLabel('Status', { exact: true }).click()
  await page
    .getByTestId('searchable-select-option')
    .filter({ hasText: /^Completed$/ })
    .click()
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(pager(page)).toContainText('Page 1 of 2')
  await expect(rows(page)).toHaveCount(PAGE_SIZE)
})

test('the page is kept after opening a sale and after a refresh; Clear goes back to page 1', async ({
  page,
}) => {
  await openList(page)
  await next(page).click()
  await expect.poll(() => listed(page)).toEqual(['2', '1'])

  await rows(page).first().click()
  const modal = page.getByTestId('transaction-modal')
  await expect(modal.getByRole('heading', { name: `${prefix}2` })).toBeVisible({ timeout: 15_000 })
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(pager(page)).toContainText('Page 2 of 2')

  await page.reload()
  await expect(pager(page)).toContainText('Page 2 of 2', { timeout: 20_000 })
  await expect.poll(() => listed(page)).toEqual(['2', '1'])

  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByPlaceholder('Search…')).toHaveValue('')
  await expect(pager(page)).toContainText('Page 1 of')
})

test('a saved page that no longer exists shows the last page (edge)', async ({ page }) => {
  await openList(page)
  await next(page).click()
  await expect(pager(page)).toContainText('Page 2 of 2')
  // As if sales had been filtered or removed since: the tab remembers page 9.
  await page.evaluate(() => {
    const key = 'pos.transactions.listFilters'
    const saved = JSON.parse(window.sessionStorage.getItem(key)!)
    saved.pagePick.page = 9
    window.sessionStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await expect(pager(page)).toContainText('Page 2 of 2', { timeout: 20_000 })
  await expect.poll(() => listed(page)).toEqual(['2', '1'])
  await previous(page).click()
  await expect(pager(page)).toContainText('Page 1 of 2')
})
