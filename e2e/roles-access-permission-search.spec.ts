import { test, expect, type Page } from '@playwright/test'
import { searchPermissions } from '../src/components/settings/permission-search'
import { type Permission } from '../src/schema/settings/list'
import { gotoReady, fillStable, clickStable } from './utils'

// Roles & Access: admins search for what a role should be able to do ("delete
// user") and tick it there, in their own words rather than the catalog's.

const USER_CODES = ['admin:users:manage', 'admin:users:read', 'admin:users:update']

function permissionSearch(page: Page) {
  const section = page.locator('[data-permission-search]')
  return {
    section,
    input: section.getByRole('textbox', { name: 'Search permissions' }),
    boxes: section.getByRole('checkbox'),
    box: (code: string) =>
      section.getByRole('checkbox', {
        name: new RegExp(code.replace(/\*/g, '\\*')),
      }),
  }
}

/**
 * Retypes until results show. A value typed before the page hydrates stays in
 * the box without React ever seeing it, so checking the box is not enough.
 */
async function searchFor(page: Page, query: string) {
  const search = permissionSearch(page)
  await expect(async () => {
    await search.input.fill('')
    await search.input.fill(query)
    await expect(search.boxes.first()).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  return search
}

/** Through the list's own search, which leaves one row for the menu to fit in. */
async function openManageAccess(page: Page, roleName: string) {
  await gotoReady(page, '/settings/roles')
  await expect(async () => {
    await page.getByPlaceholder('Search roles...').fill('')
    await page.getByPlaceholder('Search roles...').fill(roleName)
    await expect(page.getByRole('row')).toHaveCount(2, { timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await page
    .getByRole('row', { name: new RegExp(roleName) })
    .getByRole('button')
    .last()
    .click()
  await clickStable(
    page.getByRole('link', { name: 'Manage Access' }),
    page.getByRole('heading', { name: 'Module access' })
  )
}

test('"delete user" finds the user permissions, however it is typed', async ({ page }) => {
  await gotoReady(page, '/settings/roles/new')
  const search = permissionSearch(page)

  // Nothing is listed until something is typed.
  await expect(search.boxes).toHaveCount(0)

  await searchFor(page, 'delete user')
  for (const query of ['User Delete', 'remove user', 'deactivate users', 'who can delete a user']) {
    await search.input.fill(query)
    await expect(search.boxes).toHaveCount(USER_CODES.length)
    for (const code of USER_CODES) await expect(search.box(code)).toBeVisible()
  }
  await expect(
    search.section.getByText('Lets them edit, deactivate and delete users.')
  ).toBeVisible()

  await search.input.fill('no such permission')
  await expect(search.boxes).toHaveCount(0)
  await expect(search.section.getByText('No permissions match your search.')).toBeVisible()
})

test('everyday words find the right permission and not a look-alike', async ({ page }) => {
  await gotoReady(page, '/settings/roles/new')
  const search = await searchFor(page, 'delete branch')

  // The user permission names "branch access" but deletes no branch.
  await expect(search.box('admin:branches:manage')).toBeVisible()
  await expect(search.box('admin:users:update')).toHaveCount(0)

  for (const [query, code] of [
    ['delete role', 'admin:roles:delete'],
    ['add customer', 'crm:customers:create'],
    ['add vendor', 'inventory:suppliers:create'],
    ['approve po', 'inventory:purchase-orders:approve'],
    ['cancel sale', 'pos:transactions:void'],
    ['edit terminal', 'pos:terminals:manage'],
    ['create chart of accounts', 'accounting:account:create'],
  ]) {
    await search.input.fill(query)
    await expect(search.box(code)).toBeVisible()
  }
  await search.input.fill('delete role')
  await expect(search.box('admin:users:update')).toHaveCount(0)
  // Opening the Collections screen adds no customer.
  await search.input.fill('add customer')
  await expect(search.box('pos:collections:manage')).toHaveCount(0)

  await search.input.fill('reset password')
  await expect(search.section.getByText(/Only the Business Owner can reset/)).toBeVisible()
  await expect(search.boxes).toHaveCount(0)
})

test('a step the role already has through "All" says so', async ({ page }) => {
  await gotoReady(page, '/settings/roles/new')
  const search = await searchFor(page, 'all crm')
  await search.box('crm:*:*').check()

  await search.input.fill('delete lead')
  await expect(search.box('crm:leads:delete')).not.toBeChecked()
  await expect(search.box('crm:leads:delete')).toHaveAccessibleName(
    /Already included: this role has .All CRM capabilities/
  )

  // Deleting a customer is the Business Owner's: "All CRM" does not include it,
  // so it must not claim to.
  await search.input.fill('delete customer')
  await expect(search.box('crm:customers:delete')).not.toHaveAccessibleName(/Already included/)
})

test('the resource filter inside a module understands the same words', async ({ page }) => {
  await gotoReady(page, '/settings/roles/new')
  const filter = page.getByPlaceholder(/^Filter \d+ resources/)
  await clickStable(page.getByRole('button', { name: /^Inventory/ }), filter)

  await filter.fill('po')
  await expect(page.getByText('Purchase Orders', { exact: true })).toBeVisible()
  await expect(page.getByText('Warehouses', { exact: true })).toHaveCount(0)
})

test('every permission is found by what it does plus what it is called', async ({ page }) => {
  const response = await page.request.get('/api/permissions')
  expect(response.ok()).toBe(true)
  const body: Permission[] | { data: Permission[] } = await response.json()
  const catalog = Array.isArray(body) ? body : body.data
  expect(catalog.length).toBeGreaterThan(300)

  const verbs: Record<string, string[]> = {
    read: ['view', 'see'],
    create: ['add', 'create'],
    update: ['edit', 'change'],
    delete: ['delete', 'remove'],
  }
  const missed: string[] = []
  for (const permission of catalog) {
    const { resource, action } = permission
    if (resource === '*' || action === '*') continue
    for (const verb of verbs[action] ?? [action]) {
      const query = `${verb} ${resource}`
      if (!searchPermissions(catalog, query).some((found) => found.id === permission.id)) {
        missed.push(query)
      }
    }
  }
  expect(missed).toEqual([])
})

test('a permission ticked from the search is saved with the role', async ({ page }) => {
  const roleName = `Permission Search ${Date.now()}`

  await gotoReady(page, '/settings/roles/new')
  // Searched first: once results show the page has hydrated, so the name typed
  // next is not wiped.
  let search = await searchFor(page, 'delete user')
  await fillStable(page.getByPlaceholder('e.g. HR Manager'), roleName)
  await search.box('admin:users:read').check()
  await search.box('admin:users:update').check()
  await page.getByRole('button', { name: 'Create Role' }).click()
  await expect(page).toHaveURL('/settings/roles', { timeout: 20_000 })

  await openManageAccess(page, roleName)
  search = await searchFor(page, 'delete user')
  await expect(search.box('admin:users:read')).toBeChecked()
  await expect(search.box('admin:users:update')).toBeChecked()
  await expect(search.box('admin:users:manage')).not.toBeChecked()

  await search.box('admin:users:update').uncheck()
  await page.getByRole('button', { name: 'Save Access' }).click()
  await expect(page).toHaveURL('/settings/roles', { timeout: 20_000 })

  await openManageAccess(page, roleName)
  search = await searchFor(page, 'delete user')
  await expect(search.box('admin:users:read')).toBeChecked()
  await expect(search.box('admin:users:update')).not.toBeChecked()
})
