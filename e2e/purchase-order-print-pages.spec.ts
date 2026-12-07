import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gotoReady } from './utils'

// Docket #108 — every printed page of a Purchase Order carries the same header
// (letterhead, supplier, reference, company) and the same footer (signature
// lines), for both Print and Download. Pages are laid out by the app itself, so
// the spec reads the page boxes in the print window and the page count of the
// PDFs. Cases are PO-P##.

const PREFIX = 'E2E PO Print'

type Fixtures = { supplierId: string; supplierName: string; warehouseId: string; items: string[] }
let fx: Fixtures
/** Orders made by the running test, cancelled after it (no hard delete exists). */
const createdOrders: string[] = []

test.use({ viewport: { width: 1366, height: 900 } })

async function listOf<T>(request: APIRequestContext, url: string): Promise<T[]> {
  const body = await (await request.get(url)).json()
  return (Array.isArray(body) ? body : (body.data ?? [])) as T[]
}

/** A supplier of its own, and 40 items: every other one with a name long enough
 * to wrap onto two printed lines (the shape of the requester's order). */
async function createFixtures(request: APIRequestContext): Promise<Fixtures> {
  const stamp = Date.now()
  const supplierName = `${PREFIX} Supplier ${stamp}`
  const supplierRes = await request.post('/api/suppliers', {
    data: {
      code: `E108-${String(stamp).slice(-8)}`,
      name: supplierName,
      address: 'South Superhighway, Alabang, Muntinlupa',
      taxId: '000-844-221-000',
    },
  })
  expect(supplierRes.ok(), await supplierRes.text()).toBeTruthy()
  const warehouses = await listOf<{ id: string }>(
    request,
    '/api/inventory/warehouses?limit=200&status=active&standaloneOnly=true'
  )
  const baseUnitId = (
    await listOf<{ baseUnit: { id: string } }>(request, '/api/inventory/items?limit=1')
  )[0].baseUnit.id

  const items: string[] = []
  for (let i = 0; i < 40; i++) {
    const long = ' — 12.6 cu. ft. Two-Door No-Frost Inverter Refrigerator with Dispenser'
    const res = await request.post('/api/inventory/items', {
      data: {
        sku: `E108-${stamp}-${i}`,
        name: `${PREFIX} Item ${i + 1}${i % 2 ? long : ''}`,
        baseUnitId,
        isSerialTracked: false,
        sellingPrice: 100,
      },
    })
    expect(res.ok(), await res.text()).toBeTruthy()
    items.push(((await res.json()) as { id: string }).id)
  }
  return {
    supplierId: ((await supplierRes.json()) as { id: string }).id,
    supplierName,
    warehouseId: warehouses[0].id,
    items,
  }
}

