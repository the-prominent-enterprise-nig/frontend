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
import { editPastDate, turnOnPastDate, type PastDateEntry } from '../_actions/past-date'

function initialForm(entry?: PastDateEntry): TurnOnPastDateForm {
  if (entry) {
    return {
      branchId: entry.branchId,
      businessDate: entry.businessDate.slice(0, 10),
      remarks: entry.remarks,
    }
  }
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

/**
 * Scenario A: Head Office picks the branch and business date, and records why.
 * With `entry`, corrects that open Past date instead: its date and remarks,
 * never its branch. Mount it per entry (key), so the form starts from it.
 */
export function PastDateFormModal({
  open,
  entry,
  onClose,
  onDone,
}: {
  open: boolean
  entry?: PastDateEntry
  onClose: () => void
  onDone: () => void
}): React.JSX.Element {
  const branchOptions = useBranchOptions(open && !entry)
  const [serverError, setServerError] = useState<string | null>(null)
  const yesterday = addDaysIso(manilaToday(), -1)
  const { control, handleSubmit, reset, formState } = useForm<TurnOnPastDateForm>({
    resolver: zodResolver(turnOnPastDateSchema),
    defaultValues: initialForm(entry),
  })

  function close(): void {
    reset(initialForm(entry))
    setServerError(null)
    onClose()
  }

  const submit = handleSubmit(async (values) => {
    setServerError(null)
    const { branchId, ...change } = values
    const res = entry
      ? await editPastDate(entry.id, change)
      : await turnOnPastDate({ branchId, ...change })
    if (!res.success) {
      setServerError(res.message || res.error || 'Could not save Past date')
      return
    }
    reset(initialForm(entry))
    onDone()
  })

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={entry ? 'Edit Past date' : 'Turn ON Past date'}
      description={
        entry
          ? 'Correct the business date or the reason. This is only allowed while no sales have been added.'
          : 'Choose the branch and the business date the cashier will encode a transaction for, and record the reason.'
      }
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
            {submitLabel(!!entry, formState.isSubmitting)}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Branch" error={formState.errors.branchId?.message}>
            {entry ? (
              <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
                {entry.branch.name}
              </p>
            ) : (
              <Controller
                control={control}
                name="branchId"
                render={({ field }) => (
                  <SearchableSelect
                    portal
                    options={branchOptions}
                    value={field.value}
                    onChange={(v) => field.onChange(v)}
                    placeholder="Choose a branch"
                    ariaLabel="Branch"
                  />
                )}
              />
            )}
          </Field>
          <Field label="Business date" error={formState.errors.businessDate?.message}>
            <Controller
              control={control}
              name="businessDate"
              render={({ field }) => (
                <DatePickerButton
                  inModal
                  label="Business date"
                  value={field.value}
                  max={yesterday}
                  today={manilaToday()}
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
        </div>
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

function submitLabel(editing: boolean, busy: boolean): string {
  if (editing) return busy ? 'Saving…' : 'Save changes'
  return busy ? 'Turning ON…' : 'Turn ON'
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
