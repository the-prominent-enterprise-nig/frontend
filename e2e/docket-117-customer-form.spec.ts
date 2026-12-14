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

const institutionType = (page: Page) => page.getByTestId('institution-type').getByRole('combobox')
const businessType = (page: Page) => page.getByTestId('business-type').getByRole('combobox')

async function pick(page: Page, box: ReturnType<typeof typeSelect>, label: string) {
  await openCustomSelect(box)
  await page.getByRole('option', { name: label, exact: true }).click()
  await expect(box).toHaveText(label)
}

/** The source of income box: the customer's own tags, and a search for the rest. */
const tagsGroup = (page: Page) => page.getByRole('group', { name: /Source of income/ })
const tagSearch = (page: Page) => tagsGroup(page).getByLabel('Search existing tags')
const tagOption = (page: Page, name: string) =>
  tagsGroup(page).getByTestId('searchable-select-option').getByText(name, { exact: true })
const pickedTags = (page: Page) =>
  tagsGroup(page).getByRole('list', { name: 'Tags picked' }).getByRole('listitem')

/** The tags come from the server, so once they can be searched the form is
 * live: a name typed before that can be lost. */
async function tagsReady(page: Page) {
  await expect(tagSearch(page)).toHaveAttribute('placeholder', 'Search existing tags', {
    timeout: 15_000,
  })
}

async function pickTag(page: Page, name: string) {
  await tagSearch(page).click()
  await tagSearch(page).fill(name)
  await tagOption(page, name).click()
  await expect(pickedTags(page).filter({ hasText: name })).toHaveCount(1)
}

