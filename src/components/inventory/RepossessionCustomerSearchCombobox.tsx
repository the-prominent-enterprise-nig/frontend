'use client'

import { useState } from 'react'
import { SearchCombobox, type SearchComboboxOption } from '@/src/components/ui/SearchCombobox'
import {
  createReceivingCustomer,
  searchReceivingCustomers,
  type ReceivingCustomer,
} from '@/src/app/(app)/(dashboard)/inventory/goods-receiving/_actions/receiving-customers'

/** How many recent customers the field offers before anyone types. */
const RECENT_COUNT = 5

const INPUT =
  'h-9.5 w-full rounded-lg border border-[#d3d3db] bg-white px-2.5 text-[12.5px] outline-none focus:border-[#5b21b6] focus:shadow-[0_0_0_3px_#f0e9fc]'

async function searchOptions(query: string): Promise<SearchComboboxOption[]> {
  const typed = query.trim()
  const res = await searchReceivingCustomers(typed)
  const rows = res.data ?? []
  return (typed ? rows : rows.slice(0, RECENT_COUNT)).map((c) => ({
    id: c.id,
    primary: c.name,
    secondary: [c.customerCode, c.phone].filter(Boolean).join(' · ') || undefined,
    meta: c,
  }))
}

type Props = {
  onPick: (customer: ReceivingCustomer) => void
  error?: string
}

/** Create RR — the customer a repair, return or repossession came from. One
 * not in the system yet is typed in and added on the spot. */
export function RepossessionCustomerSearchCombobox({ onPick, error }: Props): React.ReactElement {
  const [newName, setNewName] = useState<string | null>(null)

  if (newName !== null) {
    return (
      <NewCustomerFields initialName={newName} onSaved={onPick} onCancel={() => setNewName(null)} />
    )
  }
  return (
    <SearchCombobox
      value=""
      onChange={() => undefined}
      onSelect={(option) => onPick(option.meta as ReceivingCustomer)}
      error={error}
      queryKey="receiving-customer-search"
      placeholder="Search or type a customer name…"
      typeToSearchMessage="Type a name or phone number…"
      emptyMessage="No customers found"
      search={searchOptions}
      addOption={{
        label: (typed) => `+ Add "${typed}" as new customer`,
        onAdd: setNewName,
      }}
    />
  )
}

function NewCustomerFields({
  initialName,
  onSaved,
  onCancel,
}: {
  initialName: string
  onSaved: (customer: ReceivingCustomer) => void
  onCancel: () => void
}): React.ReactElement {
  const [name, setName] = useState(initialName)
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(): Promise<void> {
    setSaving(true)
    setError(null)
    const res = await createReceivingCustomer({
      name: name.trim(),
      phone: phone.trim() || undefined,
    })
    setSaving(false)
    if (res.success && res.data) onSaved(res.data)
    else setError(res.message || res.error || 'Could not add the customer.')
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={255}
        placeholder="Customer name"
        aria-label="New customer name"
        className={INPUT}
      />
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        maxLength={50}
        placeholder="Phone (optional)"
        aria-label="New customer phone"
        className={INPUT}
      />
      {error && <span className="text-[11px] text-[#b42318]">{error}</span>}
      <div className="flex gap-3 text-[12px] font-medium text-[#3f1490]">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !name.trim()}
          className="hover:underline disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save customer'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="hover:underline disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
