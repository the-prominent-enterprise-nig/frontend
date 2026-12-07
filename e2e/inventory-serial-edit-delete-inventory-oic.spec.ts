import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { loginAs, gotoReady } from './utils'

// Serial edit/delete was Business Owner and Inventory/EDP Head at Mabini
// only (serial-edit-access.ts). This proves Inventory OIC now gets the same
// access, gated the same way: role + the Mabini Head Office branch.
//
// Self-contained: rather than depending on a pre-seeded persona account (the
// technova.al-* accounts access-level-roles.spec.ts uses aren't created by
// the base seed — a pre-existing gap, confirmed separately — so a fresh
// `start:e2e` reset never has them), this file provisions its own throwaway
// users via the admin API, using this file's default (Business Owner)
// storageState, then logs into each with the dev-only password bypass
// (auth.service.ts: any DEV_API_KEY-matching password logs in as that email,
// no invite/reset flow needed). The Role rows themselves (Inventory OIC,
// etc.) DO come from the base seed (prisma/access-level-roles.ts), so only
// the user needs creating here.

const DEV_PASSWORD = process.env.E2E_DEV_PASSWORD ?? 'dev-prominent-enterprise-2026'
const STOCKBOOK_SERIALS = '/inventory/stock?tab=serials'

async function roleId(request: APIRequestContext, name: string): Promise<string> {
  const roles = (await (await request.get('/api/roles')).json()) as { id: string; name: string }[]
  const role = roles.find((r) => r.name === name)
  if (!role) throw new Error(`Role "${name}" not found — has the base seed run?`)
  return role.id
}

async function branchId(request: APIRequestContext, name: string): Promise<string> {
  const branches = ((await (await request.get('/api/branches?limit=200')).json()).data ?? []) as {
    id: string
    name: string
  }[]
  const branch = branches.find((b) => b.name === name)
  if (!branch) throw new Error(`Branch "${name}" not found`)
  return branch.id
}

async function mabiniWarehouseId(request: APIRequestContext): Promise<string> {
  const mabini = await branchId(request, 'Mabini')
  const warehouses = ((await (await request.get('/api/inventory/warehouses?limit=200')).json())
    .data ?? []) as { id: string; branchId: string | null }[]
  const warehouse = warehouses.find((w) => w.branchId === mabini)
  if (!warehouse) throw new Error('Mabini has no warehouse of its own')
  return warehouse.id
}

async function serialTrackedItemId(request: APIRequestContext): Promise<string> {
  const items = ((
    await (await request.get('/api/inventory/items?limit=500&lifecycle=active')).json()
  ).data ?? []) as { id: string; isSerialTracked: boolean; isService?: boolean }[]
  const item = items.find((i) => i.isSerialTracked && !i.isService)
  if (!item) throw new Error('No serial-tracked item found to register a test unit against')
  return item.id
}

/** A throwaway, login-ready user holding `roleName`, optionally pinned to a
 * branch (via the Employee profile `branchId` creates). Returns its email —
 * log in with loginAs(page, email, DEV_PASSWORD). */
async function createThrowawayUser(
  request: APIRequestContext,
  opts: { roleName: string; branchName?: string }
): Promise<string> {
  const stamp = Date.now()
  const slug = opts.roleName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const email = `e2e-${slug}-${stamp}@test.com`
  const data: Record<string, unknown> = {
    email,
    firstName: 'E2E',
    lastName: opts.roleName,
    roleIds: [await roleId(request, opts.roleName)],
  }
  if (opts.branchName) {
    data.branchId = await branchId(request, opts.branchName)
  }
  const res = await request.post('/api/users', { data })
  expect(res.ok(), await res.text()).toBeTruthy()
  return email
}

/** The row holding this exact serial number, after the search box has
 * narrowed the list to it. */
function rowFor(page: Page, serialNumber: string) {
  return page.getByRole('row').filter({ hasText: serialNumber })
}

