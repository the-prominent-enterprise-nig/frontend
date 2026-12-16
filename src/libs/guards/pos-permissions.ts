export const POS_PERMISSIONS = {
  TERMINALS_READ: 'pos:terminals:read',
  TERMINALS_MANAGE: 'pos:terminals:manage',
  SESSIONS_READ: 'pos:sessions:read',
  SESSIONS_OPEN: 'pos:sessions:open',
  SESSIONS_CLOSE: 'pos:sessions:close',
  TRANSACTIONS_READ: 'pos:transactions:read',
  // The Product Catalog on its own, for inventory roles the client's Access
  // Levels sheet gives the catalog without the rest of POS.
  CATALOG_READ: 'pos:catalog:read',
  TRANSACTIONS_CREATE: 'pos:transactions:create',
  TRANSACTIONS_VOID: 'pos:transactions:void',
  TRANSACTIONS_REFUND: 'pos:transactions:refund',
  TRANSACTIONS_AUDIT: 'pos:transactions:audit',
  // Scenario 47 — sales reports (per branch / per brand). Its own permission
  // rather than riding on TRANSACTIONS_READ: these expose unit cost and
  // margin, so they're Branch-Manager tier and withheld from Cashier.
  REPORTS_READ: 'pos:reports:read',
  // Scenario 85 — the monthly sales quotas the Branch Scorecard reads.
  // Business Owner only: see canManageSalesQuotas().
  SALES_QUOTAS_MANAGE: 'pos:sales-quotas:manage',
  /** Past figures for Category per Branch. Business Owner and Sales Admin Clerk; never a wildcard. */
  SALES_CATEGORY_FIGURES_MANAGE: 'pos:sales-category-figures:manage',
  // Scenario 53 — its own permission, not pos:reports:read. The sales reports
  // expose unit cost and margin (Branch-Manager tier, withheld from Cashier);
  // this one exposes neither, and the cashier closing the shift is the person
  // who prints and signs it.
  DAILY_COLLECTION_READ: 'pos:daily-collection:read',
  // Same tier as the read, for the same reason: the cashier who closes the
  // shift fills in the form's handwritten half. A corrected denomination count
  // is gated here too — it never rewrites the session's own closing count,
  // only what this form prints beside it.
  DAILY_COLLECTION_UPDATE: 'pos:daily-collection:update',
  TRANSACTIONS_OVERRIDE: 'pos:transaction:override',
  // Docket #122 — the Withholding Log under Credit & Collections. read shows it;
  // receive (the Branch cashier) marks a 2307 received and asks Head Office to
  // undo it; verify and approve are Head Office AR's. The last three are
  // explicit-only: no pos:*:* wildcard hands them out.
  WITHHOLDING_LOG_READ: 'pos:withholding-log:read',
  WITHHOLDING_LOG_RECEIVE: 'pos:withholding-log:receive',
  WITHHOLDING_LOG_VERIFY: 'pos:withholding-log:verify',
  WITHHOLDING_LOG_APPROVE: 'pos:withholding-log:approve',
  // Docket #109 — the Cash Receipts Journal under Cash & Receipts. read shows it
  // (a branch user sees only their own branch); edit is Head Office's alone
  // (Accounting, Finance, Owners) and explicit-only: no pos:*:* wildcard hands it
  // out, so a Branch Manager never gets an Edit button.
  CASH_RECEIPTS_JOURNAL_READ: 'pos:cash-receipts-journal:read',
  CASH_RECEIPTS_JOURNAL_EDIT: 'pos:cash-receipts-journal:edit',
  TRANSACTIONS_PRICE_OVERRIDE: 'pos:transactions:price_override',
  PROMO_CODES_READ: 'pos:promo-codes:read',
  PROMO_CODES_MANAGE: 'pos:promo-codes:manage',
  GIFT_CARDS_READ: 'pos:gift-cards:read',
  GIFT_CARDS_ISSUE: 'pos:gift-cards:issue',
  GIFT_CARDS_VOID: 'pos:gift-cards:void',
  LOYALTY_READ: 'pos:loyalty:read',
  LOYALTY_TRANSACT: 'pos:loyalty:transact',
  LOYALTY_PROGRAM_READ: 'pos:loyalty-program:read',
  LOYALTY_PROGRAM_MANAGE: 'pos:loyalty-program:manage',
  CASH_DRAWER_READ: 'pos:cash-drawer:read',
  CASH_DRAWER_MANAGE: 'pos:cash-drawer:manage',
  CASHIER_PIN_VERIFY: 'pos:cashier-pin:verify',
  CONFIG_READ: 'pos:config:read',
  CONFIG_MANAGE: 'pos:config:manage',
  CUSTOMERS_READ: 'pos:customers:read',
  CUSTOMERS_CREATE: 'pos:customers:create',
  CUSTOMERS_UPDATE: 'pos:customers:update',
  FINANCING_TERMS_READ: 'pos:financing-terms:read',
  FINANCING_TERMS_MANAGE: 'pos:financing-terms:manage',
  TPF_PROVIDERS_READ: 'pos:tpf-providers:read',
  TPF_PROVIDERS_MANAGE: 'pos:tpf-providers:manage',
  CASH_IN_TRANSIT_READ: 'pos:cash-in-transit:read',
  /**
   * Scenario 53 — retired. The deposit is now gated on
   * ACCOUNTING_PERMISSIONS.CASH_IN_TRANSIT_MANAGE, because banking the
   * branches' cash is an Accounting job and that is what enforces "POS cannot
   * deposit, only accountant". Kept as a constant only so nothing silently
   * resurrects the string; it is checked nowhere and reaches no endpoint.
   */
  CASH_IN_TRANSIT_MANAGE: 'pos:cash-in-transit:manage',
  // No matching Permission row currently seeded in the live DB — flagged as
  // a backend seed-data gap, not a frontend bug. Kept as-is (matches the
  // string the backend controller's @RequirePermissions decorator
  // requires) rather than invented, so it starts working the moment the
  // row is seeded instead of silently drifting from the backend.
  COLLECTIONS_MANAGE: 'pos:collections:manage',
  /** New Receipts for acknowledgment receipts only (Access Levels Part 2). */
  ACKNOWLEDGEMENT_RECEIPTS_CREATE: 'pos:acknowledgement-receipts:create',
  /** Edit a New Receipt, with a reason. Business Owner only; never a wildcard. */
  NEW_RECEIPTS_EDIT: 'pos:new-receipts:edit',
  /** "Edit entry" on a recorded sale. Business Owner and Sales Admin Clerk; never a wildcard. */
  RECORDED_SALES_EDIT: 'pos:recorded-sales:edit',
  /** Turn Past date ON/OFF per branch and date. Accounting at Head Office; never a wildcard. */
  PAST_DATE_MANAGE: 'pos:past-date:manage',
  /** POS › Reservations; the routes also take Inventory's sku-reservations. */
  RESERVATIONS_READ: 'pos:reservations:read',
  RESERVATIONS_CREATE: 'pos:reservations:create',
  RESERVATIONS_FULFIL: 'pos:reservations:fulfil',
  RESERVATIONS_CANCEL_REQUEST: 'pos:reservations:cancel-request',
  RESERVATIONS_CANCEL_APPROVE: 'pos:reservations:cancel-approve',
  SERVICE_DRAFTS_CREATE: 'pos:service-drafts:create',
  SERVICE_DRAFTS_READ: 'pos:service-drafts:read',
  SERVICE_DRAFTS_UPDATE: 'pos:service-drafts:update',
  SERVICE_DRAFTS_CANCEL: 'pos:service-drafts:cancel',
  SERVICE_DRAFTS_SOURCE: 'pos:service-drafts:source',
  SERVICE_DRAFTS_INSTALL: 'pos:service-drafts:install',
  SERVICE_DRAFTS_COMPLETE: 'pos:service-drafts:complete',
  WILDCARD: 'pos:*',
} as const

