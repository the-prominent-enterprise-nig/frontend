# Scenario 88 — Docket #116: CR-BR default price, CRM → credit application, override on the credit application, penalty out of Due

Source: NIG Docket #116 (filed by NIG 2026-12-02, Urgent, assigned to Kian, "All issues written above must be resolved
before training"). Our questions were posted on the ticket 2026-12-02 9:42 PM; NIG answered 2026-12-07 9:03 AM.

Branch `feat/docket-116-default-price-override-penalty` in both repos, branched off `development` on 2026-12-07
(BE 1965cde1, FE 0b53b640). Worktrees `NIG/backend/backend-docket-116` and `NIG/frontend/frontend-docket-116`.

## Decisions (Kian, 2026-12-07)

1. **D1:** "lowest price" counts **in-house price uses only**. Third-party financing (SSC, TONIK, SKYRO, credit card)
   and the SPLIT types are left out.
2. **D3:** only a **draft** application follows a CRM edit. Submitted and every later status keep their own copy.
   The profile boxes follow; references and co-makers don't.
3. **D4:** a credit application's override price **carries to checkout**. It shows in the Price Override Log with a
   credit-application flag, and the application's activity shows who set it.
4. **D5:** the ledger gets **two new columns**, Penalty and a running Penalty Balance, on system-made and uploaded
   accounts, on screen and in print.

## What the client asked for

The ticket, as written (branch staff):

1. "When I check out or create credit application, the default price must be CRBR not WIP."
2. "When I update data it must be carried over to all modules … If you update data in CRM it will automatically
   update in credit application."
3. "Override Price must be open to all purchase methods."
4. "DO NOT include the penalty in DUE and OUTSTANDING. It will be reflected in Penalty and Penalty Balance but not in
   DUE and OUTSTANDING." (added by NIG at 3:12 PM)

NIG's answers to our questions (2026-12-07):

- **Item 1:** when an item has no CR-BR price, show the **lowest** price it has (e.g. PROMO or ZI), **not** WIP.
- **Item 2:** a CRM edit updates the credit application **only while it isn't filled up or approved**. A filled-up
  application keeps its own copy (e.g. its own address).
- **Item 3:** yes, the credit application gets a price override, like the current one at checkout. It needs **no
  approval**, but it must show in the log.
- **Item 4:** needed no question; the ticket says where the penalty goes.

## Current state on development (verified 2026-12-07)

### 1. Default price use is WIP

- Checkout: every new sale line starts on WIP — `priceUseTypes.find((t) => t.name === 'WIP')` in `addToCart`
  (FE `pos/checkout/page.tsx` ~4171).
- Credit application: `CreditApplicationFinancingFields.tsx` ~158 falls back to `wipTypeId` and writes it into the
  form when no price use is picked.
- Backend: `PriceListsService.resolveWipPriceUseTypeId` (~975) feeds `resolveDefaultPriceListItem`,
  `resolveDefaultSellingPrice` and `resolveDefaultSellingPricesBulk`. These drive the POS catalog preview price
  (`catalog.service.ts`), reservations (`sku-reservations.service.ts`), `pos-inventory.service.ts`,
  `service-drafts.service.ts` and a credit application with no price use (`credit-application.service.ts` ~290–330;
  the DTO text at `credit-application.dto.ts:318` still says "Defaults to the WIP price use").
- Live (2026-12-02): CR-BR has prices for 1,679 items and WIP for 1,802. 141 items have WIP but no CR-BR, and 26 of
  those have a real price (Sharp/Koppel aircons, 3E bedbox). Those are the items the "lowest price" fallback is for.
- Jovs's Docket #92 split price uses (rules on `PriceUseType`, `src/pos/price-use-rules.util.ts`) are on
  development. A "lowest price" pick could land on a SPLIT type with payment/term limits (see decision D1).

### 2. CRM edits and the credit application

- Chloe's FE #400 (`0ee718d8`, development 2026-12-03): the form reads the applicant fresh from CRM every time it opens
  and when the tab is focused again. It moves only boxes nobody typed in, and on submit saves only the boxes the user
  changed. So a **new** application, or one opened again, shows the CRM edit.
