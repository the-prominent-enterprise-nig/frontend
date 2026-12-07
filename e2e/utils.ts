import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

/**
 * Next dev-mode compiles routes on demand, and this app appears to keep a
 * persistent connection open (HMR websocket and/or live-polling queries) —
 * both the browser 'load' event and Playwright's 'networkidle' wait hang
 * indefinitely here. 'domcontentloaded' is the only reliable wait condition.
 */
export async function gotoReady(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
}

/**
 * 'use client' forms (react-hook-form, Controller, etc.) attach their
 * handlers asynchronously during hydration. Filling a field right after
 * navigation can race hydration — the DOM value gets set, then wiped when
 * hydration settles and React's own (empty) state takes over. Rather than
 * guessing how long hydration takes, this retries fill+verify until the
 * value actually sticks.
 */
export async function fillStable(locator: Locator, value: string): Promise<void> {
  await expect(async () => {
    await locator.fill(value)
    await expect(locator).toHaveValue(value)
  }).toPass({ timeout: 10_000 })
}

/**
 * fillStable only proves a field's value at the instant it's checked — on a
 * multi-field form, an earlier field can still get silently reset by a LATER
 * hydration reconciliation that happens after its own check passed but before
 * the form is submitted (the whole tree hydrates together, not field-by-
 * field, so the wipe can land after we've already moved on). Filling every
 * field and then verifying all of them together in the same retry attempt
 * means any drift on any field re-fills the whole set, so submission only
 * ever proceeds once every field is simultaneously correct.
 */
export async function fillAllStable(fields: { locator: Locator; value: string }[]): Promise<void> {
  await expect(async () => {
    for (const { locator, value } of fields) {
      await locator.fill(value)
    }
    for (const { locator, value } of fields) {
      await expect(locator).toHaveValue(value)
    }
  }).toPass({ timeout: 10_000 })
}

/**
 * Same hydration race as fillStable, but for buttons whose onClick opens
 * something (a modal, a navigation) rather than setting a form value: the DOM
 * node is clickable before React has attached its handler, so an early click
 * can silently no-op. Retries the click until `expected` actually shows up.
 */
export async function clickStable(
  locator: Locator,
  expected: Locator,
  opts: { timeout?: number } = {}
): Promise<void> {
  await expect(async () => {
    await locator.click()
    await expect(expected).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: opts.timeout ?? 10_000 })
}

/**
 * Submit Count / Cancel Count on a Physical Inventory session (Scenario 87):
 * clicks the footer button, confirms in the dialog that follows (its button
 * has the same name, rendered after it), and waits for the toast.
 */
export async function confirmCountAction(
  page: Page,
  action: 'Submit Count' | 'Cancel Count',
  toast: string
): Promise<void> {
  const buttons = page.getByRole('button', { name: action, exact: true })
  await expect(async () => {
    if ((await buttons.count()) < 2) await buttons.first().click()
    await buttons.last().click({ timeout: 3_000 })
    await expect(page.getByText(toast).first()).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 15_000 })
}

/**
 * Picks an option in a SearchableSelect found by its aria-label: types the
 * option's label to filter, then clicks the exact match (or, with no label,
 * the first option offered). Retried as a unit because a click that lands
 * before hydration opens nothing.
 */
