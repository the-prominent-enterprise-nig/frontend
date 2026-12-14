'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/src/components/ui/Modal'
import { manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'
import type { PosPayment, PosTransaction } from '@/src/schema/pos'
import {
  closedInvoiceEditSchema,
  type ClosedInvoiceEditForm,
} from '@/src/schema/pos/accounting-edit'
import { DatePickerButton } from '../DatePickerButton'
import {
  editClosedInvoice,
  type ClosedInvoiceEditInput,
} from '../../_actions/accounting-edit-actions'
import { PaymentMethodChoicePicker } from './PaymentMethodChoicePicker'
import { UpdatedRecordsList } from './UpdatedRecordsList'

/** The tenders an edit may relabel (mirrors the backend's EDITABLE_POS_METHODS). */
const EDITABLE_METHODS = new Set(['cash', 'card', 'qr', 'bank_transfer', 'gcash', 'maya', 'custom'])

const peso = (n: number): string =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

function defaultsOf(tx: PosTransaction): ClosedInvoiceEditForm {
  return {
    salesInvoiceNumber: tx.salesInvoiceNumber ?? '',
    date: manilaDateOf(tx.occurredAt ?? tx.createdAt),
    payments: editablePayments(tx).map((p) => ({
      paymentId: p.id,
      paymentMethodConfigId: p.paymentMethodConfigId ?? '',
      paymentMethodOptionId: p.paymentMethodOptionId ?? null,
    })),
    editReason: '',
  }
}

function editablePayments(tx: PosTransaction): PosPayment[] {
  return (tx.payments ?? []).filter((p) => EDITABLE_METHODS.has(p.paymentMethod))
}

/** Only what changed is sent: the server refuses an edit that changes nothing. */
function changesOf(tx: PosTransaction, v: ClosedInvoiceEditForm): ClosedInvoiceEditInput {
  const start = defaultsOf(tx)
  const payments = v.payments.filter((p, i) => {
    const was = start.payments[i]
    return (
      !!p.paymentMethodConfigId &&
      (p.paymentMethodConfigId !== was.paymentMethodConfigId ||
        p.paymentMethodOptionId !== was.paymentMethodOptionId)
    )
  })
  return {
    editReason: v.editReason.trim(),
    ...(v.salesInvoiceNumber.trim() !== start.salesInvoiceNumber
      ? { salesInvoiceNumber: v.salesInvoiceNumber.trim() }
      : {}),
    ...(v.date !== start.date ? { date: v.date } : {}),
    ...(payments.length ? { payments } : {}),
  }
}

/**
 * Accounting's edit of a closed invoice (NIG, 2026-12-01, Scenario D) — Head
 * Office only. Changes the invoice number, the date and the payment method;
 * amounts, items, quantity, price, discount, VAT and total stay read-only.
 */
export function ClosedInvoiceEditModal({
  tx,
  open,
  onClose,
}: {
  tx: PosTransaction
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const qc = useQueryClient()
  const [serverError, setServerError] = useState<string | null>(null)
  const [updated, setUpdated] = useState<string[] | null>(null)
  const { control, handleSubmit, reset, formState } = useForm<ClosedInvoiceEditForm>({
    resolver: zodResolver(closedInvoiceEditSchema),
    defaultValues: defaultsOf(tx),
  })

  function close(): void {
    reset(defaultsOf(tx))
    setServerError(null)
    setUpdated(null)
    onClose()
  }

  const submit = handleSubmit(async (values) => {
    setServerError(null)
    const res = await editClosedInvoice(tx.id, changesOf(tx, values))
    if (!res.success) {
      setServerError(res.message || res.error || 'Could not save the change')
      return
    }
    setUpdated(res.data?.updatedRecords ?? [])
    qc.invalidateQueries({ queryKey: ['pos-transaction', tx.id] })
    qc.invalidateQueries({ queryKey: ['pos-transactions'] })
  })

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title="Edit closed invoice"
      description="Accounting, Head Office. Only the invoice number, date and payment method can change; a reason is required."
      footer={
        updated ? undefined : (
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
              {formState.isSubmitting ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        )
      }
    >
      {updated ? (
        <UpdatedRecordsList records={updated} onDone={close} />
      ) : (
        <EditFields tx={tx} control={control} errors={formState.errors} serverError={serverError} />
      )}
    </Modal>
  )
}

function EditFields({
  tx,
  control,
  errors,
  serverError,
}: {
  tx: PosTransaction
  control: ReturnType<typeof useForm<ClosedInvoiceEditForm>>['control']
  errors: ReturnType<typeof useForm<ClosedInvoiceEditForm>>['formState']['errors']
  serverError: string | null
}): React.JSX.Element {
  const payments = editablePayments(tx)
  return (
    <div className="space-y-4">
      <ReadOnlyFigures tx={tx} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Labelled label="Invoice number" error={errors.salesInvoiceNumber?.message}>
          <Controller
            control={control}
            name="salesInvoiceNumber"
            render={({ field }) => <input {...field} maxLength={100} className="input" />}
          />
        </Labelled>
        <Labelled label="Date" error={errors.date?.message}>
          <Controller
            control={control}
            name="date"
            render={({ field }) => (
              <DatePickerButton
                inModal
                label="Date"
                value={field.value}
                max={manilaToday()}
                today={manilaToday()}
                onChange={field.onChange}
              />
            )}
          />
        </Labelled>
      </div>
      {payments.map((p, i) => (
        <div key={p.id} className="rounded-lg border border-gray-200 p-3">
          <p className="mb-2 text-xs text-ink-muted">
            Payment {i + 1} · {peso(p.amount)} (amount read-only)
          </p>
          <Controller
            control={control}
            name={`payments.${i}`}
            render={({ field }) => (
              <PaymentMethodChoicePicker
                allowCustom
                value={field.value}
                onChange={(next) => field.onChange({ ...field.value, ...next })}
              />
            )}
          />
        </div>
      ))}
      <Labelled label="Reason for the change *" error={errors.editReason?.message}>
        <Controller
          control={control}
          name="editReason"
          render={({ field }) => (
            <textarea {...field} rows={3} maxLength={500} className="input resize-y" />
          )}
        />
      </Labelled>
      <p className="text-xs text-ink-muted">
        A new date moves the sale&apos;s journal entries to that day; the sale keeps its session. A
        new method posts a reclassification entry and restates a closed session&apos;s figures, and
        is refused once the session is in a recorded deposit. Dates in a locked accounting period
        are refused.
      </p>
      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {serverError}
        </p>
      )}
    </div>
  )
}

function ReadOnlyFigures({ tx }: { tx: PosTransaction }): React.JSX.Element {
  const facts: Array<[string, string]> = [
    ['Items', String(tx.lines?.length ?? 0)],
    ['Discount', peso(Number(tx.discountTotal ?? 0))],
    ['VAT', peso(Number(tx.taxTotal ?? 0))],
    ['Total', peso(Number(tx.totalAmount ?? 0))],
  ]
  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 sm:grid-cols-4">
      {facts.map(([k, v]) => (
        <div key={k}>
          <p className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">{k}</p>
          <p className="text-sm text-gray-900">{v}</p>
        </div>
      ))}
    </div>
  )
}

function Labelled({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
      {label}
      {children}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}
