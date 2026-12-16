import type { EditStatus } from '@/src/schema/crm/account-adjustment'

interface StatusInfo {
  value: EditStatus
  label: string
  definition: string
  affects: string
}

const BILLING_GOES_ON = 'Recorded on the account. Installments and penalties continue as before.'

export const STATUSES: StatusInfo[] = [
  {
    value: 'active',
    label: 'Active',
    definition: 'Account is currently active.',
    affects: 'Installments keep posting every month. No memo is required.',
  },
  {
    value: 'closed',
    label: 'Closed Account',
    definition: 'Account has been officially closed.',
    affects:
      'Marked closed and removed from the aging report. A remaining balance is not cleared by this.',
  },
  {
    value: 'repo',
    label: 'Repo',
    definition: 'Account has undergone repossession of the financed unit.',
    affects: BILLING_GOES_ON,
  },
  {
    value: 'remedial',
    label: 'Remedial',
    definition: 'Account is under remedial or collection intervention.',
    affects: BILLING_GOES_ON,
  },
  {
    value: 'skip_trace',
    label: 'Skip Trace',
    definition: "Customer's whereabouts or contact information needs to be located.",
    affects: BILLING_GOES_ON,
  },
  {
    value: 'restructure',
    label: 'Restructure',
    definition: 'Account is subject to a revised payment arrangement.',
    affects: 'Unpaid installments are replaced by the new terms below. Paid history stays.',
  },
  {
    value: 'repair',
    label: 'Repair',
    definition: 'Account is under repair-related processing.',
    affects: BILLING_GOES_ON,
  },
  {
    value: 'small_claims',
    label: 'Small Claims',
    definition: 'Account is being handled through small claims proceedings.',
    affects: BILLING_GOES_ON,
  },
  {
    value: 'write_off',
    label: 'Write Off',
    definition: 'Account has been classified for write-off.',
    affects:
      'Removed from the aging report. The balance is not cleared by this: issue a Write Off Credit Memo above.',
  },
]

/** Reached only by settling early, so offered only on an account already there. */
export const EARLY_CLOSED: StatusInfo = {
  value: 'early_closed',
  label: 'Paid Off Early',
  definition: 'Account was settled early.',
  affects: 'The account has been paid off.',
}
