'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { VipCoupons, type VipCouponCheck } from '@/src/libs/data/VipCouponData'

const money = (n: number) =>
  `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Docket NIG #123 — encoding a VIP coupon at Checkout or in Collections. The
 * server says whether the serial is this customer's to use; the screen says
 * what it comes off.
 */
export default function VipCouponBox({
  customerId,
  channel,
  applied,
  appliedTo,
  problem,
  onApply,
  onRemove,
}: {
  customerId: string
  channel: 'checkout' | 'collections'
  applied: VipCouponCheck | null
  /** What it comes off, e.g. "the down payment". */
  appliedTo: string
  /** Why the applied coupon cannot come off this sale as it stands. */
  problem?: string | null
  onApply: (coupon: VipCouponCheck) => void
  onRemove: () => void
}) {
  const [serial, setSerial] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  async function apply() {
    const typed = serial.trim()
    if (!typed || checking) return
    setChecking(true)
    setError('')
    const res = await VipCoupons.check({ serial: typed, customerId, channel })
    setChecking(false)
    if (!res.success || !res.data) {
      setError(res.message ?? res.error ?? 'That coupon could not be checked.')
      return
    }
    setSerial('')
    onApply(res.data)
  }

  return (
    <div
      className="rounded-xl border-2 border-purple-300 bg-white p-3"
      data-testid="vip-coupon-box"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-prominent-purple-900">VIP Coupon</p>
        <p className="text-xs text-gray-500">
          Optional · locked to the customer
          {channel === 'collections' ? ' · one due only' : ''}
        </p>
      </div>

      {applied ? (
        <div
          className={`mt-2 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
            problem ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'
          }`}
          data-testid="vip-coupon-applied"
        >
          <div className="min-w-0">
            <p
              className={`text-[13px] font-semibold ${problem ? 'text-amber-800' : 'text-green-800'}`}
            >
              {problem
                ? problem
                : `VIP Coupon applied · ${money(applied.discountAmount)} off ${appliedTo}`}
            </p>
            <p className="font-mono text-xs text-gray-600">
              {applied.serial} · {applied.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onRemove}
            className="shrink-0 text-[13px] font-semibold text-red-600 hover:underline"
          >
            Remove
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2 flex gap-2">
            <input
              value={serial}
              onChange={(e) => {
                setSerial(e.target.value.toUpperCase())
                setError('')
              }}
              onKeyDown={(e) => {
                // Enter applies the coupon; it must not submit the form around it.
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void apply()
                }
              }}
              aria-label="VIP coupon serial"
              placeholder="Coupon serial"
              maxLength={40}
              className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm text-gray-900 outline-none placeholder:font-sans placeholder:text-gray-400 focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500"
            />
            <button
              type="button"
              onClick={() => void apply()}
              disabled={!serial.trim() || checking}
              className="flex items-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-40"
            >
              {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Apply
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-1.5 text-[13px] text-red-600">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  )
}