export async function pickSearchableOption(
  page: Page,
  ariaLabel: string,
  optionLabel?: string
): Promise<void> {
  const input = page.getByLabel(ariaLabel, { exact: true })
  const options = page.getByTestId('searchable-select-option')
  await expect(async () => {
    await input.click()
    if (optionLabel === undefined) {
      await options.first().click({ timeout: 3_000 })
      return
    }
    await input.fill(optionLabel)
    const exact = new RegExp(`^${optionLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
    await options.filter({ hasText: exact }).click({ timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/**
 * Opens the custom Select component (src/components/ui/Select.tsx) —
 * combobox/listbox/option ARIA roles, not a native <select>. Not
 * clickStable: that helper retries by clicking again on failure, but this
 * trigger *toggles* open/closed on every click, so a naive retry would close
 * it right back up on the second attempt. Only clicks while still collapsed,
 * confirmed via aria-expanded.
 */
export async function openCustomSelect(trigger: Locator): Promise<void> {
  await expect(async () => {
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 })
  }).toPass({ timeout: 10_000 })
}

/**
 * Picks a Price Use on a checkout cart line. The picker is a type-ahead
 * dropdown (not a native <select>): focus it, type the name to filter, click
 * the matching option. Retried as a unit because a click that lands before
 * hydration opens nothing, and `index` is the line (0 = the first).
 */
export async function pickCartPriceUse(page: Page, label: string, index = 0): Promise<void> {
  const input = page.getByLabel('Price Use').nth(index)
  const exact = new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  await expect(async () => {
    await input.click()
    await input.fill(label)
    await page
      .getByTestId('searchable-select-option')
      .filter({ hasText: exact })
      .click({ timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/**
 * Opens a custom Select by its current accessible name (its placeholder, or
 * whatever it's currently showing) and picks the named option.
 */
export async function pickFromCustomSelect(
  page: Page,
  comboboxName: string | RegExp,
  optionName: string
): Promise<void> {
  await openCustomSelect(page.getByRole('combobox', { name: comboboxName }))
  await page.getByRole('option', { name: optionName, exact: true }).click()
}

/**
 * react-phone-number-input reformats whatever's typed into a spaced display
 * string (e.g. "9171234567" becomes "+63 917 123 4567"), so fillStable's
 * exact-value check can never pass against it. Verifies by digits only —
 * and by non-emptiness surviving the same hydration-wipe race fillStable's
 * own docstring describes, not exact formatting, since no test in this
 * suite asserts a specific phone value back out of this component.
 */
export async function fillPhoneStable(locator: Locator, digits: string): Promise<void> {
  await expect(async () => {
    await locator.fill(digits)
    const value = await locator.inputValue()
    expect(value.replace(/\D/g, '')).toContain(digits.replace(/\D/g, ''))
  }).toPass({ timeout: 10_000 })
}

/**
 * Logs in as an arbitrary seeded user (prisma/seed.ts) rather than the shared
 * Business Owner session every other spec inherits from playwright.config.ts's
 * storageState — use this for specs that need to exercise a specific role's
 * permissions. Callers must opt out of the default storageState first via
 * `test.use({ storageState: { cookies: [], origins: [] } })`, otherwise the
 * page is already authenticated as Business Owner before this ever runs.
 * Same dev-only DEV_API_KEY bypass documented in auth.setup.ts.
 */
/**
 * Tops up an item's on-hand stock at a branch via a direct stock-adjustment
 * API call — the same POST /inventory/adjustments the Inventory > Stock
 * Counts "Create Adjustment" UI uses, just skipping the UI itself. Use this
 * when a spec's success depends on a specific item genuinely being in stock
 * at a specific branch (e.g. Aircool's Start Install, which issues materials
 * out of stock for real) rather than on this shared, long-lived dev
 * database's ambient — and steadily depleted by other specs' own fixtures —
 * stock level for whatever item/branch combination the test happens to pick.
 * expectedQty is always sent as 0 — the backend only applies the
 * actualQty-expectedQty delta, so this always adds `quantity` on top of
 * whatever is currently on hand, regardless of what that is.
 */
export async function ensureItemStock(
  page: Page,
  opts: { branchName: string; itemQuery: string; quantity: number }
): Promise<void> {
  const branchesRes = await page.request.get('/api/branches?limit=200')
  const branches = ((await branchesRes.json()).data ?? []) as { id: string; name: string }[]
  const branch = branches.find((b) => b.name === opts.branchName)
  if (!branch) throw new Error(`ensureItemStock: branch "${opts.branchName}" not found`)

  const warehousesRes = await page.request.get('/api/inventory/warehouses?limit=200')
  const warehouses = ((await warehousesRes.json()).data ?? []) as {
    id: string
    branchId: string | null
  }[]
  const warehouse = warehouses.find((w) => w.branchId === branch.id)
  if (!warehouse)
    throw new Error(`ensureItemStock: no warehouse found for branch "${opts.branchName}"`)

  const itemsRes = await page.request.get(
    `/api/inventory/items?search=${encodeURIComponent(opts.itemQuery)}&limit=5`
  )
  const items = ((await itemsRes.json()).data ?? []) as { id: string; name: string }[]
  const item = items.find((i) => i.name.includes(opts.itemQuery))
  if (!item) throw new Error(`ensureItemStock: item matching "${opts.itemQuery}" not found`)

  const adjustRes = await page.request.post('/api/inventory/adjustments', {
    data: {
      warehouseId: warehouse.id,
      adjustmentDate: new Date().toISOString().slice(0, 10),
      reasonCode: 'found',
      notes: 'E2E fixture stock top-up',
      lines: [{ itemId: item.id, expectedQty: 0, actualQty: opts.quantity }],
    },
  })
  if (!adjustRes.ok()) {
    throw new Error(
      `ensureItemStock: adjustment failed (${adjustRes.status()}): ${await adjustRes.text()}`
    )
  }

  // Scenario 19 Part 2: an adjustment no longer posts to stock on creation —
  // it sits 'submitted' until it clears confirm -> investigate -> approve.
  // This helper needs the stock to actually land, so it drives the chain
  // itself using the same session (Business Owner storageState bypasses
  // every step's permission check, same as a real approver would need to
  // pass through, just without the wait).
  const { id: adjustmentId } = await adjustRes.json()
  for (const step of ['confirm', 'investigate', 'approve']) {
    const stepRes = await page.request.patch(`/api/inventory/adjustments/${adjustmentId}/${step}`)
    if (!stepRes.ok()) {
      throw new Error(
        `ensureItemStock: ${step} failed (${stepRes.status()}): ${await stepRes.text()}`
      )
    }
  }
}

export type SellableItem = { id: string; name: string; sellingPrice: number }

/**
 * Creates an approved, non-serial-tracked item with a selling price and puts
 * `quantity` of it in stock at `branchName`'s warehouse. For specs that sell
 * something over the API (POST /api/pos/transactions) and only need "an item":
 * the seed's own catalog is all serial-tracked now, so picking one from it is
 * no longer reliable. Delete it in afterAll with `deleteItem`.
 */
export async function createSellableItem(
  request: APIRequestContext,
  opts: { prefix: string; branchName: string; sellingPrice: number; quantity?: number }
): Promise<SellableItem> {
  const stamp = Date.now()
  const anyItem = ((await (await request.get('/api/inventory/items?limit=1')).json()).data ??
    [])[0] as { baseUnit: { id: string } }
  const name = `${opts.prefix} Item ${stamp}`
  const itemRes = await request.post('/api/inventory/items', {
    data: {
      sku: `E2E-${stamp}`,
      name,
      baseUnitId: anyItem.baseUnit.id,
      isSerialTracked: false,
      sellingPrice: opts.sellingPrice,
    },
  })
  expect(itemRes.ok(), await itemRes.text()).toBeTruthy()
  const item = (await itemRes.json()) as { id: string }
  await request.post(`/api/inventory/items/${item.id}/submit`)
  await request.post(`/api/inventory/items/${item.id}/confirm-accounting`, { data: {} })
  await request.post(`/api/inventory/items/${item.id}/approve`, { data: {} })
  await stockItemAtBranch(request, item.id, opts.branchName, opts.quantity ?? 5)
  return { id: item.id, name, sellingPrice: opts.sellingPrice }
}

async function stockItemAtBranch(
  request: APIRequestContext,
  itemId: string,
  branchName: string,
  quantity: number
): Promise<void> {
  const branches = ((await (await request.get('/api/branches?limit=200')).json()).data ?? []) as {
    id: string
    name: string
  }[]
  const branchId = branches.find((b) => b.name === branchName)!.id
  const warehouses = ((await (await request.get('/api/inventory/warehouses?limit=200')).json())
    .data ?? []) as { id: string; branchId: string | null }[]
  const warehouse = warehouses.find((w) => w.branchId === branchId)!
  const adjustRes = await request.post('/api/inventory/adjustments', {
    data: {
      warehouseId: warehouse.id,
      adjustmentDate: new Date().toLocaleDateString('en-CA'),
      reasonCode: 'found',
      notes: 'E2E fixture stock',
      lines: [{ itemId, expectedQty: 0, actualQty: quantity }],
    },
  })
  expect(adjustRes.ok(), await adjustRes.text()).toBeTruthy()
  const { id } = (await adjustRes.json()) as { id: string }
  for (const step of ['confirm', 'investigate', 'approve']) {
    const stepRes = await request.patch(`/api/inventory/adjustments/${id}/${step}`)
    expect(stepRes.ok(), await stepRes.text()).toBeTruthy()
  }
}

/** Best-effort delete of an item a spec created; one that has sales may refuse. */
export async function deleteItem(request: APIRequestContext, id: string): Promise<void> {
  await request.delete(`/api/inventory/items/${id}`).catch(() => {})
}

/**
 * Deletes CRM customers by id, ignoring individual failures — one already-
 * deleted or unreachable id shouldn't stop the rest of a cleanup batch from
 * running. Use in `test.afterEach` for whatever a test created, so cleanup
 * runs regardless of where in the test body an assertion failed (the
 * previous pattern — cleanup as the literal last lines of the test body —
 * only ran on a clean pass, which is how the shared dev DB accumulated
 * hundreds of orphaned test customers; see fix/e2e-test-pollution).
 */
export async function deleteCustomers(request: APIRequestContext, ids: string[]): Promise<void> {
  for (const id of ids) {
    await request.delete(`/api/crm/customers/${id}`).catch(() => {})
  }
}

/**
 * Deletes any CRM customer whose name starts with `namePrefix` — a self-heal
 * sweep run in `test.beforeAll` so a prior run that never reached its own
 * cleanup (a hard crash, or an interruption Playwright's own retry/afterEach
 * couldn't cover) doesn't leave orphans that compound across every run after
 * it. `DELETE /crm/customers/:id` is a soft delete already excluded from
 * `findAll` by default, so sweeping on every run is safe/idempotent.
 */
export async function sweepE2ECustomers(
  request: APIRequestContext,
  namePrefix: string
): Promise<void> {
  const res = await request.get(
    `/api/crm/customers?search=${encodeURIComponent(namePrefix)}&limit=100`
  )
  if (!res.ok()) return
  const body = await res.json()
  const matches = ((body.data ?? []) as { id: string; name: string }[]).filter((c) =>
    c.name?.startsWith(namePrefix)
  )
  await deleteCustomers(
    request,
    matches.map((c) => c.id)
  )
}

/**
 * Finds the id of a just-created Service Draft by its exact title. Draft
 * creation goes through a Next.js Server Action ('use server'), which never
 * shows up as a client-visible network request — so unlike CRM customer
 * creation (a plain client-side POST `page.waitForResponse` can intercept),
 * the id has to be looked up after the fact instead.
 */
export async function findServiceDraftIdByTitle(
  request: APIRequestContext,
  title: string
): Promise<string> {
  const res = await request.get('/api/pos/service-drafts?limit=20')
  const body = await res.json()
  const match = ((body.data ?? []) as { id: string; title: string }[]).find(
    (d) => d.title === title
  )
  if (!match) throw new Error(`findServiceDraftIdByTitle: no draft found with title "${title}"`)
  return match.id
}

const TERMINAL_SERVICE_DRAFT_STATUSES = ['completed', 'cancelled']

/**
 * Best-effort: cancels a POS Service Draft if it's still in a cancellable
 * state (draft/sourcing/installing). Deliberately does NOT try to unwind a
 * draft a test successfully drove to 'completed' — that's a real record
 * with real stock-deduction side effects, same as any genuinely completed
 * job, not something to clean up after. Ignores the 400 the backend
 * returns for an already-completed/cancelled draft.
 */
export async function cancelServiceDraft(request: APIRequestContext, id: string): Promise<void> {
  await request.post(`/api/pos/service-drafts/${id}/cancel`).catch(() => {})
}

/**
 * Self-heal sweep: cancels any leftover, still-cancellable Service Draft
 * whose title starts with `titlePrefix` — same rationale as
 * sweepE2ECustomers, for a prior run of these specs that got interrupted
 * before reaching its own cleanup. No `search` filter exists on this
 * endpoint's DTO, so this fetches a page of drafts and filters client-side.
 */
export async function sweepE2EServiceDrafts(
  request: APIRequestContext,
  titlePrefix: string
): Promise<void> {
  const res = await request.get('/api/pos/service-drafts?limit=100')
  if (!res.ok()) return
  const body = await res.json()
  const matches = ((body.data ?? []) as { id: string; title: string; status: string }[]).filter(
    (d) => d.title?.startsWith(titlePrefix) && !TERMINAL_SERVICE_DRAFT_STATUSES.includes(d.status)
  )
  for (const d of matches) {
    await cancelServiceDraft(request, d.id)
  }
}

/**
 * Finds the id of a just-created Stock Transfer by its exact reason text.
 * Creation goes through a Next.js Server Action ('use server') — see
 * findServiceDraftIdByTitle's docstring for why that rules out intercepting
 * the creation request itself.
 */
export async function findStockTransferIdByReason(
  request: APIRequestContext,
  reason: string
): Promise<string> {
  const res = await request.get('/api/inventory/transfers?limit=20')
  const body = await res.json()
  const match = ((body.data ?? []) as { id: string; reason: string | null }[]).find(
    (t) => t.reason === reason
  )
  if (!match)
    throw new Error(`findStockTransferIdByReason: no transfer found with reason "${reason}"`)
  return match.id
}

const CANCELLABLE_TRANSFER_STATUSES = ['requested', 'pending_hq_approval', 'draft']

/**
 * Best-effort: cancels a Stock Transfer request if it's still in a
 * cancellable state (requested/pending_hq_approval/draft). A transfer a
 * test drove all the way to accepted/in_transit/received, or to rejected,
 * is either a real completed movement (received moves real destination
 * stock) or already terminal — neither is something to unwind here, and the
 * backend has no action that would anyway. Ignores the 400 the backend
 * returns for a non-cancellable transfer.
 */
export async function cancelStockTransfer(request: APIRequestContext, id: string): Promise<void> {
  await request.patch(`/api/inventory/transfers/${id}/cancel`).catch(() => {})
}

/**
 * Self-heal sweep: cancels any leftover, still-cancellable Stock Transfer
 * whose reason starts with `reasonPrefix` — same rationale as
 * sweepE2ECustomers. No `search`/reason filter exists on this endpoint's
 * DTO, so this fetches a page of transfers and filters client-side.
 */
export async function sweepE2EStockTransfers(
  request: APIRequestContext,
  reasonPrefix: string
): Promise<void> {
  const res = await request.get('/api/inventory/transfers?limit=100')
  if (!res.ok()) return
  const body = await res.json()
  const matches = (
    (body.data ?? []) as { id: string; reason: string | null; status: string }[]
  ).filter(
    (t) => t.reason?.startsWith(reasonPrefix) && CANCELLABLE_TRANSFER_STATUSES.includes(t.status)
  )
  for (const t of matches) {
    await cancelStockTransfer(request, t.id)
  }
}

/**
 * Finds the id of a just-created/updated Price List by its exact name.
 * Creation/update go through a Next.js Server Action ('use server') — see
 * findServiceDraftIdByTitle's docstring for why that rules out intercepting
 * the request itself.
 */
/**
 * Picks a price use type on the price list form. The picker is a grid of
 * cards (one per type) rather than a dropdown, and each card's accessible
 * name is deliberately just the type's code so a description can't make one
 * card match another's search.
 */
export async function pickPriceUseType(page: Page, code: string): Promise<void> {
  const card = page.getByRole('radio', { name: code, exact: true })
  await expect(card).toBeVisible({ timeout: 10_000 })
  await card.click()
  await expect(card).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 })
}

/**
 * Fills in whatever the price list form needs beyond name and use type, then
 * submits it. The form is one scrolling page — branch scoping, dates,
 * priority and supersedes all live below the identity fields — so `onExtras`
 * runs against the same open form before the submit click.
 *
 * `submitLabel` is 'Create Price List' when creating and 'Save Changes' when
 * editing.
 */
export async function submitPriceListForm(
  page: Page,
  submitLabel: 'Create Price List' | 'Save Changes',
  onExtras?: () => Promise<void>
): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Where it applies' })).toBeVisible({
    timeout: 10_000,
  })
  if (onExtras) await onExtras()
  const submit = page.getByRole('button', { name: submitLabel })
  await expect(submit).toBeVisible({ timeout: 10_000 })
  await submit.click()
}

/**
 * The price list detail page shows one search box at a time — filtering the
 * items already priced, or searching the catalog to add more. Switches to
 * the Add-items side; safe to call when it is already showing.
 */
export async function openAddItemsPanel(page: Page): Promise<void> {
  const search = page.getByLabel('Search items to add')
  if (await search.isVisible().catch(() => false)) return
  await page.getByRole('button', { name: 'Add items' }).click()
  await expect(search).toBeVisible({ timeout: 10_000 })
}

export async function findPriceListIdByName(
  request: APIRequestContext,
  name: string
): Promise<string> {
  const res = await request.get(`/api/inventory/price-lists?search=${encodeURIComponent(name)}`)
  const body = await res.json()
  const list = (Array.isArray(body) ? body : []) as { id: string; name: string }[]
  const match = list.find((p) => p.name === name)
  if (!match) throw new Error(`findPriceListIdByName: no price list found with name "${name}"`)
  return match.id
}

/**
 * Self-heal sweep: deactivates any leftover Price List whose name starts
 * with `namePrefix` — same rationale as sweepE2ECustomers, for a prior run
 * of these specs that got interrupted before reaching its own cleanup.
 * There's no hard-delete endpoint for price lists (DELETE only deactivates),
 * so this is the closest to a real cleanup this entity supports.
 */
export async function sweepE2EPriceLists(
  request: APIRequestContext,
  namePrefix: string
): Promise<void> {
  const res = await request.get(
    `/api/inventory/price-lists?search=${encodeURIComponent(namePrefix)}`
  )
  if (!res.ok()) return
  const body = await res.json()
  const list = (Array.isArray(body) ? body : []) as { id: string; name: string }[]
  const matches = list.filter((p) => p.name?.startsWith(namePrefix))
  for (const p of matches) {
    await request.delete(`/api/inventory/price-lists/${p.id}`).catch(() => {})
  }
}

/**
 * Self-heal sweep: hard-deletes any leftover PriceUseType whose name starts
 * with `namePrefix` — same rationale as sweepE2EPriceLists. Unlike price
 * lists, DELETE here is a real delete (no soft-deactivate), so this is a
 * genuine cleanup, not just a status change.
 */
export async function sweepE2EPriceUseTypes(
  request: APIRequestContext,
  namePrefix: string
): Promise<void> {
  const res = await request.get('/api/inventory/price-use-types')
  if (!res.ok()) return
  const body = await res.json()
  const list = (Array.isArray(body) ? body : []) as { id: string; name: string }[]
  const matches = list.filter((t) => t.name?.startsWith(namePrefix))
  for (const t of matches) {
    await request.delete(`/api/inventory/price-use-types/${t.id}`).catch(() => {})
  }
}

export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await gotoReady(page, '/login')
  // Re-fills on every retry, not just once up front: a hydration reconciliation
  // can silently wipe fields *after* fillAllStable's own verification passes
  // but *before* the click lands (same race fillAllStable's own docstring
  // describes) — retrying fill+click together is the only way to close it.
  //
  // The success check must not false-positive on /login?email=...&password=...
  // — if the login form's React submit handler hasn't (re)attached yet when
  // the click fires (e.g. right after a mid-test clearCookies() invalidates
  // the SPA's auth context), the browser falls back to native HTML form
  // submission (default GET), landing back on /login with the credentials
  // leaked into the query string. A plain `not.toHaveURL('/login')` treats
  // that as a successful navigation away from the login page (the string
  // isn't an exact match), when the login API was never actually called —
  // every action after this silently runs unauthenticated. Matching against
  // a regex that also catches the query-string-suffixed form closes that.
  await expect(async () => {
    await fillAllStable([
      { locator: page.locator('#email'), value: email },
      { locator: page.locator('#password'), value: password },
    ])
    await page.click('button[type="submit"]')
    await expect(page).not.toHaveURL(/\/login(\?|$)/, { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/**
 * Picks an option out of a `SearchableSelect` combobox by its placeholder.
 *
 * Scenario 50 — several Inventory forms replaced native `<select>` elements
 * with this type-ahead combobox (a div + input + a button list), so specs
 * that reached for `locator('select').selectOption(...)` now time out against
 * an element that no longer exists. Options carry
 * `data-testid="searchable-select-option"`; only the open dropdown's options
 * are in the DOM, so indexing is scoped to the combobox just clicked.
 */
export async function pickComboboxOption(
  page: Page,
  placeholder: string,
  index = 0
): Promise<string> {
  const input = page.getByPlaceholder(placeholder)
  await expect(input).toBeVisible({ timeout: 10_000 })
  await input.click()

  const option = page.getByTestId('searchable-select-option').nth(index)
  await expect(option).toBeVisible({ timeout: 10_000 })
  const label = (await option.innerText()).trim()
  await option.click()
  return label
}

/**
 * A branch warehouse that genuinely holds transferable stock of one active
 * item, plus that item's SKU — for specs that raise a Stock Transfer through
 * the UI. Picking "the first source and the first item" asked for stock the
 * source didn't have once the test database stopped seeding every item
 * everywhere ("Not enough stock. Available: 0" at submit).
 *
 * `sourceName` is the label the From picker shows (the branch's name).
 */
export async function findStockedTransferSource(
  request: APIRequestContext,
  opts: { serialTracked: boolean }
): Promise<{ sourceName: string; sku: string }> {
  const json = async (url: string, params?: Record<string, string>) =>
    ((await (await request.get(url, { params })).json()).data ?? []) as Record<string, unknown>[]

  const items = (await json('/api/inventory/items', { limit: '500', lifecycle: 'active' })) as {
    id: string
    sku: string
    isSerialTracked: boolean
    isService?: boolean
  }[]
  const wanted = new Map(
    items
      .filter((i) => i.isSerialTracked === opts.serialTracked && !i.isService)
      .map((i) => [i.id, i])
  )
  const warehouses = (await json('/api/inventory/warehouses', {
    limit: '200',
    status: 'active',
  })) as { id: string; name: string; branchId: string | null; branch?: { name: string } | null }[]

  for (const w of warehouses.filter((x) => x.branchId)) {
    const sourceName = w.branch?.name ?? w.name
    if (opts.serialTracked) {
      const serials = (await json('/api/inventory/serial-numbers', {
        warehouseId: w.id,
        status: 'in_stock',
        freeForTransfer: 'true',
        limit: '200',
      })) as { itemId: string }[]
      const hit = serials.find((sn) => wanted.has(sn.itemId))
      if (hit) return { sourceName, sku: wanted.get(hit.itemId)!.sku }
    }
  }
  if (!opts.serialTracked) {
    // Candidates from the balances list (stock somewhere at a branch), each
    // confirmed with the same lookup the form's own availability check uses
    // (the cross-branch stock read) — the two can disagree, and the form's
    // is the one that decides whether Submit goes through.
    const branchNames = new Map(
      warehouses.filter((w) => w.branchId).map((w) => [w.id, w.branch?.name ?? w.name])
    )
    const balances = (await json('/api/inventory/stock/balances', { limit: '200' })) as {
      item?: { id: string; sku: string } | null
      warehouse?: { id: string } | null
      availableQty: number | string
    }[]
    const seen = new Set<string>()
    for (const b of balances) {
      const itemId = b.item?.id
      if (!itemId || seen.has(itemId) || Number(b.availableQty) <= 0) continue
      if (!branchNames.has(b.warehouse?.id ?? '')) continue
      seen.add(itemId)
      const detail = await (await request.get(`/api/inventory/items/${itemId}`)).json()
      if (detail.isSerialTracked || detail.isService) continue
      const res = await request.get(`/api/pos/transactions/items/cross-branch-stock/${itemId}`)
      if (!res.ok()) continue
      const body = await res.json()
      const rows = (Array.isArray(body) ? body : (body.data ?? [])) as {
        warehouse: { id: string }
        availableQty: number | string
      }[]
      const hit = rows.find((r) => branchNames.has(r.warehouse.id) && Number(r.availableQty) > 0)
      if (hit) return { sourceName: branchNames.get(hit.warehouse.id)!, sku: b.item!.sku }
    }
  }
  throw new Error(
    `no branch holds a free ${opts.serialTracked ? 'serial-tracked' : 'bulk'} item in this database`
  )
}

/** Picks the From branch by name (exact option label), not by list position. */
export async function pickTransferSource(page: Page, sourceName: string): Promise<void> {
  const input = page.getByPlaceholder('Search source branch…')
  await expect(input).toBeVisible({ timeout: 10_000 })
  await input.click()
  await input.fill(sourceName)
  const escaped = sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const option = page
    .getByTestId('searchable-select-option')
    .filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) })
    .first()
  await expect(option).toBeVisible({ timeout: 10_000 })
  await option.click()
}

/**
 * Checkout asks which cashier session a sale is for before the cart opens,
 * and never picks one itself, not even the only one open (2026-11-16). Picks
 * the first listed session whose card matches `match` (a branch name, a
 * terminal code, a cashier's name), or the first listed when none is given,
 * and confirms when it belongs to another cashier. Returns once the picked
 * session shows in the top bar, i.e. the cart is open.
 *
 * Retried as a unit: a click that lands before hydration does nothing.
 */
export async function pickCheckoutSession(page: Page, match?: string | RegExp): Promise<void> {
  const picker = page.getByTestId('checkout-session-picker')
  const active = page.getByTestId('checkout-active-session')
  await expect(picker.or(active)).toBeVisible({ timeout: 30_000 })
  let options = picker.getByTestId('checkout-session-option')
  if (match) options = options.filter({ hasText: match })
  await expect(async () => {
    if (await picker.isVisible()) {
      const confirm = picker.getByRole('button', { name: 'Use this session' })
      if (await confirm.isVisible()) await confirm.click({ timeout: 3_000 })
      else await options.first().click({ timeout: 3_000 })
    }
    await expect(active).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 30_000 })
}

/**
 * Open a SearchCombobox (it is a button while closed), type into it, pick the
 * result that names `optionText`, and check the closed box now shows `label`.
 * For a picker that searches on the server — the record may be anywhere in a
 * table far longer than any page.
 */
export async function pickFromSearchCombobox(
  page: Page,
  placeholder: string,
  query: string,
  optionText: string,
  label: string
): Promise<void> {
  // Found by its visible text: a labelled field names the button by its label
  // ("Item *"), not by the placeholder it shows.
  const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await page
    .locator('button')
    .filter({ hasText: new RegExp(`^\\s*${escaped(placeholder)}\\s*$`) })
    .first()
    .click()
  await page.getByPlaceholder(placeholder).fill(query)
  const option = page.getByTestId('search-combobox-option').filter({ hasText: optionText }).first()
  await expect(option).toBeVisible({ timeout: 20_000 })
  await option.click()
  await expect(page.locator('button', { hasText: label }).first()).toBeVisible()
}

/**
 * Docket #111 — opens a POS session on the named branch's terminal when none is
 * open there, so a checkout spec can start on a database that has none. Returns
 * the session it opened (close it with closeSessionOpenedBySpec when done), or
 * null when one was already open — that one is left alone.
 */
export async function openSessionIfNone(page: Page, branchName: string): Promise<string | null> {
  const branches = ((await (await page.request.get('/api/branches?limit=200')).json()).data ??
    []) as { id: string; name: string }[]
  const branch = branches.find((b) => b.name === branchName)
  expect(branch, `${branchName} branch`).toBeTruthy()
  const terminals = (await (
    await page.request.get('/api/pos/terminals', { params: { branchId: branch!.id } })
  ).json()) as { id: string; status: string }[]
  const terminal = terminals.find((t) => t.status === 'active') ?? terminals[0]
  const open = (await (
    await page.request.get('/api/pos/sessions', {
      params: { terminalId: terminal.id, status: 'open' },
    })
  ).json()) as { id: string }[]
  if (open.length > 0) return null
  const res = await page.request.post('/api/pos/sessions/open', {
    data: { terminalId: terminal.id, openingCash: 1000 },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return ((await res.json()) as { id: string }).id
}

/** Closes a session openSessionIfNone opened, so a run leaves none behind. */
export async function closeSessionOpenedBySpec(
  page: Page,
  sessionId: string | null
): Promise<void> {
  if (!sessionId) return
  await page.request.post(`/api/pos/sessions/${sessionId}/close`, {
    data: { declaredClosingCash: 1000 },
  })
}
