import { test, expect, type BrowserContext, type Page } from '@playwright/test'

// Active people stay signed in; 2 hours without activity signs them out.
// The clock is faked in the browser only, so the backend's token stays valid.

async function openPage(page: Page, path = '/dashboard'): Promise<{ renewals: () => number }> {
  let count = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/auth-session/renew')) count++
  })
  await page.clock.install()
  const renewed = page.waitForResponse('**/api/auth-session/renew')
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  expect((await renewed).status()).toBe(200)
  // Jumping the clock while the page is still loading crashes Next's router
  // (React error #310), which has nothing to do with what is tested here.
  await page.waitForLoadState('networkidle')
  return { renewals: () => count }
}

async function hasLogin(context: BrowserContext): Promise<boolean> {
  return (await context.cookies()).some((c) => c.name === 'authToken' && c.value !== '')
}

const warning = (page: Page) => page.getByRole('alertdialog', { name: 'Are you still there?' })

test('working renews the login, at most every 10 minutes', async ({ page }) => {
  const { renewals } = await openPage(page)
  const before = renewals()

  await page.clock.runFor('05:00')
  await page.mouse.wheel(0, 50)
  await page.clock.runFor('00:02')
  expect(renewals()).toBe(before)

  const next = page.waitForResponse('**/api/auth-session/renew')
  await page.clock.runFor('06:00')
  await next
  expect(renewals()).toBe(before + 1)

  // Nobody there: no more renewals.
  await page.clock.fastForward('30:00')
  await page.clock.runFor('00:03')
  expect(renewals()).toBe(before + 1)
})

test('the warning can be answered, and does not click through', async ({ page, context }) => {
  await openPage(page)
  await page.clock.fastForward('01:58:30')
  await page.clock.runFor('00:02')
  await expect(warning(page)).toBeVisible()

  await page.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(warning(page)).toBeHidden()
  await page.clock.fastForward('01:00:00')
  await page.clock.runFor('00:02')
  await expect(warning(page)).toBeHidden()
  await expect(page).toHaveURL(/\/dashboard/)
  expect(await hasLogin(context)).toBe(true)
})

test('Escape answers the warning without reaching the page behind it', async ({ page }) => {
  await openPage(page)
  await page.evaluate(() => {
    window.addEventListener('keydown', () => document.body.setAttribute('data-leaked', '1'))
  })
  await page.clock.fastForward('01:58:30')
  await page.clock.runFor('00:02')
  await expect(warning(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(warning(page)).toBeHidden()
  await expect(page.locator('body')).not.toHaveAttribute('data-leaked', '1')
})

test('2 idle hours sign out, even over unsaved changes', async ({ page, context }) => {
  await openPage(page)
  await page.mouse.click(5, 5)
  await page.evaluate(() => {
    window.addEventListener('beforeunload', (e) => e.preventDefault())
  })
  let prompted = false
  page.on('dialog', async (d) => {
    prompted = true
    await d.accept()
  })
  await page.clock.fastForward('02:00:05')
  await page.clock.runFor('00:02')
  await expect(page).toHaveURL(/\/login\?reason=idle/)
  await expect(page.getByText('no activity for 2 hours')).toBeVisible()
  expect(prompted).toBe(false)
  expect(await hasLogin(context)).toBe(false)
})

test('a click that wakes the computer after 2 hours does not revive the login', async ({
  page,
  context,
}) => {
  await openPage(page)
  // Moves the clock without running timers, as sleep does.
  await page.evaluate(() => {
    localStorage.setItem('nig:last-activity', String(Date.now() - 3 * 60 * 60_000))
  })
  await page.mouse.click(5, 5)
  await page.clock.runFor('00:02')
  await expect(page).toHaveURL(/\/login\?reason=idle/)
  expect(await hasLogin(context)).toBe(false)
})

test('activity in one tab keeps the others signed in; an idle sign-out ends them all', async ({
  page,
  context,
}) => {
  await openPage(page)
  const other = await context.newPage()
  await openPage(other)

  await page.clock.fastForward('01:58:30')
  await page.clock.runFor('00:02')
  await expect(warning(page)).toBeVisible()
  // The other tab is used at that same moment.
  const now = await page.evaluate(() => Date.now())
  await other.evaluate((t) => localStorage.setItem('nig:last-activity', String(t)), now)
  await page.clock.runFor('00:02')
  await expect(warning(page)).toBeHidden()

  await page.clock.fastForward('02:00:05')
  await page.clock.runFor('00:02')
  await expect(page).toHaveURL(/\/login\?reason=idle/)
  await expect(other).toHaveURL(/\/login\?reason=idle/)
})

test('logging out is not undone by a renewal still on its way', async ({ page, context }) => {
  await openPage(page, '/workspace/profile')
  await page.clock.fastForward('30:00')
  await page.route('**/api/auth-session/renew', async (route) => {
    // The reply is what comes late: it carries the new login cookie.
    const response = await route.fetch()
    await new Promise((r) => setTimeout(r, 1_500))
    await route.fulfill({ response })
  })
  await page.locator('header button.prominent-gradient').click()
  await page.getByRole('button', { name: 'Logout' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.waitForTimeout(2_000)
  expect(await hasLogin(context)).toBe(false)
})

for (const path of ['/dashboard', '/pos', '/workspace/profile']) {
  test(`Logout leaves the page: ${path}`, async ({ page, context }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await openPage(page, path)
    await page.locator('header button.prominent-gradient').click()
    await page.getByRole('button', { name: 'Logout' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('#email')).toBeVisible()
    expect(await hasLogin(context)).toBe(false)
    expect(errors).toEqual([])
  })
}
