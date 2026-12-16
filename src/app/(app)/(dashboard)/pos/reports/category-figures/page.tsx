import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import CategoryFiguresView from './_components/CategoryFiguresView'

export const metadata = {
  title: 'Past Sales Figures | NIG Central',
  description: 'Past sales per branch, month and category for the Category per Branch report',
}

export default async function CategoryFiguresPage(): Promise<React.JSX.Element> {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  // Business Owner and Sales Admin Clerk; a pos:*:* wildcard never reaches it.
  if (!can(session, POS_PERMISSIONS.SALES_CATEGORY_FIGURES_MANAGE)) redirect('/403')

  // Suspense: the view reads the year from the URL (useSearchParams).
  return (
    <div className="min-h-screen bg-zinc-50">
      <Suspense>
        <CategoryFiguresView />
      </Suspense>
    </div>
  )
}
