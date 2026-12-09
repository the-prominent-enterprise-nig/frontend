'use client'

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { unwrap } from '@/src/libs/api/unwrap'
import { VipCoupons } from '@/src/libs/data/VipCouponData'
import CampaignForm from './CampaignForm'

/** Loads the campaign first: the form takes its starting values once. */
export default function ExistingCampaign({ id, mode }: { id: string; mode: 'edit' | 'issue' }) {
  const { data, error } = useQuery({
    queryKey: ['vip-campaigns', id],
    queryFn: async () => unwrap(await VipCoupons.campaign(id)),
  })

  if (error) {
    return (
      <div className="p-6 text-sm">
        <p className="text-red-600">{(error as Error).message}</p>
        <Link href="/pos/promo-codes?tab=vip" className="text-purple-700 hover:underline">
          ← Promo Codes · VIP Coupons
        </Link>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  return <CampaignForm key={data.id} mode={mode} campaign={data} />
}