- **Gap:** an application already saved keeps its own copies (`applicantAddress`/barangay, related people,
  references, TMI). A CRM edit does not reach a saved **draft**. This is by design since the client's Oct 15 request
  that editing an application must not touch CRM; it is the reverse direction (CRM → application) that is missing.
  Live 2026-12-02: 18 of 54 applications have an address different from CRM (e.g. KENNETH CAHILIG CA-20261201-0003).
- Statuses: `draft`, `submitted`, `under_investigation`, `pending_approval`, `approved`, `partially_approved`,
  `declined`, `cancelled`.

### 3. Price override

- Checkout: "Override price" is offered on any resolved line that isn't a promo-tagged line, whatever the purchase
  method. Only offline mode disables it (`page.tsx` ~8055–8120). So the till side is already open to all purchase
  methods.
- Credit application: **no override**. `CreditApplicationItem.priceOverridden` is only a yes/no copied from the till
  cart ("Price overridden at the till — this application may take a ₱0 down payment",
  `CreditApplicationItemFields.tsx` ~249). The price itself is not stored: "the application is still priced from the
  price list, and only that" (schema comment on `priceOverridden`).
- Log: the Price Override Log (`/pos/override-review`, BE `override-review.service.ts`) lists overridden sale lines
  with flags for end-of-day review (Scenario 71).

### 4. Penalty inside Due and Outstanding

- `buildLedgerRows` (BE `installment-account.service.ts` ~531) adds the pending penalty into both columns:
  `due: dueOf(...) + penalty`, `outstanding: outstanding + penalty`. Each pending penalty comes from a schedule line
  that is 15+ days late (~3830–3860). A collected penalty becomes its own "Late Penalty" debit row (~3900–3953).
- Uploaded accounts: Chloe's `cf2e43ab` (2026-11-23, Docket #89) put a post-cut-off penalty back into Due and
  Outstanding "like a system-made plan's". The sheet's own penalty stays outside (a reference row; `penaltyPaid`).
- The page header already leaves the penalty out: `penaltyInDue: false`, "excl. penalty", and a "Penalty balance"
  row (`ExistingAccountLedger.tsx` ~579–598; BE ~4109–4117, ~4191–4222, ~4300).
- The ledger table has **no Penalty column**: Date / Ref / Inst. / Description / (Scheme) / Debit / Credit / Due /
  Outstanding (`LedgerParts.tsx` ~196–206, `ExistingAccountLedger.tsx` ~759–768).
- Live 2026-12-02: 3266CHBT Jalapa (Barotac Nuevo) MI 855, penalty 42.75 → Due 897.75 / 1,752.75 and Outstanding
  5,172.75 (should read 855 / 1,710 and 5,130). The same happens on 020440CHB, 13945CHH, 54700CHSC and 43383CHR.
- Our uncommitted Docket #89 work (`backend-/frontend-ledger-penalty`, 30 commits behind main) has the same "penalty
  outside Due" rule plus a bigger rule change (5% of the whole Due, automatic posting). We take only the
  "outside Due and Outstanding" part here, as reference, not the rest.

## Open decisions

- **D1 (item 1): "Lowest price" among which price uses?**
  - (a) Every price use that prices the item.
  - (b) In-house only: leave out third-party financing (SSC, TONIK, SKYRO, credit card) and the SPLIT types, whose
    payment and term rules could block the sale.
  - Recommended: (b), checked against what checkout can actually sell under the purchase method.
- **D2 (item 1): Where does the default apply?** Checkout new lines, the credit application, and the backend default
  price (catalog preview, reservations, service drafts). Recommended: all of them, so the preview price matches the
  line price.
- **D3 (item 2): What does "filled up" mean?**
  - (a) Submitted: a `draft` follows CRM, `submitted` and later keep their own copy.
  - (b) Only `approved`/`partially_approved` keep their copy.
  - Recommended: (a).
  - Fields: name, phone, address/barangay, birth date and the other Customer Profile boxes CRM holds. Not
    references or co-makers.
- **D4 (item 3): Does the credit application's override price carry to checkout?** When the cashier loads the
  approved application, the line should take that price as an override. Recommended: yes, with the same permission
  as the checkout override.
  - "Shown in the log" = the Price Override Log (a flag such as "Overridden on credit application") plus the
    application's own activity trail.
