/**
 * Docket #92 — what a price use limits, as the checkout reads it: the payment
 * types and the terms a price use allows (the five SPLIT uses allow only their
 * own). The pure half, so the till offers only what the server will accept.
 *
 * A typed plan ("Type the terms yourself", "50% down · balance in 60 days") is
 * allowed on every price use — the client, 2026-12-07: never removed, whatever
 * the type. It is held to a use's month cap only (typedPlanCapMessage).
 *
 * **Must stay in step with the backend**, whose `src/pos/price-use-rules.util.ts`
 * holds the same checks and is the one that counts. This copy exists to keep the
 * cashier from choosing what the server will refuse and to say why in plain
 * words; a price use with no rules (or none loaded) never restricts anything.
 */

/** How a sale line is paid, as a price use sees it. `inhouse` is NIG's own
 * installment; `tpf` is an outside financier paying NIG at the time of sale. */
export type PaymentType = 'cash' | 'inhouse' | 'tpf'

export const PAYMENT_TYPES: readonly PaymentType[] = ['cash', 'inhouse', 'tpf']

/** The rule columns of a price use (`PosPriceUseType` carries them). */
export interface PriceUseRules {
  name: string
  /** Empty = every payment type. */
  allowedPaymentTypes: string[]
  /** Months an in-house installment may take. Empty = any active term. */
  allowedTermMonths: number[]
  /** Cap on the term in months (a typed plan's too); null = no cap. */
  maxTermMonths: number | null
  zeroPercentNeedsReason: boolean
}

export function hasRules(rules: PriceUseRules): boolean {
  return (
    rules.allowedPaymentTypes.length > 0 ||
    rules.allowedTermMonths.length > 0 ||
    rules.maxTermMonths != null ||
    rules.zeroPercentNeedsReason
  )
}

export function isPaymentTypeAllowed(rules: PriceUseRules, type: PaymentType): boolean {
  return rules.allowedPaymentTypes.length === 0 || rules.allowedPaymentTypes.includes(type)
}

/** Whether an in-house installment of `months` is allowed: on the allow-list
 * when there is one, and not over the cap when there is one. */
export function isTermAllowed(rules: PriceUseRules, months: number): boolean {
  if (rules.allowedTermMonths.length > 0 && !rules.allowedTermMonths.includes(months)) {
    return false
  }
  return rules.maxTermMonths == null || months <= rules.maxTermMonths
}

/** The payment types every price use on the cart allows. A cart's payment mode
 * is one choice for the whole cart, so this is what can be offered. */
export function commonPaymentTypes(rulesList: PriceUseRules[]): PaymentType[] {
  return PAYMENT_TYPES.filter((type) =>
    rulesList.every((rules) => isPaymentTypeAllowed(rules, type))
  )
}

const PAYMENT_TYPE_WORDS: Record<PaymentType, string> = {
  cash: 'cash',
  inhouse: 'installment',
  tpf: 'TPF',
}

