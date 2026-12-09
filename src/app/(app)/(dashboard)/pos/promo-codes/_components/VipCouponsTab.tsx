'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Ticket } from 'lucide-react'
import SegmentedControl from '@/src/components/ui/SegmentedControl'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { showToast } from '@/src/components/ui/toast'
import { unwrap } from '@/src/libs/api/unwrap'
import {
  VipCoupons,
  pesoShort,
  shortDay,
  type VipCampaign,
  type VipSerialRow,
  type VipSerialStatus,
} from '@/src/libs/data/VipCouponData'
import { formatManilaDate } from '@/src/libs/format/manila-date'

type StatusFilter = 'all' | VipSerialStatus

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'unused', label: 'Unused' },
  { value: 'used', label: 'Used' },
  { value: 'void', label: 'Void' },
]

const STATUS_PILL: Record<VipSerialStatus, { label: string; className: string }> = {
  unused: { label: 'Unused', className: 'bg-green-100 text-green-700' },
  used: { label: 'Used', className: 'bg-purple-100 text-purple-700' },
  void: { label: 'Void', className: 'bg-gray-100 text-gray-600' },
}

const day = (iso: string) =>
  formatManilaDate(iso, { month: '2-digit', day: '2-digit', year: 'numeric' })

/** Only a campaign that is NOT running says so: a running one needs no badge. */
function PhaseBadge({ phase }: { phase: VipCampaign['phase'] }) {
  if (phase === 'running') return null
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        phase === 'ended' ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {phase === 'ended' ? 'Ended' : 'Scheduled'}
    </span>
  )
}

function CampaignCard({
  campaign,
  selected,
  onSelect,
}: {
  campaign: VipCampaign
  selected: boolean
  onSelect: () => void
}) {
  const { stats } = campaign
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-testid="vip-campaign-card"
      className={`w-full rounded-xl border bg-white p-4 text-left transition-colors ${
        selected ? 'border-2 border-purple-600 bg-purple-50/40' : 'border-gray-200 hover:bg-gray-50'
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-700">
          <Ticket size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-prominent-purple-900">
              {campaign.name}
            </span>
            <PhaseBadge phase={campaign.phase} />
          </span>
          <span className="block text-xs text-gray-600">
            {pesoShort(campaign.discountAmount)} off · Min. {pesoShort(campaign.minPurchaseAmount)}{' '}
            · Locked to customer
          </span>
        </span>
      </div>
      <p className="mt-2 text-xs text-gray-600">Valid until {shortDay(campaign.validUntil)}</p>
      <p className="mt-1 text-xs text-gray-600">
        Limit: {campaign.maxSerials.toLocaleString()} serials · {pesoShort(campaign.budgetCap)}{' '}
        budget
      </p>
      <p className="mt-1 flex gap-4 text-xs text-gray-600">
        <span>
          <b className="text-gray-900">{stats.issued}</b> issued
        </span>
        <span>
          <b className="text-gray-900">{stats.redeemed}</b> redeemed
        </span>
        <span>
          <b className="text-gray-900">{stats.unused}</b> unused
        </span>
      </p>
    </button>
  )
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-purple-50/60 px-4 py-3">
      <p className="text-xs text-gray-600">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${tone ?? 'text-prominent-purple-900'}`}>
        {value}
      </p>
    </div>
  )
}

function Limit({
  label,
  used,
  of,
  of_text,
  left,
}: {
  label: string
  used: number
  of: number
  of_text: string
  left: string
}) {
  const pct = of > 0 ? Math.min((used / of) * 100, 100) : 0
  return (
    <div className="rounded-lg border border-gray-200 px-4 py-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-gray-900">{label}</span>
        <span className="text-gray-600">{of_text}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-purple-100">
        <div className="h-full rounded-full bg-purple-600" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-gray-600">{left}</p>
    </div>
  )
}