export const POS_PERMISSION_DESCRIPTIONS: Record<
  (typeof POS_PERMISSIONS)[keyof typeof POS_PERMISSIONS],
  string
> = {
  'pos:terminals:read': 'View POS terminals',
  'pos:terminals:manage': 'Create, edit, and delete POS terminals',
  'pos:sessions:read': 'View POS sessions',
  'pos:sessions:open': 'Open a POS session',
  'pos:sessions:close': 'Close a POS session',
  'pos:transactions:read': 'View POS transactions',
  'pos:catalog:read': 'Browse the POS Product Catalog and its prices without other POS access',
  'pos:reports:read': 'View and export POS sales reports (Branch Manager tier)',
  'pos:daily-collection:read': "View and export a branch's Daily Collection Report",
  'pos:daily-collection:update':
    "Fill in a Daily Collection Report's signatories, remarks and corrected denomination count",
  'pos:transactions:create': 'Process POS sales',
  'pos:transactions:void': 'Void a transaction',
  'pos:transactions:refund': 'Process refunds',
  'pos:transactions:audit': 'View POS data-integrity reports (e.g. sales missing a COGS posting)',
  'pos:transaction:override':
    'Approve manager overrides: high-value discounts, receiptless returns, and void transactions',
  'pos:transactions:price_override':
    'Approve a manual price override at checkout — no matching price-list entry, or adjusting the resolved price',
  'pos:promo-codes:read': 'View promo codes',
  'pos:promo-codes:manage': 'Create, edit, and delete promo codes',
  'pos:gift-cards:read': 'View gift cards',
  'pos:gift-cards:issue': 'Issue a new gift card',
  'pos:gift-cards:void': 'Void a gift card',
  'pos:loyalty:read': 'View member loyalty accounts',
  'pos:loyalty:transact': 'Earn and redeem loyalty points at checkout',
  'pos:loyalty-program:read': 'View loyalty program rules',
  'pos:loyalty-program:manage': 'Create and edit loyalty program rules',
  'pos:cash-drawer:read': 'View cash drawer events',
  'pos:cash-drawer:manage': 'Record cash drawer events',
  'pos:cashier-pin:verify':
    'Identify another user (cashier or manager) by PIN — cashier switch and checkout override authorization',
  'pos:config:read': 'View POS configuration',
  'pos:config:manage': 'Manage POS configuration',
  'pos:customers:read': 'Search POS customers by phone',
  'pos:customers:create': 'Create a walk-in customer from the POS terminal',
  'pos:customers:update': "Correct a customer's details or co-makers from POS",
  'pos:financing-terms:read': 'View installment financing terms',
  'pos:financing-terms:manage': 'Create and edit installment financing terms',
  'pos:tpf-providers:read': 'View TPF (third-party financing) providers',
  'pos:tpf-providers:manage': 'Create and edit TPF (third-party financing) providers',
  'pos:cash-in-transit:read': 'View outstanding Cash-in-Transit sessions',
  'pos:cash-in-transit:manage':
    'Retired (Scenario 53) — the deposit is now accounting:cash-in-transit:manage',
  'pos:collections:manage':
    "Collect payments against a customer's existing installment dues at POS",
  'pos:acknowledgement-receipts:create':
    'Create acknowledgment receipts on New Receipts, and no other receipt type',
  'pos:new-receipts:edit': 'Edit a New Receipt, with a reason (Business Owner only)',
  'pos:withholding-log:read':
    'View the Withholding Log under Credit & Collections (a branch user sees only their own branch)',
  'pos:withholding-log:receive':
    "Mark a withholding sale's BIR 2307 as received, and ask Head Office to undo it (Branch cashier)",
  'pos:withholding-log:verify':
    'Tick Verified and write Remarks on a Withholding Log line (Head Office AR)',
  'pos:withholding-log:approve':
    'Approve or reject a request to take a 2307 back to Pending (Head Office AR)',
  'pos:cash-receipts-journal:read':
    'View the Cash Receipts Journal under Cash & Receipts (a branch user sees only their own branch)',
  'pos:cash-receipts-journal:edit':
    'Correct a recorded collection on the Cash Receipts Journal (receipt or invoice number, stub owner, payor, amount) or delete a mistaken one, with a reason (Head Office)',
  'pos:past-date:manage':
    'Turn Past date ON or OFF for a branch and business date, so its cashiers can encode sales for that past date (Accounting, Head Office)',
  'pos:recorded-sales:edit':
    "Edit a recorded sale's invoice date and agent, and each item's price used, credit, commission and SMI, for the POS Sales Report (Business Owner and Sales Admin Clerk)",
  'pos:reservations:read': 'View reservations on POS',
  'pos:reservations:create': 'Reserve an item by SKU or model at POS',
  'pos:reservations:fulfil':
    'Fulfil a reservation at POS: apply the deposit and collect the balance',
  'pos:reservations:cancel-request': 'Ask to cancel a reservation at POS',
  'pos:reservations:cancel-approve': 'Approve or reject a reservation cancellation at POS',
  'pos:service-drafts:create': 'Open a new service job / materials estimate',
  'pos:service-drafts:read': 'View service jobs / materials estimates',
  'pos:service-drafts:update': 'Edit a draft service job / materials estimate',
  'pos:service-drafts:cancel': 'Cancel a service job',
  'pos:service-drafts:source':
    'Check on-hand stock for a service job and raise a Purchase Request for any shortfall',
  'pos:service-drafts:install':
    'Start the install step on a service job (assign a technician) and record actual materials used',
  'pos:service-drafts:complete':
    'Complete a service job: deduct actual materials used from stock and close the job',
  'pos:sales-quotas:manage':
    'Set the monthly sales quota for each branch and the AC Unit + Services line',
  'pos:sales-category-figures:manage':
    'Enter past sales figures per branch, month and category for the Category per Branch report (Business Owner and Sales Admin Clerk)',
  'pos:*': 'Wildcard full POS access',
}

export type PosPermission = (typeof POS_PERMISSIONS)[keyof typeof POS_PERMISSIONS]
