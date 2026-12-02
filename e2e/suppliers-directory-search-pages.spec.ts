import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { clickStable, fillStable, gotoReady } from './utils'

// The Suppliers directory (Accounting › Payables › Suppliers) pages through the
// list on the server: search, the status and Major/Minor filters, and the pill
// counts are all asked of the server, A–Z, a page at a time.
//
// It used to fetch one page of 500 (newest first) and search inside that. On
// live, with 4,135 suppliers, the 37 Major suppliers — the oldest rows — could
// not be seen or searched there at all (client report, 2026-12-02).
//
// Self-cleaning: every supplier here carries PREFIX in its code and name, is
// soft-deleted afterwards, and a beforeAll sweep clears any leftover. The
// prefix also narrows every check to this spec's own rows, so other data in
// the test DB can't move the counts.
//
// Run (one file, one worker):
//   npx playwright test e2e/suppliers-directory-search-pages.spec.ts --workers=1

const PREFIX = 'E2E-SUPDIR'
const MINOR_COUNT = 55

async function sweep(request: APIRequestContext): Promise<void> {
  for (;;) {
    const res = await request.get(`/api/suppliers?search=${PREFIX}&limit=200`)
    if (!res.ok()) return
    const rows = ((await res.json()).data ?? []) as { id: string; code: string }[]
    const ours = rows.filter((s) => s.code.startsWith(PREFIX))
    if (ours.length === 0) return
    for (const s of ours) await request.delete(`/api/suppliers/${s.id}`).catch(() => {})
  }
}

/** Opens the directory and waits for its first page of rows — by then the page
 * has hydrated, so what is typed in the search box stays there (typed any
 * earlier, hydration can reset the box to empty). */
async function openDirectory(page: Page): Promise<void> {
  await gotoReady(page, '/accounting/suppliers')
  await expect(page.getByTestId('supplier-range')).toBeVisible({ timeout: 20_000 })
}

let majorCode = ''
let majorName = ''

