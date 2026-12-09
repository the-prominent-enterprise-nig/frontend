'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { showToast } from '@/src/components/ui/toast'
import { unwrap } from '@/src/libs/api/unwrap'
import {
  VipCoupons,
  pesoShort,
  previewSerial,
  shortDay,
  type VipCampaign,
  type VipCampaignFields,
  type VipCustomer,
} from '@/src/libs/data/VipCouponData'
import { getBranches } from '../../../_actions/pos-actions'

/** 'new' is the whole form; 'edit' the campaign's rules; 'issue' gives more
 * customers a serial in a campaign that exists. */
export type CampaignFormMode = 'new' | 'edit' | 'issue'

const TITLE: Record<CampaignFormMode, string> = {
  new: 'New VIP Coupon Campaign',
  edit: 'Edit VIP Coupon Campaign',
  issue: 'Generate Serials',
}

const SUBTITLE: Record<CampaignFormMode, string> = {
  new: 'Set the rules, pick who can use it, then generate one serial per customer.',
  edit: 'Change the rules of this campaign.',
  issue: 'Pick who else can use it, then generate one serial per customer.',
}

const INPUT =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-prominent-purple-500 focus:outline-none focus:ring-1 focus:ring-prominent-purple-500 disabled:bg-gray-100 disabled:text-gray-500'

interface Form {
  name: string
  discountAmount: string
  validFrom: string
  validUntil: string
  minPurchaseAmount: string
  usesPerSerial: string
  maxSerials: string
  budgetCap: string
  allowCashSale: boolean
  allowDownPayment: boolean
  allowMonthlyInstallment: boolean
}

const EMPTY: Form = {
  name: '',
  discountAmount: '',
  validFrom: '',
  validUntil: '',
  minPurchaseAmount: '',
  usesPerSerial: '1',
  maxSerials: '',
  budgetCap: '',
  allowCashSale: true,
  allowDownPayment: true,
  allowMonthlyInstallment: true,
}

const formOf = (c: VipCampaign): Form => ({
  name: c.name,
  discountAmount: String(c.discountAmount),
  validFrom: c.validFrom,
  validUntil: c.validUntil,
  minPurchaseAmount: String(c.minPurchaseAmount),
  usesPerSerial: String(c.usesPerSerial),
  maxSerials: String(c.maxSerials),
  budgetCap: String(c.budgetCap),
  allowCashSale: c.allowCashSale,
  allowDownPayment: c.allowDownPayment,
  allowMonthlyInstallment: c.allowMonthlyInstallment,
})

const fieldsOf = (f: Form): VipCampaignFields => ({
  name: f.name.trim(),
  discountAmount: Number(f.discountAmount),
  validFrom: f.validFrom,
  validUntil: f.validUntil,
  minPurchaseAmount: Number(f.minPurchaseAmount || 0),
  usesPerSerial: Number(f.usesPerSerial),
  maxSerials: Number(f.maxSerials),
  budgetCap: Number(f.budgetCap),
  allowCashSale: f.allowCashSale,
  allowDownPayment: f.allowDownPayment,
  allowMonthlyInstallment: f.allowMonthlyInstallment,
})

/** What still has to be filled before the campaign's rules can be saved. */
function ruleProblem(f: Form): string | null {
  if (!f.name.trim()) return 'Give the campaign a name.'
  if (!(Number(f.discountAmount) > 0)) return 'Enter the discount per serial.'
  if (!f.validFrom || !f.validUntil) return 'Set the period covered.'
  if (f.validUntil < f.validFrom) return '"Valid until" is before "Valid from".'
  if (!(Number(f.usesPerSerial) >= 1)) return 'Uses per serial is at least 1.'
  if (!(Number(f.maxSerials) >= 1)) return 'Enter the maximum number of serials.'
  if (!(Number(f.budgetCap) > 0)) return 'Enter the budget cap.'
  if (!f.allowCashSale && !f.allowDownPayment && !f.allowMonthlyInstallment) {
    return 'Tick where the coupon can be used.'
  }
  return null
}

function Card({ title, hint, aside, children }: React.PropsWithChildren<CardHead>) {
  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-prominent-purple-900">{title}</h2>
          {hint && <p className="text-xs text-gray-600">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}
interface CardHead {
  title: string
  hint?: string
  aside?: React.ReactNode
}

function Field({ label, children }: React.PropsWithChildren<{ label: string }>) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-gray-700">{label}</span>
      {children}
    </label>
  )
}

