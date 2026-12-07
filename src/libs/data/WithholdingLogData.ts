import { api } from '@/src/libs/api/client'

// Docket NIG #122 — the Withholding Log. These types mirror the backend's
// contract (src/pos/withholding-log); the server decides every figure and every
// status, so nothing here recomputes one.

type Params = Record<string, string | number | boolean | undefined>
const params = (q: object | undefined): Params | undefined => q as unknown as Params | undefined

export type CertificateStatus = 'pending' | 'received'
export type WithholdingEditRequestStatus = 'pending' | 'approved' | 'rejected'

/** One line of the log: a withholding of a completed cash sale, or the reversal a
 * void or full return wrote for it (negative amount). */
export interface WithholdingLogRow {
  id: string
  transactionId: string
  /** When the sale was made (a reversal row: when it was voided or returned). */
  date: string
  invoiceNo: string
  customerId: string | null
  customerName: string | null
  kind: 'sale' | 'reversal'
  reversalCause: 'void' | 'return' | null
  /** A sale row that a void or return has since reversed. */
  reversed: boolean
  withholdingType: string
  withholdingTypeLabel: string
  /** Percent, e.g. 2 for 2%. */
  rate: number
  taxBase: number
  amount: number
  branchId: string
  branchName: string | null
  certificateStatus: CertificateStatus
  verified: boolean
  remarks: string | null
}

export interface WithholdingLogPage {
  data: WithholdingLogRow[]
  total: number
  page: number
  limit: number
  summary: {
    /** Net of voids and returns. */
    totalWithheld: number
    /** Invoices whose 2307 is still outstanding. */
    pendingInvoices: number
  }
}

export interface WithholdingLogQuery {
  from?: string
  to?: string
  branchId?: string
  customerId?: string
  status?: CertificateStatus
  verified?: 'true' | 'false'
  q?: string
  page?: number
  limit?: number
}

export interface WithholdingEditRequestRow {
  id: string
  status: WithholdingEditRequestStatus
  reason: string
  requestedBy: string | null
  requestedAt: string
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
}

/** The request list on Approvals & Reviews: the same, plus the sale it is about. */
export interface WithholdingEditRequestListItem extends WithholdingEditRequestRow {
  transactionId: string
  invoiceNo: string
  customerId: string | null
  customerName: string | null
  branchId: string
  branchName: string | null
}

export interface WithholdingPanelLine {
  id: string
  withholdingType: string
  withholdingTypeLabel: string
  rate: number
  taxBase: number
  amount: number
  verified: boolean
  remarks: string | null
}

/** A sale's withholding, as the CRM customer ledger shows it. */
export type WithholdingPanel =
  | { transactionId: string; hasWithholding: false }
  | {
      transactionId: string
      hasWithholding: true
      invoiceNo: string
      branchId: string
      branchName: string | null
      customerId: string | null
      customerName: string | null
      certificateStatus: CertificateStatus
      certificateReceivedAt: string | null
      /** Voided or returned: there is no 2307 left to chase. */
      reversed: boolean
      totalWithheld: number
      lines: WithholdingPanelLine[]
      requests: WithholdingEditRequestRow[]
    }

const BASE = '/pos/withholding-log'

export const WithholdingLog = {
  list: (query?: WithholdingLogQuery) => api.get<WithholdingLogPage>(BASE, params(query)),
  requests: (query?: { status?: WithholdingEditRequestStatus; branchId?: string }) =>
    api.get<WithholdingEditRequestListItem[]>(`${BASE}/edit-requests`, params(query)),
  forTransaction: (transactionId: string) =>
    api.get<WithholdingPanel>(`${BASE}/transactions/${transactionId}`),
  /** The Branch cashier: the invoice's 2307 is in. One way — see requestEdit. */
  receive: (transactionId: string) =>
    api.post<WithholdingPanel>(`${BASE}/transactions/${transactionId}/receive`, {}),
  /** The Branch cashier asks Head Office to take a received 2307 back to Pending. */
  requestEdit: (transactionId: string, reason: string) =>
    api.post<WithholdingPanel>(`${BASE}/transactions/${transactionId}/edit-requests`, { reason }),
  /** Head Office AR. */
  approve: (requestId: string, note?: string) =>
    api.post<WithholdingEditRequestListItem>(`${BASE}/edit-requests/${requestId}/approve`, {
      ...(note ? { note } : {}),
    }),
  reject: (requestId: string, note?: string) =>
    api.post<WithholdingEditRequestListItem>(`${BASE}/edit-requests/${requestId}/reject`, {
      ...(note ? { note } : {}),
    }),
  setVerified: (entryId: string, verified: boolean) =>
    api.patch<{ id: string; verified: boolean }>(`${BASE}/entries/${entryId}/verified`, {
      verified,
    }),
  setRemarks: (entryId: string, remarks: string) =>
    api.patch<{ id: string; remarks: string | null }>(`${BASE}/entries/${entryId}/remarks`, {
      remarks,
    }),
}

/** What a 2307 status reads as on screen. */
export const CERTIFICATE_LABEL: Record<CertificateStatus, string> = {
  pending: 'Pending 2307',
  received: '2307 received',
}
