'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import SegmentedControl from '@/src/components/ui/SegmentedControl'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { showToast } from '@/src/components/ui/toast'
import { formatManilaDate, formatManilaTime } from '@/src/libs/format/manila-date'
import {
  CERTIFICATE_LABEL,
  WithholdingLog,
  type CertificateStatus,
  type WithholdingLogRow,
} from '@/src/libs/data/WithholdingLogData'
import { getBranches } from '../../_actions/pos-actions'

const PAGE_SIZE = 50

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

type StatusFilter = 'all' | CertificateStatus
type VerifiedFilter = 'all' | 'true' | 'false'

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending 2307' },
  { value: 'received', label: '2307 received' },
]

const VERIFIED_OPTIONS: Array<{ value: VerifiedFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'true', label: 'Verified' },
  { value: 'false', label: 'Not verified' },
]

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

interface Props {
  /** Set for a branch-assigned user — their own branch, which the API enforces
   * whatever is asked. Null for Head Office and the owner. */
  sessionBranchId: string | null
  sessionBranchName: string | null
  /** Head Office AR: ticks Verified and writes Remarks. */
  canVerify: boolean
  /** Where an invoice no. opens the customer's ledger: POS's door, CRM's, or
   * nowhere for a role that can open neither. */
  ledgerDoor: 'pos' | 'crm' | null
}

function Kpi({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex flex-col justify-between gap-1" data-testid={testId}>
      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-700">{label}</p>
      <p className="text-base font-bold tabular-nums text-prominent-purple-900">{value}</p>
    </div>
  )
}

/** Remarks: Head Office AR's to write, everyone else's to read. Saves when the
 * box is left, and only if the text changed. */
function RemarksCell({
  row,
  editable,
  onSave,
}: {
  row: WithholdingLogRow
  editable: boolean
  onSave: (id: string, remarks: string) => Promise<boolean>
}) {
  const [text, setText] = useState(row.remarks ?? '')
  const [saving, setSaving] = useState(false)

  if (!editable) {
    return <span className="text-gray-700">{row.remarks || '—'}</span>
  }
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="text"
        value={text}
        maxLength={1000}
        aria-label={`Remarks for ${row.invoiceNo}`}
        data-testid="remarks-input"
        onChange={(e) => setText(e.target.value)}
        onBlur={async () => {
          if (text.trim() === (row.remarks ?? '')) return
          setSaving(true)
          const ok = await onSave(row.id, text)
          setSaving(false)
          if (!ok) setText(row.remarks ?? '')
        }}
        placeholder="Add a remark"
        className="w-full min-w-[8rem] rounded-lg border border-gray-200 px-2.5 py-1.5 text-[13px] text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500"
      />
      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-500" />}
    </div>
  )
}

/**
 * Credit & Collections › Withholding Log (Docket NIG #122).
 *
 * One line per withholding of a completed cash sale to an Institutional customer
 * (Docket #121), newest first, so the accountant can see which BIR 2307s are
 * still pending. The columns are the ticket's, in its order: date and time,
 * invoice no., customer, withholding type, rate, tax base, amount withheld,
 * branch, 2307 status, Verified and Remarks.
 *
 * Read-only apart from two columns that are Head Office AR's: the Verified tick
 * (only once the invoice's 2307 is received) and Remarks. The 2307 status itself
 * is set from the customer's invoice in CRM, not here. A voided or returned sale
 * keeps its lines and gains reversal lines, so the total withheld nets to zero.
 */