function SerialRow({
  row,
  canManage,
  onVoid,
  voiding,
}: {
  row: VipSerialRow
  canManage: boolean
  onVoid: () => void
  voiding: boolean
}) {
  const [asking, setAsking] = useState(false)
  const pill = STATUS_PILL[row.status]
  return (
    <tr data-testid="vip-serial-row">
      <td className="px-4 py-3 font-mono text-[13px] font-semibold text-gray-900">{row.serial}</td>
      <td className="px-4 py-3">
        <p className="text-[13px] font-semibold text-gray-900">{row.customer.name}</p>
        <p className="text-xs text-gray-600">{row.customer.customerCode}</p>
        <p className="text-xs text-gray-600">{row.customer.address || '—'}</p>
      </td>
      <td className="px-4 py-3">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${pill.className}`}>
          {pill.label}
        </span>
      </td>
      <td className="px-4 py-3 text-[13px] text-gray-700">{day(row.issuedAt)}</td>
      <td className="px-4 py-3 text-[13px] text-gray-700">
        {row.redeemedAt
          ? `${day(row.redeemedAt)}${row.redeemedReference ? ` · ${row.redeemedReference}` : ''}`
          : '—'}
      </td>
      <td className="px-4 py-3 text-right">
        {canManage && row.status === 'unused' && !asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="text-[13px] font-medium text-red-600 hover:underline"
          >
            Void
          </button>
        )}
        {canManage && row.status === 'unused' && asking && (
          <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px]">
            <span className="text-gray-700">Void this coupon?</span>
            <button
              type="button"
              disabled={voiding}
              onClick={onVoid}
              className="font-semibold text-red-600 hover:underline disabled:opacity-50"
            >
              Yes, void
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="text-gray-600 hover:underline"
            >
              Keep
            </button>
          </span>
        )}
      </td>
    </tr>
  )
}

function Serials({ campaignId, canManage }: { campaignId: string; canManage: boolean }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<StatusFilter>('all')
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(typed.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [typed])

  const { data, isLoading, error } = useQuery({
    queryKey: ['vip-serials', campaignId, status, q, page],
    queryFn: async () =>
      unwrap(
        await VipCoupons.serials(campaignId, {
          status: status === 'all' ? undefined : status,
          q: q || undefined,
          page,
        })
      ),
  })

  const voidSerial = useMutation({
    mutationFn: async (id: string) => unwrap(await VipCoupons.voidSerial(id)),
    onSuccess: () => {
      showToast({ title: 'Coupon voided', status: 'success' })
      queryClient.invalidateQueries({ queryKey: ['vip-serials'] })
      queryClient.invalidateQueries({ queryKey: ['vip-campaigns'] })
    },
    onError: (e: Error) => showToast({ title: e.message, status: 'error' }),
  })

  const pages = data ? Math.max(Math.ceil(data.meta.total / data.meta.limit), 1) : 1

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <h3 className="text-sm font-semibold text-prominent-purple-900">Serials</h3>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            name="Serial status"
            value={status}
            onChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
            options={STATUS_OPTIONS}
          />
          <label className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label="Search serial or customer"
              placeholder="Search serial or customer..."
              className="w-64 rounded-lg border border-gray-200 py-1.5 pl-8 pr-3 text-[13px] text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500"
            />
          </label>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="border-y border-gray-200 bg-purple-50/60">
            <tr className="text-left text-xs font-semibold text-gray-600">
              <th className="px-4 py-2">Serial</th>
              <th className="px-4 py-2">Customer</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Issued</th>
              <th className="px-4 py-2">Redeemed</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data?.data.map((row) => (
              <SerialRow
                key={row.id}
                row={row}
                canManage={canManage}
                voiding={voidSerial.isPending}
                onVoid={() => voidSerial.mutate(row.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {isLoading && (
        <div className="space-y-2 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      )}
      {error && <p className="p-4 text-sm text-red-600">{(error as Error).message}</p>}
      {data && data.data.length === 0 && (
        <p className="p-6 text-center text-sm text-gray-500">No serials match.</p>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-4 py-2 text-[13px]">
          <span className="text-gray-600">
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
    </div>
  )
}

/**
 * Pricing & Promotion › Promo Codes › VIP Coupons (Docket NIG #123): the
 * campaigns, the picked one's counts and limits, and its serials.
 */
export default function VipCouponsTab({
  canManage,
  initialCampaignId,
}: {
  canManage: boolean
  initialCampaignId?: string
}) {
  const [picked, setPicked] = useState(initialCampaignId ?? '')
  const { data, isLoading, error } = useQuery({
    queryKey: ['vip-campaigns'],
    queryFn: async () => unwrap(await VipCoupons.campaigns()),
  })

  const campaign = data?.find((c) => c.id === picked) ?? data?.[0]

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-600">
        VIP Coupons: campaigns where every customer gets their own unique serial.
      </p>

      {isLoading && <Skeleton className="h-36 w-full max-w-sm" />}
      {error && <p className="text-sm text-red-600">{(error as Error).message}</p>}
      {data && data.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-14 text-gray-500">
          <Ticket size={36} />
          <p className="text-sm">No VIP coupon campaigns yet.</p>
        </div>
      )}

      {data && data.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.map((c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              selected={c.id === campaign?.id}
              onSelect={() => setPicked(c.id)}
            />
          ))}
        </div>
      )}

      {campaign && (
        <>
          <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-prominent-purple-900">{campaign.name}</h2>
                  <PhaseBadge phase={campaign.phase} />
                </div>
                <p className="text-xs text-gray-600">
                  {pesoShort(campaign.discountAmount)} off · purchase of{' '}
                  {pesoShort(campaign.minPurchaseAmount)} or more · {campaign.usesPerSerial}{' '}
                  {campaign.usesPerSerial === 1 ? 'use' : 'uses'} per serial · non-transferable,
                  locked to customer · valid until {shortDay(campaign.validUntil)}
                </p>
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Link
                    href={`/pos/promo-codes/vip/${campaign.id}/edit`}
                    className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
                  >
                    Edit
                  </Link>
                  <Link
                    href={`/pos/promo-codes/vip/${campaign.id}/serials`}
                    className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-purple-800"
                  >
                    Generate Serials
                  </Link>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="Issued" value={String(campaign.stats.issued)} />
              <Tile
                label="Redeemed"
                value={String(campaign.stats.redeemed)}
                tone="text-green-700"
              />
              <Tile label="Unused" value={String(campaign.stats.unused)} />
              <Tile
                label="Discount given"
                value={pesoShort(campaign.stats.discountGiven)}
                tone="text-purple-700"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Limit
                label="Serial limit"
                used={campaign.stats.issued}
                of={campaign.maxSerials}
                of_text={`${campaign.stats.issued} of ${campaign.maxSerials}`}
                left={`${Math.max(campaign.maxSerials - campaign.stats.issued, 0)} left`}
              />
              <Limit
                label="Budget limit"
                used={campaign.stats.discountGiven}
                of={campaign.budgetCap}
                of_text={`${pesoShort(campaign.stats.discountGiven)} of ${pesoShort(campaign.budgetCap)}`}
                left={`${pesoShort(Math.max(campaign.budgetCap - campaign.stats.discountGiven, 0))} left`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50/50 px-4 py-3">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold text-prominent-purple-900">Redeemed at the POS</p>
              <p className="text-xs text-gray-600">
                Cash sales and down payments: cashiers encode the serial at Sales Counter →
                Checkout. Monthly installments: the serial is applied to a due in Credit &
                Collections. A coupon is used once, and used serials update here automatically.
              </p>
            </div>
            <div className="flex gap-2">
              <Link
                href="/pos/checkout"
                className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-800"
              >
                At Checkout →
              </Link>
              <Link
                href="/pos/collections"
                className="rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-50"
              >
                In Collections →
              </Link>
            </div>
          </div>

          <Serials key={campaign.id} campaignId={campaign.id} canManage={canManage} />
        </>
      )}
    </div>
  )
}
