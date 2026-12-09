import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import {
  gotoReady,
  fillStable,
  openCustomSelect,
  pickCartPriceUse,
  pickCheckoutSession,
  pickFromSearchCombobox,
} from './utils'

// Docket NIG #123 — VIP coupons. The money rules are covered by
// backend/test/pos-vip-coupons.e2e-spec.ts; this spec drives the screens: the
// campaign form, applying a serial at Checkout (cash sale and down payment) and
// on a due in Credit & Collections, and the trail on the customer's CRM log.

const STAMP = Date.now().toString().slice(-7)
const PREFIX = `E2E VIP ${STAMP}`
const BRANCH = 'Bago'
const PRICE = 12000

test.describe.configure({ mode: 'serial' })

type Person = { id: string; name: string; serial: string }
let itemName = ''
let priceUseName = ''
let branchId = ''
const people: Record<'cash' | 'down' | 'due' | 'voided', Person> = {
  cash: { id: '', name: `${PREFIX} Jilou`, serial: '' },
  down: { id: '', name: `${PREFIX} Mike`, serial: '' },
  due: { id: '', name: `${PREFIX} Femmy`, serial: '' },
  voided: { id: '', name: `${PREFIX} Julienne`, serial: '' },
}
const campaignName = `VIP Coupon ${STAMP}`

const ok = async (res: Awaited<ReturnType<APIRequestContext['get']>>) => {
  expect(res.ok(), await res.text()).toBeTruthy()
  return res.json()
}

const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(
    new Date(Date.now() + offset * 86_400_000)
  )

async function createFixtures(request: APIRequestContext) {
  const anyItem = await ok(await request.get('/api/inventory/items?limit=1'))
  itemName = `${PREFIX} Item`
  const item = await ok(
    await request.post('/api/inventory/items', {
      data: {
        sku: `E2E-VIP-${STAMP}`,
        name: itemName,
        baseUnitId: anyItem.data[0].baseUnit.id,
        isSerialTracked: false,
        sellingPrice: PRICE,
      },
    })
  )
  await request.post(`/api/inventory/items/${item.id}/submit`)
  await request.post(`/api/inventory/items/${item.id}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${item.id}/approve`, { data: {} })

  const branches = (await ok(await request.get('/api/branches?limit=200'))).data as {
    id: string
    name: string
  }[]
  branchId = branches.find((b) => b.name === BRANCH)!.id
  const warehouses = (await ok(await request.get('/api/inventory/warehouses?limit=200'))).data as {
    id: string
    branchId: string | null
  }[]
  const adjustment = await ok(
    await request.post('/api/inventory/adjustments', {
      data: {
        warehouseId: warehouses.find((w) => w.branchId === branchId)!.id,
        adjustmentDate: day(0),
        reasonCode: 'found',
        notes: 'E2E VIP coupon fixture stock',
        lines: [{ itemId: item.id, expectedQty: 0, actualQty: 50 }],
      },
    })
  )
  for (const step of ['confirm', 'investigate', 'approve']) {
    await ok(await request.patch(`/api/inventory/adjustments/${adjustment.id}/${step}`))
  }

  priceUseName = `${PREFIX} PU`
  const priceUse = await ok(
    await request.post('/api/inventory/price-use-types', { data: { name: priceUseName } })
  )
  const list = await ok(
    await request.post('/api/inventory/price-lists', {
      data: { name: `${PREFIX} List`, priceUseTypeId: priceUse.id },
    })
  )
  await ok(
    await request.post(`/api/inventory/price-lists/${list.id}/items`, {
      data: { items: [{ itemId: item.id, price: PRICE }] },
    })
  )
  await ok(await request.post(`/api/inventory/price-lists/${list.id}/approve`, { data: {} }))

  for (const [i, person] of Object.values(people).entries()) {
    const customer = await ok(
      await request.post('/api/crm/customers', {
        data: {
          name: person.name,
          customerType: 'individual',
          phone: `0917${STAMP.slice(-6)}${i}`,
          branchId,
        },
      })
    )
    person.id = customer.id
  }

  const terminals = (await ok(
    await request.get('/api/pos/terminals', { params: { branchId } })
  )) as { id: string; status: string }[]
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = (await ok(
    await request.get('/api/pos/sessions', { params: { terminalId: terminal.id, status: 'open' } })
  )) as { id: string }[]
  if (!open.length) {
    await ok(
      await request.post('/api/pos/sessions/open', {
        data: { terminalId: terminal.id, openingCash: 1000 },
      })
    )
  }
  return terminal.id
}

