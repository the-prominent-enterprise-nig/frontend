// Docket NIG #105 — a credit application with its own (override) price.
//
// Picking one at the till puts its price on the cart lines in place of the price
// list's, with its down payment and typed monthly. Taking it off puts the list
// price back. Applied once per application and line (the line is marked), so
// what the cashier changes afterwards stands.

import { shareByAmount, splitDownPayment, type DpRow } from './down-payment-groups'

export interface ApplicationPriceTerms {
  id: string
  items: { itemId: string; customPrice?: number | null }[]
  financingTermId?: string | null
  termMonths?: number | null
  downPayment?: number | null
  /** Set when the monthly was typed on the application. */
  manualMonthlyInstallment?: number | null
}

/** What a line took from an application, so it can be given back. */
export interface ApplicationMark {
  id: string
  /** The override price put on the line; null for an item the application
   * prices from the list. */
  price: number | null
}

export interface ApplicationPricedLine {
  lineId: string
  itemId: string
  unitPrice: number
  priceResolved?: boolean
  priceOverridden?: boolean
  overriddenFromPriceListItemId?: string | null
  priceListItemId?: string | null
  priceListDownPayment?: number | null
  priceListCardTermMonths?: number[] | null
  invoiceType?: string
  installmentProvider?: string
  promoTag?: unknown
  financingTermId?: string
  downPaymentInput?: string
  downPaymentAutoForPriceListItemId?: string | null
  manualPlan?: boolean
  manualTermInput?: string
  manualMonthlyInput?: string
  firstDueDateInput?: string
  fromApplication?: ApplicationMark
}

export interface ListPrice {
  price: number
  priceListItemId: string | null
  downPayment: number | null
  cardTermMonths?: number[] | null
}

export function hasOwnPrice(application: ApplicationPriceTerms): boolean {
  return application.items.some((i) => i.customPrice != null)
}

const isInhouseLine = (l: ApplicationPricedLine): boolean =>
  l.invoiceType === 'installment' && l.installmentProvider !== 'tpf' && !l.promoTag

function backToListPrice<L extends ApplicationPricedLine>(line: L, list?: ListPrice | null): L {
  const cleared = { ...line, priceOverridden: false, overriddenFromPriceListItemId: null }
  if (!list) return { ...cleared, unitPrice: 0, priceResolved: false, priceListItemId: null }
  return {
    ...cleared,
    unitPrice: list.price,
    priceListItemId: list.priceListItemId,
    priceListDownPayment: list.downPayment,
    priceListCardTermMonths: list.cardTermMonths ?? null,
    priceResolved: true,
  }
}

/** Gives back what lines took from an application that is no longer the sale's.
 * A price the cashier typed since is theirs and stays. Returns the same cart
 * when there is nothing to give back. */
export function releaseApplication<L extends ApplicationPricedLine>(
  cart: L[],
  activeId: string,
  listPriceOf: (line: L) => ListPrice | null | undefined
): L[] {
  const stale = (l: L) =>
    !!l.fromApplication && (l.fromApplication.id !== activeId || !isInhouseLine(l))
  if (!cart.some(stale)) return cart
  return cart.map((l) => {
    if (!stale(l)) return l
    const { price } = l.fromApplication!
    const stillTheirs = price != null && l.priceOverridden && l.unitPrice === price
    const base = stillTheirs ? backToListPrice(l, listPriceOf(l)) : l
    return {
      ...base,
      fromApplication: undefined,
      manualPlan: false,
      manualTermInput: undefined,
      manualMonthlyInput: undefined,
      firstDueDateInput: undefined,
      // Blank, so the plan starts again from the list price's own figure.
      downPaymentInput: undefined,
      downPaymentAutoForPriceListItemId: undefined,
    }
  })
}

function withOwnPrice<L extends ApplicationPricedLine>(
  line: L,
  price: number,
  list?: ListPrice | null
): L {
  return {
    ...line,
    unitPrice: price,
    priceOverridden: true,
    // A line already overridden keeps what it was first priced from.
    overriddenFromPriceListItemId: line.priceOverridden
      ? line.overriddenFromPriceListItemId
      : (line.priceListItemId ?? list?.priceListItemId ?? null),
    priceResolved: true,
    priceListItemId: null,
    priceListDownPayment: null,
  }
}

/** Puts the application's price, down payment and typed monthly on the in-house
 * lines. Returns the same cart when every one of them already has it, or the
 * application has no price of its own. */
export function applyApplicationPrice<L extends ApplicationPricedLine>(
  cart: L[],
  application: ApplicationPriceTerms,
  options: {
    saleAmountOf: (line: L) => number
    listPriceOf: (line: L) => ListPrice | null | undefined
    /** Whether this sale may take typed terms (its price uses allow them). */
    typedAllowed: boolean
    /** yyyy-mm-dd — the application's first due date, '' if it has passed. */
    firstDueDate: string
  }
): L[] {
  const targets = cart.filter(isInhouseLine)
  if (!hasOwnPrice(application)) return cart
  if (targets.every((l) => l.fromApplication?.id === application.id)) return cart

  const priced = targets.map((l) => {
    const price = application.items.find((i) => i.itemId === l.itemId)?.customPrice ?? null
    const next = price == null ? l : withOwnPrice(l, price, options.listPriceOf(l))
    return { ...next, fromApplication: { id: application.id, price } }
  })
  const rows: DpRow[] = priced.map((l) => ({
    lineIds: [l.lineId],
    amount: options.saleAmountOf(l),
    fixedPerLine: null,
  }))
  const downPayment =
    application.downPayment == null
      ? null
      : splitDownPayment(rows, application.downPayment, { allowZero: true })
  const monthly =
    options.typedAllowed && application.termMonths && application.manualMonthlyInstallment != null
      ? shareByAmount(rows, application.manualMonthlyInstallment)
      : null

  const byId = new Map(
    priced.map((l) => {
      const share = downPayment?.ok ? downPayment.byLine.get(l.lineId) : undefined
      return [
        l.lineId,
        {
          ...l,
          financingTermId: application.financingTermId ?? l.financingTermId,
          downPaymentInput: share?.toFixed(2),
          downPaymentAutoForPriceListItemId: undefined,
          manualPlan: !!monthly,
          manualTermInput: monthly ? String(application.termMonths) : undefined,
          manualMonthlyInput: monthly?.get(l.lineId)?.toFixed(2),
          firstDueDateInput: monthly ? options.firstDueDate : undefined,
        },
      ]
    })
  )
  return cart.map((l) => byId.get(l.lineId) ?? l)
}
