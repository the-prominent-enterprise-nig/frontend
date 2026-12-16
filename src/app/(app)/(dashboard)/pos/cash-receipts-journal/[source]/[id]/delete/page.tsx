import { notFound, redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import DeleteJournalEntry from '../../../_components/DeleteJournalEntry'

export const metadata = { title: 'Delete receipt | NIG Central' }

// Head Office removes a collection keyed in by mistake. Only a credit
// collection's receipt can go this way.
export default async function DeleteJournalEntryPage({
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
  if (source !== 'credit_collection') notFound()

  return (
    <div className="min-h-full bg-zinc-50">
      <DeleteJournalEntry source={source} id={id} />
    </div>
  )
}
