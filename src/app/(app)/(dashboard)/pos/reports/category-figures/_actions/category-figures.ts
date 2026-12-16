'use server'

import { api, type ApiResponse } from '@/src/libs/api/client'
import { getSessionIfAvailable } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import {
  SaveCategoryFiguresSchema,
  type CategoryFigureYear,
} from '@/src/schema/pos/category-per-branch'

/**
 * Docket #125 — the past figures behind Category per Branch. Page-local plain
 * server actions with their own session check, `safeParse`, then `api.*` —
 * the POS convention. The backend enforces the same permission.
 */

async function forbidden(): Promise<ApiResponse<never> | null> {
  const session = await getSessionIfAvailable()
  if (!session) {
    return { success: false, error: 'Unauthorized', message: 'Authentication required' }
  }
  if (!can(session, POS_PERMISSIONS.SALES_CATEGORY_FIGURES_MANAGE)) {
    return {
      success: false,
      error: 'Forbidden',
      message: 'Only the Business Owner and the Sales Admin Clerk can enter past figures',
    }
  }
  return null
}

export async function getCategoryFigures(year: number): Promise<ApiResponse<CategoryFigureYear>> {
  const denied = await forbidden()
  if (denied) return denied
  return api.get<CategoryFigureYear>(
    '/pos/sales-category-figures',
    { year },
    { tags: ['pos-sales-category-figures'] }
  )
}

export async function saveCategoryFigures(
  input: unknown
): Promise<ApiResponse<{ saved: number; cleared: number }>> {
  const denied = await forbidden()
  if (denied) return denied

  const parsed = SaveCategoryFiguresSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      message: parsed.error.issues[0]?.message ?? 'Check the amounts entered',
    }
  }
  const { year, entries } = parsed.data
  return api.put<{ saved: number; cleared: number }>(`/pos/sales-category-figures/${year}`, {
    entries,
  })
}
