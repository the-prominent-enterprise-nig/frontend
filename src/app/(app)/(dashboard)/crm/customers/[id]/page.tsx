import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { CRM_PERMISSIONS } from '@/src/libs/guards/crm-permissions'
import { REMINDERS_ENABLED } from '@/src/libs/features'
import { CREDIT_PERMISSIONS } from '@/src/libs/guards/credit-permissions'
import { FILES_PERMISSIONS } from '@/src/libs/guards/files-permissions'
import Customer360 from './_components/Customer360'

export const metadata = { title: 'Customer | CRM' }

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, CRM_PERMISSIONS.CUSTOMERS_READ)) redirect('/403')

  const { id } = await params
  return (
    <Customer360
      id={id}
      canEdit={can(session, CRM_PERMISSIONS.CUSTOMERS_UPDATE)}
      canDelete={can(session, CRM_PERMISSIONS.CUSTOMERS_DELETE)}
      canScheduleReminder={REMINDERS_ENABLED && can(session, CRM_PERMISSIONS.REMINDERS_CREATE)}
      canApplyForCredit={can(session, CREDIT_PERMISSIONS.APPLICATION_CREATE)}
      attachments={{
        view: can(session, FILES_PERMISSIONS.ATTACHMENTS_READ),
        add:
          can(session, FILES_PERMISSIONS.FILES_CREATE) &&
          can(session, FILES_PERMISSIONS.ATTACHMENTS_CREATE),
      }}
      canApplyDeposit={can(session, CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_APPLY_DEPOSIT)}
      currentUserId={session.id}
      tenantId={session.enterpriseOwnerId ?? session.id}
    />
  )
}
