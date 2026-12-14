'use client'

import { Controller, useWatch, type Control } from 'react-hook-form'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import {
  memoTotal,
  type AccountAdjustmentContext,
  type AccountAdjustmentForm,
} from '@/src/schema/crm/account-adjustment'
import { FIELD, LABEL, manilaToday, peso } from './format'
import { EARLY_CLOSED, STATUSES } from './statuses'

export interface CollectorOption {
  id: string
  name: string
  stubNumber: string
}

interface Props {
  control: Control<AccountAdjustmentForm>
  context: AccountAdjustmentContext
  collectors: CollectorOption[]
}

/** A is only given at creation and C only through approval. */
function categoryOptions(original: string | null): string[] {
  return [...(original === 'A' ? ['A'] : []), 'B', ...(original === 'C' ? ['C'] : []), 'D']
}

export default function StatusSection({ control, context, collectors }: Props): React.JSX.Element {
  const status = useWatch({ control, name: 'status' })
  const options = context.account.status === 'early_closed' ? [...STATUSES, EARLY_CLOSED] : STATUSES
  const info = options.find((s) => s.value === status)
  // Terms are asked once; an account already restructured keeps them.
  const newTerms = status === 'restructure' && context.account.arStatus !== 'restructure'

  return (
    <div className="space-y-4">
      <AdjustmentStrip control={control} outstanding={context.outstanding} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <span className={LABEL}>Collector</span>
          <Controller
            control={control}
            name="collectorId"
            render={({ field }) => (
              <SearchableSelect
                ariaLabel="Collector"
                className="mt-1 w-full"
                placeholder="Unassigned collector"
                value={field.value}
                onChange={field.onChange}
                options={collectors.map((c) => ({
                  value: c.id,
                  label: `${c.stubNumber} — ${c.name}`,
                }))}
              />
            )}
          />
        </div>
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <label className={LABEL}>
              Status
              <select className={FIELD} {...field}>
                {options.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        />
        <Controller
          control={control}
          name="category"
          render={({ field }) => (
            <label className={LABEL}>
              Category
              <select className={FIELD} {...field}>
                {!context.account.category && <option value="">No category</option>}
                {categoryOptions(context.account.category).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )}
        />
      </div>
      {info && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-[13px]">
          <p className="mb-2 font-semibold text-prominent-purple-800">{info.label}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <p>
              <span className="block text-[11px] font-semibold uppercase text-gray-500">
                Definition
              </span>
              {info.definition}
            </p>
            <p>
              <span className="block text-[11px] font-semibold uppercase text-gray-500">
                What it affects
              </span>
              {info.affects}
            </p>
          </div>
        </div>
      )}
      {newTerms && <RestructureFields control={control} />}
      <p className="text-[12px] text-gray-500">
        Category: A is given to every new account for its first month, then it moves to B on its
        own. Graduation to Category C needs management approval — request it from the account detail
        page instead of editing directly here.
      </p>
    </div>
  )
}

function AdjustmentStrip({
  control,
  outstanding,
}: {
  control: Control<AccountAdjustmentForm>
  outstanding: number
}): React.JSX.Element {
  const [kind, lines] = useWatch({ control, name: ['adjustment', 'lines'] })
  const total = memoTotal(lines)
  const text =
    kind === 'none'
      ? `No adjustment · outstanding stays ${peso(outstanding)}`
      : `${kind} · ${kind === 'CM' ? '−' : '+'}${peso(total)} · outstanding after ${peso(
          outstanding + (kind === 'CM' ? -total : total)
        )}`
  return (
    <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
      <strong>Adjustment above</strong> · {text}
    </p>
  )
}

function RestructureFields({
  control,
}: {
  control: Control<AccountAdjustmentForm>
}): React.JSX.Element {
  const fields = [
    { name: 'monthlyInstallment', label: 'New monthly (₱)', type: 'number', step: '0.01' },
    { name: 'firstDueDate', label: 'New due date', type: 'date', step: undefined },
    { name: 'termMonths', label: 'New term (months)', type: 'number', step: '1' },
  ] as const

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {fields.map((f) => (
        <Controller
          key={f.name}
          control={control}
          name={f.name}
          render={({ field }) => (
            <label className={LABEL}>
              {f.label}
              <input
                type={f.type}
                step={f.step}
                min={f.type === 'date' ? manilaToday() : '0'}
                className={FIELD}
                {...field}
              />
            </label>
          )}
        />
      ))}
      <p className="text-[12px] text-gray-500 sm:col-span-3">
        The new term must cover the outstanding balance exactly, with the last month taking whatever
        remains.
      </p>
    </div>
  )
}
