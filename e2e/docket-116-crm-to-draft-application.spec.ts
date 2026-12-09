import { test, expect, type Page } from '@playwright/test'
import { gotoReady } from './utils'
import { itemId } from './credit-application-form'

// Docket NIG #116, Part 4 — "If you update data in CRM it will automatically
// update in credit application." Only while the application is still a draft
// (NIG, 2026-12-07: not once it is filled up or approved).
//
// The rule itself — drafts only, from CRM, POS and Accounting, and never on an
// edit that leaves the address alone — is covered by
// backend/test/docket-116-crm-to-draft-application.e2e-spec.ts. This spec checks
// the draft's own page shows the edit. Applications are never deleted (the same
// tradeoff as the other credit specs).

async function createApplicant(page: Page): Promise<string> {
  const res = await page.request.post('/api/pos/customers', {
    data: {
      name: `E2E D116 CrmDraft ${Date.now()}${Math.floor(Math.random() * 1000)}`,
      customerType: 'individual',
      phone: `+63917${Date.now().toString().slice(-7)}`,
      address: 'Old Street, Jaro, Iloilo City',
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const parsed = await res.json()
  return (parsed.data ?? parsed).id as string
}

test('CS-F01: a customer address edited in CRM shows on their draft credit application', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const customerId = await createApplicant(page)
  const created = await page.request.post('/api/credit/applications', {
    data: {
      applicantCustomerId: customerId,
      items: [{ itemId: await itemId(page, 'AMW25') }],
      applicantAddress: 'Old Street, Jaro, Iloilo City',
    },
  })
  expect(created.ok(), await created.text()).toBeTruthy()
  const application = await created.json()
  const id = (application.data ?? application).id as string

  await gotoReady(page, `/pos/credit-applications/${id}`)
  await expect(page.getByText('Old Street, Jaro, Iloilo City').first()).toBeVisible({
    timeout: 20_000,
  })

  const edited = await page.request.patch(`/api/crm/customers/${customerId}`, {
    data: { address: 'New Street, Molo, Iloilo City' },
  })
  expect(edited.ok(), await edited.text()).toBeTruthy()

  await gotoReady(page, `/pos/credit-applications/${id}`)
  await expect(page.getByText('New Street, Molo, Iloilo City').first()).toBeVisible({
    timeout: 20_000,
  })
  await expect(page.getByText('Old Street, Jaro, Iloilo City')).toHaveCount(0)
})
