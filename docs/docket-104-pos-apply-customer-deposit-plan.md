# Docket #104 — Apply a customer's deposit at POS Checkout

Source: NIG docket ticket #104 (filed by NIG 2026-11-26, raised to **Urgent** 2026-12-01, assigned
to Kian). Branch `feat/docket-104-pos-apply-customer-deposit` in both repos, cut from `development`
(BE `b818a9b5`, FE `49c8110a`).

> "Part of branch level operations … we can't go through in a POS, and we don't like to use override
> every time there is a transaction need to apply the customer deposit." — NIG, 2026-12-01

## What NIG wants (plain words)

A customer pays a deposit ahead of time (recorded as a New Receipt → Customer Deposit). When that
customer later buys, the cashier uses the deposit as payment at Checkout instead of collecting cash
again.

- **Cash sale:** the deposit pays the sale, up to the sale total.
- **In-house installment:** the deposit pays the down payment, up to the DP.
- Deposit smaller than the amount due → the whole deposit is used, the rest is paid by Cash or Card.
- Never more than the amount due. What's left stays unapplied; only HO/AR apply it later (Docket #91,
  already built).
- It is not new cash: no Cash on Hand entry, not in the cashier's drawer count, not on the Daily
  Collection Report.
- Void/cancel → the deposit returns to unapplied and the entry is reversed.

Mockups (ticket attachments 51 and 52; the linked claude.ai artifact is not shared with us, the PNGs are
the same two screens):

| Screen                | Shows                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer card         | Green box "Customer deposit available ₱21,510.00 · Received Nov 25, 2026 · unapplied · Cashier can use up to the down payment only"                                                                     |
| Payment (installment) | Under "Down Payment (₱2,280.00)", beside Cash and Debit/Credit Card: **Apply Customer Deposit · ₱2,280.00**; Limit ₱2,280 · Applied ₱2,280 · Deposit balance after sale ₱19,230; Still to collect ₱0.00 |
| Payment (cash)        | "Payment (₱10,870.00)": same button capped at the sale total; Deposit balance after sale ₱10,640                                                                                                        |
| Footer                | "Total due now ₱0.00 · Down payment covered by deposit / Sale covered by deposit · sale total ₱10,870.00" and **Complete sale and issue invoice**                                                       |

GL asked for:

| Sale                        | Entry                                                                    |
| --------------------------- | ------------------------------------------------------------------------ |
| Installment DP ₱2,280       | Dr Customer Deposits 2,280 / Cr Accounts Receivable – Individual 2,280   |
| Cash sale ₱10,870 (VATable) | Dr Customer Deposits 10,870 / Cr Sales 9,705.36 / Cr Output VAT 1,164.64 |

Each entry references the deposit record, the invoice number, the customer, the branch and the user.
The customer's deposit ledger shows received, applied and remaining.

## Decisions

