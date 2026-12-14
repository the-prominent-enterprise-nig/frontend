'use client'

import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Modal } from '@/src/components/ui/Modal'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { DatePickerButton } from '../../_components/DatePickerButton'
import { getBranches, type Branch } from '../../_actions/pos-actions'
import { addDaysIso, manilaToday } from '@/src/libs/format/manila-date'
import { turnOnPastDateSchema, type TurnOnPastDateForm } from '@/src/schema/pos/past-date'
import { turnOnPastDate } from '../_actions/past-date'

function emptyForm(): TurnOnPastDateForm {
  return { branchId: '', businessDate: addDaysIso(manilaToday(), -1), remarks: '' }
}

function useBranchOptions(open: boolean): Array<{ value: string; label: string }> {
  const [branches, setBranches] = useState<Branch[]>([])
  useEffect(() => {
    if (!open || branches.length) return
    getBranches().then((res) => setBranches(res.success ? (res.data ?? []) : []))
  }, [open, branches.length])
  return useMemo(() => branches.map((b) => ({ value: b.id, label: b.name })), [branches])
}

/** Scenario A: Head Office picks the branch and business date, and records why. */
export function TurnOnPastDateModal({
  open,
  onClose,
  onDone,
}: {
  open: boolean
  onClose: () => void
  onDone: () => void
}): React.JSX.Element {
  const branchOptions = useBranchOptions(open)
  const [serverError, setServerError] = useState<string | null>(null)
  const yesterday = addDaysIso(manilaToday(), -1)
  const { control, handleSubmit, reset, formState } = useForm<TurnOnPastDateForm>({
    resolver: zodResolver(turnOnPastDateSchema),
    defaultValues: emptyForm(),
  })

  function close(): void {
    reset(emptyForm())
    setServerError(null)
    onClose()
  }

  const submit = handleSubmit(async (values) => {
    setServerError(null)
    const res = await turnOnPastDate(values)
    if (!res.success) {
      setServerError(res.message || res.error || 'Could not turn on Past date')
      return
    }
    reset(emptyForm())
    onDone()
  })

  return (
    <Modal
      open={open}
      onClose={close}
      title="Turn ON Past date"
      description="Choose the branch and the business date the cashier will encode a transaction for, and record the reason."
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={formState.isSubmitting}
            onClick={submit}
          >
            {formState.isSubmitting ? 'Turning ON…' : 'Turn ON'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Branch" error={formState.errors.branchId?.message}>
          <Controller
            control={control}
            name="branchId"
            render={({ field }) => (
              <SearchableSelect
                options={branchOptions}
                value={field.value}
                onChange={(v) => field.onChange(v)}
                placeholder="Choose a branch"
                ariaLabel="Branch"
              />
            )}
          />
        </Field>
        <Field label="Business date" error={formState.errors.businessDate?.message}>
          <Controller
            control={control}
            name="businessDate"
            render={({ field }) => (
              <DatePickerButton
                label="Business date"
                value={field.value}
                max={yesterday}
                today={manilaToday()}
                onChange={field.onChange}
              />
            )}
          />
        </Field>
        <Field label="Remarks (required)" error={formState.errors.remarks?.message}>
          <Controller
            control={control}
            name="remarks"
            render={({ field }) => (
              <textarea
                {...field}
                rows={3}
                maxLength={1000}
                placeholder="e.g. Sales event, missed encoding"
                className="input resize-y"
              />
            )}
          />
        </Field>
        <p className="text-sm text-ink-muted">
          Future dates are not allowed. Dates in a locked accounting period are blocked.
        </p>
        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </p>
        )}
      </div>
    </Modal>
  )
}

function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-gray-800">{label}</p>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
