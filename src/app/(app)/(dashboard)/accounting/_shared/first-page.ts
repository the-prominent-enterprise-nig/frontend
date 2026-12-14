import { can, canNavigateAny, type NavigationHolder } from '@/src/libs/guards/permission'
import { ACCOUNTING_PERMISSIONS } from '@/src/libs/guards/accounting-permissions'
import {
  BOOKS_HUB,
  CASH_BANKING_HUB,
  EXPENSES_HUB,
  PAYABLES_HUB,
  RECEIVABLES_HUB,
  type Hub,
} from './hubs'

/** Sidebar order (SideBar.tsx), Accounting's own permissions only. */
const HUBS: Hub[] = [BOOKS_HUB, RECEIVABLES_HUB, PAYABLES_HUB, EXPENSES_HUB]
const ITEMS: { href: string; permissions: string[] }[] = [
  ...HUBS.map((hub) => ({
    href: hub.entryHref,
    permissions: hub.tabs.flatMap((tab) => tab.permissions),
  })),
  { href: '/accounting/credit-memos', permissions: [ACCOUNTING_PERMISSIONS.CREDIT_MEMOS_READ] },
  {
    href: '/accounting/debit-memos',
    permissions: [
      ACCOUNTING_PERMISSIONS.DEBIT_MEMOS_READ,
      ACCOUNTING_PERMISSIONS.SUPPLIER_DEBIT_MEMOS_READ,
      ACCOUNTING_PERMISSIONS.INVENTORY_DEBIT_MEMOS_READ,
    ],
  },
  {
    href: CASH_BANKING_HUB.entryHref,
    permissions: CASH_BANKING_HUB.tabs.flatMap((tab) => tab.permissions),
  },
]

/** The first Accounting page the caller can open, or null when there is none. */
export function firstAccountingPage(session: NavigationHolder): string | null {
  const item = ITEMS.find((i) =>
    canNavigateAny(
      session,
      i.permissions.filter((p) => p.startsWith('accounting:'))
    )
  )
  return item?.href ?? null
}

/**
 * Whether /accounting has anything to show the caller. A role can hold an
 * Accounting permission that only allows an action, not a screen (the Branch
 * Custodian's cash-in-transit:manage, which records a deposit): the module
 * must not be where such a person lands, nor sit in their sidebar.
 */
export function hasAccountingPage(session: NavigationHolder): boolean {
  return (
    can(session, ACCOUNTING_PERMISSIONS.FINANCIAL_REPORT_READ) ||
    firstAccountingPage(session) !== null
  )
}
