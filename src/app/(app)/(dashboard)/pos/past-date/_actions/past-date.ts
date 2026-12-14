'use server'

import { api, type ApiResponse } from '@/src/libs/api/client'

/** Past date mode (NIG, 2026-12-01): Head Office lets a branch encode POS
 * sales for the past dates it allows, one record per date. Mirrors backend src/pos/past-date. */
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

/** The branch's open past dates, oldest first: what the cashier picks from. */
export async function getActivePastDates(branchId: string): Promise<ApiResponse<PastDateEntry[]>> {
  return api.get<PastDateEntry[]>('/pos/past-date/active', { branchId })
}

export async function turnOnPastDate(
  input: TurnOnPastDateInput
): Promise<ApiResponse<PastDateEntry>> {
  return api.post<PastDateEntry>('/pos/past-date', input)
}

/** Corrects an open Past date. Refused once a sale was added under it. */
export async function editPastDate(
  id: string,
  input: Omit<TurnOnPastDateInput, 'branchId'>
): Promise<ApiResponse<PastDateEntry>> {
  return api.patch<PastDateEntry>(`/pos/past-date/${id}`, input)
}

export async function turnOffPastDate(id: string): Promise<ApiResponse<PastDateEntry>> {
  return api.patch<PastDateEntry>(`/pos/past-date/${id}/off`, {})
}
