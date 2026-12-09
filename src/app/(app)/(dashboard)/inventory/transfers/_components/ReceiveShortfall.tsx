'use client'

import React from 'react'
import { Controller, useWatch, type Control } from 'react-hook-form'
import { PackageX } from 'lucide-react'
import type { ReceiveTransferFormValues, TransferSummary } from '@/src/schema/inventory/transfers'

/**
 * Under a receive line with units not received: are they still on their way
 * (the transfer stays open for a later receipt) or were they never on the
 * truck (they go back to the source with this receipt)? Hidden once every
 * unit on the line is ticked, and for repair units, which have to arrive.
 */
export function NotDeliveredChoice({
  control,
  index,
}: {
  control: Control<ReceiveTransferFormValues>
  index: number
}): React.JSX.Element | null {
  const line = useWatch({ control, name: `lines.${index}` })
  const left = Number(line?.dispatchedQty ?? 0) - (Number(line?.quantityReceived) || 0)
  if (!line || left <= 0 || line.repairUnit) return null
  const unitWord = line.isSerial ? 'This unit' : `${left} not received`
  return (
    <Controller
      name={`lines.${index}.notDelivered`}
      control={control}
      render={({ field }) => (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-muted">{unitWord}:</span>
          <div
            role="radiogroup"
            aria-label="Not received units"
            className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5"
          >
            {[
              { value: false, label: 'Still coming' },
              { value: true, label: 'Not delivered' },
            ].map((option) => {
              const active = !!field.value === option.value
              return (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => field.onChange(option.value)}
                  className={`rounded-md px-2 py-0.5 font-medium ${
                    active
                      ? option.value
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-zinc-100 text-zinc-800'
                      : 'text-ink-muted hover:text-zinc-800'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
          {field.value && <span className="text-amber-700">goes back to the source</span>}
        </div>
      )}
    />
  )
}

/** Units left on a receive line after what's ticked, split by the choice. */
function leftOver(lines: ReceiveTransferFormValues['lines']): {
  coming: number
  notDelivered: number
} {
  return lines.reduce(
    (acc, l) => {
      const left = Number(l.dispatchedQty ?? 0) - (Number(l.quantityReceived) || 0)
      if (left <= 0) return acc
      if (l.notDelivered) acc.notDelivered += left
      else acc.coming += left
      return acc
    },
    { coming: 0, notDelivered: 0 }
  )
}

/** "25 of 26 units received · 1 not delivered — back to the source" over
 * Confirm Receipt, so a receiver can see that leaving units unticked is
 * fine and what happens to them. */
export function ReceiveTally({
  control,
}: {
  control: Control<ReceiveTransferFormValues>
}): React.JSX.Element | null {
  const lines = useWatch({ control, name: 'lines' }) ?? []
  const total = lines.reduce((sum, l) => sum + Number(l.dispatchedQty ?? 0), 0)
  if (total === 0) return null
  const ticked = lines.reduce((sum, l) => sum + (Number(l.quantityReceived) || 0), 0)
  const { coming, notDelivered } = leftOver(lines)
  return (
    <p
      data-testid="receive-tally"
      className={`text-xs ${coming + notDelivered > 0 ? 'text-[#8a4b06]' : 'text-ink-muted'}`}
    >
      {ticked} of {total} {total === 1 ? 'unit' : 'units'} received
      {notDelivered > 0 && ` · ${notDelivered} not delivered — back to the source`}
      {coming > 0 && ` · ${coming} still coming — stays open to receive later`}
    </p>
  )
}

/** On a transfer where units were marked not delivered: how many went back
 * to the source. Who marked them, when and why are on the receipt that did
 * it, listed under Receiving Reports. */
export function NotDeliveredNote({
  transfer,
  sourceLabel,
}: {
  transfer: TransferSummary
  sourceLabel: string
}): React.JSX.Element | null {
  const returned = (transfer.lines ?? []).reduce(
    (sum, line) => sum + Number(line.returnedQuantity ?? 0),
    0
  )
  if (returned === 0) return null
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900">
        <PackageX className="h-4 w-4" aria-hidden />
        {returned} {returned === 1 ? 'unit' : 'units'} not delivered — back at {sourceLabel}
      </p>
    </div>
  )
}