- **D5 (item 4): Penalty column.** Add a Penalty column and a running Penalty Balance column to the ledger table, or
  keep the penalty only in the header's "Penalty balance" row? Recommended: add both columns, matching the ticket's
  words, for system-made and uploaded accounts alike.

## Closing the gaps (one part at a time; each part tested and confirmed before the next)

### Part 1 — Penalty out of Due and Outstanding (BE + FE)

- `buildLedgerRows`: Due and Outstanding stop adding the pending penalty. A collected "Late Penalty" row and the part
  of a payment that paid it do not move them either (the same idea as `penaltyPaid`).
- Ledger table: Penalty and Penalty Balance columns (D5), on system-made and uploaded accounts, on screen and in
  print/export.
- Check the places that read `row.penalty` or the last row's Outstanding: the CRM customer total, aging, the
  account list, Collections' amount due and the close-out. The header already leaves the penalty out.
- Tests: ledger unit specs (system-made + uploaded), the 3266CHBT-shaped case (855 / 1,710 / 5,130 with penalty
  42.75 in its own column), e2e on the customer ledger.

### Part 2 — CR-BR default with lowest-price fallback (BE + FE)

- Backend: replace `resolveWipPriceUseTypeId` with a default resolver: CR-BR when the item has a CR-BR price,
  otherwise the price use giving the lowest price (D1). Use it in every default-price caller (D2) and update the DTO
  wording.
- Checkout: a new line starts on that price use, per item.
- Credit application: the same default per item.
- Tests: an item with CR-BR, an item with only WIP + PROMO (→ the lower), an item with WIP only (→ WIP, as the only
  and lowest price), unit + e2e.

### Part 3 — Override price on the credit application (BE + FE)