async function addTag(page: Page, name: string) {
  await tagSearch(page).click()
  await tagSearch(page).fill(name)
  await tagsGroup(page)
    .getByRole('button', { name: `Add "${name}" as a new tag` })
    .click()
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
    await tagsReady(page)
    await fillAllStable([
      { locator: page.getByLabel('First name *'), value: NAME_PREFIX },
      { locator: page.getByLabel('Last name *'), value: `Tags ${Date.now()}` },
    ])
    // A new customer starts with none; one picked can be taken off again.
    await expect(pickedTags(page)).toHaveCount(0)
    await pickTag(page, 'Business owner')
    await pickTag(page, 'VA')
    await pickTag(page, 'Employed')
    await tagsGroup(page).getByRole('button', { name: 'Remove Employed' }).click()
    await expect(pickedTags(page)).toHaveText(['Business owner', 'VA'])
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
    await expect(pickedTags(page)).toHaveText(['Business owner', 'VA'])
    await pickType(page, 'Institution')
    await expect(tagsGroup(page)).toHaveCount(0)
    await pick(page, institutionType(page), 'Government')
    await fillAllStable([
      { locator: page.getByLabel('Company name *'), value: `${NAME_PREFIX} Now a company` },
      { locator: page.getByLabel('TIN (Tax ID) *'), value: '009-123-456-001' },
    ])
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect((await getCustomer(page, id)).incomeSources).toEqual([])
  })

  // NIG, 2026-12-10 — "if we want to add in the source of income tag, where can we add?"
  test('a source of income tag added in CRM Settings is offered, and stays on its customers once off', async ({
    page,
  }) => {
    const tag = `${NAME_PREFIX} Tag ${Date.now()}`
    await gotoReady(page, '/crm/settings')
    const settings = page.getByTestId('income-sources')
    await expect(settings.getByLabel('Name of Employed')).toBeVisible({ timeout: 15_000 })
    const add = async (name: string) => {
      await fillStable(settings.getByLabel('New source of income tag'), name)
      await settings.getByRole('button', { name: 'Add tag' }).click()
    }
    await add(tag)
    const row = settings.getByLabel(`Name of ${tag}`)
    await expect(row).toBeVisible()
    await settings.getByLabel('Search existing tags').fill(tag.toLowerCase())
    await expect(settings.getByTestId('income-source-row')).toHaveCount(1)
    await settings.getByLabel('Search existing tags').fill('')
    await add(tag.toLowerCase())
    await expect(settings.getByRole('alert')).toContainText('already a tag')

    await gotoReady(page, '/crm/customers/new')
    await tagsReady(page)
    await fillAllStable([
      { locator: page.getByLabel('First name *'), value: NAME_PREFIX },
      { locator: page.getByLabel('Last name *'), value: `NewTag ${Date.now()}` },
    ])
    await pickTag(page, tag)
    await expect(async () => {
      await page.getByRole('button', { name: 'Create customer' }).click()
      await expect(page).toHaveURL(/\/crm\/customers\/[a-f0-9-]{36}$/, { timeout: 8_000 })
    }).toPass({ timeout: 30_000 })
    const id = page.url().split('/').pop()!
    createdIds.push(id)
    await expect(page.getByText(tag)).toBeVisible()

    await gotoReady(page, '/crm/settings')
    await settings.getByLabel(`Offer ${tag}`).click()
    await expect(settings.getByLabel(`Offer ${tag}`)).not.toBeChecked()
    await gotoReady(page, '/crm/customers/new')
    await tagsReady(page)
    await tagSearch(page).click()
    await expect(tagOption(page, 'Employed')).toBeVisible()
    await expect(tagOption(page, tag)).toHaveCount(0)
    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(pickedTags(page)).toHaveText([tag])
  })

  test('a tag added on the customer form is picked, and joins the list in CRM Settings', async ({
    page,
  }) => {
    const tag = `${NAME_PREFIX} Form ${Date.now()}`
    await gotoReady(page, '/pos/customers/new')
    await tagsReady(page)

    await addTag(page, tag)
    await expect(pickedTags(page)).toHaveText([tag])
    // Part of another tag's name can still be a tag of its own.
    await tagSearch(page).fill('Employ')
    await expect(tagOption(page, 'Employed')).toBeVisible()
    await expect(
      tagsGroup(page).getByRole('button', { name: 'Add "Employ" as a new tag' })
    ).toBeVisible()
    // One already there is picked, not added twice, and Enter does not save the customer.
    await tagSearch(page).fill('employed')
    await expect(tagsGroup(page).getByRole('button', { name: /as a new tag/ })).toHaveCount(0)
    await tagSearch(page).press('Enter')
    await expect(pickedTags(page)).toHaveCount(2)
    await expect(pickedTags(page).filter({ hasText: 'Employed' })).toHaveCount(1)
    await expect(page).toHaveURL(/\/pos\/customers\/new$/)

    await gotoReady(page, '/crm/settings')
    const settings = page.getByTestId('income-sources')
    await expect(settings.getByLabel(`Offer ${tag}`)).toBeChecked({ timeout: 15_000 })
    await settings.getByLabel(`Offer ${tag}`).click()
    await expect(settings.getByLabel(`Offer ${tag}`)).not.toBeChecked()

    // Switched off since: said so, rather than added a second time.
    await gotoReady(page, '/crm/customers/new')
    await tagsReady(page)
    await addTag(page, tag)
    await expect(tagsGroup(page).getByRole('alert')).toContainText('switched off')
  })

  test('an institution needs its company name and TIN, and is named by the company', async ({
    page,
  }) => {
    const company = `${NAME_PREFIX} Trading ${Date.now()}`
    await gotoReady(page, '/crm/customers/new')
    await pickType(page, 'Institution')

    await expect(page.getByLabel('First name *')).toHaveCount(0)
    await expect(page.getByPlaceholder('Month', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Create customer' }).click()
    await expect(page.getByText('Company name is required')).toBeVisible()
    await expect(page.getByText('TIN is required')).toBeVisible()

    await pick(page, institutionType(page), 'Government')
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
    await expect(page.getByText('Institution · Government', { exact: true })).toBeVisible()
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
      data: {
        name: company,
        companyName: company,
        customerType: 'business',
        taxId: tin,
        businessCategory: 'private',
        businessType: 'corporation',
      },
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
    // Nine characters but seven digits: the dashes do not count.
    await page.getByLabel('TIN').fill('123-45-67')
    await page.locator('input[type="email"]').fill(`d117.${Date.now()}@example.com`)
    await page
      .getByRole('button', { name: /^(Save|Create|Add)/ })
      .last()
      .click()
    await expect(page.getByText('A TIN has at least 9 digits')).toBeVisible()
    await expect(page.getByText('Choose Government or Private')).toBeVisible()
    await page.getByLabel('Institution Type').selectOption('government')
    await expect(page.getByLabel('Business Type')).toHaveCount(0)
    await page.getByLabel('Institution Type').selectOption('private')
    await page.getByLabel('Business Type').selectOption('sole_proprietorship')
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
    expect(await getCustomer(page, row!.id)).toMatchObject({
      businessCategory: 'private',
      businessType: 'sole_proprietorship',
    })
  })

  // NIG, 2026-12-10 — "Institution classification (New Customer form)".
  test('an institution is Government, or Private with a business type; both are saved and reopen', async ({
    page,
  }) => {
    const company = `${NAME_PREFIX} Class ${Date.now()}`
    await gotoReady(page, '/crm/customers/new')
    await expect(institutionType(page)).toHaveCount(0)
    await expect(businessType(page)).toHaveCount(0)

    await pickType(page, 'Institution')
    await expect(businessType(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Create customer' }).click()
    await expect(page.getByText('Choose Government or Private')).toBeVisible()

    await pick(page, institutionType(page), 'Private')
    await fillAllStable([
      { locator: page.getByLabel('Company name *'), value: company },
      { locator: page.getByLabel('TIN (Tax ID) *'), value: '009-123-456-004' },
    ])
    await page.getByRole('button', { name: 'Create customer' }).click()
    await expect(page.getByText('Choose Corporation or Sole Proprietorship')).toBeVisible()
    await pick(page, businessType(page), 'Corporation')

    // Hidden, and cleared: coming back starts it over.
    await pick(page, institutionType(page), 'Government')
    await expect(businessType(page)).toHaveCount(0)
    await pick(page, institutionType(page), 'Private')
    await expect(businessType(page)).toHaveText('Select')
    await pick(page, businessType(page), 'Sole Proprietorship')

    await expect(async () => {
      await page.getByRole('button', { name: 'Create customer' }).click()
      await expect(page).toHaveURL(/\/crm\/customers\/[a-f0-9-]{36}$/, { timeout: 8_000 })
    }).toPass({ timeout: 30_000 })
    const id = page.url().split('/').pop()!
    createdIds.push(id)
    await expect(
      page.getByText('Institution · Private · Sole Proprietorship', { exact: true })
    ).toBeVisible()

    await gotoReady(page, `/crm/customers/${id}/edit`)
    await expect(institutionType(page)).toHaveText('Private')
    await expect(businessType(page)).toHaveText('Sole Proprietorship')
    await pick(page, institutionType(page), 'Government')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect(await getCustomer(page, id)).toMatchObject({
      businessCategory: 'government',
      businessType: null,
    })

    // An individual has neither.
    await gotoReady(page, `/crm/customers/${id}/edit`)
    await pickType(page, 'Individual')
    await expect(institutionType(page)).toHaveCount(0)
    await expect(businessType(page)).toHaveCount(0)
    await fillAllStable([
      { locator: page.getByLabel('First name *'), value: NAME_PREFIX },
      { locator: page.getByLabel('Last name *'), value: 'Person' },
    ])
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page).toHaveURL(new RegExp(`/crm/customers/${id}$`), { timeout: 15_000 })
    expect(await getCustomer(page, id)).toMatchObject({
      customerType: 'individual',
      businessCategory: null,
      businessType: null,
    })
  })

  test('an institution loaded with only a name gets it as the company name, and keeps it on save', async ({
    page,
  }) => {
    // As loaded from the client's files: a name ending in a comma and no
    // company name. (One with no TIN either only comes from an import now; the
    // backend's needsInstitutionTin test covers editing it.)
    const name = `${NAME_PREFIX} Glass ${Date.now()},`
    const made = await page.request.post('/api/crm/customers', {
      data: {
        name,
        sourceChannel: 'sales',
        customerType: 'business',
        taxId: '009-123-456-003',
        businessCategory: 'private',
        businessType: 'corporation',
      },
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
