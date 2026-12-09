'use server'

import { revalidatePath } from 'next/cache'
import { api, ApiResponse } from '@/src/libs/api/client'
import {
  ReceiveTransferFormSchema,
  type ReceiveTransferFormValues,
} from '@/src/schema/inventory/transfers'

/** Each "Wrong unit" flag that named a registered unit becomes an extra line
 * the backend moves here (`serialNumberId`) — received, not just noted. */
function arrivedUnitExtras(
  lines: ReceiveTransferFormValues['lines']
): { itemId: string; quantity: number; serialNumberId: string; notes: string }[] {
  return lines.flatMap((line) =>
    line.arrivedSerialNumberId && line.arrivedItemId
      ? [
          {
            itemId: line.arrivedItemId,
            quantity: 1,
            serialNumberId: line.arrivedSerialNumberId,
            notes: 'Wrong unit — arrived in place of a dispatched unit',
          },
        ]
      : []
  )
}

export async function receiveTransfer(
  id: string,
  input: unknown
): Promise<
  ApiResponse<{ status: string; goodsReceiptId: string | null; goodsReceiptCode: string | null }>
> {
  if (!id) {
    return { success: false, error: 'Invalid transfer ID', message: 'Transfer ID is required' }
  }

  const parsed = ReceiveTransferFormSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      message: parsed.error.issues.map((i) => i.message).join(', '),
    }
  }

  const body = {
    receivedDate: parsed.data.receivedDate,
    notes: parsed.data.notes,
    lines: parsed.data.lines.map((line) => ({
      stockTransferLineId: line.stockTransferLineId,
      quantityReceived: line.quantityReceived,
      correctedSerialNumber: line.correctedSerialNumber || undefined,
      replacementSerialNumberId: line.replacementSerialNumberId || undefined,
      correctionReason: line.correctionReason || undefined,
      notDelivered:
        line.notDelivered && line.quantityReceived < line.dispatchedQty ? true : undefined,
    })),
    extraLines: [
      ...(parsed.data.extraLines ?? []).map((line) => ({
        itemId: line.itemId,
        quantity: line.quantity,
        notes: line.notes || undefined,
        serialNumbers: line.serialNumbers?.length ? line.serialNumbers : undefined,
      })),
      ...arrivedUnitExtras(parsed.data.lines),
    ],
  }

  const result = await api.patch<{
    status: string
    goodsReceiptId: string | null
    goodsReceiptCode: string | null
  }>(`/inventory/transfers/${id}/receive`, body)

  if (!result.success) {
    const errStr = Array.isArray(result.error) ? result.error.join(' ') : (result.error ?? '')
    const msg =
      typeof result.message === 'string' ? result.message : JSON.stringify(result.message ?? '')
    return {
      success: false,
      error: errStr || 'Failed to receive transfer',
      message: msg || errStr || 'Failed to receive transfer',
    }
  }

  revalidatePath('/inventory/transfers')

  const notDelivered = parsed.data.lines.reduce(
    (sum, l) => sum + (l.notDelivered ? l.dispatchedQty - l.quantityReceived : 0),
    0
  )
  const message =
    result.data?.status === 'partially_received'
      ? 'Transfer partially received — the units still coming stay open to receive later'
      : notDelivered > 0
        ? `Transfer received — ${notDelivered} not-delivered ${notDelivered === 1 ? 'unit is' : 'units are'} back at the source`
        : 'Transfer received — stock added to destination branch'

  // Scenario 50 — the RR this call just issued, so the receiver can jump
  // straight to it without a second lookup.
  return {
    success: true,
    data: {
      status: result.data?.status ?? 'received',
      goodsReceiptId: result.data?.goodsReceiptId ?? null,
      goodsReceiptCode: result.data?.goodsReceiptCode ?? null,
    },
    message,
  }
}
