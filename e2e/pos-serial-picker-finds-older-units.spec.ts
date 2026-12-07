import { test, expect } from '@playwright/test'
import {
  closeSessionOpenedBySpec,
  gotoReady,
  openSessionIfNone,
  pickCheckoutSession,
} from './utils'

// Docket #94 — "the serial is in the Stock Ledger but the cashier can't find it
// at checkout". The picker used to load ONE page (20, newest first) of the
// branch's in-stock units and match what the cashier typed over just those, so
// any unit older than the 20 newest could never be found: the search showed
// the model, and inside the model the serial "did not exist".
//
// Uses the seed's ABS-CBN TVPLUS (TN-ITEM-1295): San Sebastian's warehouse
// (WH-14) holds well over 20 of it, so there is always an older unit to look
// for. The unit is found through the same endpoint the picker calls (not
// hard-coded), because which serials are on the first page depends on the seed
// run.
//
// Docket #111: the picker now opens on the 20 OLDEST units (FIFO), so the unit
// the first page can never contain is the last one in that order.
test.describe('POS Checkout — serial picker beyond the first page', () => {
  test('typing the serial of a unit beyond the first 20 finds it, and it can be picked', async ({
    page,
  }) => {
    // A database with no open session on the terminal gets one for this test
    // and has it closed again at the end (Docket #111).
    const opened = await openSessionIfNone(page, 'San Sebastian')
    await gotoReady(page, '/pos/checkout')
    await pickCheckoutSession(page, 'TN-B14-01')

    // The last sellable unit in the picker's own order (oldest first) — the one
    // its first page of 20 can never contain.
    const branches = ((await (await page.request.get('/api/branches?limit=200')).json()).data ??
      []) as { id: string; name: string }[]
    const branch = branches.find((b) => b.name === 'San Sebastian')
    expect(branch, 'San Sebastian branch').toBeTruthy()
    const items = ((
      await (await page.request.get('/api/inventory/items?search=TVPLUS&limit=5')).json()
    ).data ?? []) as { id: string; name: string }[]
    const item = items.find((i) => i.name.includes('ABS-CBN TVPLUS'))
    expect(item, 'ABS-CBN TVPLUS item').toBeTruthy()
    const all = (
      await (
        await page.request.get(
          `/api/inventory/serial-numbers?itemId=${item!.id}&status=in_stock&forSale=true&branchId=${branch!.id}&limit=1000&sort=oldest`
        )
      ).json()
    ).data as { serialNumber: string }[]
    expect(all.length).toBeGreaterThan(20)
    const beyond = all[all.length - 1].serialNumber

    const searchInput = page.getByPlaceholder('Search by name or serial')
    await expect(searchInput).toBeVisible({ timeout: 15_000 })
    await searchInput.fill('TVPLUS')
    const card = page
      .getByRole('button')
      .filter({ has: page.getByText('TN-ITEM-1295', { exact: true }) })
      .first()
    await expect(card).toBeVisible({ timeout: 10_000 })
    await card.click()

    await expect(page.getByRole('heading', { name: 'Select Serial Number' })).toBeVisible({
      timeout: 10_000,
    })

    // Opens on the first page only — and says so, rather than reading as
    // everything the branch holds. A row also carries the unit's two ages, so
    // it is found by its serial cell rather than by an exact button name.
    const pickerSearch = page.getByPlaceholder('Search serial number…')
    await expect(page.getByText(/Showing the oldest 20 of \d+ units/)).toBeVisible({
      timeout: 10_000,
    })
    const beyondRow = page
      .getByTestId('serial-picker-row')
      .filter({ has: page.getByText(beyond, { exact: true }) })
    await expect(beyondRow).toHaveCount(0)

    // Typing the tail of that serial — what a cashier reading it off the box
    // would type — finds it.
    await pickerSearch.fill(beyond.slice(-6))
    await expect(beyondRow).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/Showing the oldest/)).toHaveCount(0)

    // Clearing the box brings the first page (and the note) back.
    await pickerSearch.fill('')
    await expect(page.getByText(/Showing the oldest 20 of \d+ units/)).toBeVisible({
      timeout: 10_000,
    })
    await expect(beyondRow).toHaveCount(0)

    // And the found unit is a real, pickable one — it lands on the cart line.
    await pickerSearch.fill(beyond.slice(-6))
    await expect(beyondRow).toBeVisible({ timeout: 10_000 })
    await beyondRow.click()
    await expect(page.getByRole('heading', { name: 'Select Serial Number' })).toHaveCount(0)
    await expect(page.getByText(beyond, { exact: false }).first()).toBeVisible({ timeout: 10_000 })
    await closeSessionOpenedBySpec(page, opened)
  })
})
