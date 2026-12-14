import { test, expect, type Locator, type Page } from '@playwright/test'
import * as XLSX from 'xlsx'
import { gotoReady, loginAs, pickSearchableOption } from './utils'

/**
 * Docket #125 — Category per Branch (a tab in POS → Reports) and Past Sales
 * Figures (/pos/reports/category-figures), where months not in the system are
 * entered.
 *
 * Covers: the tab's columns and filters (CB-F01), "No data" turning into a
 * comparison once figures are in (CB-F02), each Compare with choice (CB-F03),
 * pasting from Excel (CB-F04), the template and import (CB-F05), the warning
 * before system sales are replaced (CB-F06), and who can enter figures
 * (CB-F07).
 *
 * The arithmetic, scoping and validation are covered by
 * backend/test/category-per-branch.e2e-spec.ts. Self-cleaning: every figure it
 * enters is cleared again, so run it on a test database with none of its own.
 */

const PASSWORD = process.env.E2E_ROLE_PASSWORD ?? 'dev-prominent-enterprise-2026'
const FIGURES = '/api/pos/sales-category-figures'
const YEARS = [2024, 2025, new Date().getFullYear()]

interface Figure {
  branchId: string
  month: number
  category: string
  amount?: number | null
}
interface FigureYear {
  branches: { id: string; name: string }[]
  figures: Figure[]
  systemMonths: { branchId: string; month: number }[]
}

async function readYear(page: Page, year: number): Promise<FigureYear> {
  const res = await page.request.get(`${FIGURES}?year=${year}`)
  expect(res.ok()).toBe(true)
  const body = (await res.json()) as FigureYear & { data?: FigureYear }
  return body.data ?? body
}

async function writeFigures(page: Page, year: number, entries: Figure[]): Promise<void> {
  const res = await page.request.put(`${FIGURES}/${year}`, { data: { entries } })
  expect(res.ok()).toBe(true)
}

async function clearFigures(page: Page): Promise<void> {
  for (const year of new Set(YEARS)) {
    const { figures } = await readYear(page, year)
    if (figures.length) {
      await writeFigures(
        page,
        year,
        figures.map((f) => ({ ...f, amount: null }))
      )
    }
  }
}

/** The same amount in (A) Appliance for January and February. */
function janFeb(branchId: string, amount: number): Figure[] {
  return [1, 2].map((month) => ({ branchId, month, category: 'appliance', amount }))
}

async function openTab(page: Page, query = ''): Promise<void> {
  await gotoReady(page, `/pos/reports?tab=category${query}`)
  await expect(page.getByRole('heading', { name: 'Sales Category per Branch' })).toBeVisible({
    timeout: 30_000,
  })
}

async function openFigures(page: Page, year: number): Promise<void> {
  await gotoReady(page, `/pos/reports/category-figures?year=${year}`)
  await expect(page.getByText(`January ${year} — no unsaved changes`)).toBeVisible({
    timeout: 30_000,
  })
}

function cell(page: Page, branch: string, heading: string): Locator {
  return page.getByLabel(`${branch} ${heading}`, { exact: true })
}

async function paste(target: Locator, text: string): Promise<void> {
  await target.click()
  await target.evaluate((el, data) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', data)
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    )
  }, text)
}

/** The shared Modal carries no dialog role, so it is found by its heading: the
 * innermost box holding that and a button. */
function modal(page: Page, title: string): Locator {
  return page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: title }) })
    .filter({ has: page.getByRole('button', { name: 'Cancel' }) })
    .last()
}

function rowNamed(page: Page, name: string): Locator {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
}

