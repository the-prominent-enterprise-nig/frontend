'use client'

import CategorySelect, { type CategorySelectOption } from '@/src/components/ui/CategorySelect'
import { fmtMoney } from '@/src/libs/data/AccountingV2Data'

export interface ElectricityFields {
  electricityAccountId: string
  /** The saved choice's wording, so an edit still names an account the list no longer offers. */
  electricityAccountLabel: string
  previousReading: string
  kwhConsumed: string
}

interface Props {
  values: ElectricityFields
  /** The line's amount, which the rate is worked out from. */
  amount: string
  accounts: CategorySelectOption[]
  onChange: (patch: Partial<ElectricityFields>) => void
}

const INPUT =
  'w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[13px] outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500'
const LABEL = 'mb-1 block truncate text-xs font-medium text-gray-600'

function ratePerKwh(amount: string, kwh: string): string {
  const total = Number(amount)
  const used = Number(kwh)
  return total > 0 && used > 0 ? fmtMoney(total / used) : '—'
}

/** What a line on Electricity / Light Expense also asks for: whose bill it is,
 * its reading, and the rate the amount works out to. */
export default function ElectricityDetails({
  values,
  amount,
  accounts,
  onChange,
}: Props): React.JSX.Element {
  const saved = values.electricityAccountId
  const options =
    saved && !accounts.some((a) => a.id === saved)
      ? [...accounts, { id: saved, name: values.electricityAccountLabel || 'Account', depth: 0 }]
      : accounts

  return (
    <div data-testid="line-electricity" className="mt-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-prominent-purple-900">
        Electricity details
      </p>
      <div className="grid gap-x-3 gap-y-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="min-w-0">
          <span className={LABEL}>Account No. - Branch *</span>
          <CategorySelect
            compact
            aria-label="Electric account"
            noun="electric accounts"
            value={saved || undefined}
            onChange={(id) =>
              onChange({ electricityAccountId: id ?? '', electricityAccountLabel: '' })
            }
            options={options}
            placeholder="— Select —"
          />
        </div>
        <label className="block min-w-0">
          <span className={LABEL}>Previous reading *</span>
          <input
            type="number"
            step="0.01"
            min="0"
            aria-label="Previous reading"
            value={values.previousReading}
            onChange={(e) => onChange({ previousReading: e.target.value })}
            className={INPUT}
          />
        </label>
        <label className="block min-w-0">
          <span className={LABEL}>kWh consumed *</span>
          <input
            type="number"
            step="0.01"
            min="0"
            aria-label="kWh consumed"
            value={values.kwhConsumed}
            onChange={(e) => onChange({ kwhConsumed: e.target.value })}
            className={INPUT}
          />
        </label>
        <div className="min-w-0">
          <span className={LABEL}>Rate per kWh (auto)</span>
          <output
            aria-label="Rate per kWh"
            className="block w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[13px] text-zinc-600"
          >
            {ratePerKwh(amount, values.kwhConsumed)}
          </output>
        </div>
      </div>
    </div>
  )
}
