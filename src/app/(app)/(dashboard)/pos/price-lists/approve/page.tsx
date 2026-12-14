import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can, isHeadOffice } from '@/src/libs/guards/permission'
import { INVENTORY_PERMISSIONS } from '@/src/libs/guards/inventory-permissions'
import { ApproveAllPageView } from '../_components/ApproveAllPageView'

export const metadata = {
  title: 'Approve Price Lists | NIG Central',
  description: 'Approve every price list that is waiting',
}

export default async function ApprovePriceListsPage(): Promise<React.JSX.Element> {
  const session = await getSessionOrNull()

  if (!session) {
    redirect('/login')
  }

  if (!isHeadOffice(session) || !can(session, INVENTORY_PERMISSIONS.PRICE_LISTS_APPROVE)) {
    redirect('/403')
  }

  return (
    <div className="min-h-screen bg-[#fbfbfc]">
      <ApproveAllPageView />
    </div>
  )
}
