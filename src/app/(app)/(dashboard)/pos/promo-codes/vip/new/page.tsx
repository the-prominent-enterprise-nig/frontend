import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import CampaignForm from '../_components/CampaignForm'

export const metadata = { title: 'New VIP Coupon Campaign | NIG Central' }

export default async function NewVipCampaignPage() {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, POS_PERMISSIONS.PROMO_CODES_MANAGE)) redirect('/403')
  return <CampaignForm mode="new" />
}
