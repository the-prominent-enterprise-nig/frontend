import { notFound, redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import type { JournalSource } from '@/src/libs/data/CashReceiptsJournalData'
import EditJournalEntryForm from '../../_components/EditJournalEntryForm'

export const metadata = { title: 'Edit collection | NIG Central' }

const SOURCES: JournalSource[] = ['pos_sale', 'cash_invoice', 'credit_collection', 'other_receipt']

// Docket NIG #109 — Head Office corrects a collection from the journal. A branch
// user never gets here, whatever role they hold.
export default async function EditJournalEntryPage({
  params,
}: {
  params: Promise<{ source: string; id: string }>
}) {
  const { source, id } = await params
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (session.branchId || !can(session, POS_PERMISSIONS.CASH_RECEIPTS_JOURNAL_EDIT)) {
    redirect('/403')
  }
  if (!SOURCES.includes(source as JournalSource)) notFound()

  return (
    <div className="min-h-full bg-zinc-50">
      <EditJournalEntryForm source={source as JournalSource} id={id} />
    </div>
  )
}
