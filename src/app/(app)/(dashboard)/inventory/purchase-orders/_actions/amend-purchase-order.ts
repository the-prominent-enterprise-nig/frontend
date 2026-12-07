'use server'

import { revalidatePath } from 'next/cache'
import { api, type ApiResponse } from '@/src/libs/api/client'
import { AmendPoServerSchema } from '@/src/schema/inventory/purchase-orders'
import { getSessionIfAvailable } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { PROCUREMENT_PERMISSIONS } from '@/src/libs/guards/procurement-permissions'

type AmendBody = Record<string, unknown> & { lines: Record<string, unknown>[]; reason: string }

/** The amend payload: the form's own fields, each line's id kept (so receipts
 * stay attached), the form-only received quantity dropped, the reason sent as
 * `reason`. */
function toAmendBody(data: ReturnType<typeof AmendPoServerSchema.parse>): AmendBody {
  const { amendReason, lines, ...header } = data
  return {
    ...header,
    lines: lines.map(({ receivedQuantity: _received, ...line }) => line),
    reason: amendReason,
  }
}

function failure(result: { error?: unknown; message?: unknown }): ApiResponse<{ id: string }> {
  const errStr = Array.isArray(result.error) ? result.error.join(' ') : String(result.error ?? '')
  const msg =
    typeof result.message === 'string' ? result.message : JSON.stringify(result.message ?? '')
  return {
    success: false,
    error: errStr || 'Failed to amend purchase order',
    message: msg || errStr || 'Failed to amend purchase order',
  }
}

/** NIG, 2026-12-02 — the Business Owner amends a PO the supplier already has
 * (sent or partially received): swap a line to the model that arrived, add a
 * freebie that came with the delivery. The status is not reset; the server
 * keeps receipts attached and audits the reason. */
export async function amendPurchaseOrder(
  id: string,
  input: unknown
): Promise<ApiResponse<{ id: string }>> {
  const session = await getSessionIfAvailable()
  if (!session) {
    return { success: false, error: 'Unauthorized', message: 'Authentication required' }
  }
  if (!can(session, PROCUREMENT_PERMISSIONS.PO_AMEND)) {
    return {
      success: false,
      error: 'Forbidden',
      message: 'Only the Business Owner can amend a sent purchase order',
    }
  }
  const parsed = AmendPoServerSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      message: parsed.error.issues.map((i) => i.message).join(', '),
    }
  }
  const result = await api.patch<{ id: string }>(
    `/procurement/purchase-orders/${id}/amend`,
    toAmendBody(parsed.data)
  )
  if (!result.success) return failure(result)
  revalidatePath('/inventory/purchase-orders')
  return { success: true, data: result.data, message: 'Purchase order amended' }
}
