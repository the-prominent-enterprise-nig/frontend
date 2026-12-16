'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import AttachmentsPanel from '@/src/components/common/AttachmentsPanel'
import { installmentAccountsApi } from '@/src/libs/api/crm'
import {
  accountAdjustmentSchema,
  memoTotal,
  type AccountAdjustmentContext,
  type AccountAdjustmentForm as FormValues,
  type AccountMemoRecord,
  type EditStatus,
  type SaveAccountAdjustmentInput,
} from '@/src/schema/crm/account-adjustment'
import MemoSection from './MemoSection'
import StatusSection, { type CollectorOption } from './StatusSection'
import { LABEL, manilaToday } from './format'

const ERRORS: Record<string, string> = {
  account_adjust_head_office_only: 'Only Head Office AR can edit this account.',
  credit_memo_exceeds_outstanding: 'The Credit Memo is more than the outstanding balance.',
  memo_date_in_future: 'The memo date cannot be in the future.',
  restructure_terms_required: 'Enter the new monthly installment, due date and term.',
  restructure_terms_do_not_match_balance:
    'The new monthly installment and term do not cover the outstanding balance exactly.',
  restructure_first_due_in_past: 'The new due date cannot be in the past.',
  restructure_nothing_outstanding: 'Nothing is outstanding, so there is nothing to restructure.',
  restructure_not_supported_for_this_plan: 'This older plan cannot be restructured here.',
}

const BAD_TERMS =
  'Enter a new monthly installment above 0, a due date from today on, and a term of 1 to 120 months.'

function validTerms(t: NonNullable<SaveAccountAdjustmentInput['restructure']>): boolean {
  const term = Number.isInteger(t.termMonths) && t.termMonths >= 1 && t.termMonths <= 120
  return term && t.monthlyInstallment > 0 && t.firstDueDate >= manilaToday()
}

function defaultsOf({ account }: AccountAdjustmentContext): FormValues {
  const status: EditStatus =
    account.status === 'written_off'
      ? 'write_off'
      : account.status === 'active'
        ? (account.arStatus ?? 'active')
        : account.status
  return {
    adjustment: 'none',
    memoDate: manilaToday(),
    reasonCode: '',
    lines: [],
    collectorId: account.collectorId ?? '',
    status,
    category: account.category ?? '',
    remarks: account.remarks ?? '',
    monthlyInstallment: String(account.monthlyInstallment || ''),
    // An overdue date cannot start a new arrangement, so it is not offered.
    firstDueDate: upcoming(account.nextDueDate),
    termMonths: '',
  }
}

function upcoming(date: string | null): string {
  const day = date?.slice(0, 10) ?? ''
  return day >= manilaToday() ? day : ''
}

function payloadOf(v: FormValues, context: AccountAdjustmentContext): SaveAccountAdjustmentInput {
  const restructuring = v.status === 'restructure' && context.account.arStatus !== 'restructure'
  return {
    status: v.status as EditStatus,
    collectorId: v.collectorId || undefined,
    category: (v.category || undefined) as SaveAccountAdjustmentInput['category'],
    remarks: v.remarks,
    memo:
      v.adjustment === 'none'
        ? undefined
        : {
            kind: v.adjustment,
            memoDate: v.memoDate,
            reasonCode: v.reasonCode,
            lines: v.lines
              .filter((l) => Number(l.amount) > 0)
              .map((l) => ({ particulars: l.particulars, amount: Number(l.amount) })),
          },
    restructure: restructuring
      ? {
          monthlyInstallment: Number(v.monthlyInstallment),
          firstDueDate: v.firstDueDate,
          termMonths: Number(v.termMonths),
        }
      : undefined,
  }
}

interface Props {
  id: string
  context: AccountAdjustmentContext
  collectors: CollectorOption[]
  onSaved: (memo: AccountMemoRecord | null) => void
}

export default function AccountAdjustmentForm({
  id,
  context,
  collectors,
  onSaved,
}: Props): React.JSX.Element {
  const [serverError, setServerError] = useState<string | null>(null)
  const { control, setValue, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(accountAdjustmentSchema),
    defaultValues: defaultsOf(context),
  })
  const [kind, lines] = useWatch({ control, name: ['adjustment', 'lines'] })
  const overCredit = kind === 'CM' && memoTotal(lines) > context.outstanding + 0.005
  const errors = {
    memoDate: formState.errors.memoDate?.message,
    reasonCode: formState.errors.reasonCode?.message,
    // The rule is on the whole list, so it is not re-checked as one amount is typed.
    lines:
      memoTotal(lines) > 0
        ? undefined
        : (formState.errors.lines?.message ?? formState.errors.lines?.root?.message),
  }

  async function save(values: FormValues): Promise<void> {
    setServerError(null)
    const payload = payloadOf(values, context)
    if (payload.restructure && !validTerms(payload.restructure)) return setServerError(BAD_TERMS)
    const res = await installmentAccountsApi.adjust(id, payload)
    if (res.success && res.data) return onSaved(res.data.memo)
    const message = res.message || res.error || 'Failed to save'
    setServerError(ERRORS[message] ?? message)
  }

  return (
    <form onSubmit={handleSubmit(save)} className="space-y-4">
      <Section step={1} title="Adjustment (CM / DM)">
        <MemoSection control={control} setValue={setValue} context={context} errors={errors} />
      </Section>
      <Section step={2} title="Status and assignment">
        <StatusSection control={control} context={context} collectors={collectors} />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Controller
            control={control}
            name="remarks"
            render={({ field }) => (
              <label className={LABEL}>
                Remarks
                <textarea
                  rows={3}
                  placeholder="Reason for the change, notes for the next collector…"
                  className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  {...field}
                />
              </label>
            )}
          />
          <AttachmentsPanel
            entityType="InstallmentAccount"
            entityId={id}
            description="Add supporting documents, such as a signed request or a photo of the ID."
            canRemove={false}
          />
        </div>
        {serverError && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </p>
        )}
        <div className="mt-4 flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
          <Link
            href={`/crm/installment-accounts/${id}`}
            className="w-full rounded-lg px-4 py-2 text-center text-sm font-medium text-gray-600 hover:bg-gray-100 sm:w-auto"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={formState.isSubmitting || overCredit}
            className="w-full rounded-lg bg-prominent-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-prominent-orange-700 disabled:opacity-50 sm:w-auto"
          >
            {formState.isSubmitting
              ? 'Saving…'
              : kind === 'none'
                ? 'Save changes'
                : `Save and issue ${kind}`}
          </button>
        </div>
      </Section>
    </form>
  )
}

function Section({
  step,
  title,
  children,
}: {
  step: number
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-prominent-purple-700 text-[13px] text-white">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}
