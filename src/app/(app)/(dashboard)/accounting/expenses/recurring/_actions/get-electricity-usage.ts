'use server'

import { api, ApiResponse } from '@/src/libs/api/client'
import {
  ElectricityUsageResponseSchema,
  type ElectricityUsageResponse,
} from '@/src/schema/accounting/electricity-usage'

type Params = {
  branchId?: string
  /** Period covered, inclusive — YYYY-MM-DD, on the expense date. */
  from?: string
  to?: string
}

// kWh and cost per electric account. Gated on accounting:expense:read by the
// API, which also limits a branch user to their own branch.
export async function getElectricityUsage(
  params: Params
): Promise<ApiResponse<ElectricityUsageResponse>> {
  const result = await api.get<ElectricityUsageResponse>(
    '/expenses/electricity/usage',
    { ...params },
    { tags: ['accounting-expenses'] }
  )

  if (!result.success || !result.data) {
    return {
      success: false,
      error: result.error || 'Failed to fetch the electricity usage',
      message: result.message,
    }
  }

  const validated = ElectricityUsageResponseSchema.safeParse(result.data)
  return { success: true, data: validated.success ? validated.data : result.data }
}
