import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import RequestEditForm from './_components/RequestEditForm'

export const metadata = {
  title: 'Request 2307 edit | NIG Central',
}

// Docket NIG #122 — the Branch cashier asks Head Office to take a received 2307
// back to Pending. Nobody undoes "2307 received" directly, so this page is the
// only way back, and it needs a reason.
export default async function RequestWithholdingEditPage({
  params,
}: {
  params: Promise<{ transactionId: string }>
}) {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, POS_PERMISSIONS.WITHHOLDING_LOG_RECEIVE)) redirect('/403')
  const { transactionId } = await params
  return <RequestEditForm transactionId={transactionId} />
}
