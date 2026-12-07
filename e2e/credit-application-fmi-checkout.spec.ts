import { test, expect, type Page } from '@playwright/test'
import {
  addInstallmentLine,
  approvedApplication,
  gotoBagoCheckout,
  pickCustomer,
} from './credit-application-checkout'

// The FMI date on a credit application starts the schedule of the sale that
// uses it (backend: pos-credit-application-fmi.e2e-spec.ts). The till says so
// before Confirm: which date the first installment falls due, or that the
// application's date will not be used — it has passed by sale day, or sits more
// than a year out — and the first installment falls due a month after the sale.

/** A calendar date `days` from today, as an application would record it. */
const dateIn = (days: number) => {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The date the way the till prints it, worked out by the browser itself. */
const labelFor = (page: Page, iso: string) =>
  page.evaluate(
    (value) =>
      new Date(`${value}T12:00:00`).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    iso
  )

test.describe('Credit application — the FMI date at the till', () => {
  test.describe.configure({ timeout: 150_000 })

  async function openWithApplication(page: Page, firstDueDate?: string) {
    const app = await approvedApplication(page, { percent: 0.1, firstDueDate })
    await gotoBagoCheckout(page)
    await addInstallmentLine(page)
    await pickCustomer(page, app.name)
    await expect(
      page.getByRole('combobox', { name: new RegExp(app.applicationNumber) })
    ).toBeVisible({ timeout: 30_000 })
    return app
  }

  test('FC-F01: a usable FMI date is shown as the first installment’s due date', async ({
    page,
  }) => {
    const fmi = dateIn(45)
    await openWithApplication(page, fmi)

    const note = page.getByTestId('application-fmi-note')
    await expect(note).toBeVisible({ timeout: 15_000 })
    await expect(note).toContainText('First installment due')
    await expect(note).toContainText(await labelFor(page, fmi))
  })

  test('FC-F02: an FMI date that has already passed is flagged — a month after the sale instead', async ({
    page,
  }) => {
    const fmi = dateIn(-10)
    await openWithApplication(page, fmi)

    const note = page.getByTestId('application-fmi-note')
    await expect(note).toBeVisible({ timeout: 15_000 })
    await expect(note).toContainText('has passed')
    await expect(note).toContainText(await labelFor(page, fmi))
    await expect(note).toContainText('one month after this sale')
  })

  test('FC-F03: an FMI date more than a year out is flagged too', async ({ page }) => {
    await openWithApplication(page, dateIn(500))

    const note = page.getByTestId('application-fmi-note')
    await expect(note).toBeVisible({ timeout: 15_000 })
    await expect(note).toContainText('more than a year away')
    await expect(note).toContainText('one month after this sale')
  })

  test('FC-F04: an application with no FMI date says nothing about one', async ({ page }) => {
    await openWithApplication(page, undefined)
    // The application is picked and the panel is up; there is just no note.
    await expect(page.getByTestId('application-fmi-note')).toHaveCount(0)
  })

  // The FMI date is a field of its own on the sale: changing the date no longer
  // means typing the whole plan (an override with a reason). Docket NIG #118: a
  // date still usable on the credit application overrides it.

  test('FC-F05: the application’s FMI date fills the field and cannot be changed', async ({
    page,
  }) => {
    const applicationFmi = dateIn(45)
    await openWithApplication(page, applicationFmi)

    const field = page.getByTestId('fmi-date-input')
    await expect(field).toHaveValue(applicationFmi, { timeout: 15_000 })
    await expect(field).toBeDisabled()
    await expect(page.getByTestId('fmi-date-note')).toContainText('Set by the credit application')
  })

  test('FC-F07: with no FMI date on the application, one can be entered — no override', async ({
    page,
  }) => {
    const entered = dateIn(20)
    await openWithApplication(page, undefined)

    const field = page.getByTestId('fmi-date-input')
    await expect(field).toBeEnabled({ timeout: 15_000 })
    await field.fill(entered)
    await expect(page.getByTestId('fmi-date-note')).toContainText(await labelFor(page, entered))
    await expect(page.getByTestId('price-override-exception')).toHaveCount(0)
  })

  test('FC-F08: the application’s term and down payment are locked, and typed terms are not offered', async ({
    page,
  }) => {
    const app = await openWithApplication(page)

    await expect(page.getByTestId('application-lock-note')).toContainText(app.applicationNumber, {
      timeout: 15_000,
    })
    const downPayment = page.getByTestId('down-payment-input')
    await expect(downPayment).toHaveValue(app.downPayment.toFixed(2))
    await expect(downPayment).not.toBeEditable()
    await expect(
      page.getByTestId('installment-plan').getByRole('combobox', { name: /months/ })
    ).toBeDisabled()
    await expect(page.getByTestId('type-terms')).toHaveCount(0)
    await expect(page.getByTestId('sixty-day-plan')).toHaveCount(0)
  })

  test('FC-F09: the application’s rebate is shown for the sale', async ({ page }) => {
    const app = await approvedApplication(page, { percent: 0.1, ppdRebate: 123 })
    await gotoBagoCheckout(page)
    await addInstallmentLine(page)
    await pickCustomer(page, app.name)

    await expect(page.getByTestId('application-rebate-note')).toContainText('₱123.00/mo', {
      timeout: 30_000,
    })
  })

  test('FC-F06: an FMI date that has passed is flagged where it is entered', async ({ page }) => {
    await openWithApplication(page, undefined)
    const field = page.getByTestId('fmi-date-input')
    await expect(field).toBeVisible({ timeout: 15_000 })

    // A past date cannot be picked from the calendar (min), but can be typed.
    await field.fill(dateIn(-3))
    await expect(page.getByTestId('fmi-date-note')).toContainText('cannot be in the past')
  })
})
