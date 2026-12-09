/**
 * Docket NIG #121 — tax withheld by the customer, on the register.
 *
 * A cash sale to a business (Institutional) customer can carry up to two
 * withholdings (income tax, VAT). The customer pays the total LESS what they
 * withhold; the invoice itself stays the full amount.
 *
 * The backend rules and the journal entry are covered by
 * backend/test/pos-sale-withholding.e2e-spec.ts; this spec drives the register:
 * who is offered the card, what it works out, and that the sale completes on the
 * amount to collect.
 *
 * Self-cleaning for customers; the completed sale is left (a sale is never
 * deleted, only voided), like the other checkout specs.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { fillStable } from './utils'
import {
  addItemToCart,
  ensureBagoSession,
  gotoBagoCheckout,
  ITEM_QUERY,
  pickCustomer,
} from './credit-application-checkout'

const createdCustomerIds: string[] = []

test.afterEach(async ({ request }) => {
  for (const id of createdCustomerIds.splice(0)) {
    await request.delete(`/api/crm/customers/${id}`).catch(() => {})
  }
})

async function makeCustomer(
  page: Page,
  type: 'business' | 'individual'
): Promise<{ id: string; name: string }> {
  const name = `E2E NIG121 ${type} ${Date.now()}${Math.floor(Math.random() * 1000)}`
  const res = await page.request.post('/api/crm/customers', {
    data: {
      name,
      customerType: type,
      ...(type === 'business' ? { businessCategory: 'private', taxId: '000-000-000-000' } : {}),
      phone: `0917${Date.now().toString().slice(-7)}`,
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  const customer = await res.json()
  createdCustomerIds.push(customer.id)
  return { id: customer.id, name }
}

/** "₱1,234.50" → 1234.5 */
const peso = (s: string): number => Number(s.replace(/[^0-9.\-]/g, ''))

async function readyCart(page: Page, customerName: string): Promise<void> {
  await ensureBagoSession(page)
  await gotoBagoCheckout(page)
  await addItemToCart(page, ITEM_QUERY)
  await expect(page.getByTestId('order-summary-total')).toBeVisible({ timeout: 30_000 })
  await pickCustomer(page, customerName)
}

async function salesBySalesInvoice(request: APIRequestContext, si: string) {
  const res = await request.get('/api/pos/transactions', { params: { search: si } })
  const body = await res.json()
  return ((body.data ?? body) as { id: string; salesInvoiceNumber: string | null }[]).filter(
    (t) => t.salesInvoiceNumber === si
  )
}

test.describe('POS checkout — withholding tax (Docket NIG #121)', () => {
  test.describe.configure({ timeout: 120_000 })

  test('WHT-01: the card is offered for a business customer and not for an individual', async ({
    page,
  }) => {
    const individual = await makeCustomer(page, 'individual')
    await readyCart(page, individual.name)
    await expect(page.getByTestId('withholding-tax')).toHaveCount(0)

    // Swap to a business customer: now it shows.
    const business = await makeCustomer(page, 'business')
    await page
      .getByText(individual.name, { exact: true })
      .first()
      .locator(
        "xpath=ancestor::div[.//button[.//*[contains(@class,'lucide-x')]]][1]//button[.//*[contains(@class,'lucide-x')]]"
      )
      .first()
      .click()
    await pickCustomer(page, business.name)
    await expect(page.getByTestId('withholding-tax')).toBeVisible({ timeout: 15_000 })
  })

  test('WHT-02: Has WHT works out the ticket figures and takes them off the amount to collect', async ({
    page,
  }) => {
    const business = await makeCustomer(page, 'business')
    await readyCart(page, business.name)

    const total = peso(await page.getByTestId('order-summary-total').innerText())
    await expect(page.getByTestId('order-summary-withholding')).toHaveCount(0)

    await page.getByTestId('withholding-has-wht').check()
    const row1 = page.getByTestId('withholding-row-1')
    await expect(row1).toBeVisible()

    // The base starts at the total net of VAT (the sale is VATable), editable.
    const base = peso(await page.getByTestId('withholding-1-tax-base').inputValue())
    expect(base).toBeGreaterThan(0)
    expect(base).toBeLessThan(total)

    await page.getByTestId('withholding-1-rate-2').click()
    const income = Math.round(base * 2) / 100
    await expect(page.getByTestId('withholding-1-amount')).toHaveValue(
      new RegExp(income.toFixed(2).replace('.', '\\.'))
    )

    // A second row takes the other type; a third is not offered.
    await page.getByTestId('withholding-add').click()
    await expect(page.getByTestId('withholding-row-2')).toBeVisible()
    await page.getByTestId('withholding-2-rate-5').click()
    const vat = Math.round(base * 5) / 100
    await expect(page.getByTestId('withholding-add')).toHaveCount(0)

    // "Less:" lines and the amount to collect; the invoice total is untouched.
    await expect(page.getByTestId('order-summary-withholding-income_tax')).toContainText('Less:')
    await expect(page.getByTestId('order-summary-withholding-vat')).toContainText('Less:')
    const toCollect = peso(await page.getByTestId('order-summary-amount-to-collect').innerText())
    expect(toCollect).toBeCloseTo(total - income - vat, 2)
    expect(peso(await page.getByTestId('order-summary-total').innerText())).toBeCloseTo(total, 2)

    // Unticking puts everything back.
    await page.getByTestId('withholding-has-wht').uncheck()
    await expect(page.getByTestId('order-summary-withholding')).toHaveCount(0)
  })

  test('WHT-03: the sale completes on the amount to collect and keeps the gross total', async ({
    page,
  }) => {
    const business = await makeCustomer(page, 'business')
    const si = `SI-WHT03-${Date.now()}`
    await readyCart(page, business.name)
    await fillStable(page.getByLabel('Sales Invoice No.'), si)

    const total = peso(await page.getByTestId('order-summary-total').innerText())
    await page.getByTestId('withholding-has-wht').check()
    await page.getByTestId('withholding-1-rate-2').click()
    const base = peso(await page.getByTestId('withholding-1-tax-base').inputValue())
    const income = Math.round(base * 2) / 100
    const toCollect = Math.round((total - income) * 100) / 100

    // "Use exact" offers the amount to collect, not the gross total.
    const useExact = page.getByTestId('payment-use-exact-0')
    await expect(useExact).toContainText(
      toCollect.toLocaleString('en-PH', { minimumFractionDigits: 2 })
    )
    await useExact.click()
    await expect(page.getByText('Fully collected')).toBeVisible()
    // A plain cash sale completes on Checkout (no confirm step).
    await page.getByRole('button', { name: 'Checkout', exact: true }).click()
    await expect(page.getByText('Sale Complete', { exact: true })).toBeVisible({ timeout: 30_000 })

    const [sale] = await salesBySalesInvoice(page.request, si)
    expect(sale).toBeTruthy()
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    const tx = detail.data ?? detail
    expect(Number(tx.totalAmount)).toBeCloseTo(total, 2) // gross, untouched
    expect(Number(tx.withholdingTotal)).toBeCloseTo(income, 2)
    expect(tx.withholdings).toEqual([
      { type: 'income_tax', rate: 2, taxBase: base, amount: income },
    ])
    const paid = (tx.payments as { amount: number | string }[]).reduce(
      (sum, p) => sum + Number(p.amount),
      0
    )
    expect(paid).toBeCloseTo(toCollect, 2)
    // Paid in full at that amount: its journal entry posted.
    expect(tx.journalEntryId).toBeTruthy()
  })
})