export default function WithholdingLogView({
  sessionBranchId,
  sessionBranchName,
  canVerify,
  ledgerDoor,
}: Props): React.JSX.Element {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [verified, setVerified] = useState<VerifiedFilter>('all')
  const [page, setPage] = useState(1)

  // The search box waits for a pause in typing before it asks the server.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const scopedBranchId = sessionBranchId ?? (branchFilter || null)

  const { data: branchList } = useQuery({
    queryKey: ['pos-branches'],
    queryFn: getBranches,
    enabled: !sessionBranchId,
    staleTime: 5 * 60_000,
  })
  const branchOptions = (branchList?.success ? (branchList.data ?? []) : []).map((b) => ({
    value: b.id,
    label: b.name,
  }))

  const queryKey = ['pos-withholding-log', q, from, to, scopedBranchId, status, verified, page]
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey,
    queryFn: () =>
      WithholdingLog.list({
        ...(q ? { q } : {}),
        ...(ISO_DAY.test(from) ? { from } : {}),
        ...(ISO_DAY.test(to) ? { to } : {}),
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        ...(status !== 'all' ? { status } : {}),
        ...(verified !== 'all' ? { verified } : {}),
        page,
        limit: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  })
  const log = data?.success ? data.data : undefined
  const rows = log?.data ?? []
  const total = log?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // The tick shows at once and the server's answer replaces it: the box never
  // sits unchanged while a save is in flight.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({})
  const verifyMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) =>
      WithholdingLog.setVerified(id, value),
    onMutate: ({ id, value }) => setOptimistic((o) => ({ ...o, [id]: value })),
    onSettled: async (res, _error, { id }) => {
      if (res && !res.success) {
        showToast({
          title: 'Could not change Verified',
          description: res.message || res.error,
          status: 'error',
        })
      }
      await qc.invalidateQueries({ queryKey: ['pos-withholding-log'] })
      setOptimistic((o) => {
        const next = { ...o }
        delete next[id]
        return next
      })
    },
  })

  async function saveRemarks(id: string, remarks: string): Promise<boolean> {
    const res = await WithholdingLog.setRemarks(id, remarks)
    if (!res.success) {
      showToast({
        title: 'Could not save the remark',
        description: res.message || res.error,
        status: 'error',
      })
      return false
    }
    qc.invalidateQueries({ queryKey: ['pos-withholding-log'] })
    return true
  }

  function resetPaging<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v)
      setPage(1)
    }
  }

  const ledgerHref = (r: WithholdingLogRow) =>
    ledgerDoor && r.customerId
      ? `/${ledgerDoor === 'pos' ? 'pos' : 'crm'}/customers/${r.customerId}/ledger?transactionId=cash:${r.transactionId}`
      : null

  return (
    <div className="space-y-4 px-6 py-5" data-testid="withholding-log">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-prominent-purple-900">Withholding Log</h1>
          <p className="text-[13px] text-gray-700">
            Every withholding tax line on a completed cash sale, with its BIR 2307 status
            {sessionBranchName ? ` — ${sessionBranchName}` : ' — all branches'}.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-8 rounded-xl border border-gray-200 bg-white px-5 py-3">
          <Kpi
            label="Total withheld"
            value={peso(log?.summary.totalWithheld ?? 0)}
            testId="kpi-total-withheld"
          />
          <Kpi
            label="Invoices pending 2307"
            value={String(log?.summary.pendingInvoices ?? 0)}
            testId="kpi-pending-invoices"
          />
          <Kpi label="Lines" value={String(total)} testId="kpi-lines" />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-gray-200 bg-white p-4">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[12px] font-medium text-gray-700">
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Invoice no. or customer"
            data-testid="withholding-search"
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => resetPaging(setFrom)(e.target.value)}
            aria-label="From"
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => resetPaging(setTo)(e.target.value)}
            aria-label="To"
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900"
          />
        </label>
        {!sessionBranchId && (
          <div className="flex w-60 flex-col gap-1 text-[12px] font-medium text-gray-700">
            Branch
            <SearchableSelect
              ariaLabel="Branch"
              placeholder="All branches"
              clearable
              value={branchFilter}
              onChange={(v) => resetPaging(setBranchFilter)(v)}
              options={branchOptions}
            />
          </div>
        )}
        <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
          2307 status
          <SegmentedControl
            size="sm"
            name="2307 status"
            value={status}
            onChange={resetPaging(setStatus)}
            options={STATUS_OPTIONS}
          />
        </div>
        <div className="flex flex-col gap-1 text-[12px] font-medium text-gray-700">
          Verified
          <SegmentedControl
            size="sm"
            name="Verified"
            value={verified}
            onChange={resetPaging(setVerified)}
            options={VERIFIED_OPTIONS}
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-[13px]" data-testid="withholding-table">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-700">
              <th className="px-3 py-3">Date / time</th>
              <th className="px-3 py-3">Invoice no.</th>
              <th className="px-3 py-3">Customer</th>
              <th className="px-3 py-3">Withholding type</th>
              <th className="px-3 py-3 text-right">Rate</th>
              <th className="px-3 py-3 text-right">Tax base</th>
              <th className="px-3 py-3 text-right">Amount withheld</th>
              <th className="px-3 py-3">Branch</th>
              <th className="px-3 py-3">2307 status</th>
              <th className="px-3 py-3">Verified</th>
              <th className="px-3 py-3">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {isLoading &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-gray-100">
                  <td colSpan={11} className="px-3 py-3">
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))}
            {isError && !isLoading && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-red-600">
                  Could not load the Withholding Log.
                </td>
              </tr>
            )}
            {!isLoading && !isError && data && !data.success && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-red-600">
                  {data.message || data.error || 'Could not load the Withholding Log.'}
                </td>
              </tr>
            )}
            {!isLoading && log && rows.length === 0 && (
              <tr>
                <td
                  colSpan={11}
                  className="px-4 py-10 text-center text-gray-600"
                  data-testid="withholding-empty"
                >
                  No withholding tax lines match.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const reversal = r.kind === 'reversal'
              const href = ledgerHref(r)
              const canTick = canVerify && r.certificateStatus === 'received'
              return (
                <tr
                  key={r.id}
                  data-testid="withholding-row"
                  data-kind={r.kind}
                  className={`border-b border-gray-100 align-top last:border-0 ${
                    reversal || r.reversed ? 'bg-gray-50 text-gray-500' : ''
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-3">
                    <div>
                      {formatManilaDate(r.date, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </div>
                    <div className="text-[12px] text-gray-500">
                      {formatManilaTime(r.date, { hour: 'numeric', minute: '2-digit' })}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-medium">
                    {href ? (
                      <Link
                        href={href}
                        className="text-prominent-purple-700 hover:underline"
                        data-testid="invoice-link"
                      >
                        {r.invoiceNo}
                      </Link>
                    ) : (
                      r.invoiceNo
                    )}
                  </td>
                  <td className="max-w-[10rem] px-3 py-3">{r.customerName ?? '—'}</td>
                  <td className="px-3 py-3">
                    <div>{r.withholdingTypeLabel}</div>
                    {(reversal || r.reversed) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {reversal && (
                          <span
                            className="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-700"
                            data-testid="reversal-tag"
                          >
                            Reversal · {r.reversalCause === 'return' ? 'return' : 'void'}
                          </span>
                        )}
                        {r.reversed && (
                          <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                            Reversed
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{r.rate}%</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                    {peso(r.taxBase)}
                  </td>
                  <td
                    className={`whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums ${
                      reversal ? 'text-red-600' : ''
                    }`}
                    data-testid="amount-cell"
                  >
                    {peso(r.amount)}
                  </td>
                  <td className="px-3 py-3">{r.branchName ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span
                      data-testid="status-chip"
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                        r.certificateStatus === 'received'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {CERTIFICATE_LABEL[r.certificateStatus]}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={optimistic[r.id] ?? r.verified}
                      disabled={!canTick}
                      aria-label={`Verified ${r.invoiceNo} ${r.withholdingTypeLabel}`}
                      data-testid="verified-checkbox"
                      title={
                        !canVerify
                          ? 'Only Head Office AR can verify'
                          : r.certificateStatus !== 'received'
                            ? 'Available once the 2307 is received'
                            : undefined
                      }
                      onChange={(e) => verifyMutation.mutate({ id: r.id, value: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 text-prominent-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </td>
                  <td className="px-3 py-3">
                    {/* Keyed on the saved text, so a reload (after this save, or another user's) shows it. */}
                    <RemarksCell
                      key={`${r.id}:${r.remarks ?? ''}`}
                      row={r}
                      editable={canVerify}
                      onSave={saveRemarks}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
          {log && rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <td className="px-3 py-3" colSpan={6}>
                  Total withheld ({total} {total === 1 ? 'line' : 'lines'} in this view)
                </td>
                <td
                  className="px-3 py-3 text-right tabular-nums"
                  data-testid="footer-total-withheld"
                >
                  {peso(log.summary.totalWithheld)}
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Paging */}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-[13px] text-gray-700">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            {isFetching ? ' …' : ''}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= lastPage}
              onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
