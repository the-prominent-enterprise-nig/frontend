import { test, expect, type Page } from '@playwright/test'
import { deleteCustomers, gotoReady, sweepE2ECustomers } from './utils'
import { fieldBox, input, pickApplicant } from './credit-application-form'

// "When we edited a customer's info in CRM it updates, but a credit application
// raised in POS doesn't show the change — one raised from CRM does."
//
// Both entry points open the same form. POS picks the applicant in the search
// box; CRM's "Apply for Credit" hands the id over in the URL. The form read the
// customer through a query the browser kept for up to 5 minutes (and, once the
// customer was filled into the boxes, never again), so a customer edited in CRM
// in between came back with its OLD phone and address. The form now reads the
// customer afresh every time it opens, again whenever the tab is returned to,
// and moves only the boxes nobody has typed in.

const NAME_PREFIX = 'E2E Fresh'

async function createApplicant(page: Page, phone: string) {
  const name = `${NAME_PREFIX} ${Date.now()}${Math.floor(Math.random() * 1000)}`
  const res = await page.request.post('/api/crm/customers', {
    data: {
      name,
      firstName: 'E2E',
      lastName: name.replace('E2E ', ''),
      customerType: 'individual',
      phone,
    },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return { id: (body.data ?? body).id as string, name }
}

/** What an edit made on the CRM Customers screen does to the record. */
async function editInCrm(page: Page, id: string, patch: Record<string, unknown>) {
  const res = await page.request.patch(`/api/crm/customers/${id}`, { data: patch })
  expect(res.ok()).toBeTruthy()
}

const uniquePhone = () => `+63917${Date.now().toString().slice(-7)}`
const digits = (v: string) => v.replace(/\D/g, '')

/** The Customer Profile block, so "Last name" is not confused with the
 * co-maker row's own boxes further down the form. */
const profile = (page: Page) => page.getByTestId('customer-profile-header').locator('..')
const mainMobile = (page: Page) => fieldBox(profile(page), /^Main mobile/).locator('input')

test.describe('credit application — the applicant is always read fresh', () => {
  const customerIds: string[] = []

  test.beforeAll(async ({ request }) => {
    await sweepE2ECustomers(request, NAME_PREFIX)
  })

  test.afterAll(async ({ request }) => {
    await deleteCustomers(request, customerIds)
  })

  test('a customer edited in CRM shows the edit when the form is opened again (POS path)', async ({
    page,
  }) => {
    const before = uniquePhone()
    const applicant = await createApplicant(page, before)
    customerIds.push(applicant.id)

    await gotoReady(page, '/pos/credit-applications/new')
    await pickApplicant(page, applicant.name)
    await expect
      .poll(async () => digits(await mainMobile(page).inputValue()))
      .toContain(digits(before).slice(-9))

    // Leave the form by an in-app link: the browser's query memory survives
    // that, which is exactly what used to hand the form its old copy back.
    await page.getByRole('link', { name: /Back to credit applications/ }).click()
    await expect(page).toHaveURL(/\/pos\/credit-applications$/)

    const after = `+63918${Date.now().toString().slice(-7)}`
    await editInCrm(page, applicant.id, { phone: after })

    await page.getByRole('link', { name: /New Application/ }).click()
    await expect(page).toHaveURL(/\/pos\/credit-applications\/new/)
    await pickApplicant(page, applicant.name)

    await expect
      .poll(async () => digits(await mainMobile(page).inputValue()), {
        timeout: 15_000,
      })
      .toContain(digits(after).slice(-9))
    // The applicant box itself ("Name (phone)") reads the new number too — it
    // used to be copied from a remembered result list.
    await expect(page.getByRole('button', { name: new RegExp(applicant.name) })).toContainText(
      after
    )
  })

  test('an edit made while the form is open shows when the tab is returned to, and typed boxes are left alone', async ({
    page,
  }) => {
    const before = uniquePhone()
    const applicant = await createApplicant(page, before)
    customerIds.push(applicant.id)

    await gotoReady(page, '/pos/credit-applications/new')
    await pickApplicant(page, applicant.name)
    await expect
      .poll(async () => digits(await mainMobile(page).inputValue()))
      .toContain(digits(before).slice(-9))

    // The user types into a box of their own while the form is open…
    const lastName = input(profile(page), /^Last name/)
    await lastName.fill('Typed By User')

    // …and meanwhile the customer is edited in CRM (another tab).
    const after = `+63918${Date.now().toString().slice(-7)}`
    await editInCrm(page, applicant.id, { phone: after, lastName: 'Changed In Crm' })

    // Coming back to this tab.
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    )

    await expect
      .poll(async () => digits(await mainMobile(page).inputValue()), {
        timeout: 15_000,
      })
      .toContain(digits(after).slice(-9))
    // The box the user typed in keeps what they typed; it is not stomped by
    // the CRM value that arrived in the same refresh.
    await expect(lastName).toHaveValue('Typed By User')
  })
})
