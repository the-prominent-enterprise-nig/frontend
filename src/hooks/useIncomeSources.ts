'use client'

import { useCallback, useEffect, useState } from 'react'
import { incomeSourcesApi } from '@/src/libs/api/crm'
import type { IncomeSource } from '@/src/schema/crm/types'

/** Docket #117 — the business's source of income tags, switched-off ones
 * included: a customer may still have one. Empty until loaded. */
export function useIncomeSources() {
  const [sources, setSources] = useState<IncomeSource[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    incomeSourcesApi.list().then((res) => {
      if (cancelled) return
      if (res.success && res.data) setSources(res.data)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  /** Adds a tag to the business's list and returns it, or why it was not. */
  const addSource = useCallback(
    async (name: string): Promise<{ source?: IncomeSource; error?: string }> => {
      const res = await incomeSourcesApi.create(name)
      const source = res.data
      if (!res.success || !source) {
        return { error: res.error ?? 'The tag was not added. Please try again.' }
      }
      setSources((prev) => [...prev, source])
      return { source }
    },
    []
  )

  return { sources, loading, addSource }
}
