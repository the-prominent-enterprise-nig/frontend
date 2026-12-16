import type { AccountAdjustmentContext } from '@/src/schema/crm/account-adjustment'
import { dateOr, peso } from './format'

type Row = [label: string, value: string]

function Column({ title, rows }: { title: string; rows: Row[] }): React.JSX.Element {
  return (
    <div>
      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        {title}
      </h3>
      <dl className="divide-y divide-gray-100 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 py-1.5">
            <dt className="text-gray-500">{label}</dt>
            <dd className="text-right font-semibold text-gray-900">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="rounded-lg border border-prominent-purple-200 bg-prominent-purple-50 px-3 py-2">
      <p className="text-[11px] text-prominent-purple-700">{label}</p>
      <p className="text-lg font-semibold text-prominent-purple-900">{value}</p>
    </div>
  )
}

export default function AccountSummaryCard({
  context,
}: {
  context: AccountAdjustmentContext
}): React.JSX.Element {
  const { ledger, outstanding } = context
  const { account, existing } = ledger
  const contract = existing?.contract
  const unit =
    contract?.units
      ?.map((u) => u.description)
      .filter(Boolean)
      .join(', ') || [contract?.unitDescription, contract?.unitType].filter(Boolean).join(' — ')

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-gray-500">
        Account summary (set at creation, not editable here)
      </h2>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="space-y-4">
          <Column
            title="Customer and assignment"
            rows={[
              ['Customer', account.customer?.name ?? '—'],
              ['Address', contract?.address ?? '—'],
              ['Agent', contract?.agent ?? '—'],
              ['Collector', account.collector?.name ?? '—'],
            ]}
          />
          <Column
            title="Sale"
            rows={[
              ['Invoice no.', ledger.saleReference ?? '—'],
              ['SI date', dateOr(ledger.saleDate)],
              ['FMI', dateOr(ledger.firstInstallmentDate)],
              ['Unit', unit || '—'],
            ]}
          />
        </div>
        <Column
          title="Financing"
          rows={[
            ['Down payment', peso(contract?.downPayment)],
            ['Monthly installment (MI)', peso(existing?.monthlyInstallment)],
            ['Rebate', peso(contract?.rebate)],
            ['Term', existing ? `${existing.term} months` : '—'],
            [
              'Months running',
              existing && existing.hasBilling !== false
                ? `${existing.billed} of ${existing.term}`
                : '—',
            ],
            ['PNV (total installments)', peso(contract?.pnv)],
            ['Total price', peso(contract?.totalPrice)],
          ]}
        />
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Figure label="Total amt due" value={peso(existing?.totalDue)} />
            <Figure label="Total amt outstanding" value={peso(outstanding)} />
          </div>
          <Column
            title="Totals"
            rows={[
              ['Total payments', peso(existing?.totalPayments)],
              ['Total penalty', peso(existing?.penalty)],
              ['Total rebates', peso(existing?.totalRebates)],
              ['Total billings', peso(existing?.totalBilling)],
              [
                'Required DP / DP balance',
                `${peso(contract?.downPayment)} / ${peso(contract?.dpBalance)}`,
              ],
            ]}
          />
        </div>
      </div>
    </section>
  )
}
