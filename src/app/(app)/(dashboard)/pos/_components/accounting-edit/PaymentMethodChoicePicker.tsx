'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import type { PaymentMethodConfig } from '@/src/schema/pos'
import { getPaymentMethods } from '../../_actions/pos-actions'

/** A payment's method as an Accounting edit names it. */
export interface MethodChoice {
  paymentMethodConfigId: string
  paymentMethodOptionId: string | null
}

/** Money in the drawer or with a processor/bank: what an edit may move a
 * payment between (mirrors the backend's EDITABLE_POS_METHODS). */
const EDITABLE_KEYS = new Set(['cash', 'card', 'qr', 'bank_transfer'])

function useEditableMethods(allowCustom: boolean): PaymentMethodConfig[] {
  const { data } = useQuery({
    queryKey: ['pos-payment-methods'],
    queryFn: () => getPaymentMethods(),
    staleTime: 5 * 60_000,
  })
  const all = data?.success ? (data.data?.data ?? []) : []
  return all.filter((m) => m.isEnabled && (m.key ? EDITABLE_KEYS.has(m.key) : allowCustom))
}

/**
 * Method + provider/terminal/bank, the same choice checkout offers. A custom
 * method is offered for a POS payment only (a collection receipt has none).
 */
export function PaymentMethodChoicePicker({
  value,
  onChange,
  allowCustom = false,
  label = 'Payment method',
}: {
  value: MethodChoice
  onChange: (next: MethodChoice) => void
  allowCustom?: boolean
  label?: string
}): React.JSX.Element {
  const methods = useEditableMethods(allowCustom)
  const current = methods.find((m) => m.id === value.paymentMethodConfigId)
  const methodOptions = useMemo(
    () => methods.map((m) => ({ value: m.id, label: m.label || m.name })),
    [methods]
  )
  const subOptions = (current?.options ?? [])
    .filter((o) => o.isEnabled)
    .map((o) => ({ value: o.id, label: o.name }))

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
        {label}
        <SearchableSelect
          portal
          ariaLabel={label}
          value={value.paymentMethodConfigId}
          options={methodOptions}
          onChange={(v) => onChange({ paymentMethodConfigId: v, paymentMethodOptionId: null })}
        />
      </div>
      {subOptions.length > 0 && (
        <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
          Provider / terminal / bank
          <SearchableSelect
            portal
            ariaLabel="Provider, terminal or bank"
            value={value.paymentMethodOptionId ?? ''}
            options={subOptions}
            clearable
            onChange={(v) => onChange({ ...value, paymentMethodOptionId: v || null })}
          />
        </div>
      )}
    </div>
  )
}
