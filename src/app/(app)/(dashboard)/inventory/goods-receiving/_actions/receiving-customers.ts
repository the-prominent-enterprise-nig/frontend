'use server'

import { api, type ApiResponse } from '@/src/libs/api/client'

export interface ReceivingCustomer {
  id: string
  name: string
  customerCode: string
  phone?: string | null
}

/** Opened by the receiving permission, so a Warehouse Custodian (no POS
 * access) can search too. */
export async function searchReceivingCustomers(
  search: string
): Promise<ApiResponse<ReceivingCustomer[]>> {
  return api.get<ReceivingCustomer[]>('/inventory/receiving-customers', {
    search: search || undefined,
  })
}

/** A customer not in the system yet — a name is enough. One already there
 * under the same name is returned instead of a duplicate. */
export async function createReceivingCustomer(input: {
  name: string
  phone?: string
}): Promise<ApiResponse<ReceivingCustomer>> {
  return api.post<ReceivingCustomer>('/inventory/receiving-customers', input)
}
