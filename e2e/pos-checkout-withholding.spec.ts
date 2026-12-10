/**
 * Docket NIG #121 — tax withheld by the customer, on the register.
 *
 * A cash or in-house installment sale to a business (Institutional) customer can
 * carry up to two withholdings (income tax, VAT). The customer pays the total
 * LESS what they withhold; the invoice itself stays the full amount. On
 * installment it comes off the down payment, and the monthly dues do not change.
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
import { clickStable, fillStable, openCustomSelect } from './utils'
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

  test('WHT-04: on installment the tax comes off the down payment and the dues stay the same', async ({
    page,
  }) => {
    const business = await makeCustomer(page, 'business')
    const si = `SI-WHT04-${Date.now()}`
    await readyCart(page, business.name)
    await clickStable(
      page.getByRole('button', { name: 'Installment', exact: true }),
      page.getByRole('button', { name: 'Inhouse Installment' })
    )
    const term = page.getByRole('combobox', { name: 'Select a term…' })
    await openCustomSelect(term)
    await page.getByRole('listbox').getByRole('option').first().click()
    const downPaymentInput = page.getByTestId('down-payment-input').first()
    await fillStable(downPaymentInput, '500')
    await downPaymentInput.blur()
    await fillStable(page.getByLabel('Sales Invoice No.'), si)

    // The card is still there on installment.
    await expect(page.getByTestId('withholding-tax')).toBeVisible()
    const total = peso(await page.getByTestId('order-summary-total').innerText())
    // 1,050 less 500 down, over 3 months: wait for the dues before keeping them.
    await expect(page.getByTestId('installment-plan')).toContainText('/mo')
    const plan = await page.getByTestId('installment-plan').innerText()

    // A down payment no bigger than the tax is refused before Checkout.
    await fillStable(downPaymentInput, '10')
    await downPaymentInput.blur()
    await page.getByTestId('withholding-has-wht').check()
    await page.getByTestId('withholding-1-rate-2').click()
    await page.getByTestId('withholding-add').click()
    await page.getByTestId('withholding-2-rate-5').click()
    await expect(page.getByText(/down payment must be more than the tax/i).first()).toBeVisible()
    await page.screenshot({ path: 'test-results/wht04-small-down-payment.png', fullPage: true })

    await fillStable(downPaymentInput, '500')
    await downPaymentInput.blur()
    await expect(page.getByText(/down payment must be more than the tax/i)).toHaveCount(0)
    const base = peso(await page.getByTestId('withholding-1-tax-base').inputValue())
    const withheld =
      Math.round((Math.round(base * 2) / 100 + Math.round(base * 5) / 100) * 100) / 100
    const toCollect = Math.round((500 - withheld) * 100) / 100
    // The plan itself, dues included, is untouched.
    await expect(page.getByTestId('installment-plan')).toHaveText(plan, { useInnerText: true })

    await page
      .getByTestId('dp-payment-mode-toggle')
      .getByRole('button', { name: 'Cash', exact: true })
      .click()
    await fillStable(page.getByLabel('Amount received'), String(toCollect))
    await fillStable(page.getByPlaceholder('CR Number'), `CR-WHT04-${Date.now()}`)
    await page.screenshot({ path: 'test-results/wht04-checkout.png', fullPage: true })
    // Not clickStable — this submits a real sale.
    await page.getByRole('button', { name: /^(Checkout|Create Installment Plan)$/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 30_000,
    })
    await page.screenshot({ path: 'test-results/wht04-done.png', fullPage: true })

    const [sale] = await salesBySalesInvoice(page.request, si)
    const detail = await (await page.request.get(`/api/pos/transactions/${sale.id}`)).json()
    const tx = detail.data ?? detail
    expect(Number(tx.totalAmount)).toBeCloseTo(total, 2)
    expect(Number(tx.withholdingTotal)).toBeCloseTo(withheld, 2)
    const paid = (tx.payments as { amount: number | string }[]).reduce(
      (sum, p) => sum + Number(p.amount),
      0
    )
    expect(paid).toBeCloseTo(toCollect, 2)
    expect(tx.journalEntryId).toBeTruthy()

    await page.goto(`/pos/customers/${business.id}/ledger?transactionId=txn:${sale.id}`, {
      waitUntil: 'domcontentloaded',
    })
    await expect(page.getByText('Down payment (Withholding tax)')).toBeVisible({ timeout: 45_000 })
    await page.screenshot({ path: 'test-results/wht04-ledger.png', fullPage: true })
  })
})
