'use server'

import { revalidateTag } from 'next/cache'
import { api, type ApiResponse } from '@/src/libs/api/client'

export interface ClosedInvoiceEditInput {
  editReason: string
  salesInvoiceNumber?: string
  /** 'YYYY-MM-DD' */
  date?: string
  payments?: Array<{
    paymentId: string
    paymentMethodConfigId: string
    paymentMethodOptionId?: string | null
  }>
}

/** Accounting's edit of a closed invoice (Head Office). Answers with what it
 * updated: journal entries, reclassifications, the session's figures. */
export async function editClosedInvoice(
  id: string,
  input: ClosedInvoiceEditInput
): Promise<ApiResponse<{ transactionId: string; updatedRecords: string[] }>> {
  const res = await api.patch<{ transactionId: string; updatedRecords: string[] }>(
    `/pos/accounting-edits/invoices/${id}`,
    input
  )
  if (res.success) revalidateTag('pos-transactions', 'max')
  return res
}
