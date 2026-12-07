import { redirect } from 'next/navigation'
import { getSessionOrNull } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { CRM_PERMISSIONS } from '@/src/libs/guards/crm-permissions'
import WithholdingLogView from './_components/WithholdingLogView'

export const metadata = {
  title: 'Withholding Log | NIG Central',
  description:
    'Every withholding tax line on a completed cash sale, with its BIR 2307 status, verification and remarks',
}

// Docket NIG #122 — Credit & Collections › Withholding Log. A branch user reads
// their own branch's lines; Head Office AR, the accountant and the owner read
// every branch's. Verified and Remarks are Head Office AR's to write; the 2307
// status is set from the customer's invoice in CRM.
export default async function WithholdingLogPage() {
  const session = await getSessionOrNull()
  if (!session) redirect('/login')
  if (!can(session, POS_PERMISSIONS.WITHHOLDING_LOG_READ)) redirect('/403')

  // An invoice no. opens the customer's ledger through the door the viewer can
  // use: POS's for a cashier, CRM's otherwise; neither for a role that has none.
  const ledgerDoor = can(session, POS_PERMISSIONS.CUSTOMERS_READ)
    ? 'pos'
    : can(session, CRM_PERMISSIONS.CUSTOMERS_READ)
      ? 'crm'
      : null

  return (
    <div className="min-h-full bg-zinc-50">
      <WithholdingLogView
        sessionBranchId={session.branchId ?? null}
        sessionBranchName={session.branchName ?? null}
        canVerify={can(session, POS_PERMISSIONS.WITHHOLDING_LOG_VERIFY)}
        ledgerDoor={ledgerDoor}
      />
    </div>
  )
}