function UsageBox({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label
      className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 ${
        checked ? 'border-purple-500 bg-purple-50/50' : 'border-gray-200'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
      />
      <span>
        <span className="block text-[13px] font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-600">{hint}</span>
      </span>
    </label>
  )
}

function Meter({
  label,
  used,
  of,
  text,
}: {
  label: string
  used: number
  of: number
  text: string
}) {
  const over = of > 0 && used > of
  const pct = of > 0 ? Math.min((used / of) * 100, 100) : 0
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-gray-900">{label}</span>
        <span className={over ? 'font-semibold text-red-600' : 'text-gray-600'}>{text}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-purple-100">
        <div
          className={`h-full rounded-full ${over ? 'bg-red-500' : 'bg-purple-600'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export default function CampaignForm({
  mode,
  campaign,
}: {
  mode: CampaignFormMode
  /** The campaign being edited or issued into. */
  campaign?: VipCampaign
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<Form>(() => (campaign ? formOf(campaign) : EMPTY))
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const picking = mode !== 'edit'
  // Serials out there carry a promise: the amount and uses stay.
  const locked = !!campaign && campaign.stats.issued + campaign.stats.voided > 0
  const alreadyIssued = campaign?.stats.issued ?? 0

  // ── Customers ────────────────────────────────────────────────────────────
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const [branchId, setBranchId] = useState('')
  const [selected, setSelected] = useState<Map<string, VipCustomer>>(new Map())
  const [generated, setGenerated] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300)
    return () => clearTimeout(t)
  }, [typed])

  const { data: branches } = useQuery({
    queryKey: ['branches', 'vip-form'],
    queryFn: async () => (await getBranches()).data ?? [],
    enabled: picking,
  })
  const customers = useQuery({
    queryKey: ['vip-customers', q, branchId, campaign?.id],
    queryFn: async () =>
      unwrap(
        await VipCoupons.customers({
          q: q || undefined,
          branchId: branchId || undefined,
          campaignId: campaign?.id,
        })
      ),
    enabled: picking,
  })
  const nextNumbers = useQuery({
    queryKey: ['vip-next-numbers'],
    queryFn: async () => unwrap(await VipCoupons.nextNumbers()),
    enabled: picking,
  })

  /** The serial each picked customer would get, numbered in the order picked. */
  const preview = useMemo(() => {
    const next = new Map(Object.entries(nextNumbers.data ?? {}))
    const serials = new Map<string, string>()
    for (const c of selected.values()) {
      const running = next.get(c.branchId) ?? 1
      next.set(c.branchId, running + 1)
      serials.set(c.id, previewSerial(c.branchCode, form.validFrom, running))
    }
    return serials
  }, [selected, nextNumbers.data, form.validFrom])

  const toggle = (c: VipCustomer) => {
    setGenerated(false)
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(c.id)) next.delete(c.id)
      else next.set(c.id, c)
      return next
    })
  }
  const shown = customers.data?.data ?? []
  const selectAllShown = () => {
    setGenerated(false)
    setSelected((prev) => {
      const next = new Map(prev)
      for (const c of shown) next.set(c.id, c)
      return next
    })
  }
  // Picked customers stay on screen when a search no longer matches them.
  const rows = [
    ...[...selected.values()].filter((c) => !shown.some((s) => s.id === c.id)),
    ...shown,
  ]

  // ── Limits ───────────────────────────────────────────────────────────────
  const discount = Number(form.discountAmount || 0)
  const uses = Number(form.usesPerSerial || 1)
  const maxSerials = Number(form.maxSerials || 0)
  const budget = Number(form.budgetCap || 0)
  const serialCount = alreadyIssued + selected.size
  const exposure = Math.round(serialCount * uses * discount * 100) / 100

  function generateProblem(): string | null {
    const rules = ruleProblem(form)
    if (rules) return rules
    if (selected.size === 0) return 'Tick at least one customer.'
    if (serialCount > maxSerials) return `This campaign allows ${maxSerials} serials.`
    if (exposure > budget) {
      return `${pesoShort(exposure)} in coupons is over the budget cap of ${pesoShort(budget)}.`
    }
    return null
  }

  const [problem, setProblem] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const ids = [...selected.keys()]
      if (mode === 'new') {
        return unwrap(await VipCoupons.create({ ...fieldsOf(form), customerIds: ids })).id
      }
      if (mode === 'edit') {
        unwrap(await VipCoupons.update(campaign!.id, fieldsOf(form)))
      } else {
        unwrap(await VipCoupons.issue(campaign!.id, ids))
      }
      return campaign!.id
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ['vip-campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['vip-serials'] })
      queryClient.invalidateQueries({ queryKey: ['vip-next-numbers'] })
      queryClient.invalidateQueries({ queryKey: ['vip-customers'] })
      showToast({
        title:
          mode === 'new'
            ? 'Campaign saved'
            : mode === 'edit'
              ? 'Campaign updated'
              : 'Serials generated',
        status: 'success',
      })
      router.push(`/pos/promo-codes?tab=vip&campaign=${id}`)
    },
    onError: (e: Error) => setProblem(e.message),
  })

  const generate = () => {
    const found = generateProblem()
    setProblem(found)
    setGenerated(!found)
  }
  const submit = () => {
    const found = mode === 'edit' ? ruleProblem(form) : generateProblem()
    setProblem(found)
    if (!found) save.mutate()
  }

  const usableOn = [
    form.allowCashSale && 'cash sale',
    form.allowDownPayment && 'down payment',
    form.allowMonthlyInstallment && 'monthly installment',
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="min-h-full bg-zinc-50 px-3 py-4 sm:px-6 sm:py-6">
      <div className="mb-4">
        <Link
          href="/pos/promo-codes?tab=vip"
          className="text-xs font-semibold text-purple-700 hover:underline"
        >
          ← Promo Codes · VIP Coupons
        </Link>
        <h1 className="text-2xl font-bold text-prominent-purple-900">{TITLE[mode]}</h1>
        <p className="text-sm text-gray-500">{SUBTITLE[mode]}</p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {mode !== 'issue' && (
            <>
              <Card title="Campaign details">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Campaign name">
                    <input
                      className={INPUT}
                      value={form.name}
                      maxLength={150}
                      onChange={(e) => set('name', e.target.value)}
                    />
                  </Field>
                  <Field label="Discount per serial (₱)">
                    <input
                      className={`${INPUT} text-right`}
                      type="number"
                      min={0}
                      value={form.discountAmount}
                      disabled={locked}
                      onChange={(e) => set('discountAmount', e.target.value)}
                    />
                  </Field>
                </div>
              </Card>

              <Card
                title="Period covered"
                hint="Serials can only be redeemed within these dates. The start month and year go into the serial."
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Valid from">
                    <input
                      className={INPUT}
                      type="date"
                      value={form.validFrom}
                      onChange={(e) => {
                        set('validFrom', e.target.value)
                        setGenerated(false)
                      }}
                    />
                  </Field>
                  <Field label="Valid until">
                    <input
                      className={INPUT}
                      type="date"
                      value={form.validUntil}
                      onChange={(e) => set('validUntil', e.target.value)}
                    />
                  </Field>
                </div>
              </Card>

              <Card title="Limitations">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Minimum purchase (₱)">
                    <input
                      className={`${INPUT} text-right`}
                      type="number"
                      min={0}
                      value={form.minPurchaseAmount}
                      onChange={(e) => set('minPurchaseAmount', e.target.value)}
                    />
                  </Field>
                  <Field label="Uses per serial">
                    <input
                      className={`${INPUT} text-right`}
                      type="number"
                      min={1}
                      value={form.usesPerSerial}
                      disabled={locked}
                      onChange={(e) => set('usesPerSerial', e.target.value)}
                    />
                  </Field>
                  <Field label="Maximum serials">
                    <input
                      className={`${INPUT} text-right`}
                      type="number"
                      min={1}
                      value={form.maxSerials}
                      onChange={(e) => set('maxSerials', e.target.value)}
                    />
                  </Field>
                  <Field label="Budget cap (₱)">
                    <input
                      className={`${INPUT} text-right`}
                      type="number"
                      min={0}
                      value={form.budgetCap}
                      onChange={(e) => set('budgetCap', e.target.value)}
                    />
                  </Field>
                </div>
                {locked && (
                  <p className="text-xs text-gray-500">
                    The discount and uses per serial are fixed once serials are issued.
                  </p>
                )}
                <div>
                  <p className="mb-1 text-xs font-semibold text-gray-700">Where it can be used</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <UsageBox
                      title="Cash sale"
                      hint="Off the amount paid at Checkout"
                      checked={form.allowCashSale}
                      onChange={(v) => set('allowCashSale', v)}
                    />
                    <UsageBox
                      title="Down payment"
                      hint="Off the down payment at Checkout"
                      checked={form.allowDownPayment}
                      onChange={(v) => set('allowDownPayment', v)}
                    />
                    <UsageBox
                      title="Monthly installment"
                      hint="Off one due in Credit & Collections"
                      checked={form.allowMonthlyInstallment}
                      onChange={(v) => set('allowMonthlyInstallment', v)}
                    />
                  </div>
                </div>
                <p className="flex flex-wrap gap-x-4 text-xs text-gray-600">
                  <span>🔒 Locked to the customer. Non-transferable.</span>
                  <span>
                    Used {uses === 1 ? 'once' : `${uses} times`} in total: at the sale or on one
                    monthly due.
                  </span>
                </p>
              </Card>
            </>
          )}

          {picking && (
            <>
              <Card
                title="Customers that can avail"
                hint="Each ticked customer gets their own serial. The serial prefix is their branch code."
                aside={
                  <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-700">
                    {selected.size} selected
                  </span>
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative min-w-[14rem] flex-1">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      className={`${INPUT} pl-9`}
                      aria-label="Search customer name or address"
                      placeholder="Search customer name or address..."
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                    />
                  </label>
                  <SearchableSelect
                    className="w-56"
                    ariaLabel="Branch"
                    placeholder="All branches"
                    clearable
                    value={branchId}
                    onChange={setBranchId}
                    options={(branches ?? [])
                      .filter((b) => b.code)
                      .map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }))}
                  />
                  <button
                    type="button"
                    onClick={selectAllShown}
                    disabled={shown.length === 0}
                    className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Select all shown
                  </button>
                </div>
                <div className="max-h-96 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                  {rows.map((c) => (
                    <label
                      key={c.id}
                      data-testid="vip-customer-row"
                      className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${
                        selected.has(c.id) ? 'bg-purple-50/50' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(c.id)}
                        onChange={() => toggle(c)}
                        className="h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-gray-900">
                          {c.name}
                        </span>
                        <span className="block truncate text-xs text-gray-600">
                          {c.address || `${c.branchName} branch customer`}
                        </span>
                      </span>
                      <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-purple-700">
                        {c.branchCode}
                      </span>
                      <span className="w-32 text-right font-mono text-[12px] text-gray-900">
                        {preview.get(c.id) ?? '–'}
                      </span>
                    </label>
                  ))}
                  {customers.isLoading && (
                    <p className="p-4 text-center text-sm text-gray-500">Loading customers…</p>
                  )}
                  {customers.error && (
                    <p className="p-4 text-center text-sm text-red-600">
                      {(customers.error as Error).message}
                    </p>
                  )}
                  {customers.data && rows.length === 0 && (
                    <p className="p-4 text-center text-sm text-gray-500">No customers match.</p>
                  )}
                </div>
                {customers.data && customers.data.meta.total > customers.data.meta.shown && (
                  <p className="text-xs text-gray-500">
                    Showing {customers.data.meta.shown} of{' '}
                    {customers.data.meta.total.toLocaleString()}. Search to find the others.
                  </p>
                )}
              </Card>

              <Card
                title="Serials"
                hint="Format: branch code + start month and year + running number for that branch."
                aside={
                  selected.size > 0 && (
                    <span className="rounded-lg bg-purple-100 px-3 py-1 font-mono text-xs font-semibold text-purple-700">
                      {preview.values().next().value}
                    </span>
                  )
                }
              >
                {generated ? (
                  <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                    {[...selected.values()].map((c) => (
                      <li
                        key={c.id}
                        data-testid="vip-generated-serial"
                        className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]"
                      >
                        <span className="text-gray-900">{c.name}</span>
                        <span className="font-mono font-semibold text-gray-900">
                          {preview.get(c.id)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-gray-300 px-4 py-4 text-center text-[13px] text-gray-600">
                    Pick the customers, then press <b>Generate serials</b>. The numbers shown beside
                    each customer above are a preview.
                  </p>
                )}
              </Card>
            </>
          )}
        </div>

        <aside className="space-y-3 rounded-xl border border-gray-200 bg-white p-5 lg:sticky lg:top-4">
          <h2 className="text-[15px] font-semibold text-prominent-purple-900">Summary</h2>
          <dl className="space-y-1 text-[13px]">
            {(
              [
                ['Campaign', form.name || '—'],
                ['Discount', discount > 0 ? `${pesoShort(discount)} off` : '—'],
                [
                  'Period',
                  form.validFrom && form.validUntil
                    ? `${shortDay(form.validFrom)} – ${shortDay(form.validUntil)}`
                    : '—',
                ],
                ['Minimum purchase', pesoShort(Number(form.minPurchaseAmount || 0))],
                ['Usable on', usableOn || '—'],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-gray-600">{label}</dt>
                <dd className="text-right font-semibold text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
          <Meter
            label="Serials"
            used={serialCount}
            of={maxSerials}
            text={`${serialCount} of ${maxSerials}`}
          />
          <Meter
            label="Discount exposure"
            used={exposure}
            of={budget}
            text={`${pesoShort(exposure)} of ${pesoShort(budget)}`}
          />
          {problem && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">
              {problem}
            </p>
          )}
          {picking && (
            <button
              type="button"
              onClick={generate}
              className="w-full rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-800"
            >
              Generate serials
            </button>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={save.isPending || (picking && !generated)}
            className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
              picking
                ? 'bg-purple-100 text-purple-800 enabled:hover:bg-purple-200'
                : 'bg-purple-700 text-white enabled:hover:bg-purple-800'
            }`}
          >
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'new' ? 'Save campaign' : mode === 'edit' ? 'Save changes' : 'Save serials'}
          </button>
          <Link
            href="/pos/promo-codes?tab=vip"
            className="block text-center text-sm font-medium text-gray-600 hover:underline"
          >
            Cancel
          </Link>
        </aside>
      </div>
    </div>
  )
}
