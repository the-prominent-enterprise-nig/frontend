import { test, expect, type Page } from '@playwright/test'
import {
  deleteCustomers,
  fillAllStable,
  fillStable,
  gotoReady,
  openCustomSelect,
  sweepE2ECustomers,
} from './utils'

// Docket #117 — the simpler New Customer form: Individual or Institution. An
// institution (private company or government office alike) is registered by
// its company name and TIN.

const NAME_PREFIX = 'E2E D117'

const typeSelect = (page: Page) => page.getByTestId('customer-type').getByRole('combobox')

async function pickType(page: Page, label: string) {
  await openCustomSelect(typeSelect(page))
  await page.getByRole('option', { name: label, exact: true }).click()
  await expect(typeSelect(page)).toHaveText(label)
}

async function getCustomer(page: Page, id: string) {
  const res = await page.request.get(`/api/crm/customers/${id}`)
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return (body.data ?? body) as Record<string, unknown>
}

test.describe('Docket #117 — customer form', () => {
  const createdIds: string[] = []

  test.beforeAll(async ({ request }) => {
    await sweepE2ECustomers(request, NAME_PREFIX)
  })

  test.afterAll(async ({ request }) => {
    await deleteCustomers(request, createdIds)
  })

  test('an individual is asked for a name, not an employer or tax ID', async ({ page }) => {
    await gotoReady(page, '/crm/customers/new')
    await expect(typeSelect(page)).toHaveText('Individual')
    await openCustomSelect(typeSelect(page))
    await expect(page.getByTestId('customer-type').getByRole('option')).toHaveText([
      'Individual',
      'Institution',
    ])
    await page.keyboard.press('Escape')

    await expect(page.getByLabel('First name *')).toBeVisible()
    await expect(page.getByPlaceholder('Month', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Employer')).toHaveCount(0)
    await expect(page.getByLabel(/Tax ID/)).toHaveCount(0)
  })

  test('income source tags are saved for an individual and shown on the profile', async ({
    page,
  }) => {
    await gotoReady(page, '/crm/customers/new')
    await fillAllStable([
      { locator: page.getByLabel('First name *'), value: NAME_PREFIX },
      { locator: page.getByLabel('Last name *'), value: `Tags ${Date.now()}` },
    ])
    const tags = page.getByRole('group', { name: /Source of income/ })
    await tags.getByRole('button', { name: 'Business owner' }).click()
    await tags.getByRole('button', { name: 'VA' }).click()
    await tags.getByRole('button', { name: 'Employed' }).click()
    await tags.getByRole('button', { name: 'Employed' }).click()
    await expect(async () => {
      await page.getByRole('button', { name: 'Create customer' }).click()
      await expect(page).toHaveURL(/\/crm\/customers\/[a-f0-9-]{36}$/, { timeout: 8_000 })
    }).toPass({ timeout: 30_000 })
    const id = page.url().split('/').pop()!
    createdIds.push(id)
    await expect(page.getByText('Business owner · VA')).toBeVisible()
    expect((await getCustomer(page, id)).incomeSources).toEqual(['business_owner', 'va'])

    // Only an individual has them: making the customer an institution clears them.
    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(tags.getByRole('button', { name: 'VA' })).toHaveAttribute('aria-pressed', 'true')
    await pickType(page, 'Institution')
    await expect(tags).toHaveCount(0)
    await fillAllStable([
      { locator: page.getByLabel('Company name *'), value: `${NAME_PREFIX} Now a company` },
      { locator: page.getByLabel('TIN (Tax ID) *'), value: '009-123-456-001' },
    ])
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect((await getCustomer(page, id)).incomeSources).toEqual([])
  })

  test('an institution needs its company name and TIN, and is named by the company', async ({
    page,
  }) => {
    const company = `${NAME_PREFIX} Trading ${Date.now()}`
    await gotoReady(page, '/crm/customers/new')
    await pickType(page, 'Institution')

    await expect(page.getByLabel('First name *')).toHaveCount(0)
    await expect(page.getByPlaceholder('Month', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Business category')).toHaveCount(0)

    await page.getByRole('button', { name: 'Create customer' }).click()
    await expect(page.getByText('Company name is required')).toBeVisible()
    await expect(page.getByText('TIN is required')).toBeVisible()

    await fillStable(page.getByLabel('Company name *'), company)
    await fillStable(page.getByLabel('TIN (Tax ID) *'), 'N/A')
    await page.getByRole('button', { name: 'Create customer' }).click()
    await expect(page.getByText('A TIN has at least 9 digits')).toBeVisible()

    await fillAllStable([
      { locator: page.getByLabel('Company name *'), value: company },
      { locator: page.getByLabel('TIN (Tax ID) *'), value: '009-123-456-000' },
    ])
    await expect(async () => {
      await page.getByRole('button', { name: 'Create customer' }).click()
      await expect(page).toHaveURL(/\/crm\/customers\/[a-f0-9-]{36}$/, { timeout: 8_000 })
    }).toPass({ timeout: 30_000 })
    const id = page.url().split('/').pop()!
    createdIds.push(id)

    await expect(page.getByRole('heading', { name: company })).toBeVisible()
    await expect(page.getByText('Institution', { exact: true })).toBeVisible()
    const saved = await getCustomer(page, id)
    expect(saved).toMatchObject({
      name: company,
      companyName: company,
      customerType: 'business',
      taxId: '009-123-456-000',
    })
  })

  test('a new institution with a TIN or company name already on file is flagged', async ({
    page,
  }) => {
    const tin = `8${Date.now().toString().slice(-8)}`
    const company = `${NAME_PREFIX} Dup Corp ${tin}`
    const made = await page.request.post('/api/crm/customers', {
      data: { name: company, companyName: company, customerType: 'business', taxId: tin },
    })
    expect(made.ok()).toBeTruthy()
    const body = await made.json()
    createdIds.push((body.data ?? body).id)

    await gotoReady(page, '/crm/customers/new')
    await pickType(page, 'Institution')
    await fillStable(page.getByLabel('TIN (Tax ID) *'), tin)
    await expect(page.getByText(/already has\s+this TIN/)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/different company/)).toBeVisible()
    await fillStable(page.getByLabel('TIN (Tax ID) *'), '')
    await fillStable(page.getByLabel('Company name *'), company.toUpperCase())
    await expect(page.getByText(/already has\s+this company name/)).toBeVisible({
      timeout: 10_000,
    })
  })

  test('Accounting › Customers asks an institution for its company name and TIN', async ({
    page,
  }) => {
    const company = `${NAME_PREFIX} Acct Corp ${Date.now()}`
    await gotoReady(page, '/accounting/customers')
    await page
      .getByRole('button', { name: /Add Customer/ })
      .first()
      .click()
    await page
      .getByRole('combobox')
      .filter({ hasText: 'Individual' })
      .first()
      .selectOption('business')
    await expect(page.getByLabel('First Name *')).toHaveCount(0)
    await page.getByLabel('Company Name').fill(company)
    await page.getByLabel('TIN').fill('N/A')
    await page.locator('input[type="email"]').fill(`d117.${Date.now()}@example.com`)
    await page
      .getByRole('button', { name: /^(Save|Create|Add)/ })
      .last()
      .click()
    await expect(page.getByText('A TIN has at least 9 digits')).toBeVisible()
    await page.getByLabel('TIN').fill('009-123-456-002')
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes('/accounting/customers')
    )
    await page
      .getByRole('button', { name: /^(Save|Create|Add)/ })
      .last()
      .click()
    await saved
    const list = await page.request.get('/api/crm/customers', { params: { search: company } })
    const rows = ((await list.json()).data ?? []) as {
      id: string
      name: string
      customerType: string
    }[]
    const row = rows.find((r) => r.name === company)
    expect(row?.customerType).toBe('business')
    if (row) createdIds.push(row.id)
  })

  test('an institution loaded with only a name gets it as the company name, and keeps it on save', async ({
    page,
  }) => {
    // As loaded from the client's files: a name ending in a comma and no
    // company name. (One with no TIN either only comes from an import now; the
    // backend's needsInstitutionTin test covers editing it.)
    const name = `${NAME_PREFIX} Glass ${Date.now()},`
    const made = await page.request.post('/api/crm/customers', {
      data: { name, sourceChannel: 'sales', customerType: 'business', taxId: '009-123-456-003' },
    })
    expect(made.ok()).toBeTruthy()
    const body = await made.json()
    const id = (body.data ?? body).id as string
    createdIds.push(id)

    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(page.getByLabel('Company name *')).toHaveValue(name.replace(/,$/, ''))
    await fillStable(page.getByPlaceholder('Ask customer; enter name or None'), 'None')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect(await getCustomer(page, id)).toMatchObject({ name, facebookName: 'None' })
  })

  test('switching type on Edit never turns an employer into the company name, or back', async ({
    page,
  }) => {
    const name = `${NAME_PREFIX} Switch ${Date.now()}`
    const made = await page.request.post('/api/crm/customers', {
      data: { name, firstName: NAME_PREFIX, lastName: 'Switch', companyName: 'Employer Inc.' },
    })
    expect(made.ok()).toBeTruthy()
    const body = await made.json()
    const id = (body.data ?? body).id as string
    createdIds.push(id)

    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(page.getByLabel('Employer')).toHaveValue('Employer Inc.')
    await pickType(page, 'Institution')
    await expect(page.getByLabel('Company name *')).toHaveValue('')
    await pickType(page, 'Individual')
    await expect(page.getByLabel('Employer')).toHaveValue('Employer Inc.')
  })

  test('editing a self-employed customer keeps the type, business name and tax ID', async ({
    page,
  }) => {
    const made = await page.request.post('/api/crm/customers', {
      data: {
        name: `${NAME_PREFIX} Self ${Date.now()}`,
        sourceChannel: 'sales',
        customerType: 'self_employed',
        companyName: 'Sari-sari Store',
        taxId: '111-222-333',
      },
    })
    expect(made.ok()).toBeTruthy()
    const body = await made.json()
    const id = (body.data ?? body).id as string
    createdIds.push(id)

    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(typeSelect(page)).toHaveText('Self-employed')
    await expect(page.getByLabel('Business name')).toHaveValue('Sari-sari Store')
    await fillStable(page.getByPlaceholder('Ask customer; enter name or None'), 'None')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect(await getCustomer(page, id)).toMatchObject({
      customerType: 'self_employed',
      companyName: 'Sari-sari Store',
      taxId: '111-222-333',
    })
  })
})
