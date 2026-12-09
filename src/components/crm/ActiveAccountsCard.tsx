'use client'

import { useEffect, useState } from 'react'
import { fmtDate, fmtMoney } from '@/src/libs/data/AccountingV2Data'
import { customersApi } from '@/src/libs/api/crm'
import {
  printDemandLetter,
  printStatementOfAccount,
} from '@/src/libs/print/printCustomerAccountDocuments'
import type { Customer, CustomerAccountSummary } from '@/src/schema/crm/types'

/**
 * "Active accounts" — every active installment account the customer has,
 * whatever its branch or origin (aging sheet or POS sale), with the fields
 * the client's Excel aging sheet carried (Outstanding balance, Invoice
 * number, Unit, Due date, Payment terms, Months run, % paid), plus the two
 * print actions: a combined Statement of Account and Final Demand covering
 * every account listed here.
 */
export default function ActiveAccountsCard({ customer }: { customer: Customer }) {
  const [accounts, setAccounts] = useState<CustomerAccountSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    customersApi.getAccounts(customer.id).then((res) => {
      if (cancelled) return
      if (res.success && res.data) setAccounts(res.data)
      else setError(res.error ?? 'Failed to load active accounts')
    })
    return () => {
      cancelled = true
    }
  }, [customer.id])

  if (error) {
    return (
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <p className="text-[13px] text-red-600">{error}</p>
      </section>
    )
  }
  // Loading or simply none — a customer with no active accounts (e.g. a
  // walk-in cash buyer) shows nothing, same convention as AgingAccountsList.
  if (!accounts || accounts.length === 0) return null

  const overdueCount = accounts.filter((a) => a.totalDue > 0).length
  const totalDemanded = accounts.reduce((t, a) => t + a.totalDue + a.penalty, 0)

  return (
    <section
      className="rounded-xl border border-gray-200 bg-white p-5"
      data-testid="active-accounts"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-gray-900">
          Active accounts <span className="font-normal text-gray-400">({accounts.length})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => printStatementOfAccount(customer, accounts)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-semibold text-gray-700 hover:bg-gray-50"
          >
            Statement of account ({accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
            )
          </button>
          <button
            type="button"
            disabled={overdueCount === 0}
            onClick={() => printDemandLetter(customer, accounts)}
            title={overdueCount === 0 ? 'No overdue accounts to demand' : undefined}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-[12px] font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400 disabled:hover:bg-transparent"
          >
            Demand letter ({overdueCount} {overdueCount === 1 ? 'account' : 'accounts'})
            {overdueCount > 0 && (
              <span className="font-mono text-[11px]">+{fmtMoney(totalDemanded)}</span>
            )}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              <th className="px-2 py-2">Invoice #</th>
              <th className="px-2 py-2">Unit</th>
              <th className="px-2 py-2">Due date</th>
              <th className="px-2 py-2">Term</th>
              <th className="px-2 py-2">Months run</th>
              <th className="px-2 py-2 text-right">% paid</th>
              <th className="px-2 py-2 text-right">Outstanding balance</th>
              <th className="px-2 py-2 text-right">Amount due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {accounts.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap px-2 py-2.5 font-mono text-[12px] text-gray-800">
                  {a.invoiceNumber}
                  {a.branchName && (
                    <span className="ml-2 font-sans text-[11px] text-gray-400">{a.branchName}</span>
                  )}
                </td>
                <td className="px-2 py-2.5 text-gray-700">{a.unitLabel}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">
                  {fmtDate(a.nextDueDate)}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">{a.termMonths} mo.</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">
                  {a.monthsRun} of {a.termMonths}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right text-gray-700">
                  {a.percentPaid.toFixed(0)}%
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right font-medium text-gray-900">
                  {fmtMoney(a.currentBalance)}
                </td>
                <td
                  className={`whitespace-nowrap px-2 py-2.5 text-right font-medium ${
                    a.totalDue > 0 ? 'text-red-600' : 'text-gray-400'
                  }`}
                >
                  {a.totalDue > 0 ? fmtMoney(a.totalDue) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