test.describe('Suppliers directory — server search, Major/Minor filter, pages', () => {
  test.beforeAll(async ({ request }) => {
    test.setTimeout(180_000)
    await sweep(request)
    // Base 36 keeps the codes inside the 30-character code column.
    const stamp = Date.now().toString(36).toUpperCase()
    // The Major one first, so it is the oldest — the row the old 500-newest
    // list was the first to lose.
    majorCode = `${PREFIX}-J-${stamp}`
    majorName = `${PREFIX} AAA Major Supplier ${stamp}`
    const major = await request.post('/api/suppliers', {
      data: { code: majorCode, name: majorName, tier: 'MAJOR' },
    })
    expect(major.ok(), await major.text()).toBeTruthy()
    for (let i = 1; i <= MINOR_COUNT; i++) {
      const n = String(i).padStart(3, '0')
      const res = await request.post('/api/suppliers', {
        data: { code: `${PREFIX}-N-${stamp}-${n}`, name: `${PREFIX} Minor ${n}`, tier: 'MINOR' },
      })
      expect(res.ok(), await res.text()).toBeTruthy()
    }
  })

  test.afterAll(async ({ request }) => {
    test.setTimeout(180_000)
    await sweep(request)
  })

  test('SUPDIR-01: search reaches every supplier and the pages step through them A–Z', async ({
    page,
  }) => {
    await openDirectory(page)
    await fillStable(page.getByLabel('Search suppliers'), PREFIX)

    // 56 match: page 1 shows 50, A–Z (the Major one, "AAA…", first).
    await expect(page.getByTestId('supplier-range')).toHaveText('1–50 of 56', { timeout: 20_000 })
    const rows = page.getByTestId('supplier-list').getByRole('button')
    await expect(rows).toHaveCount(50)
    await expect(rows.first()).toContainText(majorName)
    await expect(rows.first()).toContainText('Major')

    // exact: the Next.js dev-tools button also has "Next" in its name.
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.getByTestId('supplier-range')).toHaveText('51–56 of 56', { timeout: 15_000 })
    await expect(rows).toHaveCount(6)
    await expect(rows.last()).toContainText(
      `${PREFIX} Minor ${String(MINOR_COUNT).padStart(3, '0')}`
    )
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()

    await page.getByRole('button', { name: 'Previous', exact: true }).click()
    await expect(page.getByTestId('supplier-range')).toHaveText('1–50 of 56', { timeout: 15_000 })

    // A narrower search goes back to page 1 and finds the one supplier.
    await fillStable(page.getByLabel('Search suppliers'), majorCode)
    await expect(page.getByTestId('supplier-range')).toHaveText('1–1 of 1', { timeout: 15_000 })
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(majorName)
  })

  test('SUPDIR-02: the Major / Minor filter and its counts', async ({ page }) => {
    await openDirectory(page)
    await fillStable(page.getByLabel('Search suppliers'), PREFIX)
    await expect(page.getByTestId('supplier-range')).toHaveText('1–50 of 56', { timeout: 20_000 })

    // Counted within the search: 1 Major, 55 Minor, 56 in all.
    await expect(page.getByTestId('supplier-tier-all')).toContainText('56')
    await expect(page.getByTestId('supplier-tier-major')).toContainText('1')
    await expect(page.getByTestId('supplier-tier-minor')).toContainText('55')

    await page.getByTestId('supplier-tier-major').click()
    await expect(page.getByTestId('supplier-tier-major')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('supplier-range')).toHaveText('1–1 of 1', { timeout: 15_000 })
    const rows = page.getByTestId('supplier-list').getByRole('button')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(majorName)
    // The status pills count inside the tier picked.
    await expect(page.getByTestId('supplier-status-all')).toContainText('1')

    await page.getByTestId('supplier-tier-minor').click()
    await expect(page.getByTestId('supplier-range')).toHaveText('1–50 of 55', { timeout: 15_000 })
    await expect(rows.first()).toContainText(`${PREFIX} Minor 001`)

    // Clear filters puts everything back.
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page.getByTestId('supplier-tier-all')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Search suppliers')).toHaveValue('')
  })

  test('SUPDIR-03: a new supplier with a code already on file is caught before saving', async ({
    page,
  }) => {
    await openDirectory(page)
    await clickStable(
      page.getByRole('button', { name: 'New supplier' }),
      page.getByRole('heading', { name: 'New supplier' })
    )
    // Typed in lower case; the field upper-cases it, and the check finds the
    // supplier however it was typed.
    await page.locator('#supplier-code').fill(majorCode.toLowerCase())
    await expect(page.getByText(`${majorCode} is already taken.`)).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByRole('button', { name: 'Create supplier' })).toBeDisabled()

    await page.locator('#supplier-code').fill(`${majorCode}-FREE`)
    await expect(page.getByText(/is already taken/)).toHaveCount(0, { timeout: 15_000 })
    await page.getByRole('button', { name: 'Cancel' }).click()
  })

  test('SUPDIR-04: the side panel behaves as before — kept while listed, let go when filtered out', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openDirectory(page)
    await fillStable(page.getByLabel('Search suppliers'), PREFIX)
    await expect(page.getByTestId('supplier-range')).toHaveText('1–50 of 56', { timeout: 15_000 })

    // Open the Major one; a search that still lists it keeps it open.
    const rows = page.getByTestId('supplier-list').getByRole('button')
    await rows.filter({ hasText: majorName }).click()
    await expect(page.getByRole('heading', { name: majorName })).toBeVisible({ timeout: 15_000 })
    await fillStable(page.getByLabel('Search suppliers'), majorCode)
    await expect(page.getByTestId('supplier-range')).toHaveText('1–1 of 1', { timeout: 15_000 })
    await expect(page.getByRole('heading', { name: majorName })).toBeVisible()

    // A filter that leaves it out lets go of it: the panel asks for a pick.
    await page.getByTestId('supplier-tier-minor').click()
    await expect(page.getByText('Pick a supplier')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('heading', { name: majorName })).toHaveCount(0)
  })
})
