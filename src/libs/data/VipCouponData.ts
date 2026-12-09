import { api } from '@/src/libs/api/client'

// Docket NIG #123 — VIP coupons. These types mirror the backend's contract
// (src/pos/vip-coupons); the server issues every serial number and decides
// whether one can be used.

type Params = Record<string, string | number | boolean | undefined>
const params = (q: object | undefined): Params | undefined => q as unknown as Params | undefined

export type VipSerialStatus = 'unused' | 'used' | 'void'

export interface VipCampaignFields {
  name: string
  discountAmount: number
  /** YYYY-MM-DD */
  validFrom: string
  validUntil: string
  minPurchaseAmount: number
  usesPerSerial: number
  maxSerials: number
  budgetCap: number
  allowCashSale: boolean
  allowDownPayment: boolean
  allowMonthlyInstallment: boolean
}

export interface VipCampaign extends VipCampaignFields {
  id: string
  phase: 'scheduled' | 'running' | 'ended'
  stats: {
    issued: number
    redeemed: number
    unused: number
    voided: number
    discountGiven: number
  }
}

export interface VipSerialRow {
  id: string
  serial: string
  status: VipSerialStatus
  issuedAt: string
  customer: { id: string; name: string; customerCode: string; address: string | null }
  redeemedAt: string | null
  redeemedReference: string | null
}

export interface VipSerialPage {
  data: VipSerialRow[]
  meta: { total: number; page: number; limit: number }
}

export interface VipCustomer {
  id: string
  name: string
  address: string | null
  branchId: string
  branchCode: string
  branchName: string
}

/** What the Apply button gets back for a serial that can be used. */
export interface VipCouponCheck {
  serialId: string
  serial: string
  campaignName: string
  customerId: string
  customerName: string
  discountAmount: number
  minPurchaseAmount: number
  allowCashSale: boolean
  allowDownPayment: boolean
  allowMonthlyInstallment: boolean
  validUntil: string
}

export interface VipLogEntry {
  id: string
  occurredAt: string
  type: 'issued' | 'redeemed' | 'reversed' | 'voided'
  serial: string
  campaignName: string
  amount: number
  channel: 'pos_checkout' | 'collections' | null
  usage: 'cash_sale' | 'down_payment' | 'monthly_installment' | null
  reference: string | null
  note: string | null
  by: string | null
}

const BASE = '/pos/vip-coupons'

export const VipCoupons = {
  campaigns: () => api.get<VipCampaign[]>(`${BASE}/campaigns`),
  campaign: (id: string) => api.get<VipCampaign>(`${BASE}/campaigns/${id}`),
  serials: (id: string, query: { status?: VipSerialStatus; q?: string; page?: number }) =>
    api.get<VipSerialPage>(`${BASE}/campaigns/${id}/serials`, params(query)),
  customers: (query: { q?: string; branchId?: string; campaignId?: string }) =>
    api.get<{ data: VipCustomer[]; meta: { total: number; shown: number } }>(
      `${BASE}/eligible-customers`,
      params(query)
    ),
  /** Per branch id, the running number its next serial would take. */
  nextNumbers: () => api.get<Record<string, number>>(`${BASE}/next-numbers`),
  create: (body: VipCampaignFields & { customerIds: string[] }) =>
    api.post<VipCampaign & { serials: string[] }>(`${BASE}/campaigns`, body),
  update: (id: string, body: VipCampaignFields) =>
    api.patch<VipCampaign>(`${BASE}/campaigns/${id}`, body),
  issue: (id: string, customerIds: string[]) =>
    api.post<{ serials: string[] }>(`${BASE}/campaigns/${id}/serials`, { customerIds }),
  voidSerial: (serialId: string) => api.post(`${BASE}/serials/${serialId}/void`, {}),
  check: (query: { serial: string; customerId: string; channel: 'checkout' | 'collections' }) =>
    api.get<VipCouponCheck>(`${BASE}/check`, params(query)),
  customerLog: (customerId: string, page = 1) =>
    api.get<{ data: VipLogEntry[]; meta: { total: number; page: number; limit: number } }>(
      `${BASE}/customers/${customerId}/log`,
      { page }
    ),
}

/** The serial as the server will write it, for the preview on the form. */
export function previewSerial(branchCode: string, validFrom: string, running: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return '—'
  const period = `${validFrom.slice(5, 7)}${validFrom.slice(2, 4)}`
  return `${branchCode}${period}-${String(running).padStart(3, '0')}`
}

/** ₱500 / ₱50,000 — whole pesos stay whole, as on the mockups. */
export function pesoShort(n: number): string {
  return `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`
}

/** YYYY-MM-DD → MM/DD/YYYY, the way the coupon screens print a day. */
export function shortDay(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(iso)
    ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`
    : iso
}

/** What coupons settled on a ledger: its "VIP Coupon" rows. */
export function vipCouponCredits(rows: { description: string; credit: number }[]): number {
  const cents = rows
    .filter((r) => r.description.includes('VIP Coupon'))
    .reduce((sum, r) => sum + Math.round(Number(r.credit) * 100), 0)
  return cents / 100
}
