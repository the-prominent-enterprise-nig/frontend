'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'
import {
  CERTIFICATE_LABEL,
  WithholdingLog,
  type WithholdingPanel,
} from '@/src/libs/data/WithholdingLogData'

const MAX_REASON = 500

const peso = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

type Loaded = Extract<WithholdingPanel, { hasWithholding: true }>

/**
 * Ask Head Office to take a received 2307 back to Pending (Docket NIG #122).
 *
 * A flat page, not a dialog: the sale it concerns, a required reason, and one
 * button. Sending it changes nothing yet — the status moves only when Head
 * Office approves, and every request (who, when, why) and its decision is kept.
 */
export default function RequestEditForm({ transactionId }: { transactionId: string }) {
  const router = useRouter()
  const [panel, setPanel] = useState<Loaded | null | undefined>(undefined)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    WithholdingLog.forTransaction(transactionId).then((res) => {
      if (cancelled) return
      setPanel(res.success && res.data?.hasWithholding ? res.data : null)
    })
    return () => {
      cancelled = true
    }
  }, [transactionId])

  const trimmed = reason.trim()
  const open = panel?.requests.find((r) => r.status === 'pending')
  const canSend =
    !!panel &&
    panel.certificateStatus === 'received' &&
    !panel.reversed &&
    !open &&
    trimmed.length >= 3 &&
    !busy

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSend) return
    setBusy(true)
    setError(null)
    const res = await WithholdingLog.requestEdit(transactionId, trimmed)
    setBusy(false)
    if (!res.success) {
      setError(res.message || res.error || 'Could not send the request')
      return
    }
    router.push('/pos/withholding-edit-requests')
  }

  return (
    <div className="min-h-full bg-zinc-50 px-6 py-5" data-testid="request-2307-edit-page">
      <button
        type="button"
        onClick={() => router.back()}
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-gray-700 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <h1 className="text-lg font-bold text-prominent-purple-900">Request 2307 edit</h1>
      <p className="mb-4 max-w-3xl text-[13px] text-gray-700">
        The 2307 is marked received, and only Head Office can take it back to Pending. Tell Head
        Office why. Nothing changes until it approves.
      </p>

      {panel === undefined && <p className="text-[13px] text-gray-600">Loading…</p>}

      {panel === null && (
        <p className="text-[13px] text-gray-700" data-testid="request-2307-nothing">
          This sale has no withholding tax to send back.
        </p>
      )}

      {panel && (
        <form
          onSubmit={submit}
          className="max-w-3xl space-y-4 rounded-xl border border-gray-200 bg-white p-5"
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-4">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                Invoice no.
              </dt>
              <dd className="font-semibold text-gray-900">{panel.invoiceNo}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                Customer
              </dt>
              <dd className="text-gray-900">{panel.customerName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                Total withheld
              </dt>
              <dd className="tabular-nums text-gray-900">{peso(panel.totalWithheld)}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                2307 status
              </dt>
              <dd className="text-gray-900">{CERTIFICATE_LABEL[panel.certificateStatus]}</dd>
            </div>
          </dl>

          {open && (
            <p className="text-[13px] text-amber-800" data-testid="request-2307-already-open">
              A request is already waiting for Head Office: “{open.reason}”.
            </p>
          )}
          {panel.certificateStatus !== 'received' && (
            <p className="text-[13px] text-gray-700">
              This 2307 is still Pending, so there is nothing to take back.
            </p>
          )}

          <label className="block text-[13px] font-medium text-gray-800">
            Reason <span className="text-red-600">*</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={MAX_REASON}
              rows={4}
              required
              data-testid="request-2307-reason"
              placeholder="e.g. The certificate we received was for another invoice"
              disabled={!!open || panel.certificateStatus !== 'received' || panel.reversed}
              className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500 disabled:bg-gray-50"
            />
            <span className="mt-1 block text-right text-[11px] text-gray-500">
              {reason.length}/{MAX_REASON}
            </span>
          </label>

          {error && (
            <p className="text-[13px] text-red-600" role="alert" data-testid="request-2307-error">
              {error}
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={!canSend}
              data-testid="request-2307-submit"
              className="inline-flex items-center gap-2 rounded-xl bg-prominent-purple-700 px-5 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Send request to Head Office
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-xl border border-gray-200 bg-white px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
