import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can, isHeadOffice } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import PastDateSettings from './_components/PastDateSettings'

export const metadata = {
  title: 'Past Date | NIG Central',
}

// Past date mode (NIG, 2026-12-01): only Accounting at Head Office turns it ON
// or OFF (pos:past-date:manage, never through a wildcard).
export default async function PastDatePage(): Promise<React.JSX.Element> {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!isHeadOffice(session) || !can(session, POS_PERMISSIONS.PAST_DATE_MANAGE)) redirect('/403')
  return (
    <div className="min-h-full bg-zinc-50">
      <PastDateSettings />
    </div>
  )
}
