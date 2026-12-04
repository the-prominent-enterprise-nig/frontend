'use client'

import EditReasonSection from '@/src/components/accounting/EditReasonSection'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import {
  PAYMENT_METHOD_OPTIONS,
  type AcknowledgementReceipt,
  type PaymentMethod,
} from '@/src/libs/data/AccountingV2Data'

/** Passed to a New Receipt form to have it edit a recorded receipt instead. */
export interface ReceiptEdit {
  receipt: AcknowledgementReceipt
  onSaved: () => void
  onCancel: () => void
}

/** How the money was paid — a check is told apart from cash only here. */
export function PaymentMethodField({
  value,
  onChange,
}: {
  value: PaymentMethod
  onChange: (method: PaymentMethod) => void
}): React.ReactElement {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-800">
        Payment method <span className="text-red-600">*</span>
      </span>
      <SearchableSelect
        value={value}
        onChange={(method) => onChange(method as PaymentMethod)}
        options={PAYMENT_METHOD_OPTIONS}
        ariaLabel="Payment method"
      />
    </label>
  )
}

/** Why a recorded receipt is changing. */
export default function EditReceiptFields({
  reason,
  onReasonChange,
  ownerEdit,
  financialChange,
}: {
  reason: string
  onReasonChange: (reason: string) => void
  ownerEdit: boolean
  financialChange: boolean
}): React.ReactElement {
  return (
    <>
      {ownerEdit && (
        <EditReasonSection
          value={reason}
          onChange={onReasonChange}
          testId="receipt-edit-reason"
          what="receipt"
        />
      )}
      {financialChange && !ownerEdit && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-800">
            Correction Reason <span className="text-red-600">*</span>
          </span>
          <input
            value={reason}
            maxLength={500}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="Why the amount or credit entry is changing"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />
        </label>
      )}
    </>
  )
}
