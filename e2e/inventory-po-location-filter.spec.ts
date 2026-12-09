import { test, expect } from '@playwright/test'
import { gotoReady, pickComboboxOption } from './utils'

/**
 * NIG (2026-12-02): the Purchase Orders list could not be filtered by
 * warehouse. The location filter listed branches, but POs are headed to the
 * standalone warehouses (Negros, Panay), which belong to no branch, so
 * neither was offered. The filter now lists every location a PO can go to,
 * standalone warehouses first, and the list shows each PO's Location
 * between Supplier and Status.
 *
 * Read-only: creates nothing, so there is nothing to clean up.
 */
test.describe('Inventory — Purchase Orders by location', () => {
  test('Location sits between Supplier and Status', async ({ page }) => {
    await gotoReady(page, '/inventory/purchase-orders')

    const table = page.getByRole('table', { name: 'Purchase orders' })
    await expect(table).toBeVisible({ timeout: 30_000 })
    const headers = (await table.getByRole('columnheader').allInnerTexts()).map((t) => t.trim())
    const supplier = headers.indexOf('Supplier')
    expect(supplier).toBeGreaterThanOrEqual(0)
    expect(headers.slice(supplier, supplier + 3)).toEqual(['Supplier', 'Location', 'Status'])
  })

  test('the filter offers both standalone warehouses and narrows to one', async ({ page }) => {
    await gotoReady(page, '/inventory/purchase-orders')

    const input = page.getByPlaceholder('All locations')
    await expect(input).toBeVisible({ timeout: 30_000 })
    await input.click()
    const options = page.getByTestId('searchable-select-option')
    await expect(options.nth(1)).toBeVisible({ timeout: 10_000 })
    const firstTwo = (await options.allInnerTexts()).slice(0, 2).map((t) => t.trim())
    expect([...firstTwo].sort()).toEqual(['Negros Warehouse', 'Panay Warehouse'])
    await page.keyboard.press('Escape')

    const picked = await pickComboboxOption(page, 'All locations', 0)
    const poRows = page.getByRole('row').filter({ hasText: 'PO-' })
    const empty = page.getByText('No purchase orders match your filters')
    await expect(poRows.first().or(empty)).toBeVisible({ timeout: 15_000 })
    // Every order left on screen is headed to the picked warehouse.
    await expect
      .poll(async () => (await poRows.allInnerTexts()).every((t) => t.includes(picked)), {
        timeout: 15_000,
      })
      .toBe(true)
  })

  test('the filter narrows purchase requests too', async ({ page }) => {
    await gotoReady(page, '/inventory/purchase-orders')

    const picked = await pickComboboxOption(page, 'All locations', 0)
    await page.getByRole('button', { name: /^Requests/ }).click()

    const table = page.getByRole('table', { name: 'Purchase requests' })
    const empty = page.getByText(/no .*requests/i).first()
    await expect(table.or(empty)).toBeVisible({ timeout: 15_000 })
    // Every request left on screen is headed to the picked warehouse.
    const prRows = page.getByRole('row').filter({ hasText: 'PR-' })
    await expect
      .poll(async () => (await prRows.allInnerTexts()).every((t) => t.includes(picked)), {
        timeout: 15_000,
      })
      .toBe(true)
  })
})
