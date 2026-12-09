import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import CashReceiptsJournalView from './_components/CashReceiptsJournalView'

export const metadata = {
  title: 'Cash Receipts Journal | NIG Central',
  description:
    'Every collection of the day across branches — POS sales, Cash Invoices, credit collections and other receipts — to review, filter and edit',
}

// Docket NIG #109 — Cash & Receipts › Cash Receipts Journal. A branch user reads
// their own branch's collections and never edits; Head Office (Accounting,
// Finance, Owners) reads every branch and corrects a line.
export default async function CashReceiptsJournalPage() {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, POS_PERMISSIONS.CASH_RECEIPTS_JOURNAL_READ)) redirect('/403')

  return (
    <div className="min-h-full bg-zinc-50">
      <CashReceiptsJournalView
        sessionBranchId={session.branchId ?? null}
        sessionBranchName={session.branchName ?? null}
        // A branch-assigned user never edits, whatever their role holds.
        canEdit={!session.branchId && can(session, POS_PERMISSIONS.CASH_RECEIPTS_JOURNAL_EDIT)}
      />
    </div>
  )
}