async function createOrder(
  request: APIRequestContext,
  lineCount: number
): Promise<{ id: string; code: string }> {
  const res = await request.post('/api/procurement/purchase-orders', {
    data: {
      supplierId: fx.supplierId,
      warehouseId: fx.warehouseId,
      lines: fx.items
        .slice(0, lineCount)
        .map((itemId) => ({ itemId, quantity: 1, unitPrice: 100 })),
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const order = (await res.json()) as { id: string; code: string }
  createdOrders.push(order.id)
  return order
}

/** The newest order is the one just made: open its detail, then its document. */
async function openDocument(page: Page, code: string): Promise<void> {
  await gotoReady(page, '/inventory/purchase-orders')
  await expect(page.getByText(code, { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'View' }).first().click()
  await page.getByRole('button', { name: 'View PO' }).click()
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeEnabled({
    timeout: 30_000,
  })
}

async function openPrint(page: Page): Promise<Page> {
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Print', exact: true }).click(),
  ])
  await expect(popup.locator('[data-doc-page]').first()).toBeVisible({ timeout: 30_000 })
  return popup
}

type PageBox = { text: string; rows: number[]; hasHeadings: boolean; height: number }

function pageBoxes(popup: Page): Promise<PageBox[]> {
  return popup.locator('[data-doc-page]').evaluateAll((pages) =>
    pages.map((p) => ({
      text: (p as HTMLElement).innerText,
      rows: Array.from(p.querySelectorAll('tbody td.num')).map((td) => Number(td.textContent)),
      hasHeadings: !!p.querySelector('thead th'),
      height: p.getBoundingClientRect().height,
    }))
  )
}

const pdfPageCount = (bytes: Buffer): number =>
  (bytes.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length

async function printPdfPages(popup: Page): Promise<number> {
  return pdfPageCount(await popup.pdf({ preferCSSPageSize: true, printBackground: true }))
}

async function download(page: Page): Promise<{ pages: number; pictures: number; size: number }> {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    page.getByRole('button', { name: 'Download', exact: true }).click(),
  ])
  const path = await file.path()
  await file.saveAs(`test-results/${file.suggestedFilename()}`)
  const bytes = await readFile(path)
  // Each page must be its own picture of a whole page, not a slice of one tall
  // picture of the document (which cut rows and could add a blank page).
  const pictures = (bytes.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length
  return { pages: pdfPageCount(bytes), pictures, size: bytes.length }
}

function expectHeaderAndFooter(boxes: PageBox[], code: string): void {
  for (const box of boxes) {
    for (const part of [
      'Purchase Order',
      fx.supplierName,
      code,
      '000-844-221-000',
      'Prepared By:',
      'Approved by:',
    ]) {
      expect(box.text).toContain(part)
    }
    // An A4 page box at 96 dpi: nothing spills past it.
    expect(box.height).toBeLessThanOrEqual(1123)
  }
}

test.describe('Purchase Order printing — header and footer on every page (Docket #108)', () => {
  test.beforeAll(async ({ playwright }, testInfo) => {
    test.setTimeout(240_000)
    const request = await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL!,
      storageState: 'e2e/.auth/business-owner.json',
    })
    fx = await createFixtures(request)
    await request.dispose()
  })

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      window.print = () => {}
    })
  })

  test.afterEach(async ({ page }) => {
    for (const id of createdOrders.splice(0)) {
      await page.request.patch(`/api/procurement/purchase-orders/${id}/cancel`, {
        data: { reason: 'E2E test cleanup' },
      })
    }
  })

  test('PO-P01 / P02 / P07: a long order prints with the header and footer on every page, every row once, no spill', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const po = await createOrder(page.request, 32)
    await openDocument(page, po.code)
    const popup = await openPrint(page)
    const boxes = await pageBoxes(popup)

    expect(boxes.length).toBeGreaterThan(1)
    expectHeaderAndFooter(boxes, po.code)
    expect(boxes.flatMap((b) => b.rows)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1))
    for (const box of boxes.filter((b) => b.rows.length > 0)) expect(box.hasHeadings).toBe(true)
    // The total is printed once, on the last page.
    const withTotal = boxes.filter((b) => b.text.includes('₱3,200.00'))
    expect(withTotal).toHaveLength(1)
    expect(boxes.indexOf(withTotal[0])).toBe(boxes.length - 1)
    expect(await printPdfPages(popup)).toBe(boxes.length)
  })

  test('PO-P03: the same order downloads as that many pages, with no blank page after them', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const po = await createOrder(page.request, 32)
    await openDocument(page, po.code)
    const { pages, pictures, size } = await download(page)
    expect(pages).toBeGreaterThan(1)
    expect(pages).toBeLessThanOrEqual(3)
    expect(pictures).toBeGreaterThanOrEqual(pages)
    // Page pictures are stored compressed (uncompressed: about 10 MB a page).
    expect(size).toBeLessThan(pages * 1_000_000)
  })

  test('PO-P08: a phone-width screen downloads the same pages as a desktop', async ({ page }) => {
    test.setTimeout(180_000)
    const po = await createOrder(page.request, 32)
    await openDocument(page, po.code)
    const desktop = await download(page)
    await page.setViewportSize({ width: 390, height: 844 })
    expect((await download(page)).pages).toBe(desktop.pages)
  })

  test('PO-P09: the zero page margin applies only once the page boxes exist', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000)
    const po = await createOrder(page.request, 1)
    await openDocument(page, po.code)
    const hasPageRule = (popup: Page): Promise<boolean> =>
      popup.evaluate(() =>
        Array.from(document.styleSheets).some((sheet) =>
          Array.from(sheet.cssRules).some((rule) => rule.cssText.startsWith('@page'))
        )
      )
    const paged = await openPrint(page)
    expect(await hasPageRule(paged)).toBe(true)
    await paged.close()
    // A logo that never answers holds the document in its flowing state.
    await context.route('**/nig-logo.png', () => new Promise<void>(() => {}))
    const [flowing] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Print', exact: true }).click(),
    ])
    await expect(flowing.locator('[data-doc-source]')).toBeVisible({ timeout: 30_000 })
    expect(await hasPageRule(flowing)).toBe(false)
  })

  test('PO-P04: a one-line order is one page, printed and downloaded', async ({ page }) => {
    test.setTimeout(180_000)
    const po = await createOrder(page.request, 1)
    await openDocument(page, po.code)
    const popup = await openPrint(page)
    const boxes = await pageBoxes(popup)
    expect(boxes).toHaveLength(1)
    expectHeaderAndFooter(boxes, po.code)
    expect(await printPdfPages(popup)).toBe(1)
    await popup.close()
    expect((await download(page)).pages).toBe(1)
  })

  test('PO-P05: wherever the break falls, the total lands once on a page that has the header and footer', async ({
    page,
  }) => {
    test.setTimeout(300_000)
    for (const lineCount of [9, 10, 11, 12, 13]) {
      const po = await createOrder(page.request, lineCount)
      await openDocument(page, po.code)
      const popup = await openPrint(page)
      const boxes = await pageBoxes(popup)
      expectHeaderAndFooter(boxes, po.code)
      const total = `₱${(lineCount * 100).toLocaleString('en-PH')}.00`
      expect(
        boxes.filter((b) => b.text.includes(total)),
        `${lineCount} lines`
      ).toHaveLength(1)
      expect(boxes.flatMap((b) => b.rows)).toHaveLength(lineCount)
      expect(await printPdfPages(popup)).toBe(boxes.length)
      await popup.close()
    }
  })
})
