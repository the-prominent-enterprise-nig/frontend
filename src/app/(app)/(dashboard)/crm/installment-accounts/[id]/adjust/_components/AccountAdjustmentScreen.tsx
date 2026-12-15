'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Printer } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { collectorsApi, installmentAccountsApi } from '@/src/libs/api/crm'
import { printAccountMemo } from '@/src/libs/print/printAccountMemo'
import type {
  AccountAdjustmentContext,
  AccountMemoRecord,
} from '@/src/schema/crm/account-adjustment'
import AccountAdjustmentForm from './AccountAdjustmentForm'
import AccountSummaryCard from './AccountSummaryCard'
import { dateOr, peso } from './format'

async function loadContext(id: string): Promise<AccountAdjustmentContext> {
  const res = await installmentAccountsApi.getAdjustment(id)
  if (res.success && res.data) return res.data
  throw new Error(res.message || res.error || 'Installment account not found')
}

function print(memo: AccountMemoRecord, context: AccountAdjustmentContext): void {
  const { account, existing, saleReference } = context.ledger
  printAccountMemo(memo, {
    customerName: account.customer?.name ?? '',
    address: existing?.contract.address ?? null,
    accountNumber: account.accountNumber,
    saleReference,
  })
}

export default function AccountAdjustmentScreen({ id }: { id: string }): React.JSX.Element {
  const [saved, setSaved] = useState<{ memo: AccountMemoRecord | null; count: number }>({
    memo: null,
    count: 0,
  })
  const context = useQuery({
    queryKey: ['account-adjustment', id],
    queryFn: () => loadContext(id),
    staleTime: 0,
  })
  const collectors = useQuery({
    queryKey: ['collectors', 'all'],
    queryFn: () => collectorsApi.list({ limit: 200 }),
  })

  if (context.isPending || collectors.isPending) {
    return <div className="px-4 py-6 text-gray-400 sm:px-6 lg:px-10">Loading account…</div>
  }
  if (context.isError) {
    return <div className="px-4 py-6 text-red-700 sm:px-6 lg:px-10">{context.error.message}</div>
  }
  const data = context.data

  async function onSaved(memo: AccountMemoRecord | null): Promise<void> {
    await context.refetch()
    // A new count remounts the form on the saved figures.
    setSaved((s) => ({ memo, count: s.count + 1 }))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="space-y-4 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div>
        <Link
          href={`/crm/installment-accounts/${id}`}
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to account
        </Link>
        <h1 className="text-2xl font-semibold text-gray-900">
          Edit {data.ledger.account.accountNumber}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Adjust the account with a Credit Memo or Debit Memo first, then update the status,
          collector and category. Head Office AR Department only.
        </p>
      </div>
      {saved.count > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800"
        >
          <span>
            {saved.memo ? `Saved. ${saved.memo.memoNumber} was issued.` : 'Changes saved.'}
          </span>
          {saved.memo && <PrintButton onClick={() => saved.memo && print(saved.memo, data)} />}
        </div>
      )}
      <AccountSummaryCard context={data} />
      <AccountAdjustmentForm
        key={saved.count}
        id={id}
        context={data}
        collectors={collectors.data?.data?.data ?? []}
        onSaved={onSaved}
      />
      {data.memos.length > 0 && <MemoHistory context={data} />}
    </div>
  )
}

function PrintButton({ onClick }: { onClick: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-gray-700 hover:bg-gray-50"
    >
      <Printer className="h-4 w-4" /> Print
    </button>
  )
}

function MemoHistory({ context }: { context: AccountAdjustmentContext }): React.JSX.Element {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <h2 className="mb-2 text-base font-semibold text-gray-900">Memos issued on this account</h2>
      <ul className="divide-y divide-gray-100 text-sm">
        {context.memos.map((memo) => (
          <li key={memo.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="font-mono">{memo.memoNumber}</span>
            <span className="text-gray-500">{dateOr(memo.memoDate)}</span>
            <span className="flex-1">{memo.reason ?? '—'}</span>
            <strong>{peso(memo.amount)}</strong>
            <PrintButton onClick={() => print(memo, context)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
