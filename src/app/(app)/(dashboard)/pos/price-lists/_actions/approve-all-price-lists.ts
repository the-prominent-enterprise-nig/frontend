'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { api, type ApiResponse } from '@/src/libs/api/client'
import { getSessionIfAvailable } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { INVENTORY_PERMISSIONS } from '@/src/libs/guards/inventory-permissions'
import { humanizePriceListError } from '../_lib/humanize-error'

const IdsSchema = z.array(z.string().min(1)).min(1)

/** Approves exactly the lists the approver was shown — all of them or none. */
export async function approveAllPriceLists(
  input: unknown
): Promise<ApiResponse<{ approved: number }>> {
  const session = await getSessionIfAvailable()
  if (!session) return { success: false, error: 'Unauthorized', message: 'Authentication required' }
  if (!can(session, INVENTORY_PERMISSIONS.PRICE_LISTS_APPROVE)) {
    return {
      success: false,
      error: 'Forbidden',
      message: 'You do not have permission to approve price lists',
    }
  }
  const ids = IdsSchema.safeParse(input)
  if (!ids.success) {
    return { success: false, error: 'Validation failed', message: 'There is nothing to approve' }
  }

  const result = await api.post<{ approved: number }>('/inventory/price-lists/approve-all', {
    ids: ids.data,
  })
  if (!result.success || !result.data) {
    return { success: false, error: 'approve_failed', message: failureMessage(result.message) }
  }

  revalidatePath('/pos/price-lists')
  return { success: true, data: result.data }
}

function failureMessage(raw: unknown): string {
  if (raw === 'price_list_not_pending_approval') {
    return 'One of these lists was already approved or rejected. Nothing was approved — check the list and try again.'
  }
  if (typeof raw !== 'string') return 'Failed to approve the price lists'
  return humanizePriceListError(raw) ?? raw
}
