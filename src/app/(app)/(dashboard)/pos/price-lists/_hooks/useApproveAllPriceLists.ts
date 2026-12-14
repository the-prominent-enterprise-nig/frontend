'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { showToast } from '@/src/components/ui/toast'
import { approveAllPriceLists } from '../_actions/approve-all-price-lists'
import { getBranches } from '../_actions/get-branches'
import { getPriceLists } from '../_actions/get-price-lists'
import type { PriceList } from '@/src/schema/inventory/price-lists'

async function fetchWaitingLists(): Promise<PriceList[]> {
  const res = await getPriceLists({ page: 1, limit: 1000, status: 'pending_approval' })
  if (!res.success || !res.data) throw new Error(res.message ?? 'Failed to load price lists')
  return res.data.data.filter((pl) => pl.status === 'pending_approval')
}

export function useApproveAllPriceLists() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const lists = useQuery({
    queryKey: ['inventory-price-lists', 'waiting'],
    queryFn: fetchWaitingLists,
    // Opened from a notification: show what is waiting now, not a cached set.
    staleTime: 0,
  })
  const branches = useQuery({ queryKey: ['branches'], queryFn: getBranches })

  const approval = useMutation({
    mutationFn: (ids: string[]) => approveAllPriceLists(ids),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['inventory-price-lists'] })
      if (!result.success || !result.data) {
        showToast({ title: 'Not approved', description: result.message, status: 'error' })
        return
      }
      const n = result.data.approved
      showToast({
        title: n === 1 ? '1 price list approved' : `${n} price lists approved`,
        status: 'success',
      })
      router.push('/pos/price-lists')
    },
  })

  return {
    lists: lists.data ?? [],
    branches: branches.data ?? [],
    isLoading: lists.isLoading,
    loadError: lists.error,
    approve: approval.mutate,
    // Stays busy after success until the router has left the page.
    isApproving: approval.isPending || approval.data?.success === true,
  }
}