async function searchFor(page: Page, serialNumber: string): Promise<void> {
  await page.getByPlaceholder(/Search serial, brand, model/).fill(serialNumber)
  await expect(rowFor(page, serialNumber)).toBeVisible({ timeout: 15_000 })
}

test.describe('Inventory OIC — serial number edit and delete', () => {
  test('an Inventory OIC at Mabini can edit and then delete a serial number', async ({ page }) => {
    const email = await createThrowawayUser(page.request, {
      roleName: 'Inventory OIC',
      branchName: 'Mabini',
    })

    const warehouseId = await mabiniWarehouseId(page.request)
    const itemId = await serialTrackedItemId(page.request)
    const stamp = Date.now()
    const original = `E2EOIC${stamp}`
    const corrected = `${original}FIXED`

    const registerRes = await page.request.post('/api/inventory/serial-numbers', {
      data: { itemId, warehouseId, serialNumbers: [original] },
    })
    expect(registerRes.ok(), await registerRes.text()).toBeTruthy()

    // The default (Business Owner) storageState is still active here — used
    // above to create the throwaway user and register the fixture serial.
    // Navigating to /login while already authenticated just redirects
    // straight back to /dashboard, so the session must be cleared first or
    // loginAs can never find the login form.
    await page.context().clearCookies()
    await loginAs(page, email, DEV_PASSWORD)
    await gotoReady(page, STOCKBOOK_SERIALS)
    await searchFor(page, original)

    // Open the row's ⋮ menu and edit the serial.
    await rowFor(page, original).getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('button', { name: 'Edit serial number' }).click()

    await expect(page.getByRole('heading', { name: 'Edit Serial Number' })).toBeVisible()
    await page.locator('#edit-serial-form input').fill(corrected)
    await page.locator('button[form="edit-serial-form"]').click()
    await expect(page.getByRole('heading', { name: 'Edit Serial Number' })).toBeHidden({
      timeout: 10_000,
    })

    await searchFor(page, corrected)

    // Delete it — a unit nobody has ever referenced, so it should just go.
    await rowFor(page, corrected).getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('button', { name: 'Delete serial number' }).click()

    await expect(page.getByRole('heading', { name: 'Delete Serial Number' })).toBeVisible()
    const confirmButton = page.getByRole('button', { name: 'Delete', exact: true })
    await expect(confirmButton).toBeEnabled({ timeout: 10_000 })
    await confirmButton.click()
    await expect(page.getByRole('heading', { name: 'Delete Serial Number' })).toBeHidden({
      timeout: 10_000,
    })

    await page.getByPlaceholder(/Search serial, brand, model/).fill(corrected)
    await expect(page.getByText('No serial numbers match your filters')).toBeVisible({
      timeout: 10_000,
    })
  })

  test('an Inventory OIC stationed at an ordinary branch has no row actions', async ({ page }) => {
    // The real-world negative case: an Inventory OIC actually assigned to a
    // branch (Bago — an ordinary branch, not a head office) — not just one
    // with no branch at all. Same role, different branch; isolates the
    // branch half of the gate from the role half.
    const email = await createThrowawayUser(page.request, {
      roleName: 'Inventory OIC',
      branchName: 'Bago',
    })

    await page.context().clearCookies()
    await loginAs(page, email, DEV_PASSWORD)
    await gotoReady(page, STOCKBOOK_SERIALS)
    await expect(page.getByRole('row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0)
  })

  test('an Inventory OIC at San Sebastian (the other head office) has no row actions', async ({
    page,
  }) => {
    // The sharpest edge case: San Sebastian is also Branch.isHeadOffice, so
    // this specifically proves the gate checks the branch *name* (Mabini),
    // not just head-office status — a plain "not head office" check would
    // wrongly let this one through.
    const email = await createThrowawayUser(page.request, {
      roleName: 'Inventory OIC',
      branchName: 'San Sebastian',
    })

    await page.context().clearCookies()
    await loginAs(page, email, DEV_PASSWORD)
    await gotoReady(page, STOCKBOOK_SERIALS)
    await expect(page.getByRole('row').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0)
  })
})
