'use client'

import { MANILA_TZ } from '@/src/libs/format/manila-date'
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, Download, Loader2, Pencil } from 'lucide-react'
import {
  AcknowledgementReceipts,
  fmtMoney,
  type AcknowledgementReceipt,
} from '@/src/libs/data/AccountingV2Data'
import { downloadElementAsPdf } from '@/src/libs/print/htmlToPdf'
import NewAcknowledgementReceiptForm from '../../new/_components/NewAcknowledgementReceiptForm'

function accountLabel(account: AcknowledgementReceipt['account']): string {
  if (!account) return 'Miscellaneous Collections'
  return account.number ? `${account.number} — ${account.name}` : account.name
}

// A settlement receipt's subsidy / withholding lines post to a default account
// when none was picked — name that default rather than showing a blank.
function deductionAccountLabel(account: AcknowledgementReceipt['account'], fallback: string) {
  if (!account) return fallback
  return account.number ? `${account.number} — ${account.name}` : account.name
}

function longDate(v: string | null | undefined) {
  return v
    ? new Date(v).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: MANILA_TZ,
      })
    : '—'
}

function MetaPair({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <p className="font-bold text-prominent-purple-900">{label}</p>
      <p className="mb-3 text-gray-700">{value}</p>
    </>
  )
}

/** The letterhead sheet, matching the client's own real document exactly
 * (developer-shared reference, 2026-09-21): payer/date-reference/enterprise
 * in a 3-column header, the description as a bold title line, a single
 * #/Account/Total row, and two signature blocks (Prepared by / Certified by
 * — no "Approved by," unlike the AP voucher's 3-block signature line).
 * Originally always rendered twice — once as "Acknowledgement Receipt", once
 * titled "Collection Receipt" — off the same data (developer decision,
 * 2026-09-21). Now the user picks one via receiptType at creation, so only
 * the matching title renders; a legacy record with no receiptType stored
 * still falls back to showing both. */
function ReceiptSheet({ receipt, title }: { receipt: AcknowledgementReceipt; title: string }) {
  // A settlement receipt carries the gross AR amount, with the subsidy and
  // withholding tax taken out of it; `amount` is then the Net that reached
  // the bank. A plain receipt has none of these and keeps its one-row table.
  const isSettlement = receipt.grossAmount != null
  const subsidy = receipt.subsidyAmount ?? 0
  const withholding = receipt.withholdingAmount ?? 0
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-5 py-6 text-[13px] text-gray-900 sm:px-8 sm:py-8">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-2xl font-bold uppercase text-prominent-purple-900">{title}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/nig-logo.png"
          alt="NIG Marketing"
          className="h-16 w-auto object-contain sm:h-20"
        />
      </div>

      <div className="mt-6 grid gap-7 md:grid-cols-3">
        <div>
          <p className="font-bold text-prominent-purple-900">
            {receipt.customer?.name ?? receipt.payerName}
          </p>
          {receipt.customer?.customerCode && (
            <p className="text-gray-700">{receipt.customer.customerCode}</p>
          )}
          {receipt.invoiceNo && (
            <p className="mt-2 text-gray-700">
              Sales Invoice No.{' '}
              <span className="font-semibold text-gray-900">{receipt.invoiceNo}</span>
            </p>
          )}
        </div>
        <div className="text-right">
          <MetaPair label="Date" value={longDate(receipt.paymentDate)} />
          <MetaPair label="Reference" value={receipt.reference || receipt.number || '—'} />
          {receipt.clearedType === 'LATER_DATE' && (
            <MetaPair label="Clearing Date" value={longDate(receipt.clearedDate)} />
          )}
          {receipt.clearedType === 'PAST_DATE' && (
            <MetaPair label="Past date — cleared on" value={longDate(receipt.clearedDate)} />
          )}
        </div>
        <div className="md:border-l md:border-gray-300 md:pl-7">
          <p className="font-bold text-prominent-purple-900">
            {receipt.enterprise?.companyLegalName ?? '—'}
          </p>
          <p className="mt-1 whitespace-pre-line text-gray-700">
            {receipt.enterprise?.address || '—'}
          </p>
        </div>
      </div>

      {receipt.reason && (
        <p className="mb-4 mt-6 font-bold uppercase text-prominent-purple-900">{receipt.reason}</p>
      )}

      <div className={`overflow-x-auto ${receipt.reason ? '' : 'mt-6'}`}>
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr>
              <th className="w-9 border border-gray-300 bg-gray-100 px-2.5 py-[7px] text-center font-bold">
                #
              </th>
              <th className="border border-gray-300 bg-gray-100 px-2.5 py-[7px] text-left font-bold">
                Account
              </th>
              <th className="w-40 border border-gray-300 bg-gray-100 px-2.5 py-[7px] text-right font-bold">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-gray-300 px-2.5 py-[7px] text-center align-top">1</td>
              <td className="border border-gray-300 px-2.5 py-[7px] align-top">
                {receipt.creditsAr ? 'Accounts Receivable' : accountLabel(receipt.account)} —{' '}
                {receipt.payerName}
              </td>
              <td className="border border-gray-300 px-2.5 py-[7px] text-right align-top tabular-nums">
                {fmtMoney(isSettlement ? receipt.grossAmount : receipt.amount)}
              </td>
            </tr>
            {isSettlement && subsidy > 0 && (
              <tr>
                <td className="border border-gray-300 px-2.5 py-[7px] text-center align-top">2</td>
                <td className="border border-gray-300 px-2.5 py-[7px] align-top">
                  Less: Subsidy —{' '}
                  {deductionAccountLabel(receipt.subsidyAccount, 'Sales Discounts and Rebates')}
                </td>
                <td className="border border-gray-300 px-2.5 py-[7px] text-right align-top tabular-nums">
                  {fmtMoney(-subsidy)}
                </td>
              </tr>
            )}
            {isSettlement && withholding > 0 && (
              <tr>
                <td className="border border-gray-300 px-2.5 py-[7px] text-center align-top">
                  {subsidy > 0 ? 3 : 2}
                </td>
                <td className="border border-gray-300 px-2.5 py-[7px] align-top">
                  Add: Withholding Tax —{' '}
                  {deductionAccountLabel(receipt.withholdingAccount, 'Withholding Tax Payable')}
                </td>
                <td className="border border-gray-300 px-2.5 py-[7px] text-right align-top tabular-nums">
                  {fmtMoney(withholding)}
                </td>
              </tr>
            )}
            <tr className="font-bold">
              <td className="border border-gray-300 px-2.5 py-[7px] text-right" colSpan={2}>
                {isSettlement ? 'Net received' : 'Total'}
              </td>
              <td className="border border-gray-300 px-2.5 py-[7px] text-right tabular-nums">
                {fmtMoney(receipt.amount)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-8">
        <div>
          <p className="font-semibold text-gray-700">Prepared by:</p>
          <div className="mt-8 border-t border-gray-400 pt-1 text-center text-[11px] text-gray-500">
            Name and Signature
          </div>
        </div>
        <div>
          <p className="font-semibold text-gray-700">Certified by:</p>
          <div className="mt-8 border-t border-gray-400 pt-1 text-center text-[11px] text-gray-500">
            Name and Signature
          </div>
        </div>
      </div>
    </div>
  )
}

