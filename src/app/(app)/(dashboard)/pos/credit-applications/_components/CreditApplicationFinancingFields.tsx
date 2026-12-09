'use client'

import { manilaDateOf } from '@/src/libs/format/manila-date'
import { useEffect, useRef, useState } from 'react'
import {
  Controller,
  useWatch,
  type Control,
  type FieldErrors,
  type FieldValues,
  type Path,
  type UseFormSetValue,
  type UseFormTrigger,
} from 'react-hook-form'
import { Calculator, Loader2 } from 'lucide-react'
import {
  getPosPriceUseTypes,
  getDefaultPriceUse,
  getActiveFinancingTerms,
  previewInstallment,
  resolvePosPrices,
  getActivePosConfig,
  type PosPriceUseType,
  type ResolvedPosPrice,
} from '../../_actions/pos-actions'
import { DEFAULT_VAT_RATE } from '../../_actions/pos-constants'
import { Select } from '@/src/components/ui/Select'
import type { FinancingTerm, InstallmentPreview } from '@/src/schema/pos'
import {
  DOWN_PAYMENT_FLOOR_LABEL,
  DOWN_PAYMENT_FLOOR_RATE,
  isCardTerm,
} from '@/src/libs/constants/financing'

function formatPeso(n: number): string {
  return `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

type PaperRecordField = 'lcp' | 'ppdRebate' | 'firstDueDate'
const PAPER_RECORD_FIELDS: PaperRecordField[] = ['lcp', 'ppdRebate', 'firstDueDate']
// Form-only: what the system last wrote into each paper-record field.
const PAPER_AUTO_FILL = 'paperRecordAutoFill'

// The preview's due dates are full timestamps — the sale time plus N months.
// Cutting the ISO string at 10 characters takes the UTC date, which before
// 8am in the Philippines is still yesterday's. The Manila date is the one the
// customer is told.
function toDateInputValue(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return manilaDateOf(date)
}

const fieldClass =
  'w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500'

type FinancingScopedFormValues = FieldValues & {
  items?: { estimatedPrice?: number }[]
  priceUseTypeId?: string
  financingTermId?: string
  downPayment?: string
}

type Props<T extends FinancingScopedFormValues> = {
  control: Control<T>
  setValue: UseFormSetValue<T>
  trigger: UseFormTrigger<T>
  errors: FieldErrors<T>
  /** Scenario 64 item 27 (client, 2026-09-30) — PROPOSED PURCHASE AND
   *  INSTALLMENT is not optional, and Price Use and Term are part of it.
   *  Off by default: the Edit modal reuses this component on a `.partial()`
   *  schema, where demanding both would make every existing draft
   *  uneditable. */
  required?: boolean
  /** Scopes the financing term list the same way checkout's own selector
   * does — a branch's own terms plus tenant-wide ones. */
  branchId?: string | null
}

// Price Use + financing term + down payment, captured at intake (client
// request, 2026-09-18) so the applicant and whoever's taking the
// application both see the real numbers — DP, monthly installment, total
// payable — before anything is submitted, not just the raw item total.
// Both DP and term are optional; the item total alone still shows with
// neither picked. The preview is a live call to the same
// FinancingTermsService.preview() checkout itself uses, so the figures
// shown here can never drift from what an actual sale would compute — see
// CreditApplicationService.resolveFinancing() for the equivalent
// server-side snapshot taken at submit time.
/** Docket NIG #105 — the figures of a typed plan, as typed: nothing here is
 * priced from the term's factor rate or the rate card. */
function TypedPlanBreakdown({
  total,
  downPayment,
  monthly,
  termMonths,
}: {
  total: number
  downPayment: number
  monthly: number
  termMonths?: number
}) {
  if (!termMonths || monthly <= 0) {
    return <p className="mt-2 text-xs text-zinc-400">Enter the monthly installment.</p>
  }
  const pnv = Math.round(monthly * termMonths * 100) / 100
  const rows: [string, number][] = [
    ['Amount financed', Math.max(total - downPayment, 0)],
    [`Monthly installment × ${termMonths} mo.`, monthly],
    ['PNV (monthly x term)', pnv],
  ]
  return (
    <div className="mt-2 space-y-1 border-t border-zinc-100 pt-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between text-xs">
          <span className="text-zinc-500">{label}</span>
          <span className="text-zinc-700">{formatPeso(value)}</span>
        </div>
      ))}
      <div className="flex items-center justify-between text-sm font-semibold">
        <span className="text-zinc-700">Total price</span>
        <span className="text-prominent-purple-700">{formatPeso(pnv + downPayment)}</span>
      </div>
    </div>
  )
}

export function CreditApplicationFinancingFields<T extends FinancingScopedFormValues>({
  control,
  setValue,
  trigger,
  errors,
  required = false,
  branchId,
}: Props<T>) {
  const items = useWatch({ control, name: 'items' as Path<T> }) as
    | {
        itemId?: string
        estimatedPrice?: number
        priceOverridden?: boolean
        overridePrice?: boolean
        customPrice?: string
      }[]
    | undefined
  // Docket NIG #105 — a price typed on the application stands in for the list's.
  const anyCustomPrice = (items ?? []).some((i) => i?.overridePrice === true)
  // Nov UAT — an item priced by override at the till (one is enough, of any
  // number). It lets the down payment be 0, and it frees the amount from the
  // rate card's own figure: the price was negotiated, so the card no longer
  // describes this sale. The server applies the same rule.
  // Docket NIG #105 / #116 — a price typed on the application is an override
  // too, as the server counts it.
  const anyOverridden = (items ?? []).some(
    (i) => i?.priceOverridden === true || (i?.overridePrice === true && !!i.customPrice)
  )
  // Docket #48 — a business applicant (private or government/institutional)
  // gets the same without an override, as checkout already allows. Read from
  // the form, which the create form fills from the applicant and the edit modal
  // seeds from the stored applicant.
  const applicantCustomerType = useWatch({
    control,
    name: 'applicantCustomerType' as Path<T>,
  }) as string | undefined
  const applicantIsBusiness = applicantCustomerType === 'business'
  const zeroDownAllowed = anyOverridden || applicantIsBusiness
  const priceUseTypeId = useWatch({ control, name: 'priceUseTypeId' as Path<T> }) as
    | string
    | undefined
  const financingTermId = useWatch({ control, name: 'financingTermId' as Path<T> }) as
    | string
    | undefined
  const downPaymentInput = useWatch({ control, name: 'downPayment' as Path<T> }) as
    | string
    | undefined

  // Mirrors checkout: prices are tax-exclusive unless the tenant says
  // otherwise, in which case the list price already carries the tax.
  const [inclusivePricing, setInclusivePricing] = useState(false)
  useEffect(() => {
    getActivePosConfig().then((res) => {
      if (res.success && res.data) {
        setInclusivePricing(res.data.defaultPricingMode === 'inclusive')
      }
    })
  }, [])

  const [priceUseTypes, setPriceUseTypes] = useState<PosPriceUseType[]>([])
  const [financingTerms, setFinancingTerms] = useState<FinancingTerm[]>([])

  useEffect(() => {
    getPosPriceUseTypes().then((res) => setPriceUseTypes(res.data ?? []))
  }, [])

  useEffect(() => {
    getActiveFinancingTerms(branchId ?? undefined).then((res) => setFinancingTerms(res.data ?? []))
  }, [branchId])

  // The item total has to be resolved the same way the server will resolve
  // it, or the figures here are a different number from the one that gets
  // stored — and the "Min. ₱X" down-payment hint disagrees with the 10%
  // floor the server actually enforces. So this calls the same
  // /pos/catalog/resolve-prices that checkout uses, under the chosen Price
  // Use (CR-BR until one is chosen — Docket NIG #116).
  const itemIds = (items ?? []).map((i) => i.itemId).filter((id): id is string => !!id)
  const itemIdsKey = itemIds.join(',')
  const crbrTypeId = priceUseTypes.find((t) => t.name.trim().toUpperCase() === 'CR-BR')?.id
  const effectivePriceUseTypeId = priceUseTypeId || crbrTypeId

  // Docket NIG #116 — the default is CR-BR (it was WIP). Only ever fills a
  // field that is empty, so a restored draft or an edit keeps whatever it
  // already carries. `required` scopes this to the create form; the edit
  // modal must not quietly re-point an application's pricing.
  //
  // `autoPriceUse` remembers what this form put there itself: while the field
  // still holds that, nobody has chosen, so it may follow the items (below).
  const autoPriceUse = useRef<string | null>(null)
  // The field's value as of the last render — read when the lookup below
  // answers, which can be after the user has picked a Price Use themselves.
  const currentPriceUse = useRef(priceUseTypeId)
  useEffect(() => {
    currentPriceUse.current = priceUseTypeId
  }, [priceUseTypeId])
  useEffect(() => {
    if (!required || !crbrTypeId || priceUseTypeId) return
    autoPriceUse.current = crbrTypeId
    setValue('priceUseTypeId' as Path<T>, crbrTypeId as never, { shouldDirty: false })
  }, [required, crbrTypeId, priceUseTypeId, setValue])

  // Docket NIG #116 — an application is valued under ONE Price Use. When
  // CR-BR does not price every item, NIG wants the lowest price instead (not
  // WIP): the server names the in-house Price Use that prices them all at the
  // lowest total. Only while the field still holds this form's own pick — a
  // Price Use the user chose is never moved.
  useEffect(() => {
    if (!required || itemIds.length === 0) return
    if (priceUseTypeId && priceUseTypeId !== autoPriceUse.current) return
    let cancelled = false
    getDefaultPriceUse(itemIds, branchId ?? undefined).then((res) => {
      if (cancelled || !res.success) return
      // The user picked a Price Use while this was loading: theirs stands.
      const now = currentPriceUse.current
      if (now && now !== autoPriceUse.current) return
      const next = res.data?.priceUseTypeId ?? crbrTypeId
      if (!next || next === now) return
      autoPriceUse.current = next
      setValue('priceUseTypeId' as Path<T>, next as never, { shouldDirty: false })
    })
    return () => {
      cancelled = true
    }
    // itemIdsKey rather than itemIds, as below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [required, itemIdsKey, branchId, crbrTypeId])

  // Keeps the full resolved record (not just price) — priceListItemId and
  // downPayment are the curated rate-card fields (Scenario 15, Part 5),
  // needed below to seed Down Payment from the real rate card instead of a
  // generic 10% floor, and to source the monthly installment/total payable
  // preview from the rate card instead of the generic factorRate formula.
  const [resolvedItems, setResolvedItems] = useState<Record<string, ResolvedPosPrice | null>>({})
  const [isResolvingPrices, setIsResolvingPrices] = useState(false)

  useEffect(() => {
    if (!effectivePriceUseTypeId || itemIds.length === 0) {
      setResolvedItems({})
      return
    }
    let cancelled = false
    setIsResolvingPrices(true)
    resolvePosPrices(effectivePriceUseTypeId, itemIds, branchId ?? undefined).then((res) => {
      if (cancelled) return
      setIsResolvingPrices(false)
      setResolvedItems(res.data ?? {})
    })
    return () => {
      cancelled = true
    }
    // itemIdsKey rather than itemIds — a fresh array identity every render
    // would re-fire this on every keystroke elsewhere in the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePriceUseTypeId, itemIdsKey, branchId])

  // Only price-list prices count. The old fallback to `estimatedPrice` — the
  // flat Item.sellingPrice the item picker seeds — made the total look right
  // for an item that is on no active list under the chosen Price Use, so
  // switching Price Use appeared to leave some items unchanged when in fact
  // they had never been priced from a list at all. Worse, it showed a figure
  // the server now refuses outright (Scenario 64 item 21), so the form
  // promised a price the submit could not honour.
  const estimatedTotal =
    Math.round(
      (items ?? []).reduce((sum, i) => {
        if (i.overridePrice) return sum + (i.itemId ? Number(i.customPrice) || 0 : 0)
        const resolved = i.itemId ? resolvedItems[i.itemId] : undefined
        return sum + (resolved ? Number(resolved.price) : 0)
      }, 0) * 100
    ) / 100

  // Counted, not named — the row's own label lives in the item field above,
  // and widening this component's generic just to read it is not worth it.
  // Only meaningful once resolution has settled.
  const unpricedCount = isResolvingPrices
    ? 0
    : (items ?? []).filter((i) => i.itemId && !i.overridePrice && !resolvedItems[i.itemId]).length

  // The curated per-SKU down payment, summed, when every item in the bundle
  // resolved to one — a partial mix (some items curated, some not) falls
  // back to the floor, same as the server's resolveFinancing().
  //
  // Scenario 64 item 22 had stopped reading it, in favour of a flat 30%.
  // Reversed 2026-10-02 (PR #199 review): the card's monthly installment is
  // calculated from the card's own down payment, so 30% down with the card's
  // monthly overcharged the customer by the difference.
  // An item with a typed price has no rate-card row, as on the server.
  const resolvedItemsList = (items ?? [])
    .filter((i) => !!i.itemId)
    .map((i) => (i.overridePrice ? null : resolvedItems[i.itemId!]))
  const allItemsCurated =
    resolvedItemsList.length > 0 &&
    resolvedItemsList.every((r) => r && r.priceListItemId && r.downPayment != null)
  const curatedDownPaymentSum = allItemsCurated
    ? resolvedItemsList.reduce((sum, r) => sum + Number(r!.downPayment), 0)
    : null
  // And when the card also quotes the chosen term for every item, that sum
  // IS the down payment — fixed, not a minimum. The server holds it to the
  // same figure.
  const selectedTermMonths = financingTerms.find((t) => t.id === financingTermId)?.termMonths
  const cardFixedDownPayment =
    curatedDownPaymentSum != null &&
    resolvedItemsList.every((r) => isCardTerm(r, selectedTermMonths))
      ? Math.round(curatedDownPaymentSum * 100) / 100
      : null
  // Not held to the card once an item's price was overridden, or for a
  // business applicant (see above).
  const fixedDownPayment = zeroDownAllowed ? null : cardFixedDownPayment
  // The monthly can be typed once a price is overridden — on a Price Use that
  // allows typed terms, as at the till. Otherwise it is calculated.
  const typedPlanBanned =
    priceUseTypes.find((t) => t.id === effectivePriceUseTypeId)?.allowTypedPlan === false
  const typedMonthlyOffered = anyCustomPrice && !!financingTermId && !typedPlanBanned
  const monthlyInput = useWatch({ control, name: 'manualMonthlyInstallment' as Path<T> }) as
    | string
    | undefined
  const monthlyError = (errors.manualMonthlyInstallment as { message?: string } | undefined)
    ?.message
  // A single item is previewed from its own rate-card row. A bundle sends
  // every item's row and the server sums their monthly installments and PPD
  // rebates (FinancingTermsService.preview), the same all-or-nothing rule
  // resolveFinancing() applies when the application is saved: one item off
  // the card and the whole bundle falls back to the generic figure, with no
  // rebate quoted. So the figures shown here match the ones that get stored.
  const soloPriceListItemId =
    resolvedItemsList.length === 1
      ? (resolvedItemsList[0]?.priceListItemId ?? undefined)
      : undefined
  const bundlePriceListItemIds =
    resolvedItemsList.length > 1 && resolvedItemsList.every((r) => !!r?.priceListItemId)
      ? resolvedItemsList.map((r) => r!.priceListItemId as string)
      : undefined
  // A string for the effect's dependencies, like itemIdsKey above.
  const bundlePriceListItemKey = bundlePriceListItemIds?.join(',') ?? ''

  // The figure a down payment STARTS at (10%). It is only a starting point —
  // there is no minimum (client, 2026-10-20: "can be below the required but
  // never 0"), any amount above 0 is accepted, as at checkout.
  //
  // Worked out on the same basis checkout starts from, its TAX-EFFECTIVE line
  // amount rather than the ex-tax price list figure, so the same sale opens at
  // the same number on both screens.
  const floorBasis = inclusivePricing
    ? estimatedTotal
    : estimatedTotal * (1 + DEFAULT_VAT_RATE.rate / 100)
  const downPaymentFloor = floorBasis * DOWN_PAYMENT_FLOOR_RATE

  // The down payment is checked in the schema, which can only see form state
  // — so the figures it checks against have to live there too.
  useEffect(() => {
    setValue('resolvedItemTotal' as Path<T>, estimatedTotal as never, { shouldDirty: false })
    setValue('downPaymentFixed' as Path<T>, (fixedDownPayment ?? undefined) as never, {
      shouldDirty: false,
    })
  }, [estimatedTotal, fixedDownPayment, setValue])
  useEffect(() => {
    setValue('typedMonthlyOffered' as Path<T>, typedMonthlyOffered as never, { shouldDirty: false })
    setValue(
      'termMonths' as Path<T>,
      financingTerms.find((t) => t.id === financingTermId)?.termMonths as never,
      { shouldDirty: false }
    )
  }, [typedMonthlyOffered, financingTerms, financingTermId, setValue])
  // Checked as typed, like the down payment below — once something is there.
  useEffect(() => {
    if (!typedMonthlyOffered || !monthlyInput?.trim()) return
    const timer = setTimeout(() => {
      void trigger('manualMonthlyInstallment' as Path<T>)
    }, 400)
    return () => clearTimeout(timer)
  }, [monthlyInput, downPaymentInput, estimatedTotal, typedMonthlyOffered, trigger])

  // Seed Down Payment with the curated rate-card down payment when the
  // whole bundle resolved to one (real NIG rate card figure, e.g. ₱3,590 —
  // not necessarily 10%), falling back to 10% as a real value rather than a
  // greyed-out hint (review feedback, 2026-09-19) when no curated figure
  // applies. Re-seeds when the term or the seed value changes, but never
  // overwrites a figure already entered — the collector is free to take more
  // or less up front, as long as it is above 0.
  //
  // A down payment the card fixes for this term is written whatever the
  // field holds — there is nothing to choose — and the field is read-only.
  const seedDownPayment = fixedDownPayment ?? curatedDownPaymentSum ?? downPaymentFloor
  const seededForRef = useRef<string | null>(null)
  // The exact string this component last wrote. Changing the Price Use moves
  // the item total, and therefore the floor — a figure we seeded should
  // follow it, but one the collector typed must not be overwritten, so the
  // two cases are told apart by value rather than by guessing.
  const lastSeededValueRef = useRef<string | null>(null)
  useEffect(() => {
    if (!financingTermId || seedDownPayment <= 0) return
    const key = `${financingTermId}:${seedDownPayment.toFixed(2)}`
    if (seededForRef.current === key) return
    seededForRef.current = key

    const current = downPaymentInput?.trim()
    const isOurs = !current || current === lastSeededValueRef.current
    if (!isOurs && fixedDownPayment == null) return

    const seeded = seedDownPayment.toFixed(2)
    lastSeededValueRef.current = seeded
    setValue('downPayment' as Path<T>, seeded as never, { shouldValidate: true })
  }, [financingTermId, seedDownPayment, fixedDownPayment, downPaymentInput, setValue])

  // Validate this one field as it is typed. The form's default mode only
  // validates on submit, so a too-low figure sat there looking accepted
  // until the collector pressed the button — which is the same
  // find-out-afterwards problem the floor was added to remove. Scoped to
  // downPayment via trigger() rather than switching the whole form to
  // onChange, which would light up "Item is required" and friends before
  // anything had been filled in.
  //
  // Debounced at the same 400ms as the preview below, so the message
  // doesn't flicker through "must be at least..." on the way from "3" to
  // "3000".
  useEffect(() => {
    if (!financingTermId) return
    const timer = setTimeout(() => {
      void trigger('downPayment' as Path<T>)
    }, 400)
    return () => clearTimeout(timer)
    // zeroDownAllowed: picking or retyping the applicant (Docket #48) changes
    // whether 0 stands, so a stale "must be more than 0" clears, or appears.
  }, [downPaymentInput, estimatedTotal, financingTermId, zeroDownAllowed, trigger])

  const [preview, setPreview] = useState<InstallmentPreview | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    if (!financingTermId || estimatedTotal <= 0) {
      setPreview(null)
      setPreviewError('')
      setPreviewLoading(false)
      return
    }
    const downPayment = parseFloat(downPaymentInput ?? '')
    if (!downPaymentInput || Number.isNaN(downPayment)) {
      setPreview(null)
      setPreviewError('')
      setPreviewLoading(false)
      return
    }

    let cancelled = false
    setPreviewLoading(true)
    setPreviewError('')
    // Debounced — a keystroke-per-request preview would hammer the backend
    // on every digit typed into Down Payment.
    // The card's monthly was calculated from the card's own down payment. An
    // overridden application (or a business applicant's) may type another, and
    // then the server prices it from the term's factor rate — so the preview
    // does too, or it would quote a monthly that is not the one that gets
    // stored.
    const offTheCard =
      zeroDownAllowed &&
      cardFixedDownPayment != null &&
      Math.abs(downPayment - cardFixedDownPayment) > 0.005
    const timer = setTimeout(() => {
      previewInstallment({
        totalAmount: estimatedTotal,
        downPayment,
        financingTermId,
        priceListItemId: offTheCard ? undefined : soloPriceListItemId,
        priceListItemIds: offTheCard ? undefined : bundlePriceListItemIds,
      }).then((res) => {
        if (cancelled) return
        setPreviewLoading(false)
        if (res.success && res.data) {
          setPreview(res.data)
        } else {
          setPreview(null)
          setPreviewError(res.error ?? 'Could not compute the installment preview')
        }
      })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // bundlePriceListItemKey stands in for the array, whose identity changes
    // on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    estimatedTotal,
    financingTermId,
    downPaymentInput,
    soloPriceListItemId,
    bundlePriceListItemKey,
    zeroDownAllowed,
    cardFixedDownPayment,
  ])

  const selectedTerm = financingTerms.find((t) => t.id === financingTermId)
  // Labels the total with whichever Price Use it was actually priced under,
  // including the WIP default, so a changed dropdown visibly changes the
  // number instead of silently doing nothing.
  const selectedPriceUse = priceUseTypes.find((t) => t.id === effectivePriceUseTypeId)
  // Scenario 64 item 27 — the mockup shades PROPOSED PURCHASE AND
  // INSTALLMENT "read only from POS draft": the figures come from the system,
  // not from a transcriber re-keying them. Three of them already exist once
  // this block has resolved prices and a term, so they are filled in here.
  //
  //   LCP            the resolved item total. This is what the app has always
  //                  called listedCashPrice — checkout passes the very same
  //                  group total into InstallmentAccount.listedCashPrice — so
  //                  what LCP means is answered by the codebase rather than
  //                  guessed at.
  //   First due date the first line of the installment schedule the preview
  //                  already computes and shows below.
  //   PPD rebate     the curated rate card's own PriceListItemTerm.ppd, which
  //                  the preview endpoint already returns — for several items,
  //                  the SUM of each item's. Absent on the generic factor-rate
  //                  path, where no rate card exists to quote one (or when any
  //                  one item of a bundle is off the card) — left blank there
  //                  rather than filled with 0, which would claim a rebate of
  //                  nothing. The box is optional either way.
  //
  // A filled-in figure follows the item and term it came from, but only
  // while it is still the system's: a transcriber who typed a figure off the
  // paper has overridden the system on purpose, and the paper is the source
  // of truth. Filling only EMPTY fields, as this used to, left the first
  // figure behind for good — change the item and LCP kept the old item's
  // price; change the term and the PPD rebate kept the old term's.
  //
  // So the value last written into each field is remembered, and a field
  // that is empty or still holds it is the system's to refresh — or to clear,
  // when the new item or term has no such figure. The memory lives in form
  // state rather than a ref because the whole form is stashed and restored
  // around "+ New customer"; a ref would come back empty and treat every
  // restored figure as typed. It is not in the schema, so validation strips
  // it and it never reaches the server.
  const lcpValue = useWatch({ control, name: 'lcp' as Path<T> }) as string | undefined
  const ppdValue = useWatch({ control, name: 'ppdRebate' as Path<T> }) as string | undefined
  const firstDueValue = useWatch({ control, name: 'firstDueDate' as Path<T> }) as string | undefined
  const autoFilled = useWatch({ control, name: PAPER_AUTO_FILL as Path<T> }) as
    | Partial<Record<PaperRecordField, string>>
    | undefined

  useEffect(() => {
    // `required` is true only on the create form, the only schema that has
    // these fields at all.
    if (!required) return
    const current: Record<PaperRecordField, string> = {
      lcp: lcpValue ?? '',
      ppdRebate: ppdValue ?? '',
      firstDueDate: firstDueValue ?? '',
    }
    const system: Record<PaperRecordField, string> = {
      lcp: estimatedTotal > 0 ? String(estimatedTotal) : '',
      ppdRebate: preview?.ppd != null ? String(preview.ppd) : '',
      firstDueDate: preview?.lines?.[0]?.dueDate ? toDateInputValue(preview.lines[0].dueDate) : '',
    }
    const nextAutoFilled = { ...autoFilled }
    let autoFilledChanged = false
    for (const field of PAPER_RECORD_FIELDS) {
      const isSystems = current[field] === '' || current[field] === (autoFilled?.[field] ?? '')
      if (!isSystems) continue
      if (current[field] !== system[field]) {
        setValue(field as Path<T>, system[field] as never, { shouldDirty: false })
      }
      if ((autoFilled?.[field] ?? '') !== system[field]) {
        nextAutoFilled[field] = system[field]
        autoFilledChanged = true
      }
    }
    if (autoFilledChanged) {
      setValue(PAPER_AUTO_FILL as Path<T>, nextAutoFilled as never, { shouldDirty: false })
    }
    // Deliberately not depending on the current values: this runs when the
    // system's own figures change, not on every keystroke in the fields it
    // fills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [required, estimatedTotal, preview, setValue])

  const downPaymentError = (errors.downPayment as { message?: string } | undefined)?.message
  const priceUseError = (errors.priceUseTypeId as { message?: string } | undefined)?.message
  const financingTermError = (errors.financingTermId as { message?: string } | undefined)?.message

  return (
    <div className="space-y-3 rounded-lg border border-zinc-100 bg-zinc-50/50 p-3">
      <div className="flex items-center gap-2">
        <Calculator className="h-4 w-4 text-zinc-400" />
        <h3 className="text-sm font-medium text-zinc-700">Price Use &amp; Financing</h3>
        {!required && <span className="text-xs text-zinc-400">(optional)</span>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-600">
            Price Use {required && <span className="text-red-500">*</span>}
          </label>
          <Controller
            name={'priceUseTypeId' as Path<T>}
            control={control}
            render={({ field }) => (
              <Select
                value={(field.value as string | undefined) ?? ''}
                onChange={field.onChange}
                testId="price-use-select"
                placeholder={required ? 'Select a Price Use' : 'WIP (default)'}
                options={[
                  ...(required ? [] : [{ value: '', label: 'WIP (default)' }]),
                  ...priceUseTypes.map((t) => ({ value: t.id, label: t.name })),
                ]}
              />
            )}
          />
          {priceUseError && <p className="mt-1 text-xs text-red-600">{priceUseError}</p>}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-600">
            Financing Term {required && <span className="text-red-500">*</span>}
          </label>
          <Controller
            name={'financingTermId' as Path<T>}
            control={control}
            render={({ field }) => (
              <Select
                value={(field.value as string | undefined) ?? ''}
                onChange={field.onChange}
                placeholder={required ? 'Select a term' : 'No installment term'}
                options={[
                  ...(required ? [] : [{ value: '', label: 'No installment term' }]),
                  ...financingTerms.map((t) => ({
                    value: t.id,
                    // Just the term. The factor is a financing multiplier
                    // (1.08 = 8% markup on the financed amount over the whole
                    // term, not per year) — meaningful to whoever configures
                    // the rate card under POS Settings → Financing Terms,
                    // which is where it still shows, but noise to the person
                    // taking an application. Checkout's own term selector
                    // never showed it either. The numbers it drives are
                    // already on screen in the breakdown below: amount
                    // financed, monthly installment and total payable.
                    label: `${t.termMonths} months`,
                  })),
                ]}
              />
            )}
          />
          {financingTermError && <p className="mt-1 text-xs text-red-600">{financingTermError}</p>}
        </div>
      </div>

      {financingTermId && (
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-600">
            Down Payment <span className="text-red-500">*</span>
          </label>
          <Controller
            name={'downPayment' as Path<T>}
            control={control}
            render={({ field }) => (
              <input
                {...field}
                value={(field.value as string | undefined) ?? ''}
                type="text"
                inputMode="decimal"
                readOnly={fixedDownPayment != null}
                placeholder={
                  fixedDownPayment != null
                    ? '0.00'
                    : zeroDownAllowed
                      ? 'Any amount, including 0'
                      : 'Any amount above 0'
                }
                className={`${fieldClass} ${fixedDownPayment != null ? 'bg-zinc-50 text-zinc-700' : ''}`}
              />
            )}
          />
          {fixedDownPayment != null ? (
            <p className="mt-1 text-xs text-zinc-500">
              Set by the price list for this term — the monthly installment is calculated from it.
            </p>
          ) : zeroDownAllowed ? (
            <p className="mt-1 text-xs text-zinc-500" data-testid="down-payment-zero-allowed">
              {anyOverridden
                ? 'An item on this application has a price override, so the down payment can be as low as 0.'
                : 'Institution — down payment can be 0.'}
            </p>
          ) : (
            <p className="mt-1 text-xs text-zinc-500">
              Starts at {DOWN_PAYMENT_FLOOR_LABEL} — set it lower if the applicant agrees, but not
              to 0.
            </p>
          )}
          {downPaymentError && <p className="mt-1 text-xs text-red-600">{downPaymentError}</p>}
        </div>
      )}

      {typedMonthlyOffered && (
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-600">
            Monthly Installment <span className="text-red-500">*</span>
          </label>
          <Controller
            name={'manualMonthlyInstallment' as Path<T>}
            control={control}
            render={({ field }) => (
              <input
                {...field}
                value={(field.value as string | undefined) ?? ''}
                data-testid="manual-monthly-input"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                className={fieldClass}
              />
            )}
          />
          {monthlyError && <p className="mt-1 text-xs text-red-600">{monthlyError}</p>}
        </div>
      )}
      {anyCustomPrice && typedPlanBanned && (
        <p className="text-xs text-zinc-500">
          This Price Use does not allow typed terms, so the monthly installment is calculated.
        </p>
      )}

      {/* Live value breakdown — the "both customer and collector are aware
          of the value" requirement: visible before anything is submitted,
          not just recoverable later from the detail page. */}
      <div className="rounded-lg bg-white p-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">
            Item total
            {selectedPriceUse ? (
              <span className="text-zinc-400"> · {selectedPriceUse.name}</span>
            ) : null}
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-zinc-900">
            {isResolvingPrices && <Loader2 className="h-3 w-3 animate-spin text-zinc-400" />}
            {estimatedTotal > 0 ? formatPeso(estimatedTotal) : '—'}
          </span>
        </div>
        {unpricedCount > 0 && (
          <p className="mt-2 text-xs text-amber-700">
            {unpricedCount === 1 ? 'An item is' : `${unpricedCount} items are`} not on an active
            price list for{' '}
            {selectedPriceUse ? `“${selectedPriceUse.name}”` : 'the default price list'} — price
            {unpricedCount === 1 ? ' it' : ' them'} in Inventory, choose a different Price Use, or
            tick Override price. Submitting will be rejected until then.
          </p>
        )}
        {typedMonthlyOffered ? (
          <TypedPlanBreakdown
            total={estimatedTotal}
            downPayment={parseFloat(downPaymentInput ?? '') || 0}
            monthly={parseFloat(monthlyInput ?? '') || 0}
            termMonths={selectedTerm?.termMonths}
          />
        ) : (
          financingTermId &&
          (previewLoading ? (
            <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-3 w-3 animate-spin" /> Computing…
            </div>
          ) : previewError ? (
            <p className="mt-2 text-xs text-red-600">{previewError}</p>
          ) : preview ? (
            <div className="mt-2 space-y-1 border-t border-zinc-100 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-500">Amount financed</span>
                <span className="text-zinc-700">{formatPeso(preview.amountFinanced)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-500">
                  Monthly installment{selectedTerm ? ` × ${selectedTerm.termMonths} mo.` : ''}
                </span>
                <span className="text-zinc-700">{formatPeso(preview.monthlyInstallment)}</span>
              </div>
              {/* The app's own vocabulary, from InstallmentAccount: PNV is
                  MI x term, and Total Price adds the down payment back.
                  Every application becomes one of those contracts, and it
                  used to stop at PNV under the name "Total payable" — so the
                  figure quoted at intake was smaller than the one the
                  customer's contract would show, by exactly the down payment
                  they had just been asked for. Nothing is recomputed here:
                  preview.totalPayable IS the PNV the backend already stores.
                  (computeFinancing(): totalPrice = pnv + downPayment.) */}
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-500">PNV (monthly x term)</span>
                <span className="text-zinc-700">{formatPeso(preview.totalPayable)}</span>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold">
                <span className="text-zinc-700">Total price</span>
                <span className="text-prominent-purple-700">
                  {formatPeso(preview.totalPayable + (parseFloat(downPaymentInput ?? '') || 0))}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-zinc-400">Enter a down payment to see the schedule.</p>
          ))
        )}
      </div>
    </div>
  )
}
