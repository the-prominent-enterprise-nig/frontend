'use client'

import Link from 'next/link'
import { AlertCircle, CheckCircle } from 'lucide-react'

type Props = {
  count: number
  canApprove: boolean
}

/** Waiting lists price nothing at checkout, so the page says so up front. */
export function WaitingForApprovalBar({ count, canApprove }: Props): React.JSX.Element | null {
  if (count === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f5e2c6] bg-[#fdf3e7] px-4 py-3">
      <p className="flex items-center gap-2 text-sm text-[#8a4b06]">
        <AlertCircle className="h-4 w-4 shrink-0" />
        {count === 1 ? '1 list is' : `${count} lists are`} waiting for approval — no price at
        checkout until approved.
      </p>
      {canApprove && (
        <Link
          href="/pos/price-lists/approve"
          className="flex items-center gap-2 rounded-lg bg-[#0f7b52] px-4 py-2 text-sm font-medium text-white hover:bg-[#0b6644]"
        >
          <CheckCircle className="h-4 w-4" />
          Approve all
        </Link>
      )}
    </div>
  )
}
