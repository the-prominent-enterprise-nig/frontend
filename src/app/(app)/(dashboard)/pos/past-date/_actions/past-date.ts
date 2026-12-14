'use server'

import { api, type ApiResponse } from '@/src/libs/api/client'

/** Past date mode (NIG, 2026-12-01): Head Office lets one branch encode POS
 * sales for one past business date. Mirrors backend src/pos/past-date. */
export interface PastDateEntry {
  id: string
  branchId: string
  branch: { id: string; name: string }
  /** 'YYYY-MM-DDT00:00:00.000Z' — a date, read with its first 10 chars. */
  businessDate: string
  remarks: string
  status: 'open' | 'closed'
  turnedOnById: string
  turnedOnByName: string
  turnedOnAt: string
  turnedOffByName: string | null
  turnedOffAt: string | null
  _count: { transactions: number }
}

export interface TurnOnPastDateInput {
  branchId: string
  /** 'YYYY-MM-DD' */
  businessDate: string
  remarks: string
}

export async function listPastDates(): Promise<ApiResponse<PastDateEntry[]>> {
  return api.get<PastDateEntry[]>('/pos/past-date')
}

/** The branch's open permission, or null: the cashier's Past Date Mode banner. */
export async function getActivePastDate(
  branchId: string
): Promise<ApiResponse<PastDateEntry | null>> {
  return api.get<PastDateEntry | null>('/pos/past-date/active', { branchId })
}

export async function turnOnPastDate(
  input: TurnOnPastDateInput
): Promise<ApiResponse<PastDateEntry>> {
  return api.post<PastDateEntry>('/pos/past-date', input)
}

export async function turnOffPastDate(id: string): Promise<ApiResponse<PastDateEntry>> {
  return api.patch<PastDateEntry>(`/pos/past-date/${id}/off`, {})
}
