'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/src/libs/api/unwrap'
import { VipCoupons, type VipLogEntry } from '@/src/libs/data/VipCouponData'
import { formatManilaDate, formatManilaTime } from '@/src/libs/format/manila-date'

const ACTIVITY: Record<VipLogEntry['type'], { label: string; className: string }> = {
  issued: { label: 'VIP Coupon issued', className: 'bg-purple-100 text-purple-700' },
  redeemed: { label: 'VIP Coupon redeemed', className: 'bg-green-100 text-green-700' },
  reversed: { label: 'Redemption reversed', className: 'bg-amber-100 text-amber-800' },
  voided: { label: 'VIP Coupon voided', className: 'bg-red-100 text-red-700' },
}

const CHANNEL = { pos_checkout: 'POS Checkout', collections: 'Collections' } as const

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

/**
 * Docket NIG #123 — the customer's CRM log: every VIP coupon issued to them,
 * used, given back or voided. Read-only; the entries are written by the sale,
 * the collection or the campaign that did it.
 */
export default function CrmLogSection({ customerId }: { customerId: string }) {
  const [page, setPage] = useState(1)
  const { data, error, isLoading } = useQuery({
    queryKey: ['crm-log', customerId, page],
    queryFn: async () => unwrap(await VipCoupons.customerLog(customerId, page)),
    // A coupon used at the counter a moment ago has to be here on the next look.
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const pages = data ? Math.max(Math.ceil(data.meta.total / data.meta.limit), 1) : 1

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5" data-testid="crm-log">
      <h2 className="mb-3 text-[14px] font-semibold text-prominent-purple-900">CRM Log</h2>
      {isLoading ? (
        <p className="py-4 text-center text-[13px] text-gray-400">Loading the log…</p>
      ) : error ? (
        <p className="py-4 text-center text-[13px] text-red-600">{(error as Error).message}</p>
      ) : !data || data.data.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-gray-400">
          Nothing logged for this customer yet.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Activity</th>
                  <th className="px-2 py-2">Coupon serial</th>
                  <th className="px-2 py-2 text-right">Discount</th>
                  <th className="px-2 py-2">Channel</th>
                  <th className="px-2 py-2">Reference</th>
                  <th className="px-2 py-2">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.data.map((e) => (
                  <tr key={e.id} data-testid="crm-log-row">
                    <td className="whitespace-nowrap px-2 py-2 text-gray-700">
                      {formatManilaDate(e.occurredAt, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                      <span className="block text-[11px] text-gray-400">
                        {formatManilaTime(e.occurredAt)}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${ACTIVITY[e.type].className}`}
                      >
                        {ACTIVITY[e.type].label}
                      </span>
                      {e.note && (
                        <span className="mt-0.5 block text-[11px] text-gray-500">{e.note}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono font-semibold text-gray-900">
                      {e.serial}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-gray-900">
                      {peso(e.amount)}
                    </td>
                    <td className="px-2 py-2 text-gray-700">
                      {e.channel ? CHANNEL[e.channel] : '—'}
                    </td>
                    <td className="px-2 py-2 text-gray-700">{e.reference ?? '—'}</td>
                    <td className="px-2 py-2 text-gray-700">{e.by ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="mt-2 flex items-center justify-end gap-3 text-[12px]">
              <span className="text-gray-500">
                Page {page} of {pages}
              </span>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-gray-200 px-3 py-1 text-gray-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-gray-200 px-3 py-1 text-gray-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
