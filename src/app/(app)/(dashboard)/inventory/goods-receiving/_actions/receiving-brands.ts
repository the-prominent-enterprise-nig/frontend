'use server'

import { api, type ApiResponse } from '@/src/libs/api/client'

export interface ReceivingBrand {
  id: string
  name: string
}

/** A brand typed on a hand-entered unit that isn't in the catalog yet. Opened
 * by the receiving permission; one already there under the same name (any
 * case) is returned instead of a duplicate. */
export async function createReceivingBrand(name: string): Promise<ApiResponse<ReceivingBrand>> {
  return api.post<ReceivingBrand>('/inventory/receiving-brands', { name })
}