- Migration: `CreditApplicationItem.overridePrice Decimal?`, plus who set it and when. _(Superseded 2026-12-09: the
  price is Chloe's #105 `customPrice`; we add only who/when and the reason/note. See the log.)_
- Form: an "Override price" action per item, same dialog and permission as checkout, no approval. The item's amount,
  DP and monthly use it. It also unlocks ₱0 down, as `priceOverridden` does today.
- Checkout: loading the application puts the override on the line (D4). The Price Override Log shows it with a
  credit-application flag, and the application's activity shows who set it.
- Tests: unit + e2e (override on the form → amounts → checkout line → log).

### Part 4 — A CRM edit reaches unfilled credit applications (BE, small FE)

- On a CRM customer update, copy the changed profile fields to that customer's applications still in the editable
  status (D3). Leave submitted/approved ones untouched.
- Tests: edit in CRM → the draft shows it; a submitted one does not.

## Coordination

- Ledger: Chloe (`cf2e43ab`, uploaded accounts) and Karms (#363, ledger). Part 1 changes what Chloe set there.
- Price use: Jovs (Docket #92 split price uses, on development). Part 2 must respect its rules.
- Credit application: Chloe's FE #400 (applicant read fresh). Part 4 builds on it.

## Implementation Log

- 2026-12-07 — Plan written; worktrees and branch created off development.
- 2026-12-07 — Part 1 built (uncommitted), waiting for manual test:
  - BE `buildLedgerRows`: Due and Outstanding never carry a penalty. New row fields `penaltyCharge` (Late Penalty
    / Sheet penalty rows), `penaltyPaid` (penalty part of a payment or close-out memo) and a running
    `penaltyBalance`; `penalty` is gone from `LedgerRow`. `ledgerOutstanding()` feeds the customer ledger's
    Outstanding; customer totals gain `penaltyBalance`.
  - Pending penalties are dated when they become chargeable (due + 15), as their rows are. A return or
    repossession on an earlier day owes none of that month's penalty (it used to count from the due date).
  - Return and repossession memos keep their amounts but mark the penalty part as `penaltyPaid`, so Outstanding
    and Penalty Balance both close at 0.
  - FE: Penalty and Penalty Bal. columns on both ledger tables (system-made / customer ledger and Existing
    customer ledger) and both printouts.
  - Tests: new `penalty-outside-due.spec.ts` (7, incl. the 3266CHBT case); 548 ledger/customer/credit-memo unit
    specs pass. `installment-account-customer-ledger.e2e-spec`: 27/29; the 2 failures fail the same way on plain
    development (ordering and Ref checks). FE e2e `existing-customer-ledger.spec.ts`: the new penalty checks pass;
    the spec still stops at an older "Installments with balance" label check (fails before #116 too). Its month
    count was updated to the month-start Bill rule (131e09c5).
  - Localhost runs on the test DB (user's choice B). FE e2e must be pointed at it:
    `E2E_BASE_URL=http://localhost:3000 E2E_BACKEND_PORT=3001 E2E_FRONTEND_PORT=3000`, otherwise Playwright
    reuses whatever already serves :3010/:3011 (on 2026-12-07, the #117 customer-form worktrees).
- 2026-12-07 — Part 2 built (uncommitted), waiting for manual test:
  - BE `default-price-use.util.ts` (pure rule) + `PriceListsService.resolveDefaultPricesBulk` /
    `resolveDefaultPriceUseForAll`: CR-BR when it prices the item, else the lowest of the active, unrestricted
    in-house price uses. SSC (Special Spot Cash, cash-only), CREDIT CARD, TONIK, SKYRO and SPLIT / ruled price uses
    never count. Every former WIP default (catalog preview, reservations, POS stock, service drafts, a credit
    application with no price use) goes through it.
  - `GET /pos/catalog` sends `defaultPriceUseTypeId` per item; new `POST /pos/catalog/default-price-use` gives a
    credit application its one shared default.
  - FE checkout: a new line starts on the item's default (CR-BR when the catalog has none). Credit application:
    starts on CR-BR and follows the items to the shared default, until the user picks a Price Use.
  - Tests: `default-price-use.util.spec.ts` (6), catalog spec updated; BE e2e `docket-116-default-price-use` 3/3;
    FE e2e `docket-116-default-price-use.spec.ts` 4/4. `pos-price-use` and `pos-credit-application-fmi` e2e each
    have 1 failure that fails the same way on plain development.
  - Manual run on localhost (driven in the browser, 2026-12-07) found checkout still starting every line on CR-BR:
    `lookupPosCatalogItems` maps catalog rows through a field whitelist that dropped `defaultPriceUseTypeId`.
    Fixed; re-checked: TN-ITEM-0590 → CR-BR ₱3,880, TN-ITEM-2198 → WIP ₱1,431. Credit application: CR-BR → WIP
    on swapping to TN-ITEM-2198; a hand-picked PROMO stays when the item changes back. No FE e2e covers the
    checkout line (serial items need a branch with stock); the credit-application spec does not go through that
    whitelist.
- 2026-12-07 — Part 3 built (uncommitted), waiting for manual test:
  - Migration `20261207120000_credit_application_price_override` (additive): `CreditApplicationItem.overridePrice`
    / `overrideById` / `overriddenAt`, `CreditApplication.overrideReasonId` (→ PosOverrideReason) / `overrideNote`.
    Applied to the local test DB.
  - BE: an item's `overridePrice` values it instead of the price list (rate card off), may stand in for an
    unpriced item, unlocks ₱0 down. Needs a reason (checkout's list) + note; no approval, no permission beyond
    creating/editing the application (as checkout). Update: number records, null clears, omitted keeps (who/when
    kept for an unchanged price); reason/note cleared with the last override. `priceOverridden` stays the till's
    flag only. Audit log snapshot carries `priceOverrides` + reason/note.
  - Sale: a line whose override equals the consumed application's typed price gets flag `credit_app_price`; the
    Price Override Log row carries `creditAppPrice` (application no., price, who typed it).
  - FE: per-item "Override price" (Change / Remove) on the new form and the edit modal; reason + note block while
    any item is overridden; financing totals use the typed price and drop the card; detail page badge + reason;
    checkout applies the typed price to the line and pre-fills the sale's reason/note; log chip "Price from
    credit app" + "Price set on CA-… by …".
  - Tests: BE e2e `docket-116-credit-app-override` 6/6, `credit-application-financing` 59/59; unit flag spec
    (17); FE e2e `docket-116-credit-app-override.spec.ts` 2/2, `credit-application-zero-down-override` 6/6,
    `docket-116-default-price-use` 4/4. Not covered by a test: the checkout carry-over and the log row of a
    completed sale (needs an approved application and a unit in stock).
  - Manual run driven in the browser (2026-12-07), all six steps passed on CA-20261207-0008 (AMW25 overridden to
    ₱1,500, ₱0 down, reason "Loyal customer"; Remove override → back to CR-BR ₱3,880, card DP ₱1,360, reason
    cleared). Removed the "(estimated ₱…)" suffix and the editor's prefill: both used the flat catalog price
    (₱4,230), not the price-list price.
- 2026-12-09 — Part 4 built (uncommitted), waiting for manual test:
  - Re-check: name, phone, birthday and the rest of the applicant are read live from the customer, so they already
    follow CRM. The only copies an application keeps are `applicantAddress` / `applicantBarangayCode`.
  - BE `src/credit/services/draft-applicant-sync.util.ts`: when a customer's address or barangay changes, copy it
    onto that customer's DRAFT applications (D3); submitted and later keep theirs; an edit that leaves the address
    alone touches nothing. Called from CRM `CustomerService.update` (POS's customer edit goes through it) and
    Accounting `CustomersService.update`. References, related people, co-makers untouched. No FE change: the
    detail page already shows the application's own address.
  - Tests: unit `draft-applicant-sync.util.spec.ts` (3); BE e2e `docket-116-crm-to-draft-application` 4/4 (CRM,
    POS, Accounting, phone-only edit); FE e2e `docket-116-crm-to-draft-application.spec.ts` 1/1; customer + credit
    unit specs 71/71.
  - Manual run driven in the browser (2026-12-09): DOCKET116 PENALTY TEST's address edited in CRM › Customers ›
    Edit → draft CA-20261207-0008 shows the new address; CA-20261209-0002 (submitted, auto-approved for the
    owner) keeps "Brgy. Test, Ajuy, Iloilo".
- 2026-12-09 — Edge cases (user asked), all parts:
  - Added tests: Part 1 — sheet-penalty paydown on the Penalty Bal. column, two plans on one customer ledger,
    partial return keeps the penalty owed. Part 2 — SSC-only item (no default), cheaper price on a SPLIT/ruled or
    inactive use (never picked), branch-only CR-BR list, no common use for a set (no shared default). Part 3 — two
    overrides (reason kept until the last is removed), switched-off reason, 0 / negative / 3-decimal price, DP
    above the typed total, Price Use change keeps the override. Part 4 — several drafts, cancelled untouched,
    barangay-only change, cleared address. Totals: BE e2e default-price-use 7/7, credit-app-override 11/11,
    crm-to-draft 7/7; related unit suites 1,035/1,035.
  - Browser run (2026-12-09): two items with different defaults → shared WIP ₱5,661; two overrides → reason kept
    until both removed; changing an overridden item clears it; a ₱2,100 collection with ₱100 penalty on D116-PEN-1
    (taken at Bago — Ajuy had no open session) shows Credit 2,100, Outstanding −2,000, Penalty −100, Penalty Bal.
    0, cards agree; two drafts follow a CRM edit, the approved one keeps its address.
  - User's change: the override reason/note card now sits above "+ Add another item" (it read as belonging to a
    new item when below it).
  - Known, not changed: a penalty paid beyond the sheet's own figure would take the row's Penalty Bal. below zero
    while the card floors at 0 (Collections does not cap penalty cash on development).
- 2026-12-09 — User found two pills ("Price overridden" + "Override price") and two amber notes on an application
  overridden at the till and again on the form; UI felt messy. Cause: checkout handed the cart's override over as a
  flag only, so the application re-priced from the list and had to be overridden a second time. Fixed:
  - Checkout's handoff now carries the overridden line's price as `overridePrice`, and the sale's reason/note as
    `overrideReasonId` / `overrideNote` — the application arrives already overridden.
  - One "Price overridden" pill on the detail page whichever way it was overridden (tooltip says which).
  - Item block: one price row (price, "Overridden" / "Overridden at the till" tag, struck list price, Change ·
    Remove override, "may take ₱0 down" hint) replaces the Estimated amount box + override line + till note.
    Reason card: neutral, "Why was the price overridden?", Reason and Note side by side.
  - Tests: FE e2e docket-116-credit-app-override 4/4 (new OV-F03: till override arrives filled in, reason too),
    credit-application-zero-down-override 6/6, credit-application-zero-down-business 9/9. Checked on screen on
    CA-20261207-0005.
  - Follow-up (user): "Remove override" left "Overridden at the till" behind (and ₱0 down on a list price). It now
    clears the till flag too (saved as `priceOverridden: false`); a till-only item (older draft, no price) gets its
    own "Remove override". Checked on CA-20261207-0005 (not saved); OV-F03 asserts it.
  - Layout (user): price, tag and the ₱0-down line sit on the left beside "Price" (no fixed label column); the
    "Why was the price overridden?" block sits inside the item, right under its price row and above Unit (serial) —
    under the first overridden item only, as one reason covers the application.
  - Wording (user: the people using it are not technical): "Choose why the price was changed." / "Write a short
    note about the price change." / "That reason can no longer be used. Please choose another one." — the same on
    the form and from the server. The edit modal's error summary printed each error as "fieldName: message"
    (e.g. "overrideReasonId: …") for every field; it now shows the message alone, each once.
  - Note: the decision question (D1) called SSC third-party; it is Special Spot Cash (in-house, cash only). It is
    still left out of the fallback.
- 2026-12-09 — Committed (BE bf38b413, FE 2c0d2cc2), then merged `development`. Development had Chloe's **#105**
  (custom price on the credit application), which does the same job as our Part 3 override. User chose **Chloe's as
  the base**:
  - Kept from #105: `CreditApplicationItem.customPrice`, `CreditApplication.manualMonthlyInstallment` (typed monthly),
    the form's `overridePrice` (boolean) + `customPrice` fields, and her checkout handoff (`_utils/application-price.ts`).
  - Dropped from ours: our own `overridePrice` column and field, and her `CreditApplicationPriceOverrideField` (our
    one price row drives her fields instead).
  - Kept from ours, on top of #105: reason + note (required with any typed price, plain-word messages), who/when per
    item (kept while the price is unchanged), the audit-log snapshot (`priceOverrides`, reason, note), the
    `credit_app_price` flag / "Price from credit app" in the Price Override Log, one pill, Remove override clearing
    the till flag too. Parts 1, 2 and 4 unchanged.
  - Migration replaced: `20261207120000_credit_application_price_override` became
    `20261209120000_credit_application_override_reason` (who/when on items, reason/note on the application; all
    nullable, no backfill). On the local test DB the old one was undone and marked rolled back first.
  - Chloe's tests adapted: her financing e2e sends a reason with an override (69/69); her `credit-application-custom-
price` spec picks a reason/note and finds the Price Use dropdown by test id `price-use-select` (new optional
    `testId` on the shared Select), since it no longer always starts on WIP (8/8).
  - Bug found by her spec: the shared-default lookup could answer after the user had picked a Price Use and replace
    it. Fixed: the answer is dropped when the field no longer holds the form's own pick.
  - Checks: BE type-check, lint, format, build, unit 4,234/4,234; our BE e2e 11/11, 7/7, 7/7; FE type-check, lint,
    format; FE e2e docket-116 specs, zero-down override 6/6, zero-down business 9/9.
  - Merge commits BE 78aa4de1, FE 744268c8. PRs vs development: **BE #407, FE #428**, manual test steps posted as a
    comment on both.
- 2026-12-10 — Merged `development` again (BE eccc7baa, FE 0fe3e52a); no conflicts. Brought in Docket #92's
  follow-up (#415: typed terms on every price use, so a typed monthly is offered on any Price Use once a price is
  overridden and checkout keeps it), Transactions' Branch/Caravan picker (#427) and the BE transfer-number fix (#405).
  Files touched on both sides (FE `CreditApplicationFinancingFields.tsx`, checkout `page.tsx`, `pos-actions.ts`)
  merged on their own; nothing to change on ours. BE type-check, lint, format, unit 4,241/4,241; FE type-check, lint,
  format pass. Pushed; #407 / #428 updated.
- 2026-12-10 — Checked that replacing Chloe's "Override price" checkbox / "Custom price" box with our price row lost
  nothing: her fields, typed monthly and checkout handoff are unchanged; the till override still shows (one tag),
  still allows ₱0 down, and can now be removed. Her checkbox also set the till flag; our row does not, so we checked
  that a typed price alone allows ₱0 down. The server stores a typed price as overridden on create and edit. New BE
  e2e `OV-04b` (create with no till flag, edit as the form sends it, down-payment-only edit): override suite 12/12.
