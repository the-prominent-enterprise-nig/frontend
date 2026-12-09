import { test, expect, type Page } from '@playwright/test'
import { fillStable } from './utils'
import {
  addInstallmentLine,
  approvedApplication,
  gotoBagoCheckout,
  pickCustomer,
} from './credit-application-checkout'

// Docket NIG #118 — a credit application picked at the till FILLS the plan: its
// term, down payment, first due date and rebate. The cashier may change any of
// it, "Type the terms yourself" stays, and what they changed stays through a
// parked sale. (Backend: pos-typed-installment-plan.e2e-spec.ts, RB-05.)

const dateIn = (days: number) => {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

test.describe('Credit application — it fills the plan, nothing is locked', () => {
  test.describe.configure({ timeout: 180_000 })

  async function openWithApplication(page: Page) {
    const fmi = dateIn(45)
    const app = await approvedApplication(page, { percent: 0.1, firstDueDate: fmi, ppdRebate: 123 })
    await gotoBagoCheckout(page)
    await addInstallmentLine(page)
    await pickCustomer(page, app.name)
    await expect(
      page.getByRole('combobox', { name: new RegExp(app.applicationNumber) })
    ).toBeVisible({ timeout: 30_000 })
    return { app, fmi }
  }

  test('CF-F01: its figures show, the cashier can change them, and typed terms are still offered', async ({
    page,
  }) => {
    const { app } = await openWithApplication(page)

    const downPayment = page.getByTestId('down-payment-input')
    await expect(downPayment).toHaveValue(app.downPayment.toFixed(2), { timeout: 15_000 })
    await expect(page.getByTestId('application-rebate-note')).toContainText('₱123.00/mo')
    await expect(page.getByTestId('type-terms')).toBeVisible()
    await expect(page.getByTestId('sixty-day-plan')).toBeVisible()

    // Nothing is locked: another down payment and another term are the cashier's to pick.
    const planTerm = page.getByTestId('installment-plan').getByRole('combobox').first()
    await expect(planTerm).toBeEnabled()
    const typed = Math.ceil(app.total * 0.3)
    await fillStable(downPayment, String(typed))
    await expect(downPayment).toHaveValue(String(typed))
    await expect(page.getByTestId('fmi-date-input')).toBeEnabled()
  })

  test('CF-F02: typing the terms starts from the application — its down payment, rebate and first due date', async ({
    page,
  }) => {
    const { app, fmi } = await openWithApplication(page)

    await page.getByTestId('type-terms').click()
    const panel = page.getByTestId('typed-plan')
    await expect(panel).toBeVisible()
    await expect(panel.getByLabel('Typed down payment')).toHaveValue(app.downPayment.toFixed(2))
    await expect(panel.getByLabel('Typed rebate')).toHaveValue('123.00')
    await expect(panel.getByLabel('First due date')).toHaveValue(fmi)
  })

  test('CF-F03: a down payment the cashier changed is still theirs after the sale is parked and resumed', async ({
    page,
  }) => {
    const { app } = await openWithApplication(page)
    const downPayment = page.getByTestId('down-payment-input')
    await expect(downPayment).toHaveValue(app.downPayment.toFixed(2), { timeout: 15_000 })
    const typed = Math.ceil(app.total * 0.3)
    await fillStable(downPayment, String(typed))
    await expect(downPayment).toHaveValue(String(typed))

    const label = `CF-F03 ${Date.now()}`
    await page.getByRole('button', { name: 'Park Sale' }).click()
    await page.getByPlaceholder('e.g. Customer waiting on size').fill(label)
    await page.getByRole('button', { name: 'Park Sale' }).last().click()
    await expect(page.getByText('Your cart is empty').or(page.getByTestId('cart-empty')))
      .toBeVisible({
        timeout: 15_000,
      })
      .catch(() => {})

    await page.goto('/pos/parked-sales')
    const row = page.locator('div,li,tr').filter({ hasText: label }).last()
    await expect(row).toBeVisible({ timeout: 20_000 })
    await row.getByRole('button', { name: /Resume/ }).click()

    await expect(
      page.getByRole('combobox', { name: new RegExp(app.applicationNumber) })
    ).toBeVisible({ timeout: 45_000 })
    // The application had every chance to put its own figure back.
    await page.waitForTimeout(3000)
    await expect(page.getByTestId('down-payment-input')).toHaveValue(typed.toFixed(2))
  })
})
