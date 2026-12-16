'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { showToast } from '@/src/components/ui/toast'
import { formatManilaDate } from '@/src/libs/format/manila-date'
import { UpdatedRecordsList } from '../../_components/accounting-edit/UpdatedRecordsList'
import { CashReceiptsJournalApi, type JournalSource } from '@/src/libs/data/CashReceiptsJournalData'
import { BackLink, Fact } from './EditJournalEntryForm'

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

/**
 * Cash Receipts Journal › Delete — for a receipt keyed in by mistake, so it does
 * not pile up with the cancelled ones. It leaves every list and its money is
 * undone; the audit trail keeps what it was. The server says when it cannot go.
 */
export default function DeleteJournalEntry({
  source,
  id,
}: {
  source: JournalSource
  id: string
}): React.JSX.Element {
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const [removed, setRemoved] = useState<string[] | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['pos-cash-receipts-journal-line', source, id],
    queryFn: () => CashReceiptsJournalApi.get(source, id),
    staleTime: 0,
    // Once it is deleted there is nothing left to read.
    enabled: !removed,
  })
  const line = data?.success ? data.data : undefined

  const remove = useMutation({
    mutationFn: () => CashReceiptsJournalApi.remove(source, id, reason.trim()),
    onSuccess: async (res) => {
      if (!res.success) {
        showToast({
          title: 'Could not delete the receipt',
          description: res.message || res.error,
          status: 'error',
        })
        return
      }
      showToast({ title: 'Receipt deleted', status: 'success' })
      setRemoved(res.data?.updatedRecords ?? [])
      await qc.invalidateQueries({ queryKey: ['pos-cash-receipts-journal'] })
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-3 px-6 py-5">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (!line?.removal) {
    return (
      <div className="space-y-3 px-6 py-5">
        <BackLink />
        <p className="text-red-600" data-testid="delete-error">
          {data && !data.success
            ? data.message || data.error || 'Could not open this collection.'
            : 'Could not open this collection.'}
        </p>
      </div>
    )
  }

  const { lockedWhy, receipts } = line.removal

  return (
    <div className="space-y-5 px-6 py-5" data-testid="journal-delete-page">
      <BackLink />
      <div>
        <h1 className="text-lg font-bold text-prominent-purple-900">Delete receipt</h1>
        <p className="text-[13px] text-gray-700">
          {line.sourceLabel} · {line.receiptNo ?? 'no receipt no.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 rounded-xl border border-gray-200 bg-white p-5 md:grid-cols-3 xl:grid-cols-5">
        <Fact
          label="Date"
          value={formatManilaDate(line.date, { year: 'numeric', month: 'short', day: 'numeric' })}
          testId="fact-date"
        />
        <Fact label="Payor" value={line.payor} testId="fact-payor" />
        <Fact label="Branch" value={line.branch} testId="fact-branch" />
        <Fact label="Method" value={line.method} testId="fact-method" />
        <Fact label="Amount" value={peso(line.amount)} testId="fact-amount" />
      </div>

      {removed ? (
        <UpdatedRecordsList
          records={removed}
          onDone={() => window.location.assign('/pos/cash-receipts-journal')}
          doneLabel="Back to the journal"
        />
      ) : lockedWhy ? (
        <p
          className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800"
          data-testid="delete-locked"
        >
          This receipt cannot be deleted. {lockedWhy}
        </p>
      ) : (
        <form
          className="space-y-5 rounded-xl border border-gray-200 bg-white p-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim().length >= 3 && !remove.isPending) remove.mutate()
          }}
        >
          <p className="text-sm text-gray-900">
            The receipt leaves the journal, the customer ledger and the reports, and its payment is
            taken back off the customer&apos;s dues and the books. The audit trail keeps what it
            was. This cannot be undone. For a paper receipt that was spoiled and must show as
            cancelled, cancel it instead.
          </p>

          {receipts.length > 1 && (
            <div data-testid="delete-receipts">
              <p className="text-sm font-semibold text-gray-900">
                This collection was taken with several methods. All of these are deleted:
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-gray-900">
                {receipts.map((r, i) => (
                  <li key={i}>
                    {r.receiptNo ?? 'no receipt no.'} · {r.method} · {peso(r.amount)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
            <span>
              Reason for deleting <span className="text-red-500">*</span>
            </span>
            <textarea
              className="min-h-[5rem] w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500"
              value={reason}
              maxLength={500}
              data-testid="delete-reason"
              placeholder="Why is this receipt being deleted?"
              onChange={(e) => setReason(e.target.value)}
            />
          </label>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={reason.trim().length < 3 || remove.isPending}
              data-testid="delete-confirm"
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {remove.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete receipt
            </button>
            <Link
              href="/pos/cash-receipts-journal"
              className="rounded-lg border border-gray-200 bg-white px-5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
            >
              Keep it
            </Link>
          </div>
        </form>
      )}
    </div>
  )
}
