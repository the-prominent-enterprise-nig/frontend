import { test, expect, type Page } from '@playwright/test'
import { gotoReady } from './utils'
import { pickItem, pickOption, priceUse, seedDraft } from './credit-application-form'

// Docket NIG #116, Part 2 — "When I check out or create credit application, the
// default price must be CRBR not WIP." When CR-BR does not price an item, NIG
// wants its lowest price instead (e.g. PROMO or ZI), still not WIP.
//
// The backend rule (which Price Uses count, SSC left out, one Price Use for a
// set of items) is covered by backend/test/docket-116-default-price-use
// .e2e-spec.ts. This spec drives the credit application form that reads it.
// Items are picked from the seeded catalog by what the catalog itself says
// their default is. Applications are never saved here.

type Use = { id: string; name: string }
type CatalogItem = { id: string; name: string; defaultPriceUseTypeId?: string | null }

async function priceUses(page: Page): Promise<Use[]> {
  const res = await page.request.get('/api/pos/catalog/price-use-types')
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return (body.data ?? body) as Use[]
}

async function catalogItems(page: Page): Promise<CatalogItem[]> {
  const res = await page.request.get('/api/pos/catalog')
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return (body.data ?? body) as CatalogItem[]
}

async function createApplicant(page: Page): Promise<string> {
  const res = await page.request.post('/api/pos/customers', {
    data: {
      name: `E2E D116 PriceUse ${Date.now()}${Math.floor(Math.random() * 1000)}`,
      customerType: 'individual',
      phone: `+63917${Date.now().toString().slice(-7)}`,
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const parsed = await res.json()
  return (parsed.data ?? parsed).id as string
}

async function openWith(page: Page, item: CatalogItem) {
  const applicantCustomerId = await createApplicant(page)
  await seedDraft(page, {
    applicantCustomerId,
    items: [{ itemId: item.id, itemLabel: item.name }],
  })
  await gotoReady(page, `/pos/credit-applications/new?applicantCustomerId=${applicantCustomerId}`)
}

test.describe('Docket #116 — the credit application defaults to CR-BR, else the lowest price', () => {
  test.describe.configure({ timeout: 120_000 })

  test('DP-F01: an item CR-BR prices starts on CR-BR, not WIP', async ({ page }) => {
    const crbr = (await priceUses(page)).find((u) => u.name.toUpperCase() === 'CR-BR')
    expect(crbr, 'the tenant has a CR-BR Price Use').toBeTruthy()
    const item = (await catalogItems(page)).find((i) => i.defaultPriceUseTypeId === crbr!.id)
    test.skip(!item, 'no item in this catalog is priced under CR-BR')

    await openWith(page, item!)
    await expect(priceUse(page)).toContainText('CR-BR', { timeout: 20_000 })
  })

  test('DP-F02: an item CR-BR does not price starts on its lowest in-house price', async ({
    page,
  }) => {
    const uses = await priceUses(page)
    const crbr = uses.find((u) => u.name.toUpperCase() === 'CR-BR')
    const item = (await catalogItems(page)).find(
      (i) => i.defaultPriceUseTypeId && i.defaultPriceUseTypeId !== crbr?.id
    )
    test.skip(!item, 'every priced item in this catalog has a CR-BR price')
    const expected = uses.find((u) => u.id === item!.defaultPriceUseTypeId)!

    await openWith(page, item!)
    await expect(priceUse(page)).toContainText(expected.name, { timeout: 20_000 })
    await expect(priceUse(page)).not.toContainText('CR-BR')
  })

  test('DP-F03: a Price Use the user picked is never moved by a later item', async ({ page }) => {
    const uses = await priceUses(page)
    const crbr = uses.find((u) => u.name.toUpperCase() === 'CR-BR')
    const items = await catalogItems(page)
    const onCrbr = items.find((i) => i.defaultPriceUseTypeId === crbr?.id)
    const other = items.find((i) => i.defaultPriceUseTypeId && i.defaultPriceUseTypeId !== crbr?.id)
    test.skip(!onCrbr || !other, 'needs one item on CR-BR and one off it')

    await openWith(page, onCrbr!)
    await expect(priceUse(page)).toContainText('CR-BR', { timeout: 20_000 })
    await pickOption(priceUse(page), page, 'WIP')
    await expect(priceUse(page)).toContainText('WIP')

    // An item whose own default is not CR-BR would move a form-made pick —
    // not this one.
    await pickItem(page, other!.name, 0)
    await page.waitForTimeout(2_000)
    await expect(priceUse(page)).toContainText('WIP')
  })
})
