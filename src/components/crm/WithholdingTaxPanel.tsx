'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { FileCheck2, Loader2 } from 'lucide-react'
import { useMe } from '@/src/hooks/useMe'
import { can } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { formatManilaDateTime } from '@/src/libs/format/manila-date'
import { LedgerCard } from '@/src/components/crm/LedgerParts'
import {
  CERTIFICATE_LABEL,
  WithholdingLog,
  type WithholdingPanel,
} from '@/src/libs/data/WithholdingLogData'

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

type Loaded = Extract<WithholdingPanel, { hasWithholding: true }>

/**
 * The customer's invoice in CRM, for a cash sale the customer withheld tax from
 * (Docket NIG #122): what was withheld, whether the BIR 2307 is in, and the
 * Branch cashier's "2307 received".
 *
 * Marking it received is one way: nobody — the cashier included — undoes it
 * directly. The cashier sends Head Office a request with a reason (a page of its
 * own), and the status goes back to Pending only when Head Office approves. The
 * button is the Branch cashier's alone, so a manager or Head Office reading the
 * same ledger sees the status and no button.
 *
 * Renders nothing for a sale that carried no withholding.
 */
export default function WithholdingTaxPanel({ saleId }: { saleId: string }) {
  const { data: me } = useMe()
  // `can`, not the hooks' hasPermission: only `can` knows that no wildcard (a
  // manager's pos:*) hands out the Branch cashier's "2307 received".
  const canReceive = !!me && can(me, POS_PERMISSIONS.WITHHOLDING_LOG_RECEIVE)

  const [panel, setPanel] = useState<Loaded | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await WithholdingLog.forTransaction(saleId)
    if (res.success && res.data?.hasWithholding) setPanel(res.data)
    else setPanel(null)
  }, [saleId])

  useEffect(() => {
    let cancelled = false
    WithholdingLog.forTransaction(saleId).then((res) => {
      if (cancelled) return
      setPanel(res.success && res.data?.hasWithholding ? res.data : null)
    })
    return () => {
      cancelled = true
    }
  }, [saleId])

  async function markReceived() {
    setBusy(true)
    setError(null)
    const res = await WithholdingLog.receive(saleId)
    setBusy(false)
    setConfirming(false)
    if (!res.success) {
      setError(res.message || res.error || 'Could not mark the 2307 as received')
      // Someone else may have got there first: show what is true now.
      await load()
      return
    }
    await load()
  }

  if (!panel) return null

  const received = panel.certificateStatus === 'received'
  const openRequest = panel.requests.find((r) => r.status === 'pending')
  const lastDecided = panel.requests.find((r) => r.status !== 'pending')

  return (
    <div data-testid="withholding-panel">
      <LedgerCard title="Withholding tax (BIR 2307)" icon={FileCheck2}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 text-[13px] text-gray-700">
            <p>
              Invoice <span className="font-semibold text-gray-900">{panel.invoiceNo}</span>
              {panel.branchName ? ` — ${panel.branchName}` : ''}
            </p>
            <p>
              Total withheld{' '}
              <span
                className="font-semibold tabular-nums text-gray-900"
                data-testid="withholding-panel-total"
              >
                {peso(panel.totalWithheld)}
              </span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <span
              data-testid="withholding-panel-status"
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                panel.reversed
                  ? 'bg-gray-100 text-gray-600'
                  : received
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
              }`}
            >
              {panel.reversed ? 'Voided / returned' : CERTIFICATE_LABEL[panel.certificateStatus]}
            </span>

            {!panel.reversed && !received && canReceive && !confirming && (
              <button
                type="button"
                data-testid="receive-2307"
                onClick={() => {
                  setError(null)
                  setConfirming(true)
                }}
                className="rounded-xl bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800"
              >
                2307 received
              </button>
            )}
          </div>
        </div>

        {confirming && (
          <div
            className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"
            data-testid="receive-2307-confirm"
          >
            <span className="flex-1">
              Mark the 2307 for {panel.invoiceNo} as received? Once marked, only Head Office can
              take it back, after you send a request with a reason.
            </span>
            <button
              type="button"
              data-testid="receive-2307-yes"
              disabled={busy}
              onClick={markReceived}
              className="inline-flex items-center gap-2 rounded-xl bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Yes, 2307 received
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        )}

        {error && (
          <p
            className="mt-3 text-[13px] text-red-600"
            role="alert"
            data-testid="withholding-panel-error"
          >
            {error}
          </p>
        )}

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                <th className="py-2 pr-4">Withholding type</th>
                <th className="py-2 pr-4 text-right">Rate</th>
                <th className="py-2 pr-4 text-right">Tax base</th>
                <th className="py-2 pr-4 text-right">Amount withheld</th>
                <th className="py-2 pr-4">Verified</th>
                <th className="py-2">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {panel.lines.map((l) => (
                <tr key={l.id} className="border-b border-gray-100 last:border-0">
                  <td className="py-2 pr-4 text-gray-900">{l.withholdingTypeLabel}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{l.rate}%</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{peso(l.taxBase)}</td>
                  <td className="py-2 pr-4 text-right font-semibold tabular-nums">
                    {peso(l.amount)}
                  </td>
                  <td className="py-2 pr-4">{l.verified ? 'Verified' : '—'}</td>
                  <td className="py-2 text-gray-700">{l.remarks || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {panel.reversed && (
          <p className="mt-3 text-[13px] text-gray-600">
            This sale was voided or returned, so there is no 2307 left to chase.
          </p>
        )}

        {received && !panel.reversed && (
          <div className="mt-3 space-y-2 text-[13px] text-gray-700">
            {panel.certificateReceivedAt && (
              <p>
                2307 marked received on{' '}
                {formatManilaDateTime(panel.certificateReceivedAt, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                .
              </p>
            )}
            {openRequest ? (
              <p data-testid="withholding-request-open" className="text-amber-800">
                Waiting for Head Office: {openRequest.requestedBy ?? 'a cashier'} asked to take it
                back to Pending — “{openRequest.reason}”.
              </p>
            ) : (
              canReceive && (
                <Link
                  href={`/pos/withholding-log/request/${saleId}`}
                  data-testid="request-2307-edit"
                  className="inline-flex items-center rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Request edit
                </Link>
              )
            )}
          </div>
        )}

        {lastDecided && !openRequest && (
          <p className="mt-2 text-[12px] text-gray-600" data-testid="withholding-request-decided">
            Last request {lastDecided.status}
            {lastDecided.decidedBy ? ` by ${lastDecided.decidedBy}` : ''}
            {lastDecided.decisionNote ? ` — “${lastDecided.decisionNote}”` : ''}.
          </p>
        )}
      </LedgerCard>
    </div>
  )
}
