import { test, expect, type Page } from '@playwright/test'
import { gotoReady } from './utils'
import {
  fillTheRest,
  getApplication,
  input,
  itemId,
  pickOption,
  seedDraft,
  submit,
  term,
} from './credit-application-form'

// Docket NIG #116, Part 3 — "Override Price must be open to all purchase
// methods": an Override price on the credit application itself. NIG,
// 2026-12-07: like checkout's price override, no approval, but in the log.
//
// The backend rules (reason and note required, an item with no price, ₱0
// down, who typed it, clearing it, the audit log) are covered by
// backend/test/docket-116-credit-app-override.e2e-spec.ts; this spec drives the
// form that sends them. Applications are never deleted (the same tradeoff as
// the other credit specs).

const ITEM = 'AMW25'

async function createApplicant(page: Page): Promise<string> {
  const res = await page.request.post('/api/pos/customers', {
    data: {
      name: `E2E D116 Override ${Date.now()}${Math.floor(Math.random() * 1000)}`,
      customerType: 'individual',
      phone: `+63917${Date.now().toString().slice(-7)}`,
      coMakers: [
        { name: 'E2E D116 Co-Maker', relationship: 'Sibling', contactNumber: '+639171118888' },
      ],
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const parsed = await res.json()
  return (parsed.data ?? parsed).id as string
}

async function openWithItem(page: Page) {
  const applicantCustomerId = await createApplicant(page)
  const id = await itemId(page, ITEM)
  await seedDraft(page, { applicantCustomerId, items: [{ itemId: id, itemLabel: ITEM }] })
  await gotoReady(page, `/pos/credit-applications/new?applicantCustomerId=${applicantCustomerId}`)
  await expect(page.getByTestId('credit-application-override-button-0')).toBeVisible({
    timeout: 20_000,
  })
}

async function override(page: Page, price: string) {
  await page.getByTestId('credit-application-override-button-0').click()
  const editor = page.getByTestId('credit-application-override-editor-0')
  await editor.getByLabel('Override price').fill(price)
  await editor.getByRole('button', { name: 'Apply' }).click()
}

test.describe('Docket #116 — Override price on the credit application', () => {
  test.describe.configure({ timeout: 150_000 })

  test('OV-F01: typing a price shows it, asks a reason and a note, and Remove takes it all away', async ({
    page,
  }) => {
    await openWithItem(page)
    await expect(page.getByTestId('credit-application-override-reason')).toHaveCount(0)

    await override(page, '1500')
    await expect(page.getByTestId('credit-application-override-price-0')).toContainText('₱1,500.00')
    await expect(page.getByTestId('credit-application-override-reason')).toBeVisible()

    await page
      .getByTestId('credit-application-override-price-0')
      .getByRole('button', { name: 'Remove override' })
      .click()
    await expect(page.getByTestId('credit-application-override-price-0')).toHaveCount(0)
    await expect(page.getByTestId('credit-application-override-reason')).toHaveCount(0)
  })

  test('OV-F02: no reason, no submit; with one it saves the typed price, who and why, and ₱0 down', async ({
    page,
  }) => {
    await openWithItem(page)
    await override(page, '1500')

    await pickOption(term(page), page, '3 months')
    // The override frees the down payment, as at the till.
    await expect(input(page, /^Down Payment/)).toHaveAttribute(
      'placeholder',
      'Any amount, including 0',
      { timeout: 15_000 }
    )
    await input(page, /^Down Payment/).fill('0')
    // Docket NIG #105 — a typed price on a Price Use that allows typed terms
    // asks the monthly too: 3 × ₱500 covers the ₱1,500.
    const monthly = page.getByTestId('manual-monthly-input')
    if (await monthly.count()) await monthly.fill('500')
    await fillTheRest(page)
    await input(page, /^PPD rebate/)
      .fill('0')
      .catch(() => {})

    await page.getByRole('button', { name: 'Submit Application' }).click()
    await expect(page.getByText('Choose why the price was changed.')).toBeVisible({
      timeout: 10_000,
    })
    await expect(page).toHaveURL(/\/pos\/credit-applications\/new/)

    const reason = page.locator('#override-reason')
    const firstReason = await reason.locator('option').nth(1).getAttribute('value')
    expect(firstReason, 'the business has an override reason').toBeTruthy()
    await reason.selectOption(firstReason!)
    await page.locator('#override-note').fill('Repeat buyer — owner agreed')

    const id = await submit(page)
    const app = (await getApplication(page, id)) as unknown as {
      downPayment: string | number | null
      requestedAmount: string | number
      overrideReason: { id: string } | null
      overrideNote: string | null
      items: { customPrice: string | number | null; overrideById: string | null }[]
    }
    expect(Number(app.items[0].customPrice)).toBe(1500)
    expect(app.items[0].overrideById).toBeTruthy()
    expect(Number(app.requestedAmount)).toBe(1500)
    expect(Number(app.downPayment)).toBe(0)
    expect(app.overrideReason?.id).toBe(firstReason)
    expect(app.overrideNote).toBe('Repeat buyer — owner agreed')

    // The detail page says so.
    // One pill, however the price was overridden.
    await expect(page.getByTestId('credit-application-detail-overridden')).toHaveCount(1, {
      timeout: 15_000,
    })
    await expect(page.getByTestId('credit-application-detail-override-reason')).toContainText(
      'Repeat buyer — owner agreed'
    )
  })

  test('OV-F03: a price overridden at the till arrives already overridden — one price, its reason, no second override', async ({
    page,
  }) => {
    const reasons = await page.request.get('/api/pos/override-reasons?activeOnly=true')
    const reasonId = (
      ((await reasons.json()).data ?? (await reasons.json())) as { id: string }[]
    )[0]?.id
    expect(reasonId, 'the business has an override reason').toBeTruthy()
    const applicantCustomerId = await createApplicant(page)
    const id = await itemId(page, ITEM)
    // What checkout writes when the cart's line carries a ₱3,000 override.
    await seedDraft(page, {
      applicantCustomerId,
      items: [
        {
          itemId: id,
          itemLabel: ITEM,
          estimatedPrice: 3000,
          priceOverridden: true,
          overridePrice: true,
          customPrice: '3000',
        },
      ],
      overrideReasonId: reasonId,
      overrideNote: 'Agreed at the till',
    })
    await gotoReady(page, `/pos/credit-applications/new?applicantCustomerId=${applicantCustomerId}`)

    const row = page.getByTestId('credit-application-override-price-0')
    await expect(row).toContainText('₱3,000.00', { timeout: 20_000 })
    await expect(row).toContainText('Overridden at the till')
    // Nothing left to override, and the reason came with it.
    await expect(page.getByTestId('credit-application-override-button-0')).toHaveCount(0)
    await expect(page.locator('#override-reason')).toHaveValue(reasonId!)
    await expect(page.locator('#override-note')).toHaveValue('Agreed at the till')

    // Removing it takes the till's override away too — no leftover "at the
    // till" tag, no ₱0 down on the price-list price, no reason to give.
    await row.getByRole('button', { name: 'Remove override' }).click()
    await expect(page.getByTestId('credit-application-override-price-0')).toHaveCount(0)
    await expect(page.getByText('Overridden at the till')).toHaveCount(0)
    await expect(page.getByTestId('credit-application-item-overridden')).toHaveCount(0)
    await expect(page.getByTestId('credit-application-override-reason')).toHaveCount(0)
    await expect(page.getByTestId('credit-application-override-button-0')).toBeVisible()
  })
})