function joinWithOr(words: string[]): string {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`
}

/** "cash", "cash or TPF", "cash, installment or TPF" — canonical order. */
export function describePaymentTypes(types: string[]): string {
  return joinWithOr(
    PAYMENT_TYPES.filter((type) => types.includes(type)).map((type) => PAYMENT_TYPE_WORDS[type])
  )
}

/** "3 months", "1 month", "6, 9 or 12 months". */
export function formatMonths(months: number[]): string {
  const sorted = [...new Set(months)].sort((a, b) => a - b)
  if (sorted.length === 1) return `${sorted[0]} ${sorted[0] === 1 ? 'month' : 'months'}`
  return `${joinWithOr(sorted.map(String))} months`
}

/**
 * Why none of `anyOf` can be chosen, or null when at least one of them is
 * allowed by every price use on the cart. For a toggle's tooltip: names the
 * price use that stops it and what that use does sell for, or says the uses
 * on the cart have nothing in common.
 */
export function paymentBlockReason(
  rulesList: PriceUseRules[],
  anyOf: PaymentType[]
): string | null {
  if (anyOf.some((type) => rulesList.every((rules) => isPaymentTypeAllowed(rules, type)))) {
    return null
  }
  const culprit = rulesList.find((rules) =>
    anyOf.every((type) => !isPaymentTypeAllowed(rules, type))
  )
  if (culprit) {
    return `${culprit.name} is sold for ${describePaymentTypes(culprit.allowedPaymentTypes)} only.`
  }
  return 'The price uses on this sale have no payment type in common.'
}

/** The active terms (months) a price use allows, ascending and unique. */
export function allowedTermsFor(rules: PriceUseRules, activeMonths: number[]): number[] {
  return [...new Set(activeMonths)].sort((a, b) => a - b).filter((m) => isTermAllowed(rules, m))
}

/** A typed plan is held to a price use's cap (not to its allow-list): what to say
 * when the typed months go over the tightest cap on the cart, else null. */
export function typedPlanCapMessage(rulesList: PriceUseRules[], months: number): string | null {
  let tightest: PriceUseRules | null = null
  for (const rules of rulesList) {
    const cap = rules.maxTermMonths
    if (cap == null || !(months > cap)) continue
    if (tightest == null || cap < (tightest.maxTermMonths as number)) tightest = rules
  }
  return tightest ? `${tightest.name} allows terms up to ${tightest.maxTermMonths} months.` : null
}

/** What a price use allows for the term, in a sentence: "SPLIT ZI allows 3
 * months only." / "SPLIT REGULAR allows terms up to 12 months." */
export function termRuleReason(rules: PriceUseRules): string {
  if (rules.allowedTermMonths.length > 0) {
    return `${rules.name} allows ${formatMonths(rules.allowedTermMonths)} only.`
  }
  return `${rules.name} allows terms up to ${rules.maxTermMonths} months.`
}

function describeUses(rulesList: PriceUseRules[], what: (rules: PriceUseRules) => string): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const rules of rulesList) {
    if (seen.has(rules.name)) continue
    seen.add(rules.name)
    parts.push(`${rules.name} (${what(rules)})`)
  }
  return parts.join(', ')
}

/** Price uses on one cart that leave no payment type to sell it with. */
export function noCommonPaymentTypeMessage(rulesList: PriceUseRules[]): string {
  const types = (rules: PriceUseRules): string[] =>
    rules.allowedPaymentTypes.length > 0 ? rules.allowedPaymentTypes : [...PAYMENT_TYPES]
  return (
    'The price uses on this sale have no payment type in common: ' +
    `${describeUses(rulesList, (r) => `${describePaymentTypes(types(r))} only`)}. ` +
    'Ring them as separate sales.'
  )
}

/** Price uses on one cart that leave no installment term in common. With TPF
 * open to all of them (it has no terms), the way out includes it. */
export function noCommonTermMessage(
  rulesList: PriceUseRules[],
  activeMonths: number[],
  options: { tpfAvailable: boolean; typedPlanAvailable: boolean }
): string {
  const parts = describeUses(rulesList, (r) => {
    const allowed = allowedTermsFor(r, activeMonths)
    return allowed.length > 0 ? formatMonths(allowed) : 'no active term'
  })
  const ways = [
    typeTermsOption(rulesList, options.typedPlanAvailable),
    options.tpfAvailable ? 'sell them on TPF' : null,
    'ring them as separate sales',
  ].filter((w): w is string => w != null)
  return (
    `The price uses on this sale have no installment term in common: ${parts}. ` +
    `${capitalize(joinWithCommaOr(ways))}.`
  )
}

/** A price use whose allowed months have no active Financing Term. */
export function noActiveTermMessage(
  rules: PriceUseRules,
  options: { typedPlanAvailable: boolean }
): string {
  const allowed =
    rules.allowedTermMonths.length > 0
      ? `allows ${formatMonths(rules.allowedTermMonths)} only, but no active Financing Term has ` +
        `${rules.allowedTermMonths.length === 1 ? 'that length' : 'one of those lengths'}`
      : `allows terms up to ${rules.maxTermMonths} months, but no active Financing Term is that short`
  const typed = typeTermsOption([rules], options.typedPlanAvailable)
  const askAdmin = 'ask an admin to turn one on in POS Settings → Financing Terms'
  return `${rules.name} ${allowed}. ${capitalize(typed ? `${typed}, or ${askAdmin}` : askAdmin)}.`
}

/**
 * Docket #92 follow-up — "type the terms yourself" as a way out when a use's own
 * terms leave nothing to pick: a typed plan is allowed on every price use
 * (2026-12-07), held to the tightest month cap on the cart. null where typing is
 * off — an X-Deal or an employee appliance loan. Same wording as the backend.
 */
function typeTermsOption(rulesList: PriceUseRules[], typedPlanAvailable: boolean): string | null {
  if (!typedPlanAvailable) return null
  const caps = rulesList.map((r) => r.maxTermMonths).filter((m): m is number => m != null)
  return caps.length > 0
    ? `type the terms yourself (up to ${Math.min(...caps)} months)`
    : 'type the terms yourself'
}

/** "a", "a, or b", "a, b, or c" — the choices a cashier is offered. */
function joinWithCommaOr(words: string[]): string {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')}, or ${words[words.length - 1]}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
