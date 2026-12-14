'use client'

import {
  Controller,
  useFieldArray,
  useWatch,
  type Control,
  type UseFormSetValue,
} from 'react-hook-form'
import { Plus, X } from 'lucide-react'
import SegmentedControl from '@/src/components/ui/SegmentedControl'
import {
  memoTotal,
  type AccountAdjustmentContext,
  type AccountAdjustmentForm,
  type MemoKind,
} from '@/src/schema/crm/account-adjustment'
import { FIELD, LABEL, manilaToday, peso } from './format'

interface Props {
  control: Control<AccountAdjustmentForm>
  setValue: UseFormSetValue<AccountAdjustmentForm>
  context: AccountAdjustmentContext
  errors: Partial<Record<'memoDate' | 'reasonCode' | 'lines', string>>
}

export default function MemoSection(props: Props): React.JSX.Element {
  const { control, setValue, context } = props
  const kind = useWatch({ control, name: 'adjustment' })

  function pickKind(next: 'none' | MemoKind): void {
    setValue('adjustment', next)
    if (next === 'none') return
    const first = context.reasons[next][0]
    setValue('reasonCode', first.code)
    setValue('lines', [{ particulars: first.label, amount: '' }])
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-prominent-purple-200 bg-prominent-purple-50 p-3 text-[13px] text-prominent-purple-800">
        Adjust the account first. Issue a Credit Memo (reduces the outstanding) or a Debit Memo
        (increases it), then update the status and assignment below. The memo is posted to the
        ledger when you save.
      </p>
      <div className="max-w-md">
        <SegmentedControl
          name="Adjustment"
          value={kind}
          onChange={pickKind}
          options={[
            { value: 'none', label: 'No adjustment' },
            { value: 'CM', label: 'Credit Memo (CM)' },
            { value: 'DM', label: 'Debit Memo (DM)' },
          ]}
        />
      </div>
      {kind !== 'none' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <MemoHeaderFields {...props} kind={kind} />
            <MemoLines {...props} />
          </div>
          <BalanceAfter control={control} outstanding={context.outstanding} kind={kind} />
        </div>
      )}
    </div>
  )
}

function MemoHeaderFields({
  control,
  setValue,
  context,
  errors,
  kind,
}: Props & { kind: MemoKind }): React.JSX.Element {
  const reasons = context.reasons[kind]
  const lines = useWatch({ control, name: 'lines' })

  /** Keeps the first line's particulars following the reason until typed over. */
  function pickReason(code: string): void {
    const label = reasons.find((r) => r.code === code)?.label ?? ''
    const first = lines[0]?.particulars ?? ''
    setValue('reasonCode', code)
    if (!first || reasons.some((r) => r.label === first)) setValue('lines.0.particulars', label)
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <label className={LABEL}>
        Memo no.
        <input className={FIELD} value={`${context.nextMemoNumbers[kind]} (auto)`} disabled />
      </label>
      <Controller
        control={control}
        name="memoDate"
        render={({ field }) => (
          <label className={LABEL}>
            Memo date
            <input type="date" className={FIELD} max={manilaToday()} {...field} />
            {errors.memoDate && <span className="text-[12px] text-red-600">{errors.memoDate}</span>}
          </label>
        )}
      />
      <Controller
        control={control}
        name="reasonCode"
        render={({ field }) => (
          <label className={LABEL}>
            Reason
            <select
              className={FIELD}
              value={field.value}
              onChange={(e) => pickReason(e.target.value)}
            >
              {reasons.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
            {errors.reasonCode && (
              <span className="text-[12px] text-red-600">{errors.reasonCode}</span>
            )}
          </label>
        )}
      />
    </div>
  )
}

function MemoLines({ control, context, errors }: Props): React.JSX.Element {
  const { fields, append, remove, update } = useFieldArray({ control, name: 'lines' })
  const lines = useWatch({ control, name: 'lines' })

  function useFullOutstanding(): void {
    const others = memoTotal(lines.slice(1))
    const rest = Math.max(context.outstanding - others, 0)
    update(0, { particulars: lines[0]?.particulars ?? '', amount: rest.toFixed(2) })
  }

  return (
    <div className="rounded-lg border border-gray-200">
      <div className="flex items-center justify-between gap-3 bg-gray-50 px-3 py-2">
        <h3 className="text-[13px] font-semibold text-gray-800">Particulars</h3>
        <div className="flex gap-4 text-[12px] font-semibold text-prominent-purple-700">
          <button type="button" onClick={useFullOutstanding}>
            Use full outstanding
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1"
            onClick={() => append({ particulars: '', amount: '' })}
          >
            <Plus className="h-3.5 w-3.5" /> Add line
          </button>
        </div>
      </div>
      {fields.map((row, i) => (
        <div key={row.id} className="flex items-center gap-2 border-t border-gray-100 p-3">
          <Controller
            control={control}
            name={`lines.${i}.particulars`}
            render={({ field }) => (
              <input
                aria-label={`Particulars ${i + 1}`}
                placeholder="Particulars"
                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                {...field}
              />
            )}
          />
          <Controller
            control={control}
            name={`lines.${i}.amount`}
            render={({ field }) => (
              <input
                aria-label={`Amount ${i + 1}`}
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-32 rounded-lg border border-gray-200 px-3 py-2 text-right text-sm"
                {...field}
              />
            )}
          />
          <button
            type="button"
            aria-label={`Remove line ${i + 1}`}
            disabled={fields.length === 1}
            onClick={() => remove(i)}
            className="p-1 text-gray-400 hover:text-red-600 disabled:opacity-30"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <p className="border-t border-gray-100 px-3 py-2 text-right text-sm text-gray-500">
        Total <strong className="ml-2 text-gray-900">{peso(memoTotal(lines))}</strong>
      </p>
      {errors.lines && <p className="px-3 pb-2 text-[12px] text-red-600">{errors.lines}</p>}
    </div>
  )
}

function BalanceAfter({
  control,
  outstanding,
  kind,
}: {
  control: Control<AccountAdjustmentForm>
  outstanding: number
  kind: MemoKind
}): React.JSX.Element {
  const total = memoTotal(useWatch({ control, name: 'lines' }))
  const credit = kind === 'CM'
  const after = outstanding + (credit ? -total : total)

  return (
    <aside className="text-sm">
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        Balance after this memo
      </h3>
      <p className="flex justify-between border-b border-gray-100 py-1.5">
        <span className="text-gray-600">Outstanding now</span>
        <strong>{peso(outstanding)}</strong>
      </p>
      <p className="flex justify-between py-1.5">
        <span className="text-gray-600">{credit ? 'Credit Memo' : 'Debit Memo'}</span>
        <strong className={credit ? 'text-green-700' : 'text-amber-700'}>
          {credit ? '−' : '+'}
          {peso(total)}
        </strong>
      </p>
      <p className="mt-1 flex justify-between rounded-lg border border-prominent-purple-200 bg-prominent-purple-50 px-3 py-2 font-semibold text-prominent-purple-900">
        <span>Outstanding after</span>
        <span className="text-lg">{peso(after)}</span>
      </p>
      {after < -0.005 && (
        <p className="mt-1 text-[12px] text-red-600">
          A Credit Memo cannot be more than the outstanding balance.
        </p>
      )}
      <p className="mt-2 text-[12px] text-gray-500">
        Saving issues the memo and posts it to the customer ledger. You can print it right after.
      </p>
    </aside>
  )
}
