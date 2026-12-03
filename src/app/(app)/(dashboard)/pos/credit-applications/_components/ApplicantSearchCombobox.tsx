'use client'

import { SearchCombobox } from '@/src/components/ui/SearchCombobox'
import { searchApplicantCustomers } from '../_actions/search-applicants'

type Props = {
  value: string
  onChange: (id: string) => void
  error?: string
  initialLabel?: string
}

export function ApplicantSearchCombobox({ value, onChange, error, initialLabel }: Props) {
  return (
    <SearchCombobox
      value={value}
      onChange={onChange}
      error={error}
      initialLabel={initialLabel}
      // The name and phone beside each result are the customer's own, and the
      // picked one is copied into this box. A remembered list kept showing
      // the phone from before an edit made in CRM.
      alwaysFresh
      queryKey="credit-application-applicant-search"
      placeholder="Search customer by name or phone…"
      typeToSearchMessage="Type to search for the applicant…"
      emptyMessage="No customers found"
      search={async (query) => {
        if (!query.trim()) return []
        const res = await searchApplicantCustomers(query.trim())
        return (res.data ?? []).map((c) => ({
          id: c.id,
          primary: c.name ?? c.phone ?? c.email ?? 'Unknown',
          secondary: c.phone ?? c.email ?? undefined,
        }))
      }}
    />
  )
}