| #   | Topic                                 | Decision                                                                                                                                    | Status             |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| D1  | Which sales                           | Cash sale and **In-house installment DP** only. Not TPF, Charge, X-Deal, Reserve                                                            | Ticket says so     |
| D2  | Which deposits fund it                | **Customer Deposits** from New Receipt (`customer_deposits`, Docket #90/#91). Reserve-mode `CustomerAdvance` stays out                      | Developer          |
| D3  | Branch                                | A branch uses only the deposits it received; Head Office may pick any branch's                                                              | Decided 2026-12-04 |
| D4  | Customer first                        | Already true: in the right panel the Customer card (step 2) is above Items (step 3). The green box goes in the Customer card; no reordering | Decided 2026-12-04 |
| D5  | GL account                            | `CUSTOMER_ADVANCES` mapping (2-01-040 Customer Deposits), fail closed if unmapped                                                           | Decided 2026-12-04 |
| D6  | Approval                              | None at POS (that's the point of the ticket). The cap and the pool lock are the control                                                     | Ticket             |
| D7  | Void                                  | Restores the deposit (cash sale; same-day void request)                                                                                     | Ticket             |
| D8  | Partial refund of a deposit-paid sale | Back to the deposit first, only the rest in cash. Full refund restores the deposit                                                          | Decided 2026-12-04 |
| D9  | Loyalty points                        | Earned on the full sale as today (the deposit is the customer's money)                                                                      | Developer          |
| D10 | Submit label                          | "Complete sale and issue invoice" **only** when the deposit covers everything due. Other labels unchanged (existing e2e match them)         | Developer          |

## Current state (verified 2026-12-01 on `development`)

**Deposits (BE)**

- `CustomerDeposit` (schema ~1507): one row per New Receipt credited to Customer Deposits; live while
  `receipt.cancelledAt` is null. No status.
- `CustomerDepositApplication` (~1545): #91's request to apply a deposit to an **aging account**.
  `installmentAccountId` NOT NULL; PENDING → APPROVED posts Dr CUSTOMER_ADVANCES / Cr AR. AR aging
  (`reports.service.ts:593, 664`) and the AR tie-out (`:1447`) treat every APPROVED row as an AR
  credit, so **it can't hold a POS draw** (a cash sale credits Sales, and a DP already writes its own
  `ARPayment`).
- `depositPoolOf` (`src/crm/installment-account/deposit-application.util.ts:130`) = live deposits −
  PENDING/APPROVED applications, FIFO by deposit date. `allocateFifo` (:60). Also used by
  `drawnFromDeposit` (`acknowledgement-receipts.service.ts:116`) and `reconciliation()`
  (`customer-deposits.service.ts:152`).
- `GET /accounting/customer-deposits/customers/:id` returns received/applied/reserved/available, the
  deposits and recent applications. Guard `crm:customers:read`, which the seed grants Cashier
  (`prisma/seed.ts:4560`). Verify on live before relying on it.

**POS (BE)**

- `POST /pos/transactions` creates the sale with no tenders; tenders come one by one through
  `POST /pos/transactions/:id/payments` → `addPayment` (`transactions.service.ts:4386`). Not wrapped
  in a `$transaction`.
- `PosPaymentMethod` is a Postgres enum (no deposit value). GL debit per tender:
  `PosPostingService.getPaymentMethodAccountId` (`pos-posting.service.ts:331`), which **falls back to
  DEFAULT_CASH** when unmapped.
- Cash sale JE posts once tenders reach the threshold (`addPayment` ~4806): Dr per tender / Cr revenue
  / Cr VAT (`buildSaleJELines`). A pure cash sale has **no over-collection cap** (the cap exists only
  with schedules, ~4482).
- In-house DP: the plan JE is Dr AR (full contract) / Cr revenue…; the DP is appended later
  (`addDownPaymentToSaleJE` ~6947: Dr tender / Cr AR), then `recordInstallmentDownPaymentCollection`
  (~7022) writes a `CollectionReceipt` + `ARPayment` with `method: DOWN_PAYMENT_METHOD_TO_AR[...]`,
  which is **null** for anything but cash/card/bank_transfer/qr. The DCR reads a null method as CASH.
- `DP_ALLOWED_METHODS = [cash, bank_transfer, qr, card]` (~4514).
- `tpf` is the precedent for a tender only the server creates: not in `STANDARD_METHODS`, skipped by
  `aggregateTenders` (`sessions.service.ts:534`) and the DCR (`daily-collection.service.ts:1466`).
- Void: `voidTransaction` (~4995) refuses an installment sale with any DP payment;
  `finalizeVoidApproval` (`return-refund-requests.service.ts:1001`) has no such guard. Both reverse
  the sale JE. `voidDeliveryFee` (~7438) is the pattern for restoring a linked record. Gift card and
  loyalty are **not** restored on void today.

**Checkout (FE, `pos/checkout/page.tsx`, 11.4k lines)**

- `selectedCustomer` (P:1042), `selectCustomer` (P:3458). Fetch-on-pick pattern to copy: the credit
  applications effect (P:3046–3100).
- Cash sale: Debit/Credit Card is a **Cash sub-mode pill** (`cash-sub-mode-toggle`, P:6424–6470).
  Installment DP: toggle `['cash','credit_card']` (`dp-payment-mode-toggle`, P:8813–8850,
  `installmentPaymentMethod`).
- `tenderTarget` (P:2527, "Total due now"), `totalPaid`/`balance`/`change` (P:2570–2572),
  `paymentDone` (P:2640), `thingsLeft` (P:2714). Auto-add-row effect (P:2755) re-adds a cash row while
  `tenderTarget > 0`.
- Submit: `handleConfirm` (P:5146) → `createTransaction` then `addPayment` per row (`payRowPortion`
  P:5836), regular portion first then each schedule's DP (P:5904–5948).
- Label chain P:9441–9494 (serial carts read "Checkout").
- `PAYMENT_LABELS` (P:350) is an exhaustive Record.
- There is no hook for the deposit balance; only `CustomerDeposits.summary()`
  (`src/libs/data/AccountingV2Data.ts:1143`).

## Design

### Data (BE migrations)

Part 1 (`20261201090000_customer_deposit_pos_draws`) adds the table; Part 2 adds the two enum values
(moved there because `PAYMENT_METHOD_MAPPING` and other exhaustive maps must get their entries in the
same change).

1. `ALTER TYPE "PosPaymentMethod" ADD VALUE 'customer_deposit'`.
2. `ALTER TYPE "PaymentMethod" ADD VALUE 'DEPOSIT'` (AR side). The DP's `CollectionReceipt`/`ARPayment`
   gets a real method instead of null (#91's ledger already shows `'DEPOSIT'` as a string).
3. New model `CustomerDepositPosDraw`:

| Field                                                    | Notes                                                       |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `id`, `tenantId`, `customerId`, `branchId` (sale branch) |                                                             |
| `posTransactionId`, `posPaymentId @unique`               | The sale and the tender row it funds                        |
| `installmentScheduleId?`                                 | Set when it pays a DP                                       |
| `amount`                                                 |                                                             |
| `allocations Json`                                       | `[{depositId, reference, amount}]`, FIFO, same shape as #91 |
| `status`: `APPLIED` · `REVERSED`                         |                                                             |
| `reversedAt?`, `reversedById?`, `reverseReason?`         |                                                             |
| `createdById`, `createdAt`                               |                                                             |

It isn't a `CustomerDepositApplication`, so AR aging and the AR tie-out don't change.

### Pool and ledger (BE)

- `depositPoolOf` also subtracts `CustomerDepositPosDraw` rows with status APPLIED (per allocation).
  `available` stays "received − applied − reserved".
- `drawnFromDeposit` counts APPLIED draws, so a New Receipt can't be cut below what POS used.
- `reconciliation()` subtracts APPLIED draws (the GL side is debited by the sale JE).
- The customer summary endpoint adds `posDraws` (date, SI number, branch, amount, status), so the CRM
  Deposits card shows received / applied (both kinds) / remaining.

### Applying at checkout (BE)

New endpoint `POST /pos/transactions/:id/customer-deposit` `{ amount, installmentScheduleId? }`,
permission `pos:transactions:create`. A dedicated path, not `addPayment`, so the deposit tender never
appears in payment-method configs or branch overrides (the `tpf` precedent).

Inside one `$transaction`:

1. Load the sale; refuse if it isn't the cashier's open session, has no customer, is voided, is TPF /
   charge-only / X-Deal, or (with a schedule id) the schedule isn't this sale's in-house plan.
2. `SELECT … FROM customers WHERE id = … FOR UPDATE` (as #91 does), then `depositPoolOf(tx)`.
3. Cap: `amount ≤ available` and `amount ≤ remaining due` (cash portion still unpaid, or that DP's
   unpaid part). Error codes `deposit_exceeds_available`, `deposit_exceeds_amount_due`.
4. `allocateFifo`, create the `PosPayment` (method `customer_deposit`, no config/option, reference =
   the deposit references) and the `CustomerDepositPosDraw`.
5. Run the same "after a payment" tail as `addPayment`: post the sale JE once the threshold is reached,
   or append the DP lines. Extract that tail from `addPayment` into a shared method rather than copy it.

GL:

- `getPaymentMethodAccountId('customer_deposit')` → `requireMapping(CUSTOMER_ADVANCES)`. It throws
  instead of falling back to DEFAULT_CASH. `PAYMENT_METHOD_MAPPING` gets the entry (the Record type
  forces it).
- Cash sale: `buildSaleJELines` already does Dr per tender, so the entry becomes Dr Customer Deposits
  / Cr Sales / Cr Output VAT (+COGS). With a mixed tender, each tender keeps its own Dr line.
- DP: `buildDownPaymentJELines` → Dr Customer Deposits / Cr AR, appended to the sale JE as today.
  `DOWN_PAYMENT_METHOD_TO_AR.customer_deposit = 'DEPOSIT'`.
- JE memo / line description carries the deposit reference(s), SI number and customer; branch and
  user come from the JE header.

### Drawer and reports (BE)

`customer_deposit` is never drawer cash and never owed to a bank:

| Reader                                                            | Change                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `computeExpectedCash`                                             | None needed (enum `in: [cash, custom]`); covered by a test              |
| `aggregateTenders` (sessions:534)                                 | Skip like `tpf` → no clearing amount at close                           |
| Tender summary                                                    | Separate "Customer deposit applied" line, not in `totalNonCash`         |
| `getReconciliation` / `getSalesSummary` `paymentBreakdown`        | Keep the key, labelled; Close Session shows it outside "Cash collected" |
| `shiftTransactions`                                               | Label "Customer Deposit"                                                |
| DCR POS payments (:1466)                                          | Skip like `tpf`                                                         |
| DCR collection receipts (:1543/1613/1645)                         | Skip `method = 'DEPOSIT'` (the DP receipt), never default it to CASH    |
| `credits-by-tender`                                               | Never an UNDEPOSITED credit line                                        |
| `tender-key.ts` labels + FE mirror `src/libs/pos/tender-label.ts` | "Customer Deposit"                                                      |

### Void and refund (BE)

- New `restoreDepositDraws(posTransactionId, actor, tx)`: marks the sale's APPLIED draws REVERSED. The
  JE is already reversed by the void, and the pool reopens automatically because only APPLIED counts.
- Called from `voidTransaction`, `finalizeVoidApproval` and full refund (`create()` with `isRefund`),
  like `voidDeliveryFee`.
- `voidTransaction`'s "installment with a DP can't be voided" rule stays as it is (out of scope). The
  same-day void request path is where an installment sale is actually voided, so it restores there and
  also cancels the DP `CollectionReceipt`/`ARPayment` with `method = DEPOSIT`.
- Partial refund: back to the deposit first (D8). API only: the Refund button refunds whole sales.
  Each part given back is a `customer_deposit_pos_give_backs` row, so the CRM Deposits card shows what
  was first applied, each "Given back" line and what is still used.

### Checkout (FE)

- On customer pick (sale mode only), fetch `CustomerDeposits.summary(customerId)` through a new
  `useCustomerDepositBalance` (copy the credit-applications effect: stale-response guard, loading,
  null = failed). Green box in the Customer card when `available > 0`, showing the amount, the oldest
  live deposit's date and "Cashier can use up to the down payment only" / "…the amount due only". No
  box for walk-in, ₱0 or a failed lookup. A failed lookup shows a small grey note, not a block.
- Payment:
  - Installment (in-house): third option in `dp-payment-mode-toggle`: **Apply Customer Deposit ·
    ₱X**.
  - Cash sale: the same green button under the Cash sub-mode pills (card is a pill there, so the
    deposit gets its own row rather than a pill).
  - Both show Limit / Applied / Deposit balance after sale.
  - New state `depositApplied` (≤ min(available, tenderTarget)); X = that cap. Tapping it again
    removes it.
- Totals: `balance = tenderTarget − depositApplied − totalPaid`. `paymentDone`, `thingsLeft`,
  `collection-status` and the auto-add effect use the remaining amount, so no cash row appears when
  the deposit covers it. A smaller deposit leaves a row for the rest (Cash or Card).
- Footer note "Down payment covered by deposit" / "Sale covered by deposit"; label **Complete sale
  and issue invoice** when remaining = 0 and the deposit is applied (D10).
- Submit: after `createTransaction`, call the deposit endpoint **first** (split across the regular
  portion and each DP like `payRowPortion`), then the cash/card rows. If the deposit call fails, stop
  before taking any cash; the sale stays unpaid and can be voided ("Transaction created but payment
  failed" path, as today).
- Labels: `PAYMENT_LABELS.customer_deposit = 'Customer Deposit'`, success screen, receipt/invoice
  print, transaction detail. Reserve mode and TPF never show the button.

## Parts (one at a time; each stops for the developer's check)

| Part | Repo | Scope                                                                                                                                                | Done when                                                                 |
| ---- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1    | BE   | Migration (`CustomerDepositPosDraw`), pool/drawn/reconciliation/summary count draws                                                                  | Unit + e2e for the pool green                                             |
| 2    | BE   | Migration (2 enum values), `POST /pos/transactions/:id/customer-deposit`, caps, lock, shared payment tail, GL fail-closed, DP receipt method DEPOSIT | GL lines exact for cash and DP                                            |
| 3    | BE   | Drawer and report exclusions + labels                                                                                                                | Close Session / DCR / tender summary show it as non-cash, ₱0 owed to bank |
| 4    | BE   | Void / same-day void request / full refund restore                                                                                                   | Pool back to the original amount, JE reversed                             |
| 5    | FE   | Green box, button, totals, submit, labels                                                                                                            | Playwright Part 5 specs green; manual test script passes                  |
| 6    | Both | Full regression (one by one), PR descriptions                                                                                                        | Everything below green                                                    |

## Tests

**Run everything one at a time.** The laptop starts ~23 jest workers by default and hangs. Never run
plain `jest`, `pnpm test` or a whole Playwright folder.

| Kind                             | Command (one file)                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| BE unit                          | `npx jest src/<path>.spec.ts --runInBand`                                                                 |
| BE e2e                           | `DOTENV_CONFIG_PATH=.env.test npx jest --config ./test/jest-e2e.json test/<file>.e2e-spec.ts --runInBand` |
| BE full unit suite (Part 6 only) | `NODE_OPTIONS=--max-old-space-size=4096 npx jest --maxWorkers=2`                                          |
| FE Playwright                    | `npx playwright test e2e/<file>.spec.ts --workers=1`                                                      |

Before e2e:

- **Test DB reset needs the developer's OK** (`npm run db:test:reset && npm run db:test:seed` in
  backend-dockets).
- Start the backend by hand: playwright.config's `../backend` path doesn't exist in this layout, so
  run `start:e2e` from backend-dockets on :3011.
- The frontend runs on :3010 with `API_URL=http://localhost:3011`.
- Kill the node servers afterwards.
- A New Receipt can't be deleted through the API, so deposit fixtures stay until the next reset. Use
  a unique customer per test.

### New BE unit tests

| File                                                                                           | Cases                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deposit-application.util.spec.ts` (extend)                                                    | Pool subtracts APPLIED draws; ignores REVERSED; mixes #91 applications and POS draws; FIFO across 2 deposits                                                                                   |
| `customer-deposits.service.spec.ts` (extend)                                                   | Summary lists `posDraws`; reconciliation subtracts APPLIED draws                                                                                                                               |
| `acknowledgement-receipts.credit-entry.spec.ts` (extend)                                       | Can't cut a receipt below what POS drew                                                                                                                                                        |
| `pos-customer-deposit.service.spec.ts` (new)                                                   | Caps (available, amount due, DP unpaid part); refuses walk-in / voided / TPF / charge / X-Deal / foreign schedule / closed session; lock taken before reading the pool; FIFO allocations saved |
| `pos-posting.service.spec.ts` (extend)                                                         | `customer_deposit` → CUSTOMER_ADVANCES; **throws when unmapped** (no DEFAULT_CASH)                                                                                                             |
| `transactions.service.spec.ts` (extend)                                                        | Shared payment tail: JE posts once deposit + cash reach the threshold; DP lines Dr Customer Deposits / Cr AR; DP receipt method DEPOSIT                                                        |
| `sessions.service.spec.ts` (extend)                                                            | Expected cash excludes it; `aggregateTenders` skips it; tender summary line                                                                                                                    |
| `daily-collection.service.spec.ts`, `credits-by-tender.spec.ts`, `tender-key.spec.ts` (extend) | Skipped / not owed to bank / labelled                                                                                                                                                          |
| `return-refund-requests.service.spec.ts` (extend)                                              | Same-day void restores draws and cancels the DEPOSIT DP receipt                                                                                                                                |

### New BE e2e: `test/docket-104-pos-customer-deposit.e2e-spec.ts`

Template: `pos-delivery-fee-checkout.e2e-spec.ts` (B7 cashier, own session, own stocked item) plus the
`saveDeposit` / `summary` helpers from `customer-deposit-applications.e2e-spec.ts`.

1. Cash sale ₱10,870 fully paid by a ₱21,510 deposit. JE = Dr 2-01-040 10,870 / Cr Sales 9,705.36 /
   Cr Output VAT 1,164.64; pool available 10,640; session expected cash unchanged.
2. Cash sale, deposit ₱3,000 + cash ₱7,870. Two Dr lines; expected cash +7,870 only.
3. In-house plan DP ₱2,280 by deposit. DP lines Dr 2-01-040 / Cr AR; DP CollectionReceipt method
   DEPOSIT; AR invoice amountPaid +2,280; pool 19,230.
4. Over-apply refused: more than available, more than due, a second draw after full cover.
5. Two deposits FIFO: the oldest is drawn first; allocations saved.
6. Concurrency: two parallel draws on a ₱5,000 pool for ₱4,000 each. One succeeds, one gets
   `deposit_exceeds_available`.
7. Close Session: drawer = cash only; tenderBreakdown has no deposit; DCR has no deposit row and no
   CASH row for the DEPOSIT DP receipt.
8. Same-day void request approved: draw REVERSED, JE reversed, pool back to 21,510, DP receipt
   cancelled.
9. Full refund restores the pool.
10. Customer summary shows the draw (SI, branch, amount); reconciliation ties out with the GL.
11. Mapping removed → endpoint fails, nothing written (fail closed).
12. Wrong-customer guard: a sale for customer A can't use customer B's deposit.

### New FE Playwright: `e2e/docket-104-pos-customer-deposit.spec.ts`

Template: `e2e/pos-checkout-mixed-payment.spec.ts` (`createFixtures`, `ensureOpenSession`,
`selectCustomer`, `paymentsOf` reading back by SI number).

1. Green box appears after picking a customer with a deposit; shows amount and date. No box for a
   customer without one.
2. Cash sale fully covered: button shows the sale total, Still to collect ₱0.00, label "Complete sale
   and issue invoice", the sale posts with one `customer_deposit` payment.
3. Cash sale partly covered: deposit + cash row for the rest; change computed on cash only.
4. In-house installment: third DP option; DP covered; plan created; the CRM ledger shows the DP paid
   by deposit.
5. Toggling the deposit off brings the cash row back.
6. TPF, charge and Reserve show no button.
7. Lookup fails (route intercept) → grey note, checkout still works with cash.
8. After the sale, the CRM customer Deposits card shows the lower balance and the POS draw.

### Edge cases (covered above or added as single cases)

- Deposit exactly equal to the amount due; deposit ₱0.01 short; centavo rounding on VAT split.
- Mixed cart (cash lines + in-house line): the deposit covers the cash portion first, then the DP.
- Customer changed after applying → the deposit is cleared from the cart.
- Deposit cancelled (New Receipt cancelled) between page load and submit → server refuses; the UI
  shows the error and keeps the cart.
- Another cashier applies the same deposit at the same time (concurrency case).
- Session closed between pick and submit → refused like any payment.
- Delivery fee on the sale: the deposit never pays the fee (the fee keeps its own tender).
- Offline mode: no button (offline accepts cash only).
- Loyalty earn on a deposit-paid sale (D9).

### Regression (Part 6, one file at a time)

BE unit: `transactions.service.spec`, `pos-posting.service.spec`, `sessions.service.spec`,
`daily-collection.service.spec`, `daily-collection.counter.spec`, `daily-sales-monitoring.service.spec`,
`credits-by-tender.spec`, `tender-key.spec`, `collection-tenders.spec`, `return-refund-requests.service.spec`,
`customer-deposits.service.spec`, `deposit-application.util.spec`,
`acknowledgement-receipts.credit-entry.spec`. Then the full unit suite at `--maxWorkers=2`.

BE e2e: `customer-deposit-applications`, `pos-delivery-fee-checkout`, `pos-installment-financing`,
`pos-installment-return-gl`, `pos-tpf-installment`, `closing-session-record`, `cashier-day-baseline`,
`pos-return-refund-request`, `accounting-gl-reconciliation`.

FE Playwright: `pos-checkout-mixed-payment`, `pos-checkout-combined-down-payment`,
`pos-checkout-reserve-mode`, `pos-checkout-payment-method-options`, `pr199-checkout-down-payment`,
`pos-checkout-installment-down-payment-floor`, `customer-deposit-applications`.

FE has no unit test runner; `pnpm type-check`, `pnpm lint`, `pnpm format:check` one at a time.

## Out of scope

- Reserve-mode advances (`CustomerAdvance`) as a funding source.
- Voiding an installment sale with a DP through `voidTransaction` (still refused, as today).
- Restoring gift cards / loyalty on void (pre-existing gap).
- `computeExpectedCash` counting voided sales' payments (pre-existing; noted for void tests).

## Progress log

- 2026-12-01 — Plan written. Branches cut from development in both repos. Nothing built.
- 2026-12-01 — Part 1 built (BE, uncommitted): `customer_deposit_pos_draws` table + migration;
  `depositPoolOf` counts APPLIED draws as applied (`appliedAtPos` breakdown); the New Receipt edit
  guard, the reconciliation and the customer summary (`appliedAtPos`, `posDraws`) count them. Unit:
  `deposit-application.util.spec` 21/21, `customer-deposits.service.spec` 27/27. Type-check, lint
  (0 errors), prettier clean. Local test DB migrated with `prisma migrate deploy` (developer OK; also
  applied development's 20261123/20261124 migrations). E2E
  `docket-104-customer-deposit-pos-draws` 5/5; regression `customer-deposit-applications` 19/19.
- 2026-12-01 — Part 2 built (BE): migration `20261201100000_pos_customer_deposit_tender` (enum values
  `customer_deposit`, AR `DEPOSIT`); `POST /pos/transactions/:id/customer-deposit` →
  `applyCustomerDeposit` (customer `FOR UPDATE` lock, caps on amount due and available, FIFO draw,
  tender + draw in one `$transaction`, Customer Deposits mapping checked before any write);
  `addPayment` refuses `customer_deposit`; its collectible figures and post-payment tail are now
  shared helpers (`collectibleAtCheckout`, `postSaleEntriesIfCovered`); `getPaymentMethodAccountId`
  resolves `customer_deposit` fail-closed; DP collection receipt/AR payment method `DEPOSIT`.
- 2026-12-01 — Part 3 built (BE): `aggregateTenders` and the DCR skip `customer_deposit`; the DCR
  skips `DEPOSIT` receipts; tender summary returns `customerDeposits`. Label "Customer Deposit"
  comes from the existing `methodLabel` default (BE and FE).
- 2026-12-01 — Part 4 built (BE): `restoreCustomerDeposits` (draws → REVERSED, DEPOSIT DP receipt +
  AR payment cancelled, invoice paid amount back down; never throws) called from `voidTransaction`,
  the legacy void approval, `finalizeVoidApproval` and full refund.
- 2026-12-01 — Part 5 built (FE): green box on customer pick, Apply Customer Deposit button
  (toggle), Limit / Applied / Deposit balance after sale, cash/card rows cover only the rest,
  footer note, "Complete sale and issue invoice" when fully covered; submit applies the deposit
  before any cash.
- 2026-12-04 — After Chloe's review: a branch user sees and uses only their own branch's deposits,
  Head Office picks a branch (or all); Checkout reads the balance from
  `GET /pos/customers/:id/deposit-balance` (`pos:customers:read`, no CRM permission needed); a void
  or full refund and the deposit coming back are one write, so it fails whole instead of logging;
  Close Session shows "Paid from customer deposits". A partial refund goes back to the deposit first.
- 2026-12-07 — Chloe's follow-ups after approval: the Head Office branch picker is a
  `SearchableSelect`; a partial refund logs a give-back row (new table
  `customer_deposit_pos_give_backs`) so the Deposits card keeps the amount first applied and lists
  each "Given back" line instead of only showing the lowered amount.
- Tests (each run alone): BE unit `transactions.service.spec` 226/226, `pos-posting.service.spec`
  72/72, `sessions.service.spec` 47/47, `return-refund-requests.service.spec` 50/50; BE e2e
  `docket-104-pos-customer-deposit` 10/10, `docket-104-customer-deposit-pos-draws` 5/5,
  `customer-deposit-applications` 19/19, `pos-delivery-fee-checkout` 34/34;
  `pos-installment-financing` fails in its own setup (no second seeded item in the shared test DB,
  before any sale) — needs a test-DB reset (developer OK) to recheck. FE Playwright
  `docket-104-pos-customer-deposit` 5/5. FE type-check clean, lint 0 errors.
- Not covered by Playwright: the in-house DP through the screen (needs the credit-application
  flow; covered by the BE e2e) and a failed balance lookup (server actions can't be intercepted
  from the browser).

- 2026-12-01 — Part 6 regression (one at a time; servers killed after): BE unit suite
  `--maxWorkers=2` 254 suites / 3,896 tests pass. BE e2e pass: `closing-session-record` 19/19,
  `pos-return-refund-request` 6/6, `accounting-gl-reconciliation` 6/6. FE Playwright pass:
  `pos-checkout-mixed-payment` 14/14, `pos-checkout-reserve-mode` 3/3, `pr199-checkout-down-payment`
  5/5, `customer-deposit-applications` 3/3. Failing on the same shared test DB **identically with
  this branch's code stashed** (so not #104; the DB has drifted, a reset + seed should clear them):
  BE `cashier-day-baseline` 27/27 (deposit-slip clearing 409), `pos-installment-return-gl` 1/1 and
  `pos-tpf-installment` 4/14 (credit application 400), `pos-installment-financing` (no second
  seeded item); FE `pos-checkout-payment-method-options` and
  `pos-checkout-installment-down-payment-floor` (seeded "Universal Remote Control" not in the
  catalog), `pos-checkout-combined-down-payment` 5/7 (no serial "In this branch").
- 2026-12-01 — Test DB reset + re-seeded (developer consent; `localhost:5432/the-prominent-enterprise-test`).
  `prisma/seed.ts` now deletes customer deposits, their applications and POS draws before customers
  (its cleanup stopped on a foreign key whenever a deposit existed — missing since #90). On the fresh
  seed the same 7 specs still fail at the same steps, and fail identically on development's own code
  (BE: branch code stashed; FE `payment-method-options`: checkout reverted, same "Universal Remote
  Control" step). So they are specs that no longer match development's seed/behaviour, not drift and
  not #104. Docket #104 specs re-run on the fresh seed: Playwright 5/5 (twice).
- 2026-12-01 — Manual test on localhost (Playwright browser, Business Owner, Bago Counter 1, local
  test DB). Passed: deposit receipt (New Receipt → Collection → Customer deposit); green box on
  customer pick; full cover (₱2,000 sale, "Complete sale and issue invoice"); Close Session lists
  "Customer Deposit" under Total sales and leaves it out of Expected in drawer; partial (₱1,000
  deposit + ₱1,000 cash → drawer +₱1,000 exactly); void approved → deposit back to the full amount,
  the POS use shown as "Given back". Regression by hand: a plain cash sale (no deposit) and a TPF
  sale for a customer holding a deposit both complete exactly as before; the deposit is untouched.
  Not run by hand: the in-house down payment (the only approved credit applications in the test DB
  belong to customers this login can't search; covered by the BE e2e).
  Found and fixed (FE): (1) the Sale Complete receipt showed the deposit as "Financed / billed to
  account" — now its own "Customer deposit −₱X" line, Paid Now = cash taken; (2) the CRM Deposits
  card never listed the POS uses (planned in Design) — now "Used at POS checkout" (invoice, branch,
  source receipt, Applied / Given back); (3) on a TPF / X-Deal cart, or one with nothing due now,
  the green box still read "Cashier can use up to the amount due" with no button — it now says why
  it can't be used. Playwright D104 spec 7/7 (F02/F03 receipt + CRM checks, new F06 TPF);
  `pos-checkout-mixed-payment` 13/14 — MP-F13 needs a "GCash Send Money" QR option the test DB no
  longer has (not #104). FE type-check, lint (0 errors), format and build pass.

## Manual test script (localhost)

1. Owner: Cash & Receipts › New Receipts › New: Collection, a customer, credit entry **Customer
   deposit**, ₱21,510.
2. Cashier (Bago, session open): Checkout, add an ₱8,000 item, pick that customer → the green box
   shows ₱21,510.00 and the date.
3. Payment → **Apply Customer Deposit · ₱8,000.00** → Applied ₱8,000, balance after ₱13,510, Still
   to collect ₱0.00, footer "Sale covered by deposit", button **Complete sale and issue invoice** →
   complete.
4. Close Session: the ₱8,000 is not in Expected in drawer. Daily Collection Report: no row for the
   sale (the ₱21,510 receipt shows on the day it was taken).
5. CRM › the customer › Deposits: unapplied ₱13,510.
6. Repeat with a customer holding ₱3,000: apply, pay the other ₱5,000 in cash; the drawer expects
   ₱5,000 more.
7. In-house: same customer, installment cart with an approved credit application, DP ₱2,280 →
   apply → DP covered, no Cash/Card needed; the CRM ledger shows the DP paid (DEPOSIT).
8. Void request on a deposit-paid sale, approve → the deposit is back to its full amount.
