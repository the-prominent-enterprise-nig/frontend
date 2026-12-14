'use server'

import { api, ApiResponse } from '@/src/libs/api/client'

export type SourceAvailability = {
  // Null for a service item, which has no stock to run out of.
  free: number | null
  // Units accepted stock requests are holding at the source.
  reserved: number
}

// The count the backend checks a stock request against on submit. Pass the
// transfer being edited so its own hold isn't counted against it.
export async function getSourceAvailability(
  warehouseId: string,
  itemId: string,
  transferId?: string
): Promise<ApiResponse<SourceAvailability>> {
  try {
    const params = new URLSearchParams({ warehouseId, itemId })
    if (transferId) params.set('transferId', transferId)
    return await api.get<SourceAvailability>(
      `/inventory/transfers/source-availability?${params.toString()}`
    )
  } catch (error) {
    return {
      success: false,
      error: 'Failed to fetch source availability',
      message: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}
