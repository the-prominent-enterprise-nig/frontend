// Permissions that a module wildcard can never hand out. Mirrors the backend's
// src/auth/explicit-only-permissions.ts.
//
// `accounting:*:*`, `pos:*:*` and `inventory:*` match every permission in their module, which
// is how a "Business Owner only" permission ends up in the wrong hands. These
// two let a person change an entry that is already recorded, so a role holds
// them only through the row itself (the Business Owner holds every row), never
// a wildcard. An owner can still tick them for another role under
// Settings › Roles & Access › Advanced.

/** Edit a recorded Expense, Payables entry, Inter-Account Transfer or
 * Collected Funds History deposit. A reason is required with every edit. */
export const RECORDED_ENTRIES_EDIT = 'accounting:recorded-entries:edit'

/** Edit a New Receipt in POS. A reason is required with every edit. */
export const NEW_RECEIPTS_EDIT = 'pos:new-receipts:edit'

/** "Edit entry" on a recorded POS sale: its agent, credit, commission, SMI and
 * invoice date, for the POS Sales Report only (Docket #49). */
export const RECORDED_SALES_EDIT = 'pos:recorded-sales:edit'

/** Editing, deleting or merging a customer record or its ledger (installment
 * account) is the Business Owner's alone; every other role reads, creates and
 * records payments. POS › Customers › Edit writes the same record. Mirrors the
 * backend's CRM_OWNER_ONLY_EDITS. */
export const CRM_OWNER_ONLY_EDITS: readonly string[] = [
  'crm:customers:update',
  'crm:customers:delete',
  'crm:customers:merge',
  'crm:installment-accounts:update',
  'crm:installment-accounts:delete',
  'pos:customers:update',
]

/** Amend a purchase order the supplier already has (sent or partially
 * received), with a reason (NIG, 2026-12-02). */
export const PO_AMEND = 'inventory:purchase-orders:amend'

/** Apply a customer's unapplied deposit to an aging account (Docket #91). */
export const DEPOSIT_APPLY = 'crm:installment-accounts:apply_deposit'

/** Approve or reject such a request (Docket #91). */
export const DEPOSIT_APPROVE = 'crm:installment-accounts:approve_deposit'

/** The Withholding Log (Docket #122): marking a withholding sale's BIR 2307 as
 * received and asking Head Office to undo it (the Branch cashier). */
export const WITHHOLDING_LOG_RECEIVE = 'pos:withholding-log:receive'

/** Ticking Verified and writing Remarks on a log line (Head Office AR). */
export const WITHHOLDING_LOG_VERIFY = 'pos:withholding-log:verify'

/** Deciding a request to take a 2307 back to Pending (Head Office AR). */
export const WITHHOLDING_LOG_APPROVE = 'pos:withholding-log:approve'
/** Correct a recorded collection on the Cash Receipts Journal (Docket #109):
 * receipt or invoice number, stub owner, payor, amount, or delete a mistaken
 * collection, with a reason (Head Office). */
export const CASH_RECEIPTS_JOURNAL_EDIT = 'pos:cash-receipts-journal:edit'

/** The AR edit screen on the customer ledger (status, assignment, Credit and
 * Debit Memos). Business Owner and AR Clerks, from Head Office. */
export const ACCOUNT_ADJUST = 'crm:installment-accounts:adjust'

/** Turn Past date ON or OFF for a branch and business date, so its cashiers
 * can encode sales for that past date (Accounting, Head Office). */
export const PAST_DATE_MANAGE = 'pos:past-date:manage'

/** Enter past sales figures for the Category per Branch report (Docket #125). */
export const SALES_CATEGORY_FIGURES_MANAGE = 'pos:sales-category-figures:manage'

const EXPLICIT_ONLY: ReadonlySet<string> = new Set([
  ACCOUNT_ADJUST,
  RECORDED_ENTRIES_EDIT,
  NEW_RECEIPTS_EDIT,
  RECORDED_SALES_EDIT,
  PO_AMEND,
  DEPOSIT_APPLY,
  DEPOSIT_APPROVE,
  WITHHOLDING_LOG_RECEIVE,
  WITHHOLDING_LOG_VERIFY,
  WITHHOLDING_LOG_APPROVE,
  CASH_RECEIPTS_JOURNAL_EDIT,
  PAST_DATE_MANAGE,
  SALES_CATEGORY_FIGURES_MANAGE,
  ...CRM_OWNER_ONLY_EDITS,
])

export function isExplicitOnlyPermission(permission: string): boolean {
  return EXPLICIT_ONLY.has(permission)
}

/** The same test for a permission row from the catalogue. */
export function isExplicitOnlyRow(row: {
  module: string
  resource: string
  action: string
}): boolean {
  return EXPLICIT_ONLY.has(`${row.module}:${row.resource}:${row.action}`)
}
