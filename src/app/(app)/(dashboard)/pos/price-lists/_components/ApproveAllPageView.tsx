'use client'

import Link from 'next/link'
import { ArrowLeft, CheckCircle, Loader2 } from 'lucide-react'
import { useApproveAllPriceLists } from '../_hooks/useApproveAllPriceLists'
import { branchScopeShort, effectiveSummary } from '../_lib/price-list-format'
import type { PriceList } from '@/src/schema/inventory/price-lists'
import { MONO, PLEX } from '@/src/libs/design/plex'

function Header(): React.JSX.Element {
  return (
    <div>
      <Link
        href="/pos/price-lists"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#4b4b5a] hover:text-[#3f1490]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to price lists
      </Link>
      <h1 className="text-2xl font-bold text-prominent-purple-900 md:text-3xl">
        Approve price lists
      </h1>
      <p className="mt-1.5 text-sm text-[#4b4b5a]">
        These are waiting for approval and give no price at checkout until then. Open a list to
        check its items, or approve them all here.
      </p>
    </div>
  )
}

function Row({ list, branchCount }: { list: PriceList; branchCount: number }): React.JSX.Element {
  return (
    <tr className="border-b border-[#f4f4f6] last:border-0">
      <td className="px-4 py-3">
        <Link
          href={`/pos/price-lists/${list.id}`}
          className="font-medium text-prominent-purple-900 hover:underline"
        >
          {list.name}
        </Link>
      </td>
      <td className="px-4 py-3 text-[#4b4b5a]">{list.priceUseType?.name ?? '—'}</td>
      <td className={`${MONO} px-4 py-3 text-right text-xs`}>
        {(list.itemCount ?? 0).toLocaleString()}
      </td>
      <td className="px-4 py-3 text-[#4b4b5a]">
        {branchScopeShort(list.allowedBranchIds, branchCount).label}
      </td>
      <td className="px-4 py-3 text-[#4b4b5a]">
        {effectiveSummary(list.effectiveFrom, list.effectiveTo).label}
      </td>
    </tr>
  )
}

function WaitingTable({ lists, branchCount }: { lists: PriceList[]; branchCount: number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#e4e4e9] bg-white shadow-sm">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead
          className={`${MONO} bg-[#fbfbfc] text-[10px] font-semibold uppercase tracking-[0.09em] text-[#4b4b5a]`}
        >
          <tr className="border-b border-[#eeeef1]">
            <th className="px-4 py-3">Price list</th>
            <th className="px-4 py-3">Price use</th>
            <th className="px-4 py-3 text-right">Items priced</th>
            <th className="px-4 py-3">Applies to</th>
            <th className="px-4 py-3">Effective</th>
          </tr>
        </thead>
        <tbody>
          {lists.map((list) => (
            <Row key={list.id} list={list} branchCount={branchCount} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Note({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <p className="rounded-xl border border-[#e4e4e9] bg-white p-8 text-center text-sm text-ink-muted">
      {children}
    </p>
  )
}

export function ApproveAllPageView(): React.JSX.Element {
  const { lists, branches, isLoading, loadError, approve, isApproving } = useApproveAllPriceLists()
  const label = lists.length === 1 ? 'Approve 1 list' : `Approve ${lists.length} lists`

  return (
    <div className={`w-full min-h-full bg-zinc-50 p-4 md:p-6 lg:p-8 ${PLEX}`}>
      <div className="space-y-5">
        <Header />
        {isLoading ? (
          <Note>Loading price lists…</Note>
        ) : loadError ? (
          <Note>Failed to load price lists.</Note>
        ) : lists.length === 0 ? (
          <Note>Nothing is waiting for approval.</Note>
        ) : (
          <>
            <WaitingTable lists={lists} branchCount={branches.length} />
            <button
              type="button"
              disabled={isApproving}
              onClick={() => approve(lists.map((l) => l.id))}
              className="flex items-center gap-2 rounded-lg bg-[#0f7b52] px-4 py-2 text-sm font-medium text-white hover:bg-[#0b6644] disabled:opacity-60"
            >
              {isApproving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle className="h-4 w-4" />
              )}
              {isApproving ? 'Approving…' : label}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
