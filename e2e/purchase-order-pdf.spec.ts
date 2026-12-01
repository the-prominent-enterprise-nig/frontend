import { test, expect, type APIRequestContext } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gotoReady } from './utils'

// Scenario 10 (Purchasing & AP) Part 7 — PO PDF download from the list row.
// The order is made through the API (the list no longer has its own "new order"
// button) and the row action saves `<code>.pdf`. What is on the pages is covered
// by purchase-order-print-pages.spec.ts. Self-cleaning: cancels the draft PO it
// creates (no hard delete exists).

async function post(
  request: APIRequestContext,
  url: string,
  data: object
): Promise<{ id: string; code: string }> {
  const res = await request.post(url, { data })
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as { id: string; code: string }
}

async function createOrder(request: APIRequestContext): Promise<{ id: string; code: string }> {
  const stamp = String(Date.now())
  const supplier = await post(request, '/api/suppliers', {
    code: `EPDF-${stamp.slice(-8)}`,
    name: `E2E PO PDF Supplier ${stamp}`,
  })
  const warehouses = await (
    await request.get('/api/inventory/warehouses?limit=1&status=active&standaloneOnly=true')
  ).json()
  const items = await (await request.get('/api/inventory/items?limit=1')).json()
  return post(request, '/api/procurement/purchase-orders', {
    supplierId: supplier.id,
    warehouseId: warehouses.data[0].id,
    lines: [{ itemId: items.data[0].id, quantity: 2, unitPrice: 400 }],
  })
}

test.describe('Inventory — Purchase Order PDF download', () => {
  test('the list row downloads the order as a PDF named after it', async ({ page }) => {
    const po = await createOrder(page.request)
    try {
      await gotoReady(page, '/inventory/purchase-orders')
      const row = page.getByRole('row').filter({ hasText: po.code })
      await expect(row.first()).toBeVisible({ timeout: 30_000 })

      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout: 60_000 }),
        row.getByRole('button', { name: 'Download PDF' }).first().click(),
      ])

      expect(file.suggestedFilename()).toBe(`${po.code}.pdf`)
      const bytes = await readFile(await file.path())
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    } finally {
      await page.request.patch(`/api/procurement/purchase-orders/${po.id}/cancel`, {
        data: { reason: 'E2E test cleanup' },
      })
    }
  })
})
