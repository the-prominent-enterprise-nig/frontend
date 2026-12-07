import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import WithholdingEditRequestsList from './_components/WithholdingEditRequestsList'

export const metadata = {
  title: '2307 Edit Requests | NIG Central',
}

// Docket NIG #122 — requests to take a received 2307 back to Pending. The Branch
// cashier (receive) sees their own branch's; Head Office AR (approve) decides.
export default async function WithholdingEditRequestsPage() {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  const canApprove = can(session, POS_PERMISSIONS.WITHHOLDING_LOG_APPROVE)
  if (!canApprove && !can(session, POS_PERMISSIONS.WITHHOLDING_LOG_RECEIVE)) redirect('/403')
  return (
    <div className="min-h-full bg-zinc-50">
      <WithholdingEditRequestsList canApprove={canApprove} />
    </div>
  )
}