async function startSale(page: Page, customerName: string) {
  await gotoReady(page, '/pos/checkout')
  await pickCheckoutSession(page, BRANCH)
  const search = page.getByPlaceholder('Search by name or serial')
  await expect(search).toBeVisible({ timeout: 15_000 })
  const card = page.getByRole('button').filter({ has: page.getByText(itemName, { exact: true }) })
  await expect(async () => {
    await search.fill(itemName)
    await expect(card.first()).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await card.first().click()
  await pickCartPriceUse(page, priceUseName)
  const input = page.getByPlaceholder('Search by name or phone…')
  await input.click()
  await fillStable(input, customerName)
  await page.getByRole('button', { name: new RegExp(customerName) }).click()
}

const couponBox = (page: Page) => page.getByTestId('vip-coupon-box')

async function applyCoupon(page: Page, serial: string) {
  const box = couponBox(page)
  await fillStable(box.getByLabel('VIP coupon serial'), serial)
  await box.getByRole('button', { name: 'Apply' }).click()
}

/** An in-house plan on the cart's item, its down payment to be paid in cash. */
async function chooseInstallment(page: Page, invoiceNo: string) {
  await page.getByRole('button', { name: 'Installment', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Select a term…' })).toBeVisible({
    timeout: 10_000,
  })
  await page.getByTestId('credit-waiver-checkbox').check()
  await openCustomSelect(page.getByRole('combobox', { name: 'Select a term…' }))
  await page.getByRole('listbox').getByRole('option').first().click()
  const section = page.getByTestId('price-override-exception')
  await openCustomSelect(section.getByRole('combobox', { name: 'Pick a reason…' }))
  await page.getByRole('listbox').getByRole('option', { name: 'Management special' }).click()
  await fillStable(
    section.getByLabel('Note for the price override or typed terms'),
    'E2E VIP coupon'
  )
  await fillStable(page.getByLabel('Sales Invoice No.'), invoiceNo)
  await page
    .getByTestId('dp-payment-mode-toggle')
    .getByRole('button', { name: 'Cash', exact: true })
    .click()
}

test.describe('VIP coupons (Docket NIG #123)', () => {
  test.beforeAll(async ({ playwright }, testInfo) => {
    testInfo.setTimeout(180_000)
    const request = await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL!,
      storageState: 'e2e/.auth/business-owner.json',
    })
    await createFixtures(request)
    await request.dispose()
  })

  test('VC-F01: a campaign is encoded, its serials previewed, then saved', async ({ page }) => {
    await gotoReady(page, '/pos/promo-codes?tab=vip')
    await page.getByRole('link', { name: 'New Campaign' }).click()
    await expect(page.getByRole('heading', { name: 'New VIP Coupon Campaign' })).toBeVisible({
      timeout: 30_000,
    })

    await fillStable(page.getByLabel('Campaign name'), campaignName)
    await fillStable(page.getByLabel('Discount per serial (₱)'), '500')
    await fillStable(page.getByLabel('Valid from'), day(-5))
    await fillStable(page.getByLabel('Valid until'), day(25))
    await fillStable(page.getByLabel('Minimum purchase (₱)'), '5000')
    await fillStable(page.getByLabel('Maximum serials'), '100')
    await fillStable(page.getByLabel('Budget cap (₱)'), '50000')

    const save = page.getByRole('button', { name: 'Save campaign' })
    await expect(save).toBeDisabled()
    await fillStable(page.getByLabel('Search customer name or address'), PREFIX)
    await expect(page.getByTestId('vip-customer-row')).toHaveCount(4, { timeout: 15_000 })
    await page.getByRole('button', { name: 'Select all shown' }).click()
    await expect(page.getByText('4 selected')).toBeVisible()
    await expect(page.getByText('₱2,000 of ₱50,000')).toBeVisible()
    await page.getByRole('button', { name: 'Generate serials' }).click()
    await expect(page.getByTestId('vip-generated-serial')).toHaveCount(4)
    await save.click()

    await expect(page).toHaveURL(/promo-codes\?tab=vip&campaign=/, { timeout: 30_000 })
    const card = page.getByTestId('vip-campaign-card').filter({ hasText: campaignName })
    await expect(card).toContainText('4 issued', { timeout: 15_000 })

    const period = `${day(-5).slice(5, 7)}${day(-5).slice(2, 4)}`
    for (const person of Object.values(people)) {
      const row = page.getByTestId('vip-serial-row').filter({ hasText: person.name })
      await expect(row).toBeVisible()
      person.serial = (await row.locator('td').first().innerText()).trim()
      expect(person.serial).toMatch(new RegExp(`^NBCB${period}-\\d{3,}$`))
    }

    const doomed = page.getByTestId('vip-serial-row').filter({ hasText: people.voided.name })
    await doomed.getByRole('button', { name: 'Void', exact: true }).click()
    await doomed.getByRole('button', { name: 'Yes, void' }).click()
    await expect(doomed).toContainText('Void')
    await expect(card).toContainText('3 issued', { timeout: 15_000 })
  })

  test("VC-F02: a cash sale takes ₱500 less; another customer's serial is refused", async ({
    page,
  }) => {
    await startSale(page, people.cash.name)
    await applyCoupon(page, people.down.serial)
    await expect(couponBox(page)).toContainText('locked to another customer')
    await applyCoupon(page, people.cash.serial)
    await expect(couponBox(page)).toContainText('VIP Coupon applied · ₱500.00 off the cash amount')
    const total = page.getByTestId('confirm-total-due')
    await expect(total).toContainText('₱11,500.00')
    await expect(total).toContainText('₱12,000.00')
    await expect(total).toContainText('VIP coupon')

    await fillStable(page.getByLabel('Sales Invoice No.'), `SI-VIP-C-${STAMP}`)
    await fillStable(page.getByPlaceholder('0.00').first(), '11500')
    await page.getByRole('button', { name: 'Confirm Sale' }).click()
    await expect(page.getByTestId('success-vip-coupon-line')).toContainText(people.cash.serial, {
      timeout: 45_000,
    })
  })

  test('VC-F03: on an installment sale it comes off the down payment', async ({ page }) => {
    await startSale(page, people.down.name)
    await chooseInstallment(page, `SI-VIP-D-${STAMP}`)

    await applyCoupon(page, people.down.serial)
    await expect(couponBox(page)).toContainText('off the down payment', { timeout: 15_000 })
    const total = page.getByTestId('confirm-total-due')
    await expect(total).toContainText('Down payment − VIP coupon · sale total ₱12,000.00')
    // "Use exact" fills what is due now: the down payment less the coupon.
    await page.getByRole('button', { name: /Use exact/ }).click()
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 45_000,
    })
    await expect(page.getByTestId('success-vip-coupon-line')).toContainText(people.down.serial)
  })

  test('VC-F04: in Collections it comes off the first ticked due', async ({ page }) => {
    // A plan to collect on, rung up through the API.
    const reasons = await ok(await page.request.get('/api/pos/override-reasons?activeOnly=true'))
    const terminals = (await ok(
      await page.request.get('/api/pos/terminals', { params: { branchId } })
    )) as { id: string }[]
    let sessionId = ''
    for (const t of terminals) {
      const open = (await ok(
        await page.request.get('/api/pos/sessions', {
          params: { terminalId: t.id, status: 'open' },
        })
      )) as { id: string }[]
      if (open.length) sessionId = open[0].id
    }
    const items = (
      await ok(await page.request.get('/api/inventory/items', { params: { search: itemName } }))
    ).data as { id: string }[]
    const sale = await ok(
      await page.request.post('/api/pos/transactions', {
        data: {
          sessionId,
          customerId: people.due.id,
          salesInvoiceNumber: `SI-VIP-M-${STAMP}`,
          invoiceType: 'installment',
          creditApplicationWaived: true,
          exceptionReasonId: reasons[0].id,
          exceptionNote: 'E2E VIP coupon',
          subtotal: PRICE,
          totalAmount: PRICE,
          currency: 'PHP',
          lines: [
            {
              itemId: items[0].id,
              itemName,
              quantity: 1,
              unitPrice: PRICE,
              pricingMode: 'inclusive',
              invoiceType: 'installment',
              manualPlan: true,
              manualTermMonths: 4,
              manualMonthlyInstallment: 2800,
              firstDueDate: day(20),
              downPayment: 1714,
            },
          ],
        },
      })
    )
    await ok(
      await page.request.post(`/api/pos/transactions/${sale.id}/payments`, {
        data: {
          paymentMethod: 'cash',
          amount: 1714,
          installmentScheduleId: sale.installmentSchedules[0].id,
        },
      })
    )

    await gotoReady(page, '/pos/collections')
    const filter = page.getByPlaceholder('Filter by name or phone…')
    await expect(filter).toBeVisible({ timeout: 30_000 })
    await fillStable(filter, people.due.name)
    await page.getByRole('button', { name: new RegExp(people.due.name) }).click()
    await page.getByRole('checkbox').first().check()
    await expect(couponBox(page)).toContainText('one due only', { timeout: 15_000 })
    await applyCoupon(page, people.due.serial)
    await expect(couponBox(page)).toContainText(
      'VIP Coupon applied · ₱500.00 off Payment 1 (monthly installment)'
    )
    await expect(page.getByTestId('collection-coupon-1')).toContainText('500.00')

    const copyTotal = page.getByTestId('collection-total-copy').locator('..')
    const amount = (await copyTotal.innerText()).match(/₱([\d,.]+)/)![1].replace(/,/g, '')
    // 2,800 due, less the on-time rebate (7.5%) and the ₱500 coupon.
    expect(Number(amount)).toBe(2090)
    // The owner is tied to no branch, so the branch is picked by hand.
    await pickFromSearchCombobox(page, 'Search branch…', BRANCH, BRANCH, BRANCH)
    await page.getByRole('button', { name: 'Cash on Hand' }).click()
    // The box writes its own thousands separators, so no read-back of the raw digits.
    await page.getByLabel('Amount received').fill(amount)
    await fillStable(page.getByPlaceholder('CR number'), `CR-VIP-${STAMP}`)
    await page.getByRole('button', { name: /^Collect payment|^Pay ₱/ }).click()
    // The coupon and the cash together close the due.
    await expect(page.getByText('₱2,800.00 of ₱2,800.00 paid')).toBeVisible({ timeout: 45_000 })
  })

  test('VC-F05: the CRM log and the serial list tell what happened', async ({ page }) => {
    await gotoReady(page, `/crm/customers/${people.due.id}`)
    const log = page.getByTestId('crm-log')
    await expect(log.getByTestId('crm-log-row')).toHaveCount(2, { timeout: 30_000 })
    const redeemed = log.getByTestId('crm-log-row').first()
    await expect(redeemed).toContainText('VIP Coupon redeemed')
    await expect(redeemed).toContainText(people.due.serial)
    await expect(redeemed).toContainText('Collections')
    await expect(redeemed).toContainText(`CR-VIP-${STAMP}`)

    await gotoReady(page, `/crm/customers/${people.cash.id}`)
    await expect(page.getByTestId('crm-log-row').first()).toContainText('POS Checkout', {
      timeout: 30_000,
    })

    await gotoReady(page, '/pos/promo-codes?tab=vip')
    await page.getByTestId('vip-campaign-card').filter({ hasText: campaignName }).click()
    for (const person of [people.cash, people.down, people.due]) {
      await expect(
        page.getByTestId('vip-serial-row').filter({ hasText: person.name })
      ).toContainText('Used', { timeout: 15_000 })
    }
  })

  test('VC-F06: a down payment shared by a coupon and the customer deposit', async ({ page }) => {
    const name = `${PREFIX} Deposit`
    const customer = await ok(
      await page.request.post('/api/crm/customers', {
        data: { name, customerType: 'individual', phone: `0918${STAMP}`, branchId },
      })
    )
    const campaign = await ok(
      await page.request.post('/api/pos/vip-coupons/campaigns', {
        data: {
          name: `${campaignName} deposit`,
          discountAmount: 500,
          validFrom: day(-5),
          validUntil: day(25),
          minPurchaseAmount: 5000,
          usesPerSerial: 1,
          maxSerials: 5,
          budgetCap: 5000,
          allowCashSale: true,
          allowDownPayment: true,
          allowMonthlyInstallment: true,
          customerIds: [customer.id],
        },
      })
    )
    const serial = campaign.serials[0] as string
    await ok(
      await page.request.post('/api/accounting/acknowledgement-receipts', {
        data: {
          receiptType: 'COLLECTION',
          branchId,
          paymentDate: day(0),
          payerName: name,
          customerId: customer.id,
          reference: `CR-VIP-DEP-${STAMP}`,
          amount: 300,
          creditEntry: 'CUSTOMER_DEPOSIT',
        },
      })
    )

    await startSale(page, name)
    await chooseInstallment(page, `SI-VIP-X-${STAMP}`)
    await applyCoupon(page, serial)
    await expect(couponBox(page)).toContainText('off the down payment', { timeout: 15_000 })
    await page.getByTestId('apply-customer-deposit').click()
    await expect(page.getByTestId('customer-deposit-applied')).toContainText('300.00')
    await expect(page.getByTestId('confirm-total-note')).toContainText('VIP coupon')
    await page.getByRole('button', { name: /Use exact/ }).click()
    await page.getByRole('button', { name: /Create Installment Plan/ }).click()
    await expect(page.getByText('Installment Plan Created', { exact: true })).toBeVisible({
      timeout: 45_000,
    })
    await expect(page.getByTestId('success-vip-coupon-line')).toContainText(serial)
    await expect(page.getByTestId('success-customer-deposit-line')).toContainText('300.00')

    // Deposit + cash + coupon close the whole down payment.
    const ledger = await ok(await page.request.get(`/api/crm/customers/${customer.id}/ledger`))
    const rows = ledger.rows as { description: string; credit: number }[]
    const credited = rows
      .filter((r) => /down payment/i.test(r.description))
      .reduce((sum, r) => sum + r.credit, 0)
    const found = await ok(
      await page.request.get('/api/pos/transactions', {
        params: { search: `SI-VIP-X-${STAMP}` },
      })
    )
    const sale = await ok(await page.request.get(`/api/pos/transactions/${found[0].id}`))
    const tendered = (sale.payments as { amount: string }[]).reduce(
      (sum, p) => sum + Number(p.amount),
      0
    )
    expect(credited).toBeCloseTo(tendered + 500, 2)
  })
})
