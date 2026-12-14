import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { ACCOUNTING_PERMISSIONS } from '@/src/libs/guards/accounting-permissions'
import { firstAccountingPage } from './_shared/first-page'
import AccountingDashboard from './_components/AccountingDashboard'

// The Accounting dashboard is the company's financial picture (P&L, balance
// sheet, aging, budgets), on accounting:financial_report:read. A role without
// it (the Access Levels clerks) lands on its first Accounting page instead of
// a dashboard whose every figure the server refuses; one with it loads only
// the widgets its permissions reach.

export default async function AccountingPage(): Promise<React.JSX.Element> {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, ACCOUNTING_PERMISSIONS.FINANCIAL_REPORT_READ)) {
    redirect(firstAccountingPage(session) ?? '/403')
  }
  return (
    <AccountingDashboard
      access={{
        reports: true,
        arInvoices: can(session, ACCOUNTING_PERMISSIONS.AR_INVOICES_READ),
        apBills: can(session, ACCOUNTING_PERMISSIONS.AP_BILLS_READ),
        bankAccounts: can(session, ACCOUNTING_PERMISSIONS.BANK_ACCOUNTS_READ),
        fixedAssets: can(session, ACCOUNTING_PERMISSIONS.FIXED_ASSET_READ),
        fiscalPeriods: can(session, ACCOUNTING_PERMISSIONS.FISCAL_READ),
        budgets: can(session, ACCOUNTING_PERMISSIONS.BUDGET_READ),
      }}
    />
  )
}
