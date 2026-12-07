import { test, expect, type Page } from '@playwright/test'
import { gotoReady, pickCheckoutSession } from './utils'

// Docket #111 — "As a custodian I want to identify FIFO stocks when checking
// out." The checkout serial picker shows each unit's Inbound age (first
// received by the company) and Store age (in this branch), and lists the
// branch's units oldest first — longest in this branch, then longest with the
// company — so the unit that should go out next is always on screen. Units the
// historical import loaded without a date-in read "No date" and come last.
//
// Same fixture as the Docket #94 spec: the seed's ABS-CBN TVPLUS
// (TN-ITEM-1295) at San Sebastian (WH-14), which holds more than 20 units, so
// the picker opens on a page of 20 out of many.

type ListedUnit = {
  serialNumber: string
  locationSince: string
  storeDateKnown?: boolean
}

async function branchIdOf(page: Page, name: string): Promise<string> {
  const branches = ((await (await page.request.get('/api/branches?limit=200')).json()).data ??
    []) as { id: string; name: string }[]
  const branch = branches.find((b) => b.name === name)
  expect(branch, `${name} branch`).toBeTruthy()
  return branch!.id
}

/** The branch's sellable TVPLUS units in the picker's own order. */
async function oldestFirstUnits(page: Page, branchId: string): Promise<ListedUnit[]> {
  const items = ((
    await (await page.request.get('/api/inventory/items?search=TVPLUS&limit=5')).json()
  ).data ?? []) as { id: string; name: string }[]
  const item = items.find((i) => i.name.includes('ABS-CBN TVPLUS'))
  expect(item, 'ABS-CBN TVPLUS item').toBeTruthy()
  const res = await page.request.get(
    `/api/inventory/serial-numbers?itemId=${item!.id}&status=in_stock&forSale=true&branchId=${branchId}&limit=1000&sort=oldest`
  )
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()).data as ListedUnit[]
}

/** Opens a session on the branch's terminal when none is open, so checkout
 * can start; an open one (someone else's included) is left as it is. */
async function ensureOpenSession(page: Page, branchId: string): Promise<void> {
  const terminals = (await (
    await page.request.get('/api/pos/terminals', { params: { branchId } })
  ).json()) as { id: string; status: string }[]
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = (await (
    await page.request.get('/api/pos/sessions', {
      params: { terminalId: terminal.id, status: 'open' },
    })
  ).json()) as { id: string }[]
  if (open.length > 0) return
  const res = await page.request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
}

/** Checkout on the branch's terminal, with the TVPLUS picker open. */
async function startAt(page: Page, branchName: string, terminalCode: string): Promise<string> {
  const branchId = await branchIdOf(page, branchName)
  await ensureOpenSession(page, branchId)
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, terminalCode)
  return branchId
}

async function openPicker(page: Page): Promise<void> {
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
}

test.describe('POS Checkout — serial picker shows unit ages, oldest first (Docket #111)', () => {
  test('FIFO-01: the header names both ages and every row shows them', async ({ page }) => {
    await startAt(page, 'San Sebastian', 'TN-B14-01')
    await openPicker(page)

    const header = page.getByTestId('serial-picker-header')
    await expect(header).toBeVisible({ timeout: 10_000 })
    await expect(header).toContainText('In this branch')
    await expect(header).toContainText('Inbound age')
    await expect(header).toContainText('Store age')

    const rows = page.getByTestId('serial-picker-row')
    await expect(rows.first()).toBeVisible({ timeout: 10_000 })
    const count = await rows.count()
    for (let i = 0; i < count; i++) {
      for (const cell of ['serial-inbound-age', 'serial-store-age']) {
        await expect(rows.nth(i).getByTestId(cell)).toHaveText(/^(< 1 Mo|\d+ Mo\(s\)|No date|—)$/)
      }
    }
  })

  test('FIFO-02: the oldest unit in the branch is first, in the server’s oldest-first order', async ({
    page,
  }) => {
    const branchId = await startAt(page, 'San Sebastian', 'TN-B14-01')
    const units = await oldestFirstUnits(page, branchId)
    expect(units.length).toBeGreaterThan(20)
    // The order the server gives is oldest first by store age (real dates
    // before placeholder ones).
    const known = units.filter((u) => u.storeDateKnown !== false)
    for (let i = 1; i < known.length; i++) {
      expect(Date.parse(known[i].locationSince)).toBeGreaterThanOrEqual(
        Date.parse(known[i - 1].locationSince)
      )
    }
    const firstUnknown = units.findIndex((u) => u.storeDateKnown === false)
    if (firstUnknown >= 0) {
      expect(units.slice(firstUnknown).every((u) => u.storeDateKnown === false)).toBe(true)
    }

    await openPicker(page)

    const serialCells = page.getByTestId('serial-picker-row').locator('span.font-mono')
    await expect(serialCells.first()).toBeVisible({ timeout: 10_000 })
    const onScreen = await serialCells.allInnerTexts()
    expect(onScreen).toEqual(units.slice(0, onScreen.length).map((u) => u.serialNumber))
    await expect(page.getByText(/Showing the oldest 20 of \d+ units/)).toBeVisible()
  })

  test('FIFO-03: a unit with only a placeholder date reads "No date" and comes last', async ({
    page,
  }) => {
    // Mabini holds TVPLUS units the historical import loaded without a date-in.
    const branchId = await startAt(page, 'Mabini', 'TN-B34-01')
    const units = await oldestFirstUnits(page, branchId)
    const noDate = units.find((u) => u.storeDateKnown === false)
    test.skip(!noDate, 'this database has no imported unit without a date-in for the item')

    await openPicker(page)
    const rows = page.getByTestId('serial-picker-row')
    await expect(rows.first()).toBeVisible({ timeout: 10_000 })
    // Every placeholder-dated unit after every dated one, on screen too.
    const storeAges = await rows.getByTestId('serial-store-age').allInnerTexts()
    const firstNoDate = storeAges.indexOf('No date')
    expect(firstNoDate).toBeGreaterThanOrEqual(0)
    expect(storeAges.slice(firstNoDate).every((a) => a === 'No date')).toBe(true)
    const row = rows.filter({ has: page.getByText(noDate!.serialNumber, { exact: true }) })
    await expect(row.getByTestId('serial-inbound-age')).toHaveText('No date')
  })
})
