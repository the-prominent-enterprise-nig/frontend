import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { canAdjustAccounts } from '@/src/libs/guards/crm-permissions'
import AccountAdjustmentScreen from './_components/AccountAdjustmentScreen'

export const metadata = { title: 'Edit Customer Account | CRM' }

export default async function AdjustInstallmentAccountPage({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<React.JSX.Element> {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!canAdjustAccounts(session)) redirect('/403')

  const { id } = await params
  return <AccountAdjustmentScreen id={id} />
}
