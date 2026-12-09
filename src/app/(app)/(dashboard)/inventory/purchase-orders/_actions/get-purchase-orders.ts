'use server'

import { api } from '@/src/libs/api/client'
import type { PurchaseOrderListResponse } from '@/src/schema/inventory/purchase-orders'

type Params = {
  page?: number
  limit?: number
  status?: string
  supplierId?: string
  branchId?: string
  warehouseId?: string
  search?: string
  dateFrom?: string
  dateTo?: string
  sortDir?: 'asc' | 'desc'
}

export async function getPurchaseOrders(params: Params = {}) {
  const query: Record<string, string | number | undefined> = {
    page: params.page,
    limit: params.limit,
    status: params.status,
    supplierId: params.supplierId,
    branchId: params.branchId,
    warehouseId: params.warehouseId,
    search: params.search,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    sortDir: params.sortDir,
  }

  return api.get<PurchaseOrderListResponse>('/procurement/purchase-orders', query)
}