function AcknowledgementReceiptDetailBody({
  restrictedBranchId,
  acknowledgementOnly,
}: {
  restrictedBranchId: string | null
  acknowledgementOnly: boolean
}) {
  const searchParams = useSearchParams()
  const id = searchParams.get('id')

  const [receipt, setReceipt] = useState<AcknowledgementReceipt | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [downloadingAck, setDownloadingAck] = useState(false)
  const [downloadingCr, setDownloadingCr] = useState(false)
  const ackSheetRef = useRef<HTMLDivElement>(null)
  const crSheetRef = useRef<HTMLDivElement>(null)

  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (!id) {
      setError('No receipt specified.')
      setLoading(false)
      return
    }
    let cancelled = false
    AcknowledgementReceipts.get(id).then((res) => {
      if (cancelled) return
      if (!res.success || !res.data) {
        setError(res.message || res.error || 'Could not load this receipt.')
        setLoading(false)
        return
      }
      setReceipt(res.data)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  // Real .pdf files, not the print-dialog "Save as PDF" every other document
  // in this app relies on (developer decision, 2026-09-21: "both should
  // download a .pdf file") — captures the already-on-screen sheet below,
  // same downloadElementAsPdf() utility Purchase Orders' own Download button
  // uses. Defined above the loading/error guards (rather than as inline
  // handlers further down) so the row menu's ?action= auto-trigger effect
  // below can call them too.
  const downloadAck = async () => {
    if (!ackSheetRef.current || !receipt) return
    setDownloadingAck(true)
    try {
      await downloadElementAsPdf(ackSheetRef.current, receipt.number || 'acknowledgement-receipt')
    } finally {
      setDownloadingAck(false)
    }
  }
  const downloadCr = async () => {
    if (!crSheetRef.current || !receipt) return
    setDownloadingCr(true)
    try {
      await downloadElementAsPdf(
        crSheetRef.current,
        `${receipt.number || 'receipt'}-collection-receipt`
      )
    } finally {
      setDownloadingCr(false)
    }
  }

  // Fetched again rather than taken from the save: only get() carries the
  // letterhead and what the receipt credits now.
  const finishEdit = async () => {
    if (!receipt) return
    const res = await AcknowledgementReceipts.get(receipt.id)
    if (res.success && res.data) {
      setReceipt(res.data)
      setEditing(false)
    } else {
      setError(res.message || res.error || 'Saved, but the receipt could not be loaded again.')
    }
  }

  // The row menu on the list page (RowActionsMenu: View/Edit/Download) links
  // here with ?action=edit or ?action=download instead of duplicating the
  // capture/edit-panel logic per row — this page already has the loaded
  // receipt, the rendered sheet to capture, and the edit form. Fires once
  // per navigation (autoActionRef), not on every re-render (e.g. the one
  // finishEdit() triggers via setReceipt()).
  const autoActionRef = useRef(false)
  useEffect(() => {
    if (!receipt || autoActionRef.current) return
    autoActionRef.current = true
    const action = searchParams.get('action')
    if (action === 'edit') setEditing(true)
    else if (action === 'download') {
      if (receipt.receiptType === 'COLLECTION') void downloadCr()
      else void downloadAck()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt])

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-6 text-gray-400 sm:px-6 lg:px-8">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading receipt…
      </div>
    )
  }

  // Legacy records saved before receiptType existed still fall back to
  // showing both, matching the original always-both behavior.
  const showCollection = receipt ? receipt.receiptType !== 'ACKNOWLEDGEMENT' : false
  const showAcknowledgement = receipt ? receipt.receiptType !== 'COLLECTION' : false

  if (error || !receipt) {
    return (
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href="/pos/collections/acknowledgement"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Acknowledgement Receipts
        </Link>
        <p className="text-red-600">{error ?? 'Not found'}</p>
      </div>
    )
  }

  // The New Receipt form itself, holding this receipt.
  if (editing) {
    return (
      <NewAcknowledgementReceiptForm
        restrictedBranchId={restrictedBranchId}
        acknowledgementOnly={acknowledgementOnly}
        edit={{ receipt, onSaved: () => void finishEdit(), onCancel: () => setEditing(false) }}
      />
    )
  }

  return (
    <div className="px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/pos/collections/acknowledgement"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Acknowledgement Receipts
        </Link>
        <div className="flex items-center gap-2">
          {/* Scenario 57 — not a real CollectionReceipt row (no
              customer/invoice here to satisfy that model) and not wired into
              cash reconciliation. Which of the two buttons/sheets shows is
              driven by receiptType, picked at creation (developer decision,
              2026-09-26 — was always-both before). Both download a real .pdf
              (developer decision, 2026-09-21: "both should download a .pdf
              file") captured from the on-screen sheet below, not the
              print-dialog "Save as PDF" every other document in this app
              relies on. */}
          {showCollection && (
            <button
              onClick={() => void downloadCr()}
              disabled={downloadingCr}
              className="inline-flex items-center gap-1.5 rounded-md border border-prominent-purple-700 px-3 py-1.5 text-[13px] font-semibold text-prominent-purple-700 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloadingCr ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download{showAcknowledgement ? ' Collection Receipt' : ''}
            </button>
          )}
          {showAcknowledgement && (
            <button
              onClick={() => void downloadAck()}
              disabled={downloadingAck}
              className="inline-flex items-center gap-1.5 rounded-md bg-prominent-orange-600 px-3 py-1.5 text-[13px] font-semibold text-white shadow-sm hover:bg-prominent-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloadingAck ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download{showCollection ? ' Acknowledgement Receipt' : ''}
            </button>
          )}
          <button
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-[13px] font-semibold text-gray-700 hover:bg-gray-50"
          >
            <Pencil className="h-4 w-4" /> Edit
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-gray-500">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
          RECEIVED
        </span>
        <span>Receipt {receipt.number ?? '—'}</span>
        <span>{longDate(receipt.paymentDate)}</span>
        <span>Received {fmtMoney(receipt.amount)}</span>
        {(receipt.customer?.id ?? receipt.customerId) && (
          <Link
            href={`/pos/customers/${receipt.customer?.id ?? receipt.customerId}/ledger`}
            className="font-medium text-prominent-purple-700 hover:underline"
          >
            View customer ledger
          </Link>
        )}
      </div>

      {showAcknowledgement && (
        <div ref={ackSheetRef} className="mt-2.5">
          <ReceiptSheet receipt={receipt} title="Acknowledgement Receipt" />
        </div>
      )}
      {showCollection && (
        <div ref={crSheetRef} className={showAcknowledgement ? 'mt-6' : 'mt-2.5'}>
          <ReceiptSheet receipt={receipt} title="Collection Receipt" />
        </div>
      )}
    </div>
  )
}

export default function AcknowledgementReceiptDetail({
  restrictedBranchId,
  acknowledgementOnly,
}: {
  restrictedBranchId: string | null
  acknowledgementOnly: boolean
}) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 px-4 py-6 text-gray-400 sm:px-6 lg:px-8">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading receipt…
        </div>
      }
    >
      <AcknowledgementReceiptDetailBody
        restrictedBranchId={restrictedBranchId}
        acknowledgementOnly={acknowledgementOnly}
      />
    </Suspense>
  )
}
