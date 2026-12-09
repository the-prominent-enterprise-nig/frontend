import { test, expect, type Page } from '@playwright/test'
import { deleteCustomers, gotoReady, loginAs, sweepE2ECustomers } from './utils'

// Docket #117 — files on the customer profile: several at once, opened in the
// browser, added by branch staff who cannot edit the customer.

const NAME_PREFIX = 'E2E D117 Files'
const PASSWORD = process.env.E2E_ROLE_PASSWORD ?? 'dev-prominent-enterprise-2026'

const PDF = {
  name: 'contract.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'),
}
const PNG = {
  name: 'house.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  ),
}

const panel = (page: Page) => page.getByTestId('customer-attachments')

test.describe('Docket #117 — customer attachments', () => {
  const createdIds: string[] = []

  async function makeCustomer(page: Page, suffix: string): Promise<string> {
    const res = await page.request.post('/api/crm/customers', {
      data: { name: `${NAME_PREFIX} ${suffix} ${Date.now()}`, sourceChannel: 'sales' },
    })
    expect(res.ok()).toBeTruthy()
    const body = await res.json()
    const id = (body.data ?? body).id as string
    createdIds.push(id)
    return id
  }

  test.beforeAll(async ({ request }) => {
    await sweepE2ECustomers(request, NAME_PREFIX)
  })

  test.afterAll(async ({ request }) => {
    await deleteCustomers(request, createdIds)
  })

  test('several files are added at once, open in the browser, and follow a merge', async ({
    page,
  }) => {
    const id = await makeCustomer(page, 'A')
    await gotoReady(page, `/crm/customers/${id}`)
    await expect(panel(page).getByText('Nothing attached yet.')).toBeVisible()
    await panel(page).locator('input[type="file"]').setInputFiles([PDF, PNG])
    await expect(panel(page).getByRole('link')).toHaveCount(2, { timeout: 20_000 })

    await page.reload()
    for (const name of [PDF.name, PNG.name]) {
      const link = panel(page).getByRole('link', { name })
      await expect(link).toHaveAttribute('target', '_blank')
      const res = await page.request.get((await link.getAttribute('href'))!)
      expect(res.headers()['content-disposition']).toMatch(/^inline/)
    }

    // The duplicate's scanned ID comes along too.
    const scan = await page.request.post('/api/files/upload', {
      multipart: { file: { ...PNG, name: 'id-scan.png' } },
    })
    expect(scan.ok()).toBeTruthy()
    await page.request.patch(`/api/crm/customers/${id}`, {
      data: { idDocumentFileId: (await scan.json()).id },
    })

    const survivorId = await makeCustomer(page, 'B')
    const merged = await page.request.post(`/api/crm/customers/${survivorId}/merge`, {
      data: { duplicateId: id },
    })
    expect(merged.ok()).toBeTruthy()
    await gotoReady(page, `/crm/customers/${survivorId}`)
    await expect(panel(page).getByRole('link')).toHaveCount(3)
  })

  test('an oversized photo is made smaller; other oversized files are refused, and the rest still attach', async ({
    page,
  }) => {
    const id = await makeCustomer(page, 'Big')
    await gotoReady(page, `/crm/customers/${id}`)
    // A real photo of random pixels: too noisy to compress under the limit.
    const photo = Buffer.from(
      await page.evaluate(async () => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1800
        const ctx = canvas.getContext('2d')!
        const pixels = ctx.createImageData(1800, 1800)
        for (let i = 0; i < pixels.data.length; i++)
          pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 256
        ctx.putImageData(pixels, 0, 0)
        return canvas.toDataURL('image/png').split(',')[1]
      }),
      'base64'
    )
    expect(photo.length).toBeGreaterThan(4 * 1024 * 1024)
    await panel(page)
      .locator('input[type="file"]')
      .setInputFiles([
        { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024) },
        { name: 'phone.png', mimeType: 'image/png', buffer: photo },
        { ...PDF, name: 'Kasulatan #1 – ñ & "Ikaw".pdf' },
      ])
    await expect(page.getByText('1 file(s) failed to attach')).toBeVisible({ timeout: 30_000 })
    await expect(panel(page).getByRole('link')).toHaveCount(2)
    await expect(panel(page).getByRole('link', { name: 'phone.jpg' })).toBeVisible()
    await expect(panel(page).getByRole('button', { name: 'Attach', exact: true })).toBeEnabled()
    const odd = panel(page).getByRole('link', { name: /Kasulatan #1 – ñ & / })
    expect((await page.request.get((await odd.getAttribute('href'))!)).ok()).toBeTruthy()
  })

  test('an SVG is downloaded, never opened in the app', async ({ page }) => {
    const id = await makeCustomer(page, 'Svg')
    await gotoReady(page, `/crm/customers/${id}`)
    await panel(page)
      .locator('input[type="file"]')
      .setInputFiles([
        {
          name: 'logo.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        },
      ])
    const link = panel(page).getByRole('link', { name: 'logo.svg' })
    await expect(link).toBeVisible({ timeout: 20_000 })
    const res = await page.request.get((await link.getAttribute('href'))!)
    expect(res.headers()['content-disposition']).toMatch(/^attachment/)
  })

  test('a branch cashier can add and open files but not remove them', async ({ page }) => {
    const id = await makeCustomer(page, 'C')
    await page.context().clearCookies()
    await loginAs(page, 'technova.b1.cashier@test.com', PASSWORD)
    await gotoReady(page, `/crm/customers/${id}`)
    await panel(page).locator('input[type="file"]').setInputFiles([PDF])
    await expect(panel(page).getByRole('link', { name: PDF.name })).toBeVisible({ timeout: 20_000 })
    await expect(panel(page).getByRole('button', { name: 'Remove attachment' })).toHaveCount(0)
  })
})
