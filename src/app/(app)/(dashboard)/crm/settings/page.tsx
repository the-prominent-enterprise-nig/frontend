import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { CRM_PERMISSIONS } from '@/src/libs/guards/crm-permissions'
import IncomeSourcesSettings from './_components/IncomeSourcesSettings'
import PipelineStagesSettings from './_components/PipelineStagesSettings'

export const metadata = { title: 'CRM Settings' }

export default async function CrmSettingsPage() {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, CRM_PERMISSIONS.PIPELINE_MANAGE)) redirect('/403')

  return (
    <div className="px-6 py-8 lg:px-10">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">CRM Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Configure your sales pipeline stages and the source of income tags.
        </p>
      </header>
      <PipelineStagesSettings tenantId={session.enterpriseOwnerId ?? session.id} />
      <IncomeSourcesSettings />
    </div>
  )
}
