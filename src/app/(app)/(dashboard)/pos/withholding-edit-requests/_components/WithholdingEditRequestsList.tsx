'use client'

import { Fragment, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import SegmentedControl from '@/src/components/ui/SegmentedControl'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { formatManilaDate, formatManilaTime } from '@/src/libs/format/manila-date'
import {
  WithholdingLog,
  type WithholdingEditRequestListItem,
  type WithholdingEditRequestStatus,
} from '@/src/libs/data/WithholdingLogData'

const FILTERS: Array<{ value: WithholdingEditRequestStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

const STATUS_STYLE: Record<WithholdingEditRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-gray-100 text-gray-600',
}

const when = (d: string) =>
  `${formatManilaDate(d, { year: 'numeric', month: 'short', day: 'numeric' })}, ${formatManilaTime(
    d,
    {
      hour: 'numeric',
      minute: '2-digit',
    }
  )}`

/**
 * Approvals & Reviews › 2307 Edit Requests (Docket NIG #122).
 *
 * Once a sale's BIR 2307 is marked received nobody can undo it directly: the
 * Branch cashier sends a request with a reason, and the status goes back to
 * Pending 2307 only when Head Office AR approves. Every request — who, when, why
 * — and its decision stays here for audit. A cashier sees their own branch's
 * requests; only Head Office AR gets the Approve and Reject buttons.
 */
export default function WithholdingEditRequestsList({ canApprove }: { canApprove: boolean }) {
  const qc = useQueryClient()
  const [filter, setFilter] = useState<WithholdingEditRequestStatus>('pending')
  // One row at a time is mid-decision; its note is typed on a line under it.
  const [deciding, setDeciding] = useState<{ id: string; mode: 'approve' | 'reject' } | null>(null)
  const [note, setNote] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['pos-withholding-edit-requests', filter],
    queryFn: () => WithholdingLog.requests({ status: filter }),
  })
  const rows: WithholdingEditRequestListItem[] = data?.success ? (data.data ?? []) : []

  function start(id: string, mode: 'approve' | 'reject') {
    setDeciding({ id, mode })
    setNote('')
    setRowError(null)
  }

  async function decide() {
    if (!deciding) return
    setBusyId(deciding.id)
    setRowError(null)
    const call = deciding.mode === 'approve' ? WithholdingLog.approve : WithholdingLog.reject
    const res = await call(deciding.id, note.trim() || undefined)
    setBusyId(null)
    if (!res.success) {
      setRowError({ id: deciding.id, message: res.message || res.error || 'Could not decide' })
      qc.invalidateQueries({ queryKey: ['pos-withholding-edit-requests'] })
      return
    }
    setDeciding(null)
    setNote('')
    qc.invalidateQueries({ queryKey: ['pos-withholding-edit-requests'] })
    qc.invalidateQueries({ queryKey: ['pos-withholding-log'] })
  }

  return (
    <div className="space-y-4 px-6 py-5" data-testid="withholding-edit-requests">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-prominent-purple-900">2307 Edit Requests</h1>
          <p className="max-w-3xl text-[13px] text-gray-700">
            A received 2307 can only go back to Pending 2307 when Head Office approves a request
            from the Branch cashier, with a reason. Approving also unticks Verified on the invoice.
          </p>
        </div>
        <SegmentedControl
          size="sm"
          name="Request status"
          value={filter}
          onChange={(v) => {
            setFilter(v)
            setDeciding(null)
          }}
          options={FILTERS}
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-700">
              <th className="px-3 py-3">Requested</th>
              <th className="px-3 py-3">Invoice no.</th>
              <th className="px-3 py-3">Customer</th>
              <th className="px-3 py-3">Branch</th>
              <th className="px-3 py-3">Requested by</th>
              <th className="px-3 py-3">Reason</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Decision</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={9} className="px-3 py-3">
                  <Skeleton className="h-5 w-full" />
                </td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-10 text-center text-gray-600"
                  data-testid="edit-requests-empty"
                >
                  No {filter} requests.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const isDeciding = deciding?.id === r.id
              return (
                <Fragment key={r.id}>
                  <tr
                    className="border-b border-gray-100 align-top last:border-0"
                    data-testid="edit-request-row"
                    data-status={r.status}
                  >
                    <td className="whitespace-nowrap px-3 py-3">
                      <div>
                        {formatManilaDate(r.requestedAt, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </div>
                      <div className="text-[12px] text-gray-500">
                        {formatManilaTime(r.requestedAt, { hour: 'numeric', minute: '2-digit' })}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-medium">{r.invoiceNo}</td>
                    <td className="px-3 py-3">{r.customerName ?? '—'}</td>
                    <td className="px-3 py-3">{r.branchName ?? '—'}</td>
                    <td className="px-3 py-3">{r.requestedBy ?? '—'}</td>
                    <td className="min-w-[12rem] max-w-xs px-3 py-3 text-gray-900">{r.reason}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${STATUS_STYLE[r.status]}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-gray-700">
                      {r.decidedAt ? (
                        <>
                          {r.decidedBy ?? '—'} · {when(r.decidedAt)}
                          {r.decisionNote ? <div>“{r.decisionNote}”</div> : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      {canApprove && r.status === 'pending' && !isDeciding && (
                        <div className="flex flex-col items-stretch gap-1.5">
                          <button
                            type="button"
                            data-testid="approve-request"
                            onClick={() => start(r.id, 'approve')}
                            className="rounded-lg bg-prominent-purple-700 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-prominent-purple-800"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            data-testid="reject-request"
                            onClick={() => start(r.id, 'reject')}
                            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  {isDeciding && deciding && (
                    <tr className="border-b border-gray-100 bg-gray-50" data-testid="decision-row">
                      <td colSpan={9} className="px-3 py-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <label className="flex min-w-[18rem] flex-1 flex-col gap-1 text-[12px] font-medium text-gray-700">
                            {deciding.mode === 'approve'
                              ? 'Note (optional) — the 2307 goes back to Pending and Verified is unticked'
                              : 'Note (optional) — the 2307 stays received'}
                            <input
                              type="text"
                              value={note}
                              maxLength={500}
                              onChange={(e) => setNote(e.target.value)}
                              data-testid="decision-note"
                              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500"
                            />
                          </label>
                          <button
                            type="button"
                            data-testid="confirm-decision"
                            disabled={busyId === r.id}
                            onClick={decide}
                            className="inline-flex items-center gap-2 rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:opacity-50"
                          >
                            {busyId === r.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            {deciding.mode === 'approve' ? 'Approve request' : 'Reject request'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => setDeciding(null)}
                            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            Cancel
                          </button>
                        </div>
                        {rowError?.id === r.id && (
                          <p className="mt-2 text-[13px] text-red-600" role="alert">
                            {rowError.message}
                          </p>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
