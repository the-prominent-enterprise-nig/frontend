import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import ExistingCampaign from '../../_components/ExistingCampaign'

export const metadata = { title: 'Edit VIP Coupon Campaign | NIG Central' }

export default async function EditVipCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, POS_PERMISSIONS.PROMO_CODES_MANAGE)) redirect('/403')
  return <ExistingCampaign id={(await params).id} mode="edit" />
}