test.describe('POS — Category per Branch (Docket #125)', () => {
  test.beforeEach(async ({ page }) => clearFigures(page))
  test.afterEach(async ({ page }) => clearFigures(page))

  test('CB-F01 shows the report columns, and keeps the item filters for the other tabs', async ({
    page,
  }) => {
    await gotoReady(page, '/pos/reports?tab=report')
    await expect(page.getByLabel('Brand', { exact: true })).toBeVisible({ timeout: 30_000 })
    await pickSearchableOption(page, 'Brand')
    const brand = await page.getByLabel('Brand', { exact: true }).inputValue()
    expect(brand).not.toBe('')
    const agents = page.getByTestId('agent-category-panel')
    await expect(page.getByLabel('Agent Category', { exact: true })).toBeVisible()
    await expect(agents).toBeVisible()

    await page.getByRole('tab', { name: 'Category per Branch' }).click()
    for (const name of [
      'Branch',
      '(A) Appliance',
      'Furniture (B)',
      '3E',
      'Non-3E',
      '3E / Non-3E',
      '(C) Small Items',
      '(D) IT Products',
      'Computer / Laptop',
      'Cellphone',
      'Total A+B+C+D',
      'PAC (split-type aircon)',
      'Units',
      'Parts & Services',
      'Grand Total',
      '% Cont. of Branch',
    ]) {
      await expect(page.getByRole('columnheader', { name, exact: true })).toBeVisible({
        timeout: 20_000,
      })
    }
    for (const label of ['Type', 'Group', 'Brand', 'Agent Category']) {
      await expect(page.getByLabel(label, { exact: true })).toHaveCount(0)
    }
    await expect(agents).toHaveCount(0)
    await expect(page.getByLabel('Compare with', { exact: true })).toBeVisible()

    await page.getByRole('tab', { name: 'Sales Report' }).click()
    await expect(page.getByLabel('Brand', { exact: true })).toHaveValue(brand)
    await expect(agents).toBeVisible()
    await expect(page.getByLabel('Compare with', { exact: true })).toHaveCount(0)
  })

  test('names the host branch when a caravan was chosen on another tab', async ({ page }) => {
    const { branches } = await readYear(page, 2025)
    const [host, other] = branches
    // This database may have no caravan, so the second branch is sent as one.
    await page.route('**/pos/reports**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const response = await route.fetch()
      const body = (await response.text()).replace(
        new RegExp(`("id":"${other.id}","name":"[^"]*","region":[^,]*,"hostBranchId":)null`),
        `$1"${host.id}"`
      )
      await route.fulfill({ response, body })
    })
    await openTab(page, `&branch=${other.id}`)
    await expect(page.getByLabel('Branch', { exact: true })).toHaveValue(host.name, {
      timeout: 20_000,
    })
    const heading = page.getByRole('heading', { name: 'Sales Category per Branch' })
    await expect(heading.locator('..')).toContainText(`${host.name} · `)
  })

  test('CB-F02 turns "No data" into a comparison once the figures are entered', async ({
    page,
  }) => {
    const { branches } = await readYear(page, 2025)
    const branch = branches[0]
    const query = `&from=2025-01-01&to=2025-02-28&branch=${branch.id}`
    await writeFigures(page, 2025, janFeb(branch.id, 6_000))

    await openTab(page, query)
    await expect(rowNamed(page, branch.name)).toContainText('12,000')
    await expect(rowNamed(page, 'Difference')).toContainText('No data')
    await expect(page.getByText(/Figures are missing for Jan–Feb 2024/)).toContainText(branch.name)

    // A server action still settling can put the old address back (see
    // useSalesReportFilters), so the click is repeated until it takes.
    await expect(async () => {
      const link = page.getByRole('link', { name: 'Enter past figures' })
      if (await link.isVisible()) await link.click()
      await expect(page.getByText('January 2024 — no unsaved changes')).toBeVisible({
        timeout: 10_000,
      })
    }).toPass({ timeout: 45_000 })
    await cell(page, branch.name, '(A) Appliance').fill('10000')
    await pickSearchableOption(page, 'Month', 'February')
    await cell(page, branch.name, '(A) Appliance').fill('-500.5')
    await expect(page.getByText('2 unsaved changes')).toBeVisible()
    // January is still there after the move to February.
    await pickSearchableOption(page, 'Month', 'January')
    await expect(cell(page, branch.name, '(A) Appliance')).toHaveValue('10,000')
    await pickSearchableOption(page, 'Month', 'February')
    await page.getByRole('button', { name: 'Save figures' }).click()
    await expect(page.getByText(/no unsaved changes/)).toBeVisible({ timeout: 20_000 })
    // A negative reads in parentheses wherever it isn't being typed.
    await expect(rowNamed(page, branch.name)).toContainText('(501)')

    await openTab(page, query)
    // 10,000 − 500.50 in 2024, 12,000 in 2025.
    await expect(rowNamed(page, 'Difference')).toContainText('+2,501', { timeout: 20_000 })
    await expect(page.getByText(/Figures are missing/)).toHaveCount(0)
    await expect(page.getByText('+26.3% growth')).toBeVisible()
  })

  test('names each branch with only the months it is missing', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const { id: branchId, name } = branches[0]
    // This one has January; every other branch has neither month.
    await writeFigures(page, 2024, [{ branchId, month: 1, category: 'appliance', amount: 1_000 }])

    await openTab(page, '&from=2025-01-01&to=2025-02-28')
    await expect(page.getByText(`Figures are missing for Feb 2024: ${name}.`)).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText(/Figures are missing for Jan–Feb 2024: /)).not.toContainText(name)
  })

  test('CB-F03 compares with each choice', async ({ page }) => {
    const { branches } = await readYear(page, 2025)
    const branch = branches[0]
    const march = { branchId: branch.id, month: 3, category: 'appliance', amount: 9_000 }
    await writeFigures(page, 2025, [...janFeb(branch.id, 6_000), march])
    await writeFigures(page, 2024, [{ ...march, amount: 12_000 }])

    await openTab(page, `&from=2025-03-01&to=2025-03-31&branch=${branch.id}`)
    const difference = rowNamed(page, 'Difference')
    // 9,000 against March 2024's 12,000, then February 2025's 6,000.
    await expect(difference).toContainText('(3,000)', { timeout: 20_000 })
    await pickSearchableOption(page, 'Compare with', 'Previous period')
    await expect(difference).toContainText('+3,000', { timeout: 20_000 })

    await pickSearchableOption(page, 'Compare with', 'No comparison')
    await expect(difference).toHaveCount(0)

    await pickSearchableOption(page, 'Compare with', 'Custom period')
    const dates = page.getByRole('group', { name: 'Comparison dates' })
    await dates.getByLabel('From', { exact: true }).fill('2025-01-01')
    await dates.getByLabel('To', { exact: true }).fill('2025-02-28')
    await expect(difference).toContainText('(3,000)', { timeout: 20_000 })
    await expect(rowNamed(page, branch.name)).toContainText('9,000')
  })

  test('CB-F04 pastes from Excel by branch name, whatever the order', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const [first, second] = branches
    const mabini = branches.find((b) => b.name === 'Mabini')!
    await openFigures(page, 2024)

    // The report's own columns: A, 3E, Non-3E, (sum), C, Computer, Cellphone,
    // (total), Units, Parts & Services, (Grand Total).
    const heading =
      'Branch\tAppliance\t3E\tNon-3E\t3E / Non-3E\tSmall Items\tComputer/Laptop\tCellphone\tTotal A+B+C+D\tUnits\tParts & Services\tGrand Total'
    const rows = [
      heading,
      `${second.name}\t200\t20\t2\t22\t-\t(5,000)\t7\t999\t8\t9\t999`,
      `${first.name}\t1,000\t\t\t\t\t\t\t999\t\t\t999`,
      `Mabini-ASC\t77\t\t\t\t\t\t\t77\t\t\t77`,
      `Total\t1,277\t\t\t\t\t\t\t\t\t\t`,
    ]
    await paste(cell(page, first.name, '(A) Appliance'), rows.join('\r\n'))

    await expect(cell(page, first.name, '(A) Appliance')).toHaveValue('1,000')
    await expect(cell(page, second.name, '(A) Appliance')).toHaveValue('200')
    await expect(cell(page, second.name, '(C) Small Items')).toHaveValue('0')
    await expect(cell(page, second.name, 'Computer / Laptop')).toHaveValue('-5,000')
    await expect(cell(page, second.name, 'PAC Units')).toHaveValue('8')
    await expect(cell(page, mabini.name, '(A) Appliance')).toHaveValue(
      mabini.id === first.id ? '1,000' : mabini.id === second.id ? '200' : ''
    )
    const notice = page.getByRole('status').filter({ hasText: 'matched by name' })
    await expect(notice).toContainText('Filled 2 branches')
    await expect(notice).toContainText('No branch is named Mabini-ASC')

    // Numbers alone go down from the cell; the computed column is skipped.
    await page.getByRole('button', { name: 'Discard changes' }).click()
    await expect(cell(page, second.name, 'PAC Units')).toHaveValue('')
    await paste(cell(page, first.name, 'Non-3E'), '5\t999\t6\n7\t999\t8')
    await expect(cell(page, first.name, 'Non-3E')).toHaveValue('5')
    await expect(cell(page, first.name, '(C) Small Items')).toHaveValue('6')
    await expect(cell(page, second.name, 'Non-3E')).toHaveValue('7')
    await expect(page.getByText(`Filled ${first.name} to ${second.name}`)).toBeVisible()

    // One bracketed amount, which the input alone can't read as negative.
    await paste(cell(page, first.name, 'Cellphone'), '(5,000)')
    await expect(cell(page, first.name, 'Cellphone')).toHaveValue('-5,000')
    await page.getByRole('button', { name: 'Discard changes' }).click()

    // Excel's accounting format puts the peso sign outside: alone and in a block.
    for (const [text, value] of [
      [' ₱ (5,000.25)', '-5,000.25'],
      [' ₱ -   ', '0'],
      ['-₱7,000.00', '-7,000'],
      ['PHP (1,200)', '-1,200'],
    ]) {
      await paste(cell(page, first.name, '3E'), `${text}\t1`)
      await expect(cell(page, first.name, '3E')).toHaveValue(value)
    }
    await paste(cell(page, first.name, 'Cellphone'), ' ₱ (5,000.25)')
    await expect(cell(page, first.name, 'Cellphone')).toHaveValue('-5,000.25')
    await paste(cell(page, first.name, 'Cellphone'), ' ₱ -   ')
    await expect(cell(page, first.name, 'Cellphone')).toHaveValue('0')
    // One that can't be read changes nothing, and says so.
    await paste(cell(page, first.name, 'Cellphone'), '(5,0x0)')
    await expect(cell(page, first.name, 'Cellphone')).toHaveValue('0')
    await expect(page.getByRole('status').filter({ hasText: '(5,0x0)' })).toBeVisible()
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('pastes amounts with their headings but no branch names', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const [first, second, third] = branches.map((b) => b.name)
    await openFigures(page, 2024)
    const notice = page.getByRole('status').filter({ hasText: `Filled ${first} to ${second}` })

    // The report's two heading rows, copied from its Appliance column on.
    const rows = [
      '(A) Appliance\tFurniture (B)\t\t\t(C) Small Items',
      '\t3E\tNon-3E\t3E / Non-3E\t',
      '111\t1\t2\t3\t4',
      '222\t5\t6\t11\t8',
    ]
    await paste(cell(page, first, '(A) Appliance'), rows.join('\r\n'))
    await expect(cell(page, first, '(A) Appliance')).toHaveValue('111')
    await expect(cell(page, second, '(A) Appliance')).toHaveValue('222')
    await expect(cell(page, third, '(A) Appliance')).toHaveValue('')
    await expect(cell(page, second, 'Non-3E')).toHaveValue('6')
    await expect(cell(page, second, '(C) Small Items')).toHaveValue('8')
    await expect(notice).toBeVisible()
    await expect(notice).not.toContainText('Not an amount')
    await page.getByRole('button', { name: 'Discard changes' }).click()

    // Only some of the columns, pasted into another: the headings decide.
    await paste(cell(page, first, '(A) Appliance'), 'Cellphone\tUnits\r\n7\t(8)\r\n9\t10')
    await expect(cell(page, first, 'Cellphone')).toHaveValue('7')
    await expect(cell(page, first, 'PAC Units')).toHaveValue('-8')
    await expect(cell(page, second, 'PAC Units')).toHaveValue('10')
    await expect(cell(page, first, '(A) Appliance')).toHaveValue('')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('reads a pasted heading that is on two lines', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const [first, second] = branches.map((b) => b.name)
    await openFigures(page, 2024)
    // As Excel copies cells with Alt+Enter in them, or quotes.
    const rows = [
      'Branch\t(A) Appliance\t3E\tNon-3E\t3E / Non-3E\t"(C) Small\nItems"\t"Computer /\nLaptop"',
      `${first}\t100\t200\t300\t500\t400\t600`,
      `"${second}"\t1\t2\t3\t5\t4\t6`,
    ]
    await paste(cell(page, first, '(A) Appliance'), rows.join('\r\n'))
    for (const [heading, value] of [
      ['(A) Appliance', '100'],
      ['3E', '200'],
      ['Non-3E', '300'],
      ['(C) Small Items', '400'],
      ['Computer / Laptop', '600'],
      ['Cellphone', ''],
    ]) {
      await expect(cell(page, first, heading)).toHaveValue(value)
    }
    await expect(cell(page, second, '(A) Appliance')).toHaveValue('1')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('names the columns a paste left out', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const first = branches[0].name
    await openFigures(page, 2024)
    const notice = page.getByRole('status').filter({ hasText: 'Filled' })

    await paste(
      cell(page, first, '(A) Appliance'),
      `Branch\tAppliance\tTelevisions\tCellphone\tRemarks\tGrand Total\r\n${first}\t1\t2\t3\tlate\t6`
    )
    await expect(cell(page, first, 'Cellphone')).toHaveValue('3')
    // Not Remarks, which holds no amounts, nor the total.
    await expect(notice).toContainText('No column here matches Televisions, so')
    await page.getByRole('button', { name: 'Discard changes' }).click()

    await paste(cell(page, first, '(A) Appliance'), 'Appliance\tTelevisions\r\n1\t2')
    await expect(notice).toContainText('No column here matches Televisions, so')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('warns when amounts alone may be in the wrong columns, or run past the end', async ({
    page,
  }) => {
    const { branches } = await readYear(page, 2024)
    const first = branches[0].name
    const last = branches.at(-1)!.name
    await openFigures(page, 2024)
    const notice = page.getByRole('status').filter({ hasText: 'Filled' })

    // The template's eight columns: it has no computed ones.
    await paste(cell(page, first, '(A) Appliance'), '1\t2\t3\t4\t5\t6\t7\t8')
    await expect(notice).toContainText('No column headings came with it')
    await paste(cell(page, first, '(A) Appliance'), '1\t2\t3')
    await expect(notice).toContainText(`Filled ${first}`)
    await expect(notice).not.toContainText('No column headings came with it')
    await expect(notice).not.toContainText('left out')

    await paste(cell(page, last, 'Cellphone'), '1\r\n2\r\n\r\n3')
    await expect(cell(page, last, 'Cellphone')).toHaveValue('1')
    await expect(notice).toContainText('2 more rows were left out')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('keeps the minus sign of a single amount, wherever it stands', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const first = branches[0].name
    await openFigures(page, 2024)
    const amount = cell(page, first, 'Cellphone')
    for (const [text, value] of [
      ['\u20b1-5,000.00', '-5,000'],
      ['PHP -1,200', '-1,200'],
      ['\u22127,000.50', '-7,000.5'],
      ['-\u20b16,000', '-6,000'],
    ]) {
      await amount.fill('')
      await paste(amount, text)
      await expect(amount).toHaveValue(value)
    }
    // The same signs in a block.
    await paste(amount, '\u20b1-5,000.00\r\n\u22127')
    await expect(amount).toHaveValue('-5,000')
    await expect(cell(page, branches[1].name, 'Cellphone')).toHaveValue('-7')

    await paste(amount, '(5,0x0)')
    const notice = page.getByRole('status').filter({ hasText: 'Nothing was filled' })
    await expect(notice).toContainText(`Not an amount, left out: ${first}, Cellphone: (5,0x0)`)
    await expect(notice).not.toContainText('No branch is named')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('marks a closed branch, and pastes onto the open one of the same name', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const [first, second] = branches
    // This database may have no closed branch, so the first is sent as closed,
    // under the second's name.
    await page.route('**/category-figures**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const response = await route.fetch()
      const body = (await response.text()).replace(
        new RegExp(`"id":"${first.id}","name":"[^"]*",("region":[^,]*),"isActive":true`),
        `"id":"${first.id}","name":"${second.name}",$1,"isActive":false`
      )
      await route.fulfill({ response, body })
    })
    await openFigures(page, 2024)
    await expect(rowNamed(page, `${second.name}closed`)).toBeVisible()

    const amount = cell(page, second.name, '(A) Appliance')
    await paste(amount.first(), `Branch\tAppliance\r\n${second.name}\t321`)
    await expect(amount.nth(0)).toHaveValue('')
    await expect(amount.nth(1)).toHaveValue('321')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('CB-F05 downloads a template, then imports it filled in', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const branch = branches[0]
    await openFigures(page, 2024)

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download template' }).click(),
    ])
    expect(download.suggestedFilename()).toBe('past-sales-figures-2024.xlsx')
    const book = XLSX.readFile(await download.path())
    expect(book.SheetNames).toHaveLength(12)
    const march = book.Sheets['March 2024']
    expect(march.A2.v).toBe(branch.name)
    expect(march.B1.v).toBe('(A) Appliance')
    XLSX.utils.sheet_add_aoa(march, [[1234.5]], { origin: 'B2' })
    XLSX.utils.sheet_add_aoa(march, [['Somewhere Else', 50]], { origin: -1 })

    await page.getByLabel('Excel file').setInputFiles({
      name: 'filled.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    })
    const dialog = modal(page, 'Import 2024 figures')
    await expect(dialog.getByRole('row', { name: /March 1 1,235/ })).toBeVisible()
    await expect(dialog).toContainText('No branch is named Somewhere Else')
    await dialog.getByRole('button', { name: 'Fill the grid' }).click()

    // It opens on the month that was filled.
    await expect(cell(page, branch.name, '(A) Appliance')).toHaveValue('1,234.5')
    await expect(page.getByText('1 unsaved change')).toBeVisible()
    await page.getByRole('button', { name: 'Save figures' }).click()
    await expect(page.getByText('March 2024 — no unsaved changes')).toBeVisible({ timeout: 20_000 })
    expect((await readYear(page, 2024)).figures).toEqual([
      expect.objectContaining({ branchId: branch.id, month: 3, amount: 1234.5 }),
    ])

    await page.getByLabel('Excel file').setInputFiles({
      name: 'wrong-year.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: ((): Buffer => {
        const other = XLSX.utils.book_new()
        const sheet = XLSX.utils.aoa_to_sheet([
          ['Branch', 'Appliance'],
          [branch.name, 5],
        ])
        XLSX.utils.book_append_sheet(other, sheet, 'March 2025')
        return XLSX.write(other, { type: 'buffer', bookType: 'xlsx' }) as Buffer
      })(),
    })
    await expect(dialog).toContainText('it is for 2025, not 2024')
    await expect(dialog.getByRole('button', { name: 'Fill the grid' })).toBeDisabled()
  })

  test('imports the first of two sheets for the same month, and says so', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const [first, second] = branches.map((b) => b.name)
    await openFigures(page, 2024)
    const book = XLSX.utils.book_new()
    const addSheet = (name: string, rows: (string | number)[][]): void =>
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([['Branch', 'Appliance'], ...rows]),
        name
      )
    addSheet('January 2024', [[first, 100]])
    addSheet('Jan 2024 draft', [
      [first, 999],
      [second, 50],
    ])
    await page.getByLabel('Excel file').setInputFiles({
      name: 'two-januaries.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    })
    const dialog = modal(page, 'Import 2024 figures')
    await expect(dialog).toContainText(
      'Jan 2024 draft: January was already read from January 2024, so the figures here for 1 branch were left out.'
    )
    await dialog.getByRole('button', { name: 'Fill the grid' }).click()
    await expect(cell(page, first, '(A) Appliance')).toHaveValue('100')
    await expect(cell(page, second, '(A) Appliance')).toHaveValue('50')
    await page.getByRole('button', { name: 'Discard changes' }).click()
  })

  test('says which imported cells are Excel errors, and which year a sheet is for', async ({
    page,
  }) => {
    const { branches } = await readYear(page, 2024)
    const first = branches[0].name
    await openFigures(page, 2024)
    const book = XLSX.utils.book_new()
    const add = (name: string): void => {
      const sheet = XLSX.utils.aoa_to_sheet([
        ['Branch', 'Appliance', 'Cellphone', 'Units'],
        [first, 100, 0, 0],
      ])
      sheet.C2 = { t: 'e', v: 23, w: '#REF!' }
      sheet.D2 = { t: 'e', v: 7, w: '#DIV/0!' }
      XLSX.utils.book_append_sheet(book, sheet, name)
    }
    add('January 2024')
    add('Feb 23')
    add("Mar '23")
    add('April 24')
    await page.getByLabel('Excel file').setInputFiles({
      name: 'errors.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    })
    const dialog = modal(page, 'Import 2024 figures')
    await expect(dialog).toContainText(
      `January 2024: Not an amount, left out: ${first}, Cellphone: #REF!; ${first}, PAC Units: #DIV/0!.`
    )
    await expect(dialog).toContainText('Feb 23: it is for 2023, not 2024')
    await expect(dialog).toContainText("Mar '23: it is for 2023, not 2024")
    await expect(dialog.getByRole('row', { name: /April 1 100/ })).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
  })

  test('CB-F06 asks before entered figures replace sales in the system', async ({ page }) => {
    const year = new Date().getFullYear()
    const { branches, systemMonths } = await readYear(page, year)
    test.skip(systemMonths.length === 0, `No sales in ${year} in this database to replace`)
    const { branchId, month } = systemMonths[0]
    const name = branches.find((b) => b.id === branchId)!.name
    const monthName = new Date(year, month - 1).toLocaleString('en-US', { month: 'long' })

    await openFigures(page, year)
    if (month !== 1) await pickSearchableOption(page, 'Month', monthName)
    await expect(rowNamed(page, `${name}sales in system`)).toBeVisible()
    await cell(page, name, '(A) Appliance').fill('1')
    await page.getByRole('button', { name: 'Save figures' }).click()

    const dialog = modal(page, 'Replace sales in this report?')
    await expect(dialog).toContainText(`${name}, ${monthName} ${year}`)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect((await readYear(page, year)).figures).toEqual([])

    await page.getByRole('button', { name: 'Save figures' }).click()
    await dialog.getByRole('button', { name: 'Save figures' }).click()
    await expect(page.getByText(/no unsaved changes/)).toBeVisible({ timeout: 20_000 })
    expect((await readYear(page, year)).figures).toHaveLength(1)
  })

  test('keeps what is typed while the figures save or load', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    const first = cell(page, branches[0].name, '(A) Appliance')
    const second = cell(page, branches[1].name, '(A) Appliance')
    await page.clock.install()
    await openFigures(page, 2024)
    await page.route('**/category-figures**', async (route) => {
      if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1_500))
      await route.continue()
    })

    await first.fill('100')
    await page.getByRole('button', { name: 'Save figures' }).click()
    await expect(second).toBeDisabled()
    await expect(page.getByText('January 2024 — no unsaved changes')).toBeVisible({
      timeout: 20_000,
    })
    await expect(second).toBeEnabled()
    await expect(first).toHaveValue('100')

    // A year opened again a while later: no old copy to type into.
    await pickSearchableOption(page, 'Year', '2025')
    await expect(page.getByText('January 2025 — no unsaved changes')).toBeVisible()
    await page.clock.fastForward('02:00')
    await pickSearchableOption(page, 'Year', '2024')
    await second.fill('200')
    await page.waitForTimeout(3_000)
    await expect(second).toHaveValue('200')
  })

  test('opens the year the report is missing, even an early one', async ({ page }) => {
    await openTab(page, '&from=2024-01-01&to=2024-12-31')
    const link = page.getByRole('link', { name: 'Enter past figures' })
    await expect(link).toHaveAttribute('href', /year=2023$/)
    await openFigures(page, 2023)
    await expect(page.getByLabel('Year', { exact: true })).toHaveValue('2023')
    await pickSearchableOption(page, 'Year', '2024')
    await expect(page.getByText('January 2024 — no unsaved changes')).toBeVisible()
    await pickSearchableOption(page, 'Year', '2023')
    await expect(page.getByText('January 2023 — no unsaved changes')).toBeVisible()
  })

  test('warns before leaving with unsaved figures', async ({ page }) => {
    const { branches } = await readYear(page, 2024)
    await openFigures(page, 2024)
    await cell(page, branches[0].name, '(A) Appliance').fill('5')
    await expect(page.getByLabel('Year', { exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Category per Branch' }).click()
    await expect(page.getByText(/figures that aren't saved/)).toBeVisible()
  })
})

test.describe('POS — Category per Branch, branch staff (Docket #125)', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('CB-F07 a Branch Manager reads their own branch and cannot enter figures', async ({
    page,
  }) => {
    await loginAs(page, 'technova.b1.manager@test.com', PASSWORD)
    await gotoReady(page, '/pos/reports')
    await page.getByRole('tab', { name: 'Category Sales' }).click({ timeout: 30_000 })
    await expect(page.getByRole('heading', { name: 'Sales Category per Branch' })).toBeVisible({
      timeout: 30_000,
    })
    await expect(page.getByRole('link', { name: 'Enter past figures' })).toHaveCount(0)

    await gotoReady(page, '/pos/reports/category-figures')
    await expect(page).toHaveURL(/\/403/, { timeout: 15_000 })
  })
})
