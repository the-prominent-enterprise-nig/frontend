'use client'

import { MANILA_TZ } from '@/src/libs/format/manila-date'
import { Fragment, useState, useEffect, useRef, useMemo } from 'react'
import {
  Search,
  Plus,
  Minus,
  X,
  Trash2,
  Tag,
  ShoppingCart,
  AlertTriangle,
  CheckCircle2,
  Receipt,
  User,
  UserPlus,
  PauseCircle,
  XCircle,
  ShieldCheck,
  Loader2,
  ChevronDown,
  ChevronRight,
  KeyRound,
  WifiOff,
  UtensilsCrossed,
  Send,
  Clock,
  Building2,
  LayoutGrid,
  List,
  Printer,
  FileSignature,
  IdCard,
} from 'lucide-react'
import {
  computePricingTotals,
  resolveLineTaxRate,
  effectiveUnitPrice,
  lineTaxAmount,
} from './_utils/calculations'
import { BILLER_OPTION_NAMES, GCASH_OPTION_NAMES } from './_utils/qr-option-groups'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSessionStateWithRetry } from '@/src/libs/auth/session-client'
import { SessionUnavailableError } from '@/src/libs/auth/session-unavailable-error'
import { can, managesOwnBranch } from '@/src/libs/guards/permission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { STALE } from '@/src/libs/query/stale-times'
import { useSessions } from '../_hooks/usePos'
import { POS_CATALOG_KEY, posCatalogQueryOptions } from '../_hooks/posCatalogQuery'
import { usePosBranchContext } from '@/src/stores/pos-branch-context.store'
import { Skeleton } from '@/src/components/ui/Skeleton'
import { getUnitsOfMeasure } from '../../inventory/items/_actions/get-lookup-data'
import {
  itemLookup,
  createTransaction,
  addPayment,
  applyCustomerDeposit,
  getCustomerDepositBalance,
  validatePromoCode,
  parkSale,
  searchCustomersAndEmployees,
  createCustomerFromEmployee,
  getCustomerById,
  getLoyaltyByCustomer,
  earnPoints,
  redeemPoints,
  getActiveLoyaltyProgram,
  getActivePosConfig,
  getSellingAgents,
  getPosOverrideReasons,
  type PosOverrideReason,
  validateManagerByPin,
  syncTransactions,
  updateSessionDisplay,
  getPaymentMethods,
  getEnabledBranchPaymentMethods,
  getReceiptBranding,
  getAvailableSerialNumbers,
  getCompanyWideSerialAvailability,
  requestStockFromBranch,
  submitCancellationRequest,
  getCancellationRequestStatus,
  cancelReleaseFormRequest,
  getActiveFinancingTerms,
  getActiveTpfProviders,
  previewInstallment,
  createSkuReservation,
  createCustomerAdvance,
  getPosPriceUseTypes,
  searchSerialsAcrossItems,
  type SerialNumberRecord,
  type PosPriceUseType,
} from '../_actions/pos-actions'
import type { CustomerDepositBalance } from '../_actions/pos-actions'
import { useNotificationsSocket } from '@/src/libs/hooks/useNotificationsSocket'
import { SearchCombobox, type SearchComboboxOption } from '@/src/components/ui/SearchCombobox'
import {
  DOWN_PAYMENT_FLOOR_RATE,
  DOWN_PAYMENT_FLOOR_LABEL,
  DOWN_PAYMENT_FLOOR_TOLERANCE,
  isCardTerm,
  isZeroPercentPlan,
} from '@/src/libs/constants/financing'
import {
  commonPaymentTypes,
  hasRules,
  isTermAllowed,
  noActiveTermMessage,
  noCommonPaymentTypeMessage,
  noCommonTermMessage,
  paymentBlockReason,
  termRuleReason,
  typedPlanCapMessage,
} from '@/src/libs/constants/price-use-rules'
import { Select } from '@/src/components/ui/Select'
import { DEFAULT_VAT_RATE } from '../_actions/pos-constants'
import { getCreditApplications } from '../credit-applications/_actions/get-applications'
import { getDeliveryReceipt } from '../../inventory/delivery-receipts/_actions/get-delivery-receipt'
import { getPromissoryNote } from '../credit-applications/_actions/get-promissory-note'
import { signPromissoryNote } from '../credit-applications/_actions/sign-promissory-note'
import { CREDIT_PERMISSIONS } from '@/src/libs/guards/credit-permissions'
import type { PromissoryNote } from '@/src/schema/credit/applications'
import { SerialPickerHeader, SerialPickerRow } from './_components/SerialPickerRow'
import PriceUseSelector from './_components/PriceUseSelector'
import PosExceptionPanel from '@/src/components/common/PosExceptionPanel'
import {
  creditApplicationStatusLabel,
  creditOverrideLines,
  isDecidedApplication,
} from '@/src/libs/pos/credit-override'
import type { CreditApplicationOverrideSnapshot } from '@/src/schema/pos'
import PriceOverrideDialog from './_components/PriceOverrideDialog'
import SessionPicker, {
  OtherCashierSessionCheck,
  SessionSwitcher,
} from './_components/SessionPicker'
import {
  keepCheckoutSession,
  keptCheckoutSession,
  readKeptCheckoutSession,
} from '@/src/libs/pos/checkout-session-memory'
import UnitDetails, { type OverrideUnit } from './_components/OverrideUnitDetails'
import CheckoutCard, { CheckoutSteps, type CheckoutStep } from './_components/CheckoutCard'
import TypedPlanPanel from './_components/TypedPlanPanel'
import {
  automaticRebate,
  toCents,
  dateInputFromToday,
  coveringMonthly,
  typedPlanProblem,
} from './_utils/typed-plan'
import { applicationFmiNote, fmiDateProblem, longDate } from './_utils/application-fmi'
import {
  applyApplicationPrice,
  hasOwnPrice,
  releaseApplication,
  type ApplicationMark,
} from './_utils/application-price'
import { shareByAmount, splitDownPayment, type DpRow } from './_utils/down-payment-groups'
import CopyAmountButton from './_components/CopyAmountButton'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import {
  MAX_WITHHOLDING_ROWS,
  WITHHOLDING_RATE_CHIPS,
  WITHHOLDING_TYPE_OPTIONS,
  defaultWithholdingBase,
  newWithholdingRow,
  resolveWithholdings,
  round2 as round2Wht,
  rowBase,
  rowRate,
  withholdingEligible,
  withholdingLineLabel,
  withholdingPayload,
  placeWithholding,
  type ResolvedWithholding,
  type WithholdingRow,
} from './_utils/withholding'
import DeliverySection from './_components/DeliverySection'
import VipCouponBox from '@/src/components/pos/VipCouponBox'
import type { VipCouponCheck } from '@/src/libs/data/VipCouponData'
import { checkoutCouponTarget } from '@/src/libs/pos/vip-coupon-target'
import TenderPanel from './_components/TenderPanel'
import PaymentAmountFields, { ReferenceField } from './_components/PaymentAmountFields'
import { PillCombobox, PillSelect } from './_components/PillInputs'
import {
  EMPTY_DELIVERY,
  deliveryFeeOptions,
  deliveryFeeTenderLabel,
  deliveryPayload,
  DELIVERY_FEE_TENDER_LABELS,
  deliveryProblem,
  parseDeliveryFee,
  qrTenderLabel,
  resolveDeliveryAddress,
  type CustomerAddress,
  type DeliveryFeeTender,
  type DeliveryState,
} from './_utils/delivery'
import {
  availableTenders,
  canGiveChange,
  mixedPaymentIssues,
  nextTender,
  rowForTender,
  tenderLabel,
  withChangeTakenFromCash,
  type PaymentIssueField,
  type PaymentRow,
} from './_utils/mixed-payment'
import { usePriceResolution, resolutionKey } from './_hooks/usePriceResolution'
import { isPendingApproval, isRefundPendingApproval } from '@/src/schema/pos'
import {
  readCheckoutHandoff,
  writeCheckoutHandoff,
  clearCheckoutHandoff,
} from '@/src/libs/pos/checkout-handoff'
import { XDealBadge } from '@/src/components/pos/XDealBadge'
import type {
  PosPaymentMethod,
  PosCardTxnMode,
  PosInvoiceType,
  InstallmentProvider,
  PayNowMethod,
  PromoValidationResult,
  PosCustomer,
  PosEmployeeResult,
  LoyaltyAccount,
  LoyaltyProgram,
  PosTransaction,
  PosTransactionInvoice,
  SyncTransactionItem,
  FinancingTerm,
  TpfProvider,
  InstallmentPreview,
  PosSession,
} from '@/src/schema/pos'
import { caravanPlaceLabel, terminalPlaceId } from '@/src/libs/format/locationLabel'
import { useOutputVatCodes } from '@/src/hooks/useOutputVatCodes'
import { drawerSessions } from '../_shared/drawer-sessions'
import {
  PastDateBanner,
  PastDateEntryCard,
  PastDateTopBarButton,
  pastDateIssue,
  usePastDateMode,
} from './_components/PastDateMode'
import {
  OUTPUT_VAT_EXEMPT,
  OUTPUT_VAT_STANDARD,
  OUTPUT_VAT_ZERO_RATED,
  POS_OUTPUT_VAT_CODES,
  restrictedKind,
  shortVatName,
} from '@/src/libs/tax/output-vat'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Scenario 66 — what the success screen shows of a sale's delivery. */
type SuccessDelivery = {
  deliverTo: string
  address: string
  fee: number
  /** How the fee was paid, with its details — "Check #0012", "Bank Transfer — BDO". */
  tenderLabel: string | null
  feeCr: string | null
}

/** Nov UAT #28 — what a ₱0 line given with a sold item is called. */
type PromoTag = 'freebie' | 'tie_up'
const PROMO_TAG_LABEL: Record<PromoTag, string> = { freebie: 'Freebie', tie_up: 'Tie-up' }

interface LookupItem {
  id: string
  name: string
  sku?: string
  barcode?: string | null
  price: number
  stockQty?: number
  taxRateId?: string | null
  taxRate?: number | null
  baseUnitId?: string
  uomCode?: string
  allowDecimal?: boolean
  isBundle?: boolean
  pricingMode?: 'inclusive' | 'exclusive' | null
  isSerialTracked?: boolean
  requiresSecondarySerial?: boolean
  /** Marked a freebie on the item master: added as a ₱0 freebie line by
   * default when the cart already has a sold item (see freebieDefaults). */
  isFreebie?: boolean
  /** Raw shape from GET /pos/catalog — flattened into brandName below. */
  brand?: { id: string; name: string } | null
  brandName?: string | null
  category?: { id: string; name: string } | null
  /** The item's Type, from GET /pos/catalog (Nov UAT #28 — an override names it). */
  itemType?: { id: string; name: string } | null
  modelNumber?: string | null
  /** Docket NIG #116 — from GET /pos/catalog: the Price Use a new line on this
   * item starts on (CR-BR, else its lowest in-house price). null: no price
   * list prices it. */
  defaultPriceUseTypeId?: string | null
}

interface CartLine {
  // Unique per physical unit — itemId alone is no longer unique once a
  // serial-tracked item can have multiple units (multiple lines) in the
  // same cart, each needing its own serial.
  lineId: string
  itemId: string
  itemName: string
  sku?: string
  /** Brand / Group (category) / Model — shown instead of itemName wherever
   * all three are present (see itemDisplayLabel()); falls back to itemName
   * otherwise, since not every item has these populated. */
  brandName?: string | null
  categoryName?: string | null
  modelNumber?: string | null
  unitPrice: number
  quantity: number
  taxRate?: number | null
  uomCode?: string
  allowDecimal?: boolean
  pricingMode?: 'inclusive' | 'exclusive' | null
  isSerialTracked?: boolean
  serialNumberId?: string
  serialNumberLabel?: string
  requiresSecondarySerial?: boolean
  secondarySerialNumberId?: string
  secondarySerialNumberLabel?: string
  /** This line's own Price Use (WIP/CR-BR/SSC/etc.) — each cart line can
   * resolve against a different one. Defaults to WIP when the item is
   * added. */
  priceUseTypeId?: string
  /** PriceListItem this line's unitPrice resolved to under the line's own
   * selected Price Use — null until resolved, stays null if manually
   * overridden instead. */
  priceListItemId?: string | null
  /** Scenario 15, Part 5 — curated per-SKU down payment from the real NIG
   * rate card, resolved alongside priceListItemId. Preferred over the
   * generic 10%-floor auto-fill when set — and, for a term the card quotes
   * (priceListCardTermMonths), the down payment itself: see
   * lineCardDownPayment(). */
  priceListDownPayment?: number | null
  /** The terms, in months, this line's rate card quotes a monthly for. */
  priceListCardTermMonths?: number[] | null
  /** True once unitPrice reflects either a real Price Use resolution or a
   * manual override — false means still pending / no match, and checkout
   * submission should be blocked on this line. */
  priceResolved?: boolean
  /** True once a price was typed over this line (Scenario 71: any cashier, no
   * manager or PIN). A Price Use change must not silently clobber it. */
  priceOverridden?: boolean
  /** Nov UAT #28 — a freebie or a tie-up: given with a sold item at ₱0.00.
   * Not a price override (no reason, no note), never financed, and a Price
   * Use change leaves its price alone. */
  promoTag?: PromoTag
  /** The sold item (itemId) a freebie or tie-up goes with. Falls back to the
   * cart's first untagged line when that item is gone (see coreItemIdFor). */
  tiedToItemId?: string
  /** The price-list row this line was priced from before it was overridden —
   * the server reads the list price off it. Null when there was no match, or
   * the line was never overridden. */
  overriddenFromPriceListItemId?: string | null
  /** Per-line payment mode — a cart can mix cash/installment lines.
   * Defaults to 'cash' when unset. Installment lines carry their own
   * financingTermId + down payment, independent of every other line. */
  invoiceType?: PosInvoiceType
  /** Which financing an installment line runs on — 'inhouse' (default,
   * unset) or 'tpf'. Only meaningful when invoiceType is 'installment'. */
  installmentProvider?: InstallmentProvider
  /** Cosmetic sub-choice for a 'cash'-mode line — how the customer intends
   * to pay, for receipt/reporting only. Never affects the PAYMENT section. */
  payNowMethod?: PayNowMethod
  financingTermId?: string
  downPaymentInput?: string
  /** Which priceListItemId downPaymentInput was auto-derived for (curated
   * or 10%-floor) — unset when the cashier typed it themselves, or copied
   * in from an approved credit application. Lets a later Price Use change
   * tell "stale auto-fill, safe to recompute" apart from "an entry that
   * must never be silently overwritten". */
  downPaymentAutoForPriceListItemId?: string | null
  /** The cashier changed the plan's term / down payment on this sale. Kept on
   * the line so a parked sale remembers it, and a credit application filling the
   * plan again does not put its own figure back. */
  tillTerm?: boolean
  tillDownPayment?: boolean
  /** Scenario 71 — the cashier typed this in-house installment line's plan
   * instead of taking a Financing Term or rate-card one. Then the fields below
   * carry it (as typed, so a half-filled box stays as it is) and the down
   * payment is downPaymentInput as usual; financingTermId is not sent. */
  manualPlan?: boolean
  manualTermInput?: string
  manualMonthlyInput?: string
  /** The typed plan's rebate per month (Docket NIG #118), the same on every
   * line of the plan. Undefined = the automatic one. */
  manualRebateInput?: string
  /** yyyy-mm-dd — the first installment's due date (FMI). */
  firstDueDateInput?: string
  /** Docket NIG #105 — the credit application this line's price and plan came
   * from; taking it off the sale gives them back. */
  fromApplication?: ApplicationMark
}

// ─── Typed installment plans (Scenario 71) ────────────────────────────────────

/** The line without any typed-plan state. */
function withoutTypedPlan(l: CartLine): CartLine {
  return {
    ...l,
    manualPlan: false,
    manualTermInput: undefined,
    manualMonthlyInput: undefined,
    manualRebateInput: undefined,
    firstDueDateInput: undefined,
  }
}

// ─── Constants ────────────────────────────────────────────────────────────────

const PAYMENT_LABELS: Record<PosPaymentMethod, string> = {
  cash: 'Cash',
  card: 'Card',
  gcash: 'GCash',
  maya: 'Maya',
  gift_card: 'Gift Card',
  store_credit: 'Store Credit',
  loyalty_points: 'Loyalty Points',
  bank_transfer: 'Bank Transfer',
  tpf: 'TPF Settlement',
  qr: 'QR',
  custom: 'Custom',
  customer_deposit: 'Customer Deposit',
}

/** Payment methods withheld from the till (client, 2026-10-01 — "just hide
 *  the point system"). Hidden, not removed: the loyalty account still loads
 *  and still earns, the enum and the backend path are untouched, and taking a
 *  method out of this list puts it back. Any payment row already saved under
 *  one of these still renders and still settles — this only governs what can
 *  be chosen from here on. */
const HIDDEN_PAYMENT_METHODS: PosPaymentMethod[] = ['loyalty_points']

/** Oct 29 UAT CA-02 — offered as an override reason only while the credit
 *  application is waived (the backend seeds it and refuses it otherwise). */
const TPF_WAIVER_REASON = 'Third-Party Financing (TPF)'

const REF_METHODS: PosPaymentMethod[] = [
  'card',
  'bank_transfer',
  'gift_card',
  'gcash',
  'maya',
  'tpf',
  'qr',
]

/** Oct 29 UAT POS-07 / POS-13 — checkout asks for no reference number on a
 *  GCash, bank transfer or debit/credit card payment, whatever the method's
 *  config says. QR through other gateways and Billers still ask for one; the
 *  down payment's CR Number is a separate field. `firstRowTender` is the
 *  tender of the first row, which carries none of its own. */
const NO_REFERENCE_TENDERS: readonly DeliveryFeeTender[] = ['gcash', 'bank_transfer', 'card']
function takesNoReference(p: PaymentRow, firstRowTender?: DeliveryFeeTender): boolean {
  if (p.method === 'card' || p.method === 'bank_transfer') return true
  const tender = p.tender ?? firstRowTender
  if (tender && NO_REFERENCE_TENDERS.includes(tender)) return true
  return p.method === 'qr' && !!p.optionName && GCASH_OPTION_NAMES.includes(p.optionName)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

// A caravan's register (stored on its host) reads as the caravan, so it
// can't be mistaken for one of the host's own: "Caravan · Lemery · TN-01".
function sessionTerminalLabel(s: {
  terminalId: string
  terminal?: PosSession['terminal']
}): string {
  const code = s.terminal?.terminalCode ?? s.terminalId
  const caravan = s.terminal?.caravanBranch
  if (caravan) return `${caravanPlaceLabel({ ...caravan, isTemporary: true })} · ${code}`
  const branch = s.terminal?.branch?.name
  return branch ? `${branch} · ${code}` : code
}

// Where a session's register physically is: its caravan, else its branch.
function sessionPlaceId(s: { terminal?: PosSession['terminal'] }): string | undefined {
  return terminalPlaceId(s.terminal)
}

/** Brand / Group / Model instead of the long free-text name, wherever all
 * three are populated on the item — falls back to the name when any of
 * them is missing, since not every catalog item has brand/category/model
 * filled in. */
function itemDisplayLabel(item: {
  name: string
  brandName?: string | null
  categoryName?: string | null
  modelNumber?: string | null
}): string {
  if (item.brandName && item.categoryName && item.modelNumber) {
    return `${item.brandName} ${item.categoryName} ${item.modelNumber}`
  }
  return item.name
}

function lineTotal(line: CartLine) {
  return line.unitPrice * line.quantity
}

function customerDisplayName(c: PosCustomer) {
  return c.name || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Customer'
}

/** The Promo Code box in the order summary is hidden at the developer's request
 * (2026-10-14). Only the entry box is gone — promo validation, the discount
 * maths and an already-applied promo's chip are untouched — so turning this back
 * on restores it with nothing else to change. */
const SHOW_PROMO_ENTRY = false

/** "Override the credit application" is hidden at the developer's request
 * (2026-10-15): waiving the credit application and typing the terms reaches the
 * same sale. Only the checkbox and its picker are gone — the backend, the
 * review flag and an already-recorded override on a past sale are untouched —
 * so turning this back on restores it with nothing else to change. */
const SHOW_CREDIT_OVERRIDE = false

/** The plan's figures from its items' own: every installment line is previewed
 * on its own, and the plan is their sum. Null while any line's is missing. */
function sumPreviews(
  previews: (InstallmentPreview | null | undefined)[]
): InstallmentPreview | null {
  if (previews.length === 0 || previews.some((p) => !p)) return null
  const all = previews as InstallmentPreview[]
  const round = (n: number) => Math.round(n * 100) / 100
  const sum = (pick: (p: InstallmentPreview) => number) =>
    round(all.reduce((total, p) => total + pick(p), 0))
  const longest = all.reduce((a, b) => (b.lines.length > a.lines.length ? b : a))
  return {
    amountFinanced: sum((p) => p.amountFinanced),
    totalPayable: sum((p) => p.totalPayable),
    monthlyInstallment: sum((p) => p.monthlyInstallment),
    lines: longest.lines.map((l, i) => ({
      ...l,
      amount: round(all.reduce((total, p) => total + (p.lines[i]?.amount ?? 0), 0)),
    })),
    ppd: all.some((p) => p.ppd != null) ? sum((p) => p.ppd ?? 0) : undefined,
  }
}

/** The one down payment of an installment plan. Typing shares the figure across
 * the plan's items at once (see _utils/down-payment-groups); the text is kept
 * locally while the field has focus so a half-typed "12." is not reformatted
 * under the cashier's fingers. A plan may take 0 (`allowZero`), in-house or TPF. */
function PlanDownPaymentField({
  total,
  max,
  allowZero,
  badge,
  hint,
  title,
  ariaLabel,
  placeholder,
  blankWhenZero,
  onCommit,
}: {
  /** What the plan pays now, in all. */
  total: number
  /** What all of its items cost — the most a down payment can be. */
  max: number
  allowZero: boolean
  badge: string
  hint?: string
  title?: string
  ariaLabel?: string
  placeholder?: string
  /** Shows an empty box rather than 0.00 — for a figure that is optional. */
  blankWhenZero?: boolean
  onCommit: (total: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft != null ? parseFloat(draft) : NaN
  const required = 'A down payment is required — it can be small, but not 0.'

  let error: string | undefined
  if (draft != null) {
    if (!Number.isFinite(typed)) {
      if (!allowZero) error = required
    } else if (typed < 0) {
      error = 'A down payment can’t be negative.'
    } else if (typed > max + 0.005) {
      error = `Can’t be more than the ${fmt(max)} these items cost.`
    } else if (!allowZero && typed <= 0) {
      error = required
    }
  } else if (!allowZero && total <= 0) {
    error = required
  }

  const acceptable = (n: number) => Number.isFinite(n) && n >= 0 && n <= max + 0.005
  return (
    <div data-testid="combined-down-payment">
      <DownPaymentField
        badge={badge}
        title={title}
        ariaLabel={ariaLabel}
        placeholder={placeholder}
        value={draft ?? (blankWhenZero && total <= 0 ? '' : total.toFixed(2))}
        error={error}
        onChange={(v) => {
          setDraft(v)
          const n = parseFloat(v)
          if (acceptable(n) && (allowZero || n > 0)) onCommit(n)
          else if (allowZero && v.trim() === '') onCommit(0)
        }}
        onBlur={(v) => {
          setDraft(null)
          const n = parseFloat(v)
          // Whole pesos, rounded up — the same tidying a single figure always
          // got — but never past what the items cost.
          if (acceptable(n) && (allowZero || n > 0)) onCommit(Math.min(Math.ceil(n), max))
          else if (allowZero && v.trim() === '') onCommit(0)
        }}
      />
      {hint && <p className="mt-1 text-xs text-prominent-purple-500">{hint}</p>}
    </div>
  )
}

function DownPaymentField({
  badge,
  value,
  error,
  title = 'Down payment',
  ariaLabel = 'Down payment',
  placeholder = 'Down payment',
  onChange,
  onBlur,
}: {
  badge: string
  value: string
  /** Shown under the field, which turns red — so a missing down payment is
   * caught where it is typed, not only when Checkout is pressed. */
  error?: string
  title?: string
  ariaLabel?: string
  placeholder?: string
  onChange: (next: string) => void
  onBlur: (current: string) => void
}) {
  return (
    <div className="rounded-lg border border-prominent-purple-100 bg-prominent-purple-50 px-2.5 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-prominent-purple-700">{title}</span>
        <span className="shrink-0 rounded-full bg-prominent-purple-200 px-2 py-0.5 text-[10px] font-bold text-prominent-purple-700">
          {badge}
        </span>
      </div>
      {/* Nov UAT #28 — every money field carries the peso sign. A number input
          can't hold it in its value, so it sits in front of the field. */}
      <div className="relative mt-1.5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[15px] font-bold text-prominent-purple-500"
        >
          ₱
        </span>
        <input
          type="number"
          min={0}
          step={1}
          inputMode="decimal"
          aria-label={ariaLabel}
          data-testid="down-payment-input"
          placeholder={placeholder}
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onBlur(e.target.value)}
          className={`w-full rounded-lg border bg-white py-1.5 pl-7 pr-2 text-right text-[15px] font-bold text-prominent-purple-800 outline-none [appearance:textfield] focus:ring-2 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
              : 'border-purple-200 focus:border-prominent-purple-400 focus:ring-prominent-purple-100'
          }`}
        />
      </div>
      {error && (
        <p role="alert" data-testid="down-payment-error" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

/** Scenario 71 — the statuses a credit application override may use: those already
 * decided, and those still waiting for a decision. A declined or cancelled one never. */
const OVERRIDABLE_APPLICATION_STATUSES = new Set([
  'approved',
  'partially_approved',
  'draft',
  'submitted',
  'under_investigation',
  'pending_approval',
])

/** One of the customer's credit applications as an override can use it: what it
 * covers (its approved items once decided, every item it names before that). */
type OverrideApplication = {
  id: string
  applicationNumber: string
  status: string
  requestedAmount: number
  items: { itemId: string; itemName: string }[]
  financingTermId?: string | null
  downPayment?: number | null
}

/** Scenario 71 — what the receipt screen needs to say about an override: the reason and
 * note the cashier gave, which exceptions applied, and each overridden line's list
 * price (the receipt prices its lines itself, on the sale's own VAT basis). */
type SaleException = {
  reason: string | null
  note: string | null
  creditApplicationWaived: boolean
  /** Scenario 71 — the credit application was overridden, and what differed. */
  creditOverride: CreditApplicationOverrideSnapshot | null
  typedTerms: boolean
  lineLists: Record<string, number | null>
}

/** Which document a typed number belongs to, when its own prefix says so: "DR-1014",
 * "DR 1014" and "DR1014" are a Delivery Receipt, "SI-2201" a Sales Invoice. It needs
 * a digit after the prefix, so a word that merely starts with the letters ("DRAKE")
 * is left alone. Null means nothing to go on — keep whatever is selected. */
function detectDocumentType(value: string): 'sales_invoice' | 'delivery_receipt' | null {
  const v = value.trim()
  if (/^dr[\s\-_.#:]*\d/i.test(v)) return 'delivery_receipt'
  if (/^si[\s\-_.#:]*\d/i.test(v)) return 'sales_invoice'
  return null
}

const OFFLINE_QUEUE_KEY = 'pos_offline_queue'
const POS_FROM_TAB_KEY = 'pos_from_tab'

const DECIMAL_CODES = new Set([
  'kg',
  'g',
  'mg',
  'lb',
  'oz',
  'l',
  'ml',
  'liter',
  'litre',
  'liters',
  'litres',
  'gram',
  'grams',
  'kilogram',
  'kilograms',
  'milligram',
  'milligrams',
])

type CatalogUom = { id: string; code: string; allowDecimal?: boolean | null }

/** Catalog rows as Checkout reads them: the brand flattened to brandName and
 * each item's unit (code, whether it sells in fractions) filled in from the
 * units of measure. Rows already carrying those are left as they are. */
/** A freebie-marked item comes in as a ₱0 freebie line tied to the cart's
 * first sold line — the same fields setPromoTag sets. Nothing changes when
 * the item isn't marked, or nothing in the cart is sold yet (a freebie has to
 * go with something sold); the cashier can still tag or untag it by hand. */
function freebieDefaults(item: LookupItem, cart: CartLine[]): Partial<CartLine> {
  if (!item.isFreebie) return {}
  const core = cart.find((l) => !l.promoTag && l.itemId !== item.id)
  if (!core) return {}
  return {
    promoTag: 'freebie',
    tiedToItemId: core.itemId,
    unitPrice: 0,
    priceResolved: true,
    priceListItemId: null,
    // A freebie is never financed.
    invoiceType: 'cash',
  }
}

function enrichCatalogRows(
  rows: unknown[] | undefined,
  uoms: CatalogUom[] | undefined
): LookupItem[] {
  if (!rows) return []
  const uomMap = new Map((uoms ?? []).map((u) => [u.id, u]))
  return (rows as LookupItem[]).map((item) => {
    const withBrand =
      item.brandName === undefined ? { ...item, brandName: item.brand?.name ?? null } : item
    if (withBrand.uomCode || withBrand.allowDecimal) return withBrand
    const uom = withBrand.baseUnitId ? uomMap.get(withBrand.baseUnitId) : undefined
    if (!uom) return withBrand
    const allowDecimal =
      uom.allowDecimal === true ||
      (uom.allowDecimal !== false && DECIMAL_CODES.has(uom.code.toLowerCase()))
    return { ...withBrand, uomCode: uom.code, allowDecimal }
  })
}

// ─── Page ─────────────────────────────────────────────────────────────────────

/** Scenario 72 Part 6 — the backend's Delivery Receipt sale guards, in
 * words a cashier can act on. */
const DR_SALE_ERRORS: Record<string, string> = {
  delivery_receipt_customer_mismatch:
    'This sale invoices a delivery receipt — it has to be for the delivery receipt’s own customer.',
  delivery_receipt_not_ready_for_sale:
    'That delivery receipt is no longer waiting for a sale — it may already have been invoiced or voided. Unlink it to continue.',
  delivery_receipt_sale_installment_not_supported:
    'A delivery receipt’s sale is cash or charge only for now — switch the lines off installment, or unlink the delivery receipt.',
}

const NO_CUSTOMER_DEPOSIT: CustomerDepositBalance = { canChooseBranch: false, branches: [] }
/** The Head Office branch picker's "All branches" option. */
const ALL_DEPOSIT_BRANCHES = 'all'

export default function CheckoutPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { branchId: switcherBranchId } = usePosBranchContext()
  const {
    data: sessionsData,
    isLoading: sessionsLoading,
    isFetching: sessionsFetching,
    isFetchedAfterMount: sessionsFreshSinceMount,
  } = useSessions(
    {
      status: 'open',
      ...(switcherBranchId ? { branchId: switcherBranchId } : {}),
    },
    // Fresh on every visit and every branch switch. Reusing a branch's list
    // for up to a minute (the default) kept saying "No Open Session" after a
    // session was opened there from another tab or till (bug, 2026-11-20).
    { staleTime: 0 }
  )
  const rawSessions = sessionsData?.data
  // A caravan's register is stored on its host, so the host's session list
  // includes it — but checkout only offers registers that are at the
  // switcher's place: Ajuy's own under Ajuy, the caravan's under the caravan.
  const openSessions = useMemo(
    () =>
      drawerSessions(rawSessions).filter(
        (s) => !switcherBranchId || sessionPlaceId(s) === switcherBranchId
      ),
    [rawSessions, switcherBranchId]
  )

  // Session. Always one the seller chose, never a guess: see SessionPicker.
  // The choice is kept until that session closes (checkout-session-memory.ts).
  const [sessionId, setSessionId] = useState('')
  // The session in use was closed while checkout was open, so the picker
  // says why it is back.
  const [sessionClosedNotice, setSessionClosedNotice] = useState(false)
  // The switcher's branch when the session was picked. A session that drops
  // out of the list because the branch changed was not closed.
  const sessionPickedBranchRef = useRef<string | null>(null)
  // The logged-in user, to mark their own sessions in the picker.
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  // Another cashier's session chosen from the top-bar dropdown, waiting on
  // the "whose drawer" check before it is used.
  const [pendingSessionSwitch, setPendingSessionSwitch] = useState<PosSession | null>(null)
  function pickSession(id: string) {
    sessionPickedBranchRef.current = switcherBranchId ?? null
    setSessionClosedNotice(false)
    setPendingSessionSwitch(null)
    setSessionId(id)
  }
  // Kept for this login as soon as both the session and the login are known,
  // so it is not picked all over again. Not inside pickSession: a pick made
  // before the login check finished (a slow first load) was never kept, and
  // coming back to its branch asked again (QA on #377, 2026-11-20).
  useEffect(() => {
    if (sessionId && currentUserId) keepCheckoutSession(currentUserId, sessionId)
  }, [sessionId, currentUserId])
  // The top-bar dropdown. Same rule as the picker: someone else's session asks first.
  function switchSession(id: string) {
    const target = openSessions.find((s) => s.id === id)
    if (!target || id === sessionId) return
    if (currentUserId && target.cashierId !== currentUserId) setPendingSessionSwitch(target)
    else pickSession(id)
  }
  // Start on the session kept for this login (last picked here, or just opened
  // in POS → Sessions) while it is still open and listed. Once it closes, or
  // the branch switcher moves off its branch, the picker asks. Re-checked
  // whenever there is no session, so a cached list that does not have it yet
  // is followed by the fresh one that does.
  useEffect(() => {
    if (sessionId || !sessionsData || !currentUserId) return
    const keptId = keptCheckoutSession(currentUserId)
    if (keptId && openSessions.some((s) => s.id === keptId)) pickSession(keptId)
    // pickSession is redefined every render; only its effect matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionsData, currentUserId, openSessions, sessionId])
  // A kept session is about to be restored: wait for it rather than flash the
  // picker (or "No Open Session") first. Covers the moments before the login
  // is known, the cached session list shown until the first fresh one since
  // opening Checkout (it can predate the session just opened), and the render
  // before the effect above picks it. Gives up, and the picker asks, once a
  // fresh list does not have it or the kept session belongs to another login.
  // Later background refreshes never bring this back.
  const restoringKeptSession = useMemo(() => {
    if (sessionId || !sessionsData) return false
    const kept = readKeptCheckoutSession()
    if (!kept) return false
    if (currentUserId && kept.userId !== currentUserId) return false
    const awaitingFirstFreshList = sessionsFetching && !sessionsFreshSinceMount
    return awaitingFirstFreshList || openSessions.some((s) => s.id === kept.sessionId)
  }, [
    sessionId,
    sessionsData,
    sessionsFetching,
    sessionsFreshSinceMount,
    openSessions,
    currentUserId,
  ])

  // Flat VAT rate applied to every checkout — no longer configurable.
  const activeTaxRate = DEFAULT_VAT_RATE

  // Enabled payment methods for the active branch
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<PosPaymentMethod[]>(
    Object.keys(PAYMENT_LABELS) as PosPaymentMethod[]
  )

  // Auth session branchId — Branch Managers are scoped to their assigned branch,
  // which is the same branch they can configure via "My Branch" settings.
  const [authBranchId, setAuthBranchId] = useState<string | null>(null)
  // Scenario 57 — the selling agent tagged on this sale. Restored after
  // 1b82138 removed it: PosTransaction.sellingAgentId still drives
  // commission and the Salesperson row on an installment ledger, so the
  // field was the only part that had gone. Optional, as it was before —
  // a walk-in sale need not have an agent behind it.
  const [sellingAgentId, setSellingAgentId] = useState('')
  // The picker only learns an agent's name from the pick itself, so the name
  // travels with the id — see the Selling Agent block.
  const [sellingAgentName, setSellingAgentName] = useState('')
  // Scenario 78 Part 3 — the Selling Agent is required and defaults to OFFICE
  // (the house agent a walk-in is credited to). /pos/agents always lists it
  // first; every new sale starts back on it.
  // resetSale() also runs from a long-lived poll (cancellation approval), so
  // it reads OFFICE from refs — a closure captured before the agent list
  // loaded must not reset the next sale to "no agent".
  const officeAgentIdRef = useRef('')
  const officeAgentNameRef = useRef('')
  async function searchSellingAgents(query: string): Promise<SearchComboboxOption[]> {
    const res = await getSellingAgents(query)
    if (!res.success || !res.data) return []
    return res.data.map((a) => ({ id: a.id, primary: a.name }))
  }
  const [isBranchManager, setIsBranchManager] = useState(false)
  // Whether this login already holds the approval authority an installment
  // sale would otherwise need to ask someone else for (Business Owner or
  // Branch Manager) — drives the installment approval banner below.
  const [canOverride, setCanOverride] = useState(false)
  // Scenario 17 Part 7 — whether this login can mark a Promissory Note as
  // signed (Cashier-level, cascades to Branch Manager/Business Owner).
  const [canSignPromissoryNote, setCanSignPromissoryNote] = useState(false)
  // The session check can fail because the backend is busy, not because the
  // cashier is signed out. Only a session the backend rejected goes to /login;
  // one that could not be checked (after retries) goes to the route's error
  // boundary, whose "Try again" remounts this page and asks again.
  const [sessionUnavailable, setSessionUnavailable] = useState<SessionUnavailableError | null>(null)
  useEffect(() => {
    let cancelled = false
    getSessionStateWithRetry(() => cancelled).then((state) => {
      if (cancelled) return
      if (state.status === 'unavailable') {
        setSessionUnavailable(new SessionUnavailableError(state.reason))
        return
      }
      if (state.status === 'unauthenticated') {
        router.replace('/login')
        return
      }
      const s = state.session
      // Scenario 22 Part 5 — checkout had no route-level permission check at
      // all (only ModuleGuard's broad "holds SOME pos permission" check at
      // the layout level). A role without pos:transactions:create could
      // still load this screen; every actual sale-submit call already
      // 403s from the backend, but the page itself shouldn't render for
      // them in the first place.
      if (!can(s, POS_PERMISSIONS.TRANSACTIONS_CREATE)) {
        router.replace('/403')
        return
      }
      setIsBranchManager(managesOwnBranch(s))
      setAuthBranchId(s.branchId ?? null)
      setCurrentUserId(s.id ?? null)
      setCanOverride(can(s, POS_PERMISSIONS.TRANSACTIONS_OVERRIDE))
      setCanSignPromissoryNote(can(s, CREDIT_PERMISSIONS.PROMISSORY_NOTE_SIGN))
    })
    return () => {
      cancelled = true
    }
  }, [router])
  if (sessionUnavailable) throw sessionUnavailable

  const activeBranchId = useMemo(() => {
    // Whoever manages their own branch's POS settings (the Branch Manager's
    // position): use their assigned branch (matches "My Branch" settings)
    if (isBranchManager && authBranchId) return authBranchId
    // Everyone else: use the terminal's branch
    const session = openSessions.find((s) => s.id === sessionId)
    return session?.terminal?.branchId ?? (session?.terminal as any)?.branch?.id ?? null
  }, [openSessions, sessionId, isBranchManager, authBranchId])

  // Past date mode (NIG, 2026-12-01): Head Office's open permissions for the
  // session's own branch (the terminal's, never the manager's assigned one).
  const pastDateMode = usePastDateMode(
    openSessions.find((s) => s.id === sessionId)?.terminal?.branchId
  )
  const [showPastDateError, setShowPastDateError] = useState(false)

  // Scenario 60 — a caravan's terminal sells the stock physically at the
  // caravan, so stock lookups ask for the caravan. Everything else (prices,
  // payment methods, the daily collection) stays on activeBranchId, the host.
  const stockBranchId = useMemo(() => {
    const session = openSessions.find((s) => s.id === sessionId)
    return session?.terminal?.caravanBranchId ?? activeBranchId
  }, [openSessions, sessionId, activeBranchId])

  // Cart
  useEffect(() => {
    getSellingAgents().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        // Only OFFICE is needed up front — it is always listed first. Every
        // other agent comes from the picker's own server-side search.
        const office = res.data.find((a) => a.name.trim().toUpperCase() === 'OFFICE')
        if (office) {
          officeAgentIdRef.current = office.id
          officeAgentNameRef.current = office.name
          setSellingAgentId((current) => current || office.id)
          setSellingAgentName((current) => current || office.name)
        }
      }
    })
  }, [])

  const [cart, setCart] = useState<CartLine[]>([])

  // Item search
  const [searchQuery, setSearchQuery] = useState('')
  const [catalogViewMode, setCatalogViewMode] = useState<'grid' | 'list'>('list')
  // Serial-number search from the same box — the item catalog is preloaded
  // client-side, but serials aren't (there can be thousands), so this is a
  // separate debounced backend call merged into displayItems.
  const [serialSearchResults, setSerialSearchResults] = useState<SerialNumberRecord[]>([])

  // Serial number picker
  const [serialPickerTarget, setSerialPickerTarget] = useState<CartLine | null>(null)
  const [serialPickerStage, setSerialPickerStage] = useState<'primary' | 'secondary'>('primary')
  const [serialNumbers, setSerialNumbers] = useState<SerialNumberRecord[]>([])
  const [serialLoading, setSerialLoading] = useState(false)
  const [serialError, setSerialError] = useState('')
  const [serialSearchQuery, setSerialSearchQuery] = useState('')
  // The list above is only the newest page (20) of what this branch holds — a
  // typed search is answered by the server, not matched over that page
  // (Docket #94). `serialRequestedQueryRef` is the search the latest request
  // asked for; `serialRequestRef` drops a slower, older response.
  const [serialSearchDebounced, setSerialSearchDebounced] = useState('')
  const [serialSearching, setSerialSearching] = useState(false)
  const [serialTotal, setSerialTotal] = useState<number | null>(null)
  const serialRequestedQueryRef = useRef('')
  const serialRequestRef = useRef(0)
  const serialOpenKeyRef = useRef('')
  const serialListLoadedRef = useRef(false)
  // One key per picker "opening" — item, primary/secondary stage and branch.
  const serialPickerKey = serialPickerTarget
    ? `${serialPickerTarget.itemId}|${serialPickerStage}|${stockBranchId ?? ''}`
    : ''
  // Read-only "also available elsewhere" section — never sellable from here.
  const [elsewhereSerials, setElsewhereSerials] = useState<SerialNumberRecord[]>([])
  // Whether the "elsewhere" lookup actually succeeded. A failed lookup and a
  // genuine "no branch has it" both leave elsewhereSerials empty, so the
  // picker's "not in stock at any branch" note needs this to tell them apart.
  const [elsewhereLoaded, setElsewhereLoaded] = useState(false)
  // Which branch's individual serials are showing in the side panel —
  // master-detail style, one at a time; null means the panel is closed and
  // the summary view stays compact.
  const [expandedBranch, setExpandedBranch] = useState<string | null>(null)
  // Part 3 — one-tap request status per SERIAL id (a specific unit can now
  // be requested, not just "first available"), reset whenever the picker
  // opens for a different item.
  const [serialRequestStatus, setSerialRequestStatus] = useState<
    Record<string, 'loading' | 'requested' | 'error'>
  >({})
  // Confirmation step before a cross-branch stock request actually fires —
  // set when the cashier clicks "Request", cleared on confirm/cancel.
  const [pendingStockRequest, setPendingStockRequest] = useState<SerialNumberRecord | null>(null)

  async function confirmStockRequest(sn: SerialNumberRecord) {
    if (!sn.currentWarehouseId || !serialPickerTarget) return
    setSerialRequestStatus((prev) => ({ ...prev, [sn.id]: 'loading' }))
    const res = await requestStockFromBranch({
      itemId: serialPickerTarget.itemId,
      serialNumberId: sn.id,
      fromWarehouseId: sn.currentWarehouseId,
      toBranchId: activeBranchId ?? undefined,
      customerName: selectedCustomer ? customerDisplayName(selectedCustomer) : undefined,
    })
    // Already requested — by this cashier before the picker was reopened, or
    // by another branch meanwhile — is a success from the cashier's side: the
    // unit is on its way to being requested, so show it as such, not "Retry".
    const alreadyRequested = !res.success && res.errorCode === 'SERIAL_ALREADY_REQUESTED'
    setSerialRequestStatus((prev) => ({
      ...prev,
      [sn.id]: res.success || alreadyRequested ? 'requested' : 'error',
    }))
  }

  // Customer
  const [selectedCustomer, setSelectedCustomer] = useState<PosCustomer | null>(null)
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null)
  const [loyaltyProgram, setLoyaltyProgram] = useState<LoyaltyProgram | null>(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerResults, setCustomerResults] = useState<PosCustomer[]>([])
  // Not-yet-linked employees matching the same search — shown alongside
  // customerResults in one picker; selecting one get-or-creates their real
  // Customer record (see selectEmployee below), never used as the buyer id
  // directly.
  const [employeeResults, setEmployeeResults] = useState<PosEmployeeResult[]>([])
  const [resolvingEmployee, setResolvingEmployee] = useState(false)
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false)
  const [searchingCustomers, setSearchingCustomers] = useState(false)
  const customerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // VAT treatment (Scenario 69 Part F) — the output VAT class of this sale:
  // VATable by default, or zero-rated / VAT-exempt, which are restricted: they
  // need the certificate they rest on and a manager's approval.
  const [outputVatCode, setOutputVatCode] = useState<string>(OUTPUT_VAT_STANDARD)
  const [taxExemptionRef, setTaxExemptionRef] = useState('')
  // Scenario 69 Part I — why the class is not the one the sale started on.
  const [taxOverrideReason, setTaxOverrideReason] = useState('')
  // "No VAT is charged". Zero-rated and VAT-exempt price the same way (the VAT
  // inside the price comes off), so the price maths below keys off this one
  // flag — named for the switch it replaced.
  const isTaxExempt = outputVatCode !== OUTPUT_VAT_STANDARD
  const { options: vatChoices } = useOutputVatCodes(POS_OUTPUT_VAT_CODES)

  // Docket NIG #121 — tax a business customer withholds from the sale (BIR
  // Form 2307). The card is offered only on a plain cash sale to one; the
  // customer then pays the total LESS what they withhold.
  const [hasWht, setHasWht] = useState(false)
  // Docket NIG #123 — the VIP coupon the cashier applied to this sale.
  const [vipCoupon, setVipCoupon] = useState<VipCouponCheck | null>(null)
  const [whtRows, setWhtRows] = useState<WithholdingRow[]>([])
  const whtKeyRef = useRef(0)

  // The sale's document number — required on every sale, typed in from the
  // physical booklet. It is either a Sales Invoice No. or a Delivery Receipt
  // No.: a DR is just the other kind of sales document, nothing else about the
  // sale changes, only which number we ask for. Maps to
  // PosTransaction.salesInvoiceNumber / .deliveryReceiptNumber.
  const [invoiceNumberInput, setInvoiceNumberInput] = useState('')
  const [documentType, setDocumentType] = useState<'sales_invoice' | 'delivery_receipt'>(
    'sales_invoice'
  )
  // Set when typing a number flipped the document type for the cashier, so the
  // change is explained rather than silent. Cleared by the toggle and a new sale.
  const [documentSwitchNote, setDocumentSwitchNote] = useState('')
  const documentLabel =
    documentType === 'delivery_receipt' ? 'Delivery Receipt No.' : 'Sales Invoice No.'
  /** The typed number under the field the backend expects for this document. */
  const documentNumberPayload = (trimmed: string) =>
    documentType === 'delivery_receipt'
      ? { deliveryReceiptNumber: trimmed }
      : { salesInvoiceNumber: trimmed }

  // Scenario 66 — Deliver to / Delivery Address / delivery fee. The fee is
  // collected on its own collection receipt and never enters the invoice, the
  // tender, the change or the loyalty points below. The checkout Totals show
  // it added in, for the cashier only.
  const [delivery, setDelivery] = useState<DeliveryState>(EMPTY_DELIVERY)
  // The selected customer's own address, fetched in full when delivery is
  // turned on — customer search results carry no address.
  const [deliveryCustomerAddress, setDeliveryCustomerAddress] = useState<CustomerAddress | null>(
    null
  )
  const [deliveryAddressLoading, setDeliveryAddressLoading] = useState(false)

  // Promo
  const [promoInput, setPromoInput] = useState('')
  const [promoResult, setPromoResult] = useState<PromoValidationResult | null>(null)
  const [promoError, setPromoError] = useState('')
  const [validatingPromo, setValidatingPromo] = useState(false)

  // One payment mode for the whole cart — never per item (the old per-item
  // Cash/Installment/Debit-Credit Card dropdown, unchanged in its options,
  // just applied to every line at once via the toggle's onClick below
  // instead of chosen per line). If any item needs a different mode, that's
  // a separate transaction.
  const [paymentMode, setPaymentMode] = useState<'cash' | 'installment'>('cash')
  // Docket #92 — said when a price-use change made the till switch the payment
  // mode or provider, or clear a term the price use does not allow.
  const [ruleNotice, setRuleNotice] = useState<string | null>(null)
  // Docket #92 — the plan (its key) the server refused for want of a 0% reason.
  const [serverZeroPlanKey, setServerZeroPlanKey] = useState<string | null>(null)

  // Payment
  const [payments, setPayments] = useState<PaymentRow[]>([])
  // Mixed payment — set when Confirm is pressed with the payments incomplete,
  // so the list of what's missing (and the red fields) only appears then and
  // then shrinks live as each gap is filled.
  const [showPaymentIssues, setShowPaymentIssues] = useState(false)
  // The Total the payments were last measured against, to say so when it moves.
  const [totalChangedFrom, setTotalChangedFrom] = useState<number | null>(null)
  const lastTenderTargetRef = useRef(0)
  // Scenario 37 — card details captured once via the Payment Mode toggle
  // (transaction-scoped, see hasCreditCardLine), then carried into whatever
  // Card payment row gets added below.
  const [cardTerminalOptionId, setCardTerminalOptionId] = useState<string | undefined>()
  const [cardTxnMode, setCardTxnMode] = useState<PosCardTxnMode>('straight')
  const [cardInstallmentTerm, setCardInstallmentTerm] = useState<number | undefined>()
  // Scenario 37 — same treatment for Cash's own sub-choice (Cash on Hand /
  // Bank Transfer / QR), captured once via Item Payment Mode (transaction-
  // scoped, see hasCashLine), carried into whatever payment row gets added.
  const [cashSubMode, setCashSubMode] = useState<
    'cash_on_hand' | 'check' | 'bank_transfer' | 'qr' | 'gcash' | 'billers' | 'card'
  >('cash_on_hand')
  const [cashPaymentOptionId, setCashPaymentOptionId] = useState<string | undefined>()
  // The check's own number, captured once for the transaction while the Check
  // sub-mode is chosen.
  const [checkNumber, setCheckNumber] = useState('')
  // No "verified at register" for a bank transfer: the client wants every one
  // to post to the bank-transfer account, never straight to Cash in Bank
  // (Scenario 80 review, Nov 4).

  // Down payment now shares the cash/card state above (see hasCashLine/
  // hasCreditCardLine below) and the same `payments` pool — paymentMode
  // itself stays 'installment' to keep routing cart lines to the financing
  // path, so this one small toggle carries just the cash-vs-card choice for
  // tendering the down payment. Starts unset on purpose: the cashier must
  // explicitly choose before a payment row is offered.
  const [installmentPaymentMethod, setInstallmentPaymentMethod] = useState<
    'cash' | 'credit_card' | undefined
  >()
  // Both providers' down payments are collected at this register and share
  // the one toggle above — the money crosses the counter identically
  // whether NIG or a financier carries the balance afterwards.

  // Configured payment methods from API — falls back to hardcoded list if not loaded
  const [configuredMethods, setConfiguredMethods] = useState<
    import('@/src/schema/pos').PaymentMethodConfig[]
  >([])

  // Sale mode: 'sale' is a normal checkout, where each cart line picks its
  // own Cash / Charge / Installment mode independently (a cart can mix all
  // three). 'reserve' (Scenario 03 — reserve one item by SKU, no serial
  // required yet, with an optional deposit) stays a separate, whole-cart,
  // single-item mode that never creates a PosTransaction at all — kept as
  // its own top-level toggle since it isn't a payment mode a line can pick.
  const [saleMode, setSaleMode] = useState<'sale' | 'reserve'>('sale')

  // Docket NIG #104 — the picked customer's unapplied deposit (null = the
  // lookup failed, which is not the same as none), and whether the cashier
  // has applied it to this sale.
  const [customerDeposit, setCustomerDeposit] = useState<CustomerDepositBalance | null>(
    NO_CUSTOMER_DEPOSIT
  )
  // Head Office only: the branch whose deposit to use ('' = every branch).
  const [depositBranchId, setDepositBranchId] = useState('')
  const [customerDepositLoading, setCustomerDepositLoading] = useState(false)
  const customerDepositRequestRef = useRef(0)
  const [depositOn, setDepositOn] = useState(false)

  // Installment financing — financingTerms is shared (fetched once), but
  // the term/down-payment/preview a cashier picks are per cart LINE now,
  // not one global selection, so a cart can finance different items under
  // different terms. Keyed by CartLine.lineId.
  const [financingTerms, setFinancingTerms] = useState<FinancingTerm[]>([])

  /**
   * The rate card's own down payment for a line under its chosen term, or
   * null when the card does not price the line for that term. Where it
   * exists it IS the down payment — fixed, per unit, not a minimum (PR #199
   * review): the card's monthly was calculated from exactly that amount, so
   * anything else mis-states what the customer owes. Mirrors the server's
   * PriceListsService.resolveCardDownPayment(). Callers apply it to in-house
   * lines only — never TPF, never an Employee Appliance Loan.
   */
  function lineCardDownPayment(l: CartLine): number | null {
    // A plan the cashier typed has no rate card behind it (Scenario 71).
    if (l.manualPlan) return null
    const termMonths = financingTerms.find((t) => t.id === l.financingTermId)?.termMonths
    const onCard = isCardTerm(
      { downPayment: l.priceListDownPayment, cardTermMonths: l.priceListCardTermMonths },
      termMonths
    )
    return onCard ? Math.round(Number(l.priceListDownPayment) * l.quantity * 100) / 100 : null
  }

  // TPF financing — one financier/reference covers however many TPF-mode
  // lines are in the cart, mirroring how one creditApplicationId already
  // covers however many inhouse installment lines.
  const [tpfProviders, setTpfProviders] = useState<TpfProvider[]>([])
  const [tpfProviderId, setTpfProviderId] = useState('')
  const [tpfReferenceNumber, setTpfReferenceNumber] = useState('')
  const [installmentPreviews, setInstallmentPreviews] = useState<
    Record<string, InstallmentPreview | null>
  >({})
  const [installmentPreviewErrors, setInstallmentPreviewErrors] = useState<
    Record<string, string | null>
  >({})
  const [installmentPreviewLoading, setInstallmentPreviewLoading] = useState<
    Record<string, boolean>
  >({})
  const installmentPreviewTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  // Scenario 37 — the tender row's method already comes from Item Payment
  // Mode by default (see preferredPaymentMethodKey) — showing an always-open
  // dropdown for the same choice reads as asking twice. Default to a plain
  // label instead, same "reveal on demand" idea. Keyed by row index.
  const [paymentMethodEditOpen, setPaymentMethodEditOpen] = useState<Record<number, boolean>>({})

  // Scenario 17 Part 6 — every installment sale requires an approved,
  // not-yet-used CreditApplication for the selected customer. Corrected
  // 2026-08-15, second pass — applications can cover a bundle of models;
  // checkout requires an exact match against the sale's installment lines
  // (enforced server-side in TransactionsService.validateAndPrepare).
  const [approvedCreditApplications, setApprovedCreditApplications] = useState<
    {
      id: string
      applicationNumber: string
      requestedAmount: number
      // itemId as well as the name: the backend requires the sale's
      // installment lines to match this set EXACTLY, so the picker has to be
      // able to tell which applications can actually be used with the cart
      // in front of the cashier.
      items: { itemId: string; itemName: string; customPrice?: number | null }[]
      /** Docket NIG #105 — the term's months and the typed monthly. */
      termMonths?: number | null
      manualMonthlyInstallment?: number | null
      // The terms the customer agreed to and the owner approved. Carried so
      // selecting an application can fill the cart's own term/down payment
      // in, rather than the cashier re-keying figures that were already
      // agreed — and possibly keying different ones.
      financingTermId?: string | null
      downPayment?: number | null
      /** The application's "PPD rebate", per month (Docket NIG #118). */
      ppdRebate?: number | null
      /** The FMI date on the application — the first installment's due date
       *  for a rate-card plan sold on it (the server decides; see
       *  applicationFmiNote). */
      firstDueDate?: string | null
    }[]
  >([])
  const [creditApplicationId, setCreditApplicationId] = useState('')
  // yyyy-mm-dd — the FMI date entered on the sale (empty = not entered). Its own
  // field, apart from the typed-plan override: it only moves the first due date.
  const [fmiDateInput, setFmiDateInput] = useState('')
  // Scenario 64 item 28 — an application arriving from "Continue to sale" on
  // its own detail page. It cannot simply be selected on arrival: the picker's
  // list is only fetched once there is an installment line in the cart, and
  // there is no cart yet. So it is held here while the cart is built from the
  // application's own items, and selected once those lines exist.
  const [arrivingCreditApplication, setArrivingCreditApplication] = useState<{
    id: string
    /** Printed number, for the "loading its items" banner. Absent when the
     *  arrival came from a handoff written before it was carried. */
    applicationNumber?: string
    stage: 'fetching' | 'adding'
    expectedLines?: number
    /** The Price Use the application was approved under. Every new cart line
     *  otherwise defaults to WIP, so an application approved under any other
     *  Price Use would be priced at the till off a different list than the
     *  one the owner approved — different unit price, different totals, and a
     *  down payment that can land under the floor for the sale it becomes. */
    priceUseTypeId?: string | null
    /** itemId -> the unit this application remembered, when that serial is
     *  still in stock. Empty when there is nothing reusable. */
    rememberedSerials?: Map<string, { id: string; label: string }>
    /** Docket NIG #116 — the application carries a typed price (Docket NIG
     *  #105 puts it on the line); its reason and note go to the sale. */
    hasTypedPrice?: boolean
    overrideReasonId?: string | null
    overrideNote?: string | null
  } | null>(null)
  /** The application whose lines have already been put in the cart. Survives
   *  re-renders, unlike the state above, which is what makes it the guard. */
  const arrivalBuiltRef = useRef<string | null>(null)
  /** Scenario 72 Part 6 — the "sales invoice to follow" Delivery Receipt this
   *  sale invoices. Its units are held for it, so they never appear in the
   *  serial picker (in_stock only); they arrive already on the lines, and the
   *  sale sends deliveryReceiptId so the backend lets it claim them. */
  const [deliveryReceipt, setDeliveryReceipt] = useState<{
    id: string
    drNumber: string
  } | null>(null)
  const [arrivingDr, setArrivingDr] = useState<{
    id: string
    stage: 'fetching' | 'adding'
    drNumber?: string
    expectedLines?: number
  } | null>(null)
  const drBuiltRef = useRef<string | null>(null)
  /** The application an arrival wants selected in the picker, held until the
   *  picker's own list has actually loaded it.
   *
   *  Setting `creditApplicationId` straight after building the cart does not
   *  survive: switching the new lines to installment changes
   *  creditAppsContextKey, and the effect watching that key clears the
   *  selection — correctly, since a real context change must not carry a
   *  stale choice over. So the intent is kept here and reasserted below once
   *  the list contains it. */
  const arrivalSelectRef = useRef<string | null>(null)
  const [creditApplicationsLoading, setCreditApplicationsLoading] = useState(false)

  // Scenario 60 — Employee Appliance Loan: waives the down-payment floor
  // and the credit-application requirement for an employee-tagged customer.
  // Gated on the tag (only rendered when isEmployeeCustomer), but still a
  // real checked/unchecked toggle rather than a fully automatic behavior —
  // the cashier confirms it, same spirit as a manager override.
  const [employeeApplianceLoanChecked, setEmployeeApplianceLoanChecked] = useState(false)
  const [hrApplianceLoanApplicationNumber, setHrApplianceLoanApplicationNumber] = useState('')

  // Scenario 67 — X-Deal (barter): rung up as an inhouse installment sale
  // with no credit application, whose balance an X-Deal credit memo offsets.
  // Scenario 68: part of it may be paid now as the down payment, and the
  // memo is issued with the sale itself (at approval). Any customer,
  // cashier-confirmed; mutually exclusive with the Employee Appliance Loan
  // above.
  const [xDealChecked, setXDealChecked] = useState(false)
  // Scenario 71 — the cashier waives the credit application on an in-house
  // installment sale. Needs a reason and a note (the exception section) and is
  // flagged in the end-of-day review.
  const [creditApplicationWaived, setCreditApplicationWaived] = useState(false)
  // Scenario 71 — the cashier overrides the credit application: sells on one that
  // does not cover the cart, or is not approved yet. Same reason and note, same
  // end-of-day review; the application is linked as it is.
  const [creditApplicationOverridden, setCreditApplicationOverridden] = useState(false)
  const creditApplicationOverriddenRef = useRef(false)
  useEffect(() => {
    creditApplicationOverriddenRef.current = creditApplicationOverridden
  }, [creditApplicationOverridden])
  const pendingResumedOverrideRef = useRef(false)
  const [overrideApplications, setOverrideApplications] = useState<OverrideApplication[]>([])
  const [overrideApplicationsLoading, setOverrideApplicationsLoading] = useState(false)
  const overrideApplicationsRequestRef = useRef(0)
  const [xDealReference, setXDealReference] = useState('')
  // Read by the credit-application loader, whose effect closure would
  // otherwise see the value from when it was scheduled.
  const xDealCheckedRef = useRef(false)
  useEffect(() => {
    xDealCheckedRef.current = xDealChecked
  }, [xDealChecked])
  // A resumed parked X-Deal, held until its customer has been re-selected —
  // selecting a customer resets the X-Deal (see the customer-change effect).
  const pendingResumedXDealRef = useRef<{ reference: string } | null>(null)
  const pendingResumedWaiverRef = useRef(false)

  // Park sale
  const [showParkModal, setShowParkModal] = useState(false)
  const [parkLabel, setParkLabel] = useState('')
  const [parking, setParking] = useState(false)

  // Cancellation request
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelSubmitting, setCancelSubmitting] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const [cancellationReqId, setCancellationReqId] = useState<string | null>(null)
  const cancellationPollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // POS config
  const [discountThreshold, setDiscountThreshold] = useState(20)
  const [allowNegativeStock, setAllowNegativeStock] = useState(false)
  const [inclusivePricing, setInclusivePricing] = useState(false)

  // Manager override
  const [managerOverrideApproved, setManagerOverrideApproved] = useState(false)
  const [overrideManagerName, setOverrideManagerName] = useState('')
  const [showOverrideDialog, setShowOverrideDialog] = useState(false)
  const [overrideManagerId, setOverrideManagerId] = useState('')
  const [overridePin, setOverridePin] = useState('')
  const [overrideError, setOverrideError] = useState('')
  const [overridePending, setOverridePending] = useState(false)

  // Price Use (Price List integration) — each cart line picks its own
  const [priceUseTypes, setPriceUseTypes] = useState<PosPriceUseType[]>([])
  const [priceOverrideTargetLineId, setPriceOverrideTargetLineId] = useState<string | null>(null)
  // Scenario 71 — one reason and one note for the whole sale, asked once when
  // any line carries a price override. Nobody approves it at the till; both go
  // to the end-of-day review.
  const [overrideReasons, setOverrideReasons] = useState<PosOverrideReason[]>([])
  const [exceptionReasonId, setExceptionReasonId] = useState('')
  const exceptionSectionRef = useRef<HTMLDivElement>(null)
  const [exceptionNote, setExceptionNote] = useState('')
  // Nov UAT #28 — narrows the cart's rows by name or serial (a cart can run to
  // a hundred lines).
  const [cartSearch, setCartSearch] = useState('')
  const priceResolutionLines = useMemo(
    () => cart.map((l) => ({ itemId: l.itemId, priceUseTypeId: l.priceUseTypeId })),
    [cart]
  )
  const { prices: resolvedPrices, isResolving: isResolvingPrices } = usePriceResolution(
    priceResolutionLines,
    activeBranchId ?? undefined
  )

  // Back-fills each cart line's unitPrice from the bulk resolution — skips
  // any line with a typed-over price (a value a Price Use change must not
  // silently clobber).
  useEffect(() => {
    setCart((prev) =>
      prev.map((line) => {
        if (line.priceOverridden) return line
        // A freebie / tie-up stays at ₱0.00 whatever the Price Use says.
        if (line.promoTag) return line
        if (!line.priceUseTypeId) return line
        // A downPaymentInput this line auto-filled for its PREVIOUS
        // priceListItemId (curated or 10%-floor) is now stale the moment
        // Price Use resolves to a different one — e.g. WIP's curated 2,900
        // must not linger once the line switches to CR-BR's 2,600. A value
        // the cashier actually typed (or one copied from an approved
        // credit application) never carries this marker, so it survives.
        // Recomputed immediately (never just cleared to blank) since a
        // financingTermId may already be active and the installment-preview
        // fetch reads downPaymentInput directly — a blank value would send
        // a 0 down payment to that preview until something else refilled it.
        const isStaleAutoDownPayment = (newPriceListItemId: string | null) =>
          line.downPaymentAutoForPriceListItemId !== undefined &&
          line.downPaymentAutoForPriceListItemId !== newPriceListItemId
        const resolved = resolvedPrices[resolutionKey(line.itemId, line.priceUseTypeId)]
        if (!resolved) {
          // No active price list matches this line's picked Price Use — clear
          // unitPrice back to 0 too, not just the resolved flags. Leaving the
          // old Price Use's unitPrice in place kept the Order Summary total
          // frozen on the stale price even though the per-line cell correctly
          // switched to "No price — Override". Nothing to recompute a down
          // payment against here, so a stale auto-fill just goes blank.
          return line.priceResolved
            ? {
                ...line,
                unitPrice: 0,
                priceResolved: false,
                priceListItemId: null,
                priceListDownPayment: null,
                priceListCardTermMonths: null,
                ...(isStaleAutoDownPayment(null)
                  ? { downPaymentInput: undefined, downPaymentAutoForPriceListItemId: undefined }
                  : {}),
              }
            : line
        }
        if (line.priceListItemId === resolved.priceListItemId && line.priceResolved) return line
        const recomputedDownPayment = isStaleAutoDownPayment(resolved.priceListItemId)
          ? {
              downPaymentInput: (resolved.downPayment != null
                ? Number(resolved.downPayment) * line.quantity
                : Math.ceil(
                    effectiveUnitPrice(
                      { ...line, unitPrice: resolved.price },
                      activeTaxRate,
                      inclusivePricing,
                      isTaxExempt
                    ) *
                      line.quantity *
                      DOWN_PAYMENT_FLOOR_RATE
                  )
              ).toFixed(2),
              downPaymentAutoForPriceListItemId: resolved.priceListItemId,
            }
          : {}
        return {
          ...line,
          unitPrice: resolved.price,
          priceListItemId: resolved.priceListItemId,
          priceListDownPayment: resolved.downPayment,
          priceListCardTermMonths: resolved.cardTermMonths ?? null,
          priceResolved: true,
          ...recomputedDownPayment,
        }
      })
    )
  }, [resolvedPrices])

  // Submit
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState<{
    transactionId: string
    transactionNumber: string
    change: number
    /** The part of what was tendered that was the delivery fee (handed over in
     * cash with the sale). It is on the fee's own CR, so it is not the sale's. */
    feeInPayments?: number
    /** Docket NIG #104 — paid from the customer's deposit; no money changed
     * hands at this register for it. */
    depositApplied?: number
    journalEntryId?: string | null
    arInvoiceId?: string | null
    salesInvoiceNumber?: string | null
    deliveryReceiptNumber?: string | null
    loyaltyEarned: boolean
    offlineBuffered?: boolean
    /** Scenario 71 — what the credit check would have said (over the limit, an
     * overdue balance). An in-house installment sale posts at once, so this is
     * the only place the cashier hears it. */
    creditWarnings?: string[]
    // Per-line outcome — a cart can mix cash/charge/installment lines, so
    // there's no single invoiceType/installmentPreview for the whole sale
    // anymore. Empty for an offline-buffered sale (always pure cash).
    lineOutcomes: {
      lineId: string
      itemName: string
      invoiceType: PosInvoiceType
      installmentProvider?: InstallmentProvider | null
      installmentPreview?: InstallmentPreview | null
      /** TPF lines only — what the customer paid here vs. what the
       * financier funds. Inhouse lines carry theirs in installmentPreview. */
      downPayment?: number | null
      financedBalance?: number | null
    }[]
    invoices?: PosTransactionInvoice[]
    /** Scenario 66 — shown beside the sale, never inside its totals. */
    delivery?: SuccessDelivery | null
    /** Scenario 67 */
    isXDeal?: boolean
    xDealReference?: string | null
    /** Scenario 71 — the override behind this sale, shown on screen only. */
    exception?: SaleException | null
  } | null>(null)

  // Pending manager approval (installment sale awaiting Release Form review)
  const [pendingApproval, setPendingApproval] = useState<{
    releaseFormRequestId: string
    totalAmount: number
    serialLines: { itemName: string; serialNumberLabel?: string }[]
    /** Scenario 17 Part 7 — set only for installment sales, so
     * PendingApprovalScreen knows whether to show the Promissory Note card. */
    creditApplicationId?: string
    /** Scenario 66 — the held sale's delivery, recorded when it is approved. */
    delivery?: { deliverTo: string; fee: number; feeCr: string | null } | null
    /** Scenario 67 */
    isXDeal?: boolean
    xDealReference?: string | null
  } | null>(null)

  // Reserve mode success (Scenario 03, Part 3) — separate from `success`
  // since a reservation is never a PosTransaction.
  const [reservationSuccess, setReservationSuccess] = useState<{
    reservationId: string
    itemName: string
    quantity: number
    customerName: string
    depositAmount: number
  } | null>(null)

  // Offline mode
  const [isOffline, setIsOffline] = useState(false)
  const [syncingOffline, setSyncingOffline] = useState(false)
  const [pendingManagerReview, setPendingManagerReview] = useState<
    Array<{ index: number; transactionNumber?: string; reason: string }>
  >([])

  // QMS tab handoff metadata (set when checkout is opened from a restaurant tab)
  const [fromTab, setFromTab] = useState<{
    tabId: string
    tableId: string
    tableName: string
    posTransactionId?: string
  } | null>(null)

  // Mobile tab panel — switches between catalog and checkout on small screens
  const [mobilePanel, setMobilePanel] = useState<'catalog' | 'checkout'>('catalog')

  // Measured-item quantity dialog
  const [measuredItem, setMeasuredItem] = useState<LookupItem | null>(null)
  const [measuredQtyInput, setMeasuredQtyInput] = useState('')

  // Load configured payment methods once
  useEffect(() => {
    getPaymentMethods().then((res) => {
      if (res.success && res.data?.data?.length) {
        setConfiguredMethods(
          res.data.data.filter((m) => m.isEnabled).sort((a, b) => a.displayOrder - b.displayOrder)
        )
      }
    })
  }, [])

  // No session is ever selected automatically, not even the only open one
  // (developer, 2026-11-16): testers kept ringing up sales with none picked,
  // so checkout asks first (SessionPicker).
  //
  // Clears a stale sessionId when the session is no longer open OR when it
  // belongs to a different branch than the one currently selected in the
  // switcher. Either way the picker comes back. The second check matters because
  // useSessions() keeps showing the previous branch's sessions (React
  // Query's placeholderData: keepPreviousData) for a moment after
  // switcherBranchId changes and before the refetch lands — without it, a
  // sale made right after switching branches could silently reuse a session
  // from the branch you just left, with nothing afterward ever catching the
  // mismatch since it no longer looks "stale" once the refetch does land.
  useEffect(() => {
    if (!sessionsData || !sessionId) return
    const currentSession = openSessions.find((s) => s.id === sessionId)
    const currentSessionBranchId = currentSession ? sessionPlaceId(currentSession) : undefined
    const isStale =
      !currentSession || (switcherBranchId && currentSessionBranchId !== switcherBranchId)
    if (isStale) {
      // Gone from the list with the branch unchanged means it was closed.
      const branchChanged = (switcherBranchId ?? null) !== sessionPickedBranchRef.current
      setSessionClosedNotice(!branchChanged)
      setSessionId('')
    }
  }, [openSessions, sessionsData, sessionId, switcherBranchId])

  // Catalog — the selected session's branch (its caravan, at a caravan till).
  // Only once a session is picked. Nothing behind the session picker shows the
  // catalogue, and loading the whole branchless one there (~5 MB) only to load
  // the branch's after the pick held up every request queued behind it, a
  // credit application's items among them.
  const catalogSession = openSessions.find((s) => s.id === sessionId)
  const catalogBranchId =
    catalogSession?.terminal?.caravanBranchId ??
    catalogSession?.terminal?.branchId ??
    catalogSession?.terminal?.branch?.id

  // Subscribed, not fetched once into state: one cached copy per branch,
  // shared with the Product Catalog page, that re-reads itself when the till
  // regains focus or is reopened (see posCatalogQueryOptions). Before, the
  // list was copied into state when the session was picked and never again,
  // so stock received in Inventory only showed after a page reload.
  const catalogQuery = useQuery({
    ...posCatalogQueryOptions(catalogBranchId),
    enabled: !!sessionsData && !!sessionId,
  })
  const uomQuery = useQuery({
    queryKey: ['pos-checkout-uoms'],
    queryFn: () => getUnitsOfMeasure().catch(() => ({ success: false, data: null })),
    staleTime: STALE.REFERENCE,
  })
  const catalogItems = useMemo(
    () => enrichCatalogRows(catalogQuery.data, uomQuery.data?.data?.data),
    [catalogQuery.data, uomQuery.data]
  )
  // Only the first load shows the spinner; a background refresh keeps the
  // current list on screen and swaps it in when it lands.
  // Whether the catalog has loaded at all — what the cart-building arrivals
  // wait on. A boolean, so a background refresh never re-runs them.
  const catalogReady = catalogItems.length > 0
  const catalogLoading = catalogQuery.isPending && catalogQuery.fetchStatus !== 'idle'
  const catalogError =
    catalogQuery.isError && !catalogQuery.data
      ? catalogQuery.error.message || 'Failed to load items'
      : ''
  // Whether the loaded catalogItems reflect a real, branch-scoped stock
  // count. Without a resolved branch (e.g. multiple open sessions and none
  // picked yet), the backend can't compute per-branch stock and every item's
  // stockQty defaults to 0 — that 0 must never be treated as "genuinely out of
  // stock" until this is true.
  const catalogStockKnown = !!catalogBranchId && !!catalogQuery.data

  // Fetch enabled payment methods whenever the active branch changes
  useEffect(() => {
    if (!activeBranchId) {
      setEnabledPaymentMethods(Object.keys(PAYMENT_LABELS) as PosPaymentMethod[])
      return
    }
    getEnabledBranchPaymentMethods(activeBranchId).then((res) => {
      if (res.success && res.data && res.data.length > 0) {
        setEnabledPaymentMethods(res.data)
      } else {
        setEnabledPaymentMethods(Object.keys(PAYMENT_LABELS) as PosPaymentMethod[])
      }
    })
  }, [activeBranchId])

  // Load POS config for discount override threshold, stock settings, and pricing mode
  useEffect(() => {
    getActivePosConfig().then((res) => {
      if (res.success && res.data) {
        setDiscountThreshold(Number(res.data.discountOverrideThreshold ?? 20))
        setAllowNegativeStock(res.data.allowNegativeStock ?? false)
        setInclusivePricing(res.data.defaultPricingMode === 'inclusive')
      }
    })
  }, [])

  // Load Price Use types for each line's own selector — data-driven, not a
  // hardcoded list, since these are user-managed (Inventory > Price Use Types).
  // New cart lines default to WIP (Walk-In Price) — the only Price Use with
  // full price-list coverage today and the one a walk-in cash/installment
  // sale should use unless the cashier picks otherwise per line.
  useEffect(() => {
    getPosPriceUseTypes().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setPriceUseTypes(res.data)
      }
    })
  }, [])

  // Scenario 71 — the business's own reasons for a price override, for the
  // dropdown shown once any line is overridden.
  useEffect(() => {
    getPosOverrideReasons({ activeOnly: true }).then((res) => {
      if (res.success && Array.isArray(res.data)) setOverrideReasons(res.data)
    })
  }, [])

  // Clear a stale submit-time validation error as soon as the cart changes —
  // e.g. removing/swapping the line that triggered a cross-branch serial
  // rejection — instead of leaving the old message on screen until the next
  // submit attempt.
  useEffect(() => {
    setError('')
  }, [cart])

  // The typed serial is sent to the server after a short pause — Docket #94.
  useEffect(() => {
    const timer = setTimeout(() => setSerialSearchDebounced(serialSearchQuery.trim()), 300)
    return () => clearTimeout(timer)
  }, [serialSearchQuery])

  // Fetch serial numbers when the picker target or stage (primary/secondary)
  // changes, and again whenever the typed search settles. The endpoint pages at
  // 20, so matching a typed serial over that page alone never found the rest
  // (Docket #94) — the search is the server's. Clearing the box brings the
  // first page back. Docket #111: oldest first (longest in this branch), so the
  // unit that should go out next (FIFO) is always on screen, searches included.
  useEffect(() => {
    if (!serialPickerTarget) {
      serialOpenKeyRef.current = ''
      return
    }
    const opening = serialOpenKeyRef.current !== serialPickerKey
    serialOpenKeyRef.current = serialPickerKey
    if (opening) {
      serialListLoadedRef.current = false
      setSerialLoading(true)
      setSerialSearching(false)
      setSerialNumbers([])
      setSerialTotal(null)
      setSerialError('')
      setSerialSearchQuery('')
      setSerialSearchDebounced('')
      setSerialRequestStatus({})
      setExpandedBranch(null)
    } else if (serialSearchDebounced === serialRequestedQueryRef.current) {
      // Nothing new to ask — the in-flight (or shown) list already answers it.
      return
    } else {
      setSerialSearching(true)
    }
    const searched = opening ? '' : serialSearchDebounced
    serialRequestedQueryRef.current = searched
    const request = ++serialRequestRef.current
    getAvailableSerialNumbers(
      serialPickerTarget.itemId,
      stockBranchId ?? undefined,
      searched || undefined,
      { sort: 'oldest' }
    ).then((res) => {
      // A newer request (another search, or the picker reopened) owns the
      // list and clears the loading flags itself.
      if (request !== serialRequestRef.current) return
      if (res.success && Array.isArray(res.data)) {
        serialListLoadedRef.current = true
        setSerialNumbers(res.data)
        setSerialTotal(res.total ?? null)
      } else if (!serialListLoadedRef.current) {
        // A failed fetch (e.g. missing permission) must not look like
        // "zero serials in stock" — that's a data state, this is an error.
        // (A failed SEARCH over a list that did load keeps that list on
        // screen, still narrowed in the browser, rather than blanking it.)
        setSerialError(res.error || 'Failed to load serial numbers.')
      }
      setSerialLoading(false)
      setSerialSearching(false)
    })
  }, [serialPickerKey, serialSearchDebounced])

  // Read-only "also available elsewhere" lookup — purely informational, so a
  // failure here stays silent rather than surfacing as a picker-blocking
  // error the way the sellable fetch above does.
  useEffect(() => {
    setElsewhereLoaded(false)
    if (!serialPickerTarget) {
      setElsewhereSerials([])
      return
    }
    getCompanyWideSerialAvailability(serialPickerTarget.itemId, stockBranchId ?? undefined).then(
      (res) => {
        if (res.success && Array.isArray(res.data)) {
          setElsewhereSerials(res.data)
          setElsewhereLoaded(true)
        } else {
          setElsewhereSerials([])
        }
      }
    )
  }, [serialPickerTarget?.itemId, serialPickerStage, stockBranchId])

  // Restores a sale that was handed here DELIBERATELY: resumed from Parked
  // Sales, carried across by the credit-application detour, or a QMS tab.
  //
  // Wandering off the till and back does not restore anything — that cart
  // is gone, which is the behaviour the client asked to return to
  // (2026-09-19). Automatic persistence (a scheduled parked row, a pagehide
  // stash, a cart reappearing on its own) was removed with it: three
  // separate lost-customer bugs came out of mechanisms firing without the
  // cashier asking for them. Anything that survives a navigation now does
  // so because someone pressed a button.
  //
  // ONE effect owns this. It used to be two — a stash reader and a
  // ?customerId= reader — which raced: the stash resolved its customer
  // asynchronously and could land AFTER the query string had attached a
  // freshly created one, silently replacing it. The two also disagreed
  // about what a customer is: the query-string path attached a bare
  // {id, name} stub with no code, phone or loyalty context.
  //
  // Precedence is explicit: a customer named in the URL was just created
  // for THIS sale, so it wins over whatever the stash remembers. Either way
  // the full record is fetched, so both routes end up with the same object.
  const handoffConsumed = useRef(false)
  useEffect(() => {
    // Waits for the open-session list: a handoff is only honoured if the
    // session it was rung up under is still open, so a fresh shift never
    // inherits the last cashier's cart. Until the list arrives there is no
    // way to tell, so nothing is consumed yet.
    if (sessionsLoading) return
    if (handoffConsumed.current) return
    handoffConsumed.current = true

    const handoff = readCheckoutHandoff<CartLine>()
    // A handoff with no sessionId predates this rule (or was written with
    // no session selected) — honoured, since discarding it would lose a
    // cart for no stated reason.
    const belongsToAnOpenSession =
      !handoff?.sessionId || openSessions.some((os) => os.id === handoff.sessionId)
    if (handoff && !belongsToAnOpenSession) {
      clearCheckoutHandoff()
    }
    if (handoff && belongsToAnOpenSession) {
      if (Array.isArray(handoff.lines) && handoff.lines.length > 0) {
        setCart(handoff.lines)
        // Scenario 67 — restored once the customer below is re-selected.
        if (handoff.isXDeal) {
          pendingResumedXDealRef.current = { reference: handoff.xDealReference ?? '' }
          setPaymentMode('installment')
        }
        // Scenario 71 — the reason and note given for a price override.
        if (handoff.exceptionReasonId) setExceptionReasonId(handoff.exceptionReasonId)
        if (handoff.exceptionNote) setExceptionNote(handoff.exceptionNote)
        // Restored once the customer below is re-selected.
        if (handoff.creditApplicationWaived) pendingResumedWaiverRef.current = true
        if (handoff.creditApplicationOverridden) pendingResumedOverrideRef.current = true
      }
      // Scenario 64 item 28. Carried instead of lines, never alongside them —
      // the cart is derived below from the application's own approved items,
      // here at the till where price, tax and UoM actually resolve.
      if (handoff.creditApplicationId) {
        const restoredCart = Array.isArray(handoff.lines) && handoff.lines.length > 0
        if (restoredCart) {
          // The cart came back with the handoff — serials, quantities and
          // prices as the cashier left them. Rebuilding it from the
          // application's items would discard all of that and re-ask for a
          // serial already chosen, so only the picker selection is wanted.
          arrivalSelectRef.current = handoff.creditApplicationId
          setPaymentMode('installment')
        } else {
          setArrivingCreditApplication({
            id: handoff.creditApplicationId,
            applicationNumber: handoff.creditApplicationNumber,
            stage: 'fetching',
          })
        }
      }
      // Scenario 72 Part 6 — same shape as a credit application arrival: no
      // lines travel, the cart is built below from the DR itself.
      if (handoff.deliveryReceiptId) {
        setArrivingDr({ id: handoff.deliveryReceiptId, stage: 'fetching' })
      }
      // The booklet numbers, back as they were typed.
      if (handoff.deliveryReceiptNumber) {
        setDocumentType('delivery_receipt')
        setInvoiceNumberInput(handoff.deliveryReceiptNumber)
      } else if (handoff.salesInvoiceNumber) {
        setInvoiceNumberInput(handoff.salesInvoiceNumber)
      }
      if (handoff.paymentReferences?.length) {
        const refs = handoff.paymentReferences
        // By row order, and only onto rows that came back with the cart — a
        // reference belongs to the payment it was issued for, so it is never
        // applied to a row that did not exist when it was typed.
        setPayments((prev) =>
          prev.map((row, index) =>
            refs[index] && !row.referenceNumber ? { ...row, referenceNumber: refs[index] } : row
          )
        )
      }
      clearCheckoutHandoff()
    }

    const createdCustomerId = searchParams.get('customerId')
    const customerId = createdCustomerId ?? handoff?.customerId
    if (customerId) {
      getCustomerById(customerId).then((res) => {
        if (res.success && res.data) {
          void selectCustomer(res.data)
        } else if (createdCustomerId) {
          // The record exists — it was just saved — so a failed lookup is a
          // transport problem, not a missing customer. Fall back to the
          // name the form handed over so the sale still has someone on it
          // rather than silently losing them.
          void selectCustomer({
            id: createdCustomerId,
            name: searchParams.get('customerName') || 'Customer',
          })
        }
      })
    }
    // Clear the query string so a refresh doesn't re-attach.
    if (createdCustomerId) router.replace('/pos/checkout')

    const tabMeta = localStorage.getItem(POS_FROM_TAB_KEY)
    if (tabMeta) {
      try {
        const meta = JSON.parse(tabMeta) as {
          tabId: string
          tableId: string
          tableName: string
          posTransactionId?: string
        }
        setFromTab(meta)
      } catch {}
    }
    // Runs once, on the first render where the session list is known —
    // handoffConsumed guards re-entry. searchParams/router are read once,
    // on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionsLoading, openSessions])

  // Network detection
  useEffect(() => {
    setIsOffline(!navigator.onLine)
    const handleOffline = () => setIsOffline(true)
    const handleOnline = () => {
      setIsOffline(false)
      // auto-sync queued transactions
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY)
      if (!raw) return
      let queue: SyncTransactionItem[]
      try {
        queue = JSON.parse(raw)
      } catch {
        return
      }
      if (!queue.length) return
      setSyncingOffline(true)
      syncTransactions({ transactions: queue })
        .then((res) => {
          if (res.success && res.data) {
            localStorage.removeItem(OFFLINE_QUEUE_KEY)
            if (res.data.pendingManagerReview?.length) {
              setPendingManagerReview(res.data.pendingManagerReview)
            }
          }
        })
        .finally(() => setSyncingOffline(false))
    }
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [OFFLINE_QUEUE_KEY])

  // Debounced customer + employee search
  useEffect(() => {
    if (!customerSearch.trim()) {
      setCustomerResults([])
      setEmployeeResults([])
      setCustomerSearchOpen(false)
      return
    }
    if (customerTimer.current) clearTimeout(customerTimer.current)
    customerTimer.current = setTimeout(async () => {
      setSearchingCustomers(true)
      const res = await searchCustomersAndEmployees(customerSearch.trim())
      setCustomerResults(res.data?.customers ?? [])
      setEmployeeResults(res.data?.employees ?? [])
      setCustomerSearchOpen(true)
      setSearchingCustomers(false)
    }, 300)
    return () => {
      if (customerTimer.current) clearTimeout(customerTimer.current)
    }
  }, [customerSearch])

  // ─── Computed ─────────────────────────────────────────────────────────────

  const cartQtyMap = useMemo(
    () =>
      cart.reduce<Record<string, number>>((acc, l) => {
        acc[l.itemId] = (acc[l.itemId] ?? 0) + l.quantity
        return acc
      }, {}),
    [cart]
  )

  // Multiple units of the same serial-tracked item collapse into one cart
  // row (see addUnitOfItem) — everything else keeps one row per line, same
  // as before. Order preserved: a group's position is set by its first line.
  const displayGroups = useMemo(() => {
    const groups: CartLine[][] = []
    const indexByItemId = new Map<string, number>()
    for (const line of cart) {
      if (line.isSerialTracked && indexByItemId.has(line.itemId)) {
        groups[indexByItemId.get(line.itemId)!].push(line)
      } else {
        indexByItemId.set(line.itemId, groups.length)
        groups.push([line])
      }
    }
    return groups
  }, [cart])

  const cartSearchQuery = cartSearch.trim().toLowerCase()
  const visibleGroups = cartSearchQuery
    ? displayGroups.filter((group) =>
        group.some((l) =>
          [
            l.itemName,
            l.sku,
            l.brandName,
            l.categoryName,
            l.modelNumber,
            l.serialNumberLabel,
            l.secondarySerialNumberLabel,
          ].some((v) => v?.toLowerCase().includes(cartSearchQuery))
        )
      )
    : displayGroups
  const cartUnits = cart.reduce((sum, l) => sum + l.quantity, 0)
  const cartOverriddenCount = displayGroups.filter((g) => g[0].priceOverridden).length

  // Debounced (300ms, 3+ chars) — the instant client-side name/sku/barcode/
  // brand filter above keeps running regardless; this only adds serial hits
  // on top, since someone scanning/typing a serial has no reason to also
  // know the item's name.
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 3) {
      setSerialSearchResults([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      searchSerialsAcrossItems(q, stockBranchId ?? undefined).then((res) => {
        if (!cancelled && res.success && Array.isArray(res.data)) setSerialSearchResults(res.data)
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [searchQuery, stockBranchId])

  const displayItems = useMemo(() => {
    // A plain (non-serialized) bundle has no single sellable unit and stays
    // excluded; a serial-tracked bundle (e.g. a "Furniture Set") is sold and
    // registered as one unit like any other serialized item, so it's allowed
    // through here.
    const source = catalogItems.filter((item) => !item.isBundle || item.isSerialTracked)
    const q = searchQuery.trim().toLowerCase()
    let filtered = source
    if (q) {
      const serialMatchedItemIds = new Set(
        serialSearchResults.map((s) => s.item?.id).filter((id): id is string => !!id)
      )
      filtered = source.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.sku?.toLowerCase().includes(q) ||
          item.barcode?.toLowerCase().includes(q) ||
          item.brandName?.toLowerCase().includes(q) ||
          serialMatchedItemIds.has(item.id)
      )
    }
    // In-stock items first, out-of-stock after — the browsable catalog should
    // lead with what's actually sellable right now. Within each stock group,
    // priced items still sort before unpriced parts (needing a manager
    // override) so they don't interrupt the browsable, sellable catalog.
    return [...filtered].sort((a, b) => {
      const stockDelta = ((a.stockQty ?? 0) > 0 ? 0 : 1) - ((b.stockQty ?? 0) > 0 ? 0 : 1)
      if (stockDelta !== 0) return stockDelta
      return (a.price > 0 ? 0 : 1) - (b.price > 0 ? 0 : 1)
    })
  }, [catalogItems, searchQuery, serialSearchResults])

  const rawSubtotal = cart.reduce((s, l) => s + lineTotal(l), 0)

  const { vatExclSubtotalForBackend, additiveTax, taxTotal } = computePricingTotals({
    cart,
    rawSubtotal,
    inclusivePricing,
    activeTaxRate,
    isTaxExempt,
  })

  // Branch price overrides can give individual lines their own tax rate, so a
  // cart can legitimately mix rates — the summary line below reflects that
  // instead of always naming the tenant-wide default.
  const distinctLineTaxRates = Array.from(
    new Set(
      cart.map((l) => resolveLineTaxRate(l, activeTaxRate)).filter((r): r is number => r != null)
    )
  )
  const hasMixedTaxRates = distinctLineTaxRates.length > 1
  const uniformLineTaxRate = distinctLineTaxRates.length === 1 ? distinctLineTaxRates[0] : null

  const promoDiscount = promoResult?.valid ? (promoResult.discountAmount ?? 0) : 0

  // additiveTax is 0 for lines whose tax is already baked into unitPrice
  // (inclusive), and the real per-line tax for lines that still need it added
  // on top (exclusive) — correct for carts that mix both, not just carts that
  // uniformly match the tenant's global pricing-mode default.
  // Exempt: the VAT-exclusive base IS the price, so Subtotal and Total both
  // drop by the embedded tax. Using rawSubtotal here left the total showing
  // the VAT-inclusive figure while the Tax Exempt row read "—", so flipping
  // the toggle appeared to do nothing.
  const subtotal = isTaxExempt ? vatExclSubtotalForBackend : rawSubtotal + additiveTax

  const totalAmount = Math.max(0, Math.round((subtotal - promoDiscount) * 100) / 100)

  // ─── Per-line mode groupings ────────────────────────────────────────────
  // A cart can mix cash/installment lines (charge is no longer selectable,
  // kept only as a possible value on historical lines). cash is the default
  // for any line that hasn't explicitly picked installment.
  const cashCartLines = cart.filter((l) => (l.invoiceType ?? 'cash') === 'cash')
  const chargeCartLines = cart.filter((l) => l.invoiceType === 'charge')
  const installmentCartLines = cart.filter((l) => l.invoiceType === 'installment')
  // TPF: an outside financing company funds the balance at time of sale, so
  // it's collectible now (like cash) rather than through a local schedule —
  // but the customer's own down payment is still collected here first.
  const tpfInstallmentCartLines = installmentCartLines.filter(
    (l) => l.installmentProvider === 'tpf'
  )
  const inhouseInstallmentCartLines = installmentCartLines.filter(
    (l) => l.installmentProvider !== 'tpf'
  )
  // The FMI date field starts the schedule of every in-house line that is not a
  // typed plan (a typed plan has its own first due date), so it only has
  // something to say while one is in the cart.
  const fmiDateApplies = inhouseInstallmentCartLines.some((l) => !l.manualPlan)
  const fmiDateError = fmiDateApplies ? fmiDateProblem(fmiDateInput) : null

  /**
   * The picker used to list every approved, unconsumed application for the
   * customer, regardless of what is in the cart — so a cashier could pick one
   * that TransactionsService.validateAndPrepare() is certain to reject, and
   * only find out at submit. The rule there is an EXACT match: every approved
   * item must be an installment line, and no installment line may sit outside
   * the application.
   *
   * Mismatched applications are labelled rather than hidden: a cashier who
   * knows the customer has an approved application needs to see that it
   * exists and why it cannot be used here, not an empty list. Usable ones are
   * listed first so the common case stays a single glance.
   */
  // How many of this customer's approved applications actually fit the cart.
  // Zero is a different situation from "none exist": the cashier has
  // applications but none usable here, so raising one is the way forward
  // rather than picking from a list where every row is marked as not matching.
  const matchingCreditApplications = (() => {
    const cartItemIds = new Set(inhouseInstallmentCartLines.map((l) => l.itemId))
    if (cartItemIds.size === 0) return []
    return approvedCreditApplications.filter((a) => {
      const appItemIds = new Set(a.items.map((i) => i.itemId))
      return (
        appItemIds.size === cartItemIds.size && [...appItemIds].every((id) => cartItemIds.has(id))
      )
    })
  })()
  const matchingCreditApplicationCount = matchingCreditApplications.length

  const creditApplicationOptions = (() => {
    const cartItemIds = new Set(inhouseInstallmentCartLines.map((l) => l.itemId))
    const decorated = approvedCreditApplications.map((a) => {
      const appItemIds = new Set(a.items.map((i) => i.itemId))
      const matches =
        cartItemIds.size > 0 &&
        appItemIds.size === cartItemIds.size &&
        [...appItemIds].every((id) => cartItemIds.has(id))
      const scope = a.items.map((i) => i.itemName).join(', ')
      const amount = a.requestedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })
      return {
        matches,
        value: a.id,
        label: `${a.applicationNumber} · ${scope} · ₱${amount}${
          matches ? '' : ' — does not match this cart'
        }`,
      }
    })
    return [...decorated.filter((o) => o.matches), ...decorated.filter((o) => !o.matches)].map(
      ({ value, label }) => ({ value, label })
    )
  })()
  // An institution (a private company or a government office alike, Docket
  // #117) skips the credit application requirement entirely — an individual
  // customer still needs one for every installment sale.
  const isInstitutionalCustomer = selectedCustomer?.customerType === 'business'
  // It may still use one it has, when that covers this cart. One for other items
  // is picked by itself when it is the only one on file; sending it would have
  // the sale refused over an application it does not need.
  const institutionUsesApplication = isInstitutionalCustomer && matchingCreditApplicationCount > 0
  const saleCreditApplicationId =
    isInstitutionalCustomer && !matchingCreditApplications.some((a) => a.id === creditApplicationId)
      ? ''
      : creditApplicationId
  // Scenario 60 — an employee-tagged customer can waive the down-payment
  // floor and the credit-application requirement the same way an
  // institutional customer already does, but only once the cashier
  // explicitly checks the box below (employeeApplianceLoanChecked) rather
  // than automatically on every sale to that customer.
  const isEmployeeCustomer = selectedCustomer?.customerType === 'employee'
  const employeeApplianceLoanActive = isEmployeeCustomer && employeeApplianceLoanChecked
  const xDealActive = !!selectedCustomer && xDealChecked
  // Neither needs a credit application, and neither has the 10% down-payment
  // floor: an Employee Appliance Loan's down payment is optional (Chloe,
  // development) and so is an X-Deal's cash portion (Scenario 68).
  // Scenario 71 — a credit application can be waived on an ordinary in-house
  // installment sale; an X-Deal, an Employee Appliance Loan and an
  // institution already need none, so there is nothing to waive for them.
  const canWaiveCreditApplication =
    !!selectedCustomer &&
    inhouseInstallmentCartLines.length > 0 &&
    !employeeApplianceLoanActive &&
    !xDealActive &&
    !isInstitutionalCustomer
  const creditApplicationWaivedActive = creditApplicationWaived && canWaiveCreditApplication
  // Scenario 71 — overriding needs the same conditions as waiving (there has to be an
  // in-house installment line to attach an application to, and a customer who needs one).
  const creditApplicationOverriddenActive =
    creditApplicationOverridden && canWaiveCreditApplication && !creditApplicationWaived
  const skipsCreditApplication =
    employeeApplianceLoanActive || xDealActive || creditApplicationWaivedActive
  const skipsCreditApplicationLabel = xDealActive ? 'X-Deal' : 'Employee Appliance Loan'
  const downPaymentWaived = employeeApplianceLoanActive || xDealActive
  // Nothing is forced to ₱0 any more: an X-Deal's part paid now is its cash
  // portion (Scenario 68), typed by the cashier like an Employee Appliance
  // Loan's optional down payment.
  const downPaymentZeroed = false
  // No rate-card figure either — the cashier's amount stands.
  const downPaymentFree = employeeApplianceLoanActive || xDealActive
  // Nov UAT — an in-house plan may also take ₱0 down when one of ITS items'
  // prices was overridden (not some other line's — overriding a cash
  // accessory must not unlock ₱0 down on the financed unit), or for a business
  // customer. The backend allows the same.
  const inhouseZeroDownAllowed =
    selectedCustomer?.customerType === 'business' ||
    inhouseInstallmentCartLines.some((l) => l.priceOverridden)
  // An Employee Appliance Loan's down payment only counts once typed
  // explicitly (the term pick's auto-fill, marked by
  // downPaymentAutoForPriceListItemId, is ignored for it). An X-Deal never
  // gets that auto-fill — ticking it clears the marker and the term pick
  // skips it.
  const lineDownPayment = (l: CartLine): number => {
    if (downPaymentZeroed) return 0
    if (employeeApplianceLoanActive && l.downPaymentAutoForPriceListItemId !== undefined) return 0
    return parseFloat(l.downPaymentInput ?? '0') || 0
  }
  const xDealDownPaymentTotal = xDealActive
    ? Math.round(
        cart
          .filter((l) => l.invoiceType === 'installment' && l.installmentProvider !== 'tpf')
          .reduce((s, l) => s + lineDownPayment(l), 0) * 100
      ) / 100
    : 0

  // ─── One installment plan per cart ─────────────────────────────────────────
  //
  // An installment sale is ONE plan (2026-10-28): one provider (Inhouse or TPF),
  // one term, one down payment and one ledger, whatever the number of items.
  // The cart still carries those fields on every line — the server adds the
  // lines up into the one schedule — so everything below treats every
  // installment line alike: a control writes to all of them, and a line added
  // later adopts the plan (see the effect further down).

  /** What a line's down payment starts as: its price-list figure, else the 10%
   * default. Only a starting point — the cashier may type any amount. */
  const defaultLineDownPayment = (l: CartLine): number =>
    l.priceListDownPayment != null
      ? Math.round(Number(l.priceListDownPayment) * l.quantity * 100) / 100
      : Math.ceil(
          effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) *
            l.quantity *
            DOWN_PAYMENT_FLOOR_RATE
        )

  const planLineIds = installmentCartLines.map((l) => l.lineId)
  const planProvider: InstallmentProvider =
    installmentCartLines[0]?.installmentProvider ?? 'inhouse'
  const planIsTpf = planProvider === 'tpf'
  /** The plan's one term — the same on every in-house line. */
  const planTermId = inhouseInstallmentCartLines.find((l) => !l.manualPlan)?.financingTermId ?? ''
  /** The plan is one the cashier typed (Scenario 71) rather than a Financing Term's. */
  const planTyped = !planIsTpf && inhouseInstallmentCartLines.some((l) => l.manualPlan)
  const planRows: DpRow[] = displayGroups
    .filter((g) => g[0].invoiceType === 'installment')
    .map((g) => ({
      lineIds: g.map((x) => x.lineId),
      amount: g.reduce(
        (sum, x) =>
          sum + effectiveUnitPrice(x, activeTaxRate, inclusivePricing, isTaxExempt) * x.quantity,
        0
      ),
      fixedPerLine: null,
    }))
  /** What all of the plan's items cost — the most its down payment can be. */
  const planSaleAmount = Math.round(planRows.reduce((sum, r) => sum + r.amount, 0) * 100) / 100
  /** The plan's one down payment: the lines' shares added up. */
  const planDownPayment =
    Math.round(installmentCartLines.reduce((s, l) => s + lineDownPayment(l), 0) * 100) / 100
  const planDefaultDownPayment = installmentCartLines.reduce(
    (s, l) => s + defaultLineDownPayment(l),
    0
  )
  // Whether anything is paid at this register for the plan. A plan with no
  // down payment (an in-house one may take none) has nothing to tender, which
  // is how an X-Deal with nothing paid now already behaves.
  const dpCollectsNothing = installmentCartLines.length > 0 && planDownPayment <= 0

  // The price list works out each item's monthly from its own down payment. The
  // plan takes its monthly from the price list only while every item is on it
  // for this term AND the down payment is still the one the list was worked out
  // from — change the down payment and the term's factor rate prices the plan
  // instead (the server decides the same way; see createAndPostInstallmentPlan).
  const planOnCard =
    !planIsTpf &&
    !planTyped &&
    inhouseInstallmentCartLines.length > 0 &&
    inhouseInstallmentCartLines.every((l) => lineCardDownPayment(l) != null)
  const planCardDownPayment = planOnCard
    ? Math.round(
        inhouseInstallmentCartLines.reduce((s, l) => s + lineCardDownPayment(l)!, 0) * 100
      ) / 100
    : null
  const planDownPaymentIsCards =
    planCardDownPayment != null &&
    Math.abs(planDownPayment - planCardDownPayment) <= DOWN_PAYMENT_FLOOR_TOLERANCE
  const planUsesCardMonthly = employeeApplianceLoanActive
    ? planDownPayment <= 0
    : xDealActive || (planOnCard && planDownPaymentIsCards)
  /** The price list would price this plan, but the down payment was changed. */
  const planCardOverridden = planOnCard && !planDownPaymentIsCards && !downPaymentFree

  // A credit application is the DEFAULT for the plan's term and down payment, not
  // a rule: once the cashier has changed one of them at the till, the till's figure
  // stands and no later application of the application's terms (it landing, an item
  // added, a restored cart) puts it back. Picking an application from the list is
  // the cashier asking for ITS terms, so that starts over. Tracked per field —
  // changing the down payment says nothing about the term.
  const posEditedRef = useRef({ term: false, dp: false })

  /** Shares a typed down payment across the plan's items. A figure that cannot be
   * shared (more than the items cost) changes nothing — the box says why. */
  function setPlanDownPayment(total: number) {
    const split = splitDownPayment(planRows, total, { allowZero: true })
    if (!split.ok) return
    // Leaving the box as it was (a click in and out) is not an edit.
    const changed = Math.abs(total - planDownPayment) > 0.004
    if (changed) posEditedRef.current.dp = true
    setCart((prev) =>
      prev.map((l) =>
        split.byLine.has(l.lineId)
          ? {
              ...l,
              downPaymentInput: split.byLine.get(l.lineId)!.toFixed(2),
              // An explicit entry — no later Price Use change may recompute it.
              downPaymentAutoForPriceListItemId: undefined,
              ...(changed && { tillDownPayment: true }),
            }
          : l
      )
    )
  }

  /** The plan's own figures: its items' previews added up. */
  const planPreview = sumPreviews(installmentCartLines.map((l) => installmentPreviews[l.lineId]))
  const planPreviewLoading = installmentCartLines.some((l) => installmentPreviewLoading[l.lineId])
  const planPreviewError =
    installmentCartLines.map((l) => installmentPreviewErrors[l.lineId]).find(Boolean) ?? null
  /** Where the down payment on show came from. */
  const planDpBadge = (() => {
    if (Math.abs(planDownPayment - planDefaultDownPayment) > DOWN_PAYMENT_FLOOR_TOLERANCE) {
      return 'Changed'
    }
    const priced = installmentCartLines.filter((l) => l.priceListDownPayment != null).length
    if (priced === installmentCartLines.length) return 'Rate card'
    if (priced === 0) return `${DOWN_PAYMENT_FLOOR_LABEL} default`
    return 'Rate card + default'
  })()

  /** The plan's one down payment box. A TPF sale may take 0; an in-house plan
   * only with a price override or for a business customer (Oct 29 UAT POS-11,
   * Nov UAT). An X-Deal's is the cash portion and an Employee
   * Appliance Loan's is optional — their own wording, the same single figure. */
  function renderPlanDownPayment() {
    if (xDealActive) {
      // Scenario 68 — the part paid now, if any.
      return (
        <div data-testid="x-deal-down-payment">
          <PlanDownPaymentField
            total={planDownPayment}
            max={planSaleAmount}
            allowZero
            blankWhenZero
            title="Cash portion"
            ariaLabel="X-Deal cash portion"
            placeholder="0.00"
            badge="X-Deal · optional"
            hint={
              planDownPayment > 0
                ? `Paid now at this counter. The rest, ${fmt(
                    Math.max(0, planSaleAmount - planDownPayment)
                  )}, is cleared by the X-Deal credit memo when the sale is approved.`
                : 'The X-Deal credit memo clears the whole sale when it is approved.'
            }
            onCommit={setPlanDownPayment}
          />
        </div>
      )
    }
    if (employeeApplianceLoanActive) {
      return (
        <PlanDownPaymentField
          total={planDownPayment}
          max={planSaleAmount}
          allowZero
          blankWhenZero
          placeholder="Down payment (optional)"
          badge="Employee loan · optional"
          hint={`Optional — leave blank for no down payment. No more than ${fmt(planSaleAmount)}.`}
          onCommit={setPlanDownPayment}
        />
      )
    }
    return (
      <PlanDownPaymentField
        total={planDownPayment}
        max={planSaleAmount}
        allowZero={planProvider === 'tpf' || inhouseZeroDownAllowed}
        badge={planDpBadge}
        hint={
          installmentCartLines.length > 1
            ? `One down payment for these ${installmentCartLines.length} items, shared out by price.`
            : undefined
        }
        onCommit={setPlanDownPayment}
      />
    )
  }

  const hasChargeOrInstallmentLine = chargeCartLines.length > 0 || installmentCartLines.length > 0
  // Cash and Debit-Credit Card both set invoiceType: 'cash' on every line —
  // Installment is the only value that routes to the separate financing
  // path. Derived from the one transaction-wide paymentMode, not per line.
  const cartInvoiceMode: 'cash' | 'installment' =
    paymentMode === 'installment' ? 'installment' : 'cash'
  // Scenario 37 — whether the cash bucket's one tender method (paymentMode,
  // set via the transaction-wide Payment Mode toggle — there's no per-item
  // choice anymore) is Credit Card. One card swipe covers whatever's being
  // paid by card in this sale, so the Card Acquirer/Straight-Installment/Term
  // fields render once, not per line. An X-Deal with nothing paid now has no
  // down payment to take, so a cash/card choice made before ticking it is
  // kept (unticking restores it) but not acted on until a down payment is.
  const hasCreditCardLine =
    (cashCartLines.length > 0 && paymentMode !== 'installment' && cashSubMode === 'card') ||
    (installmentCartLines.length > 0 &&
      !dpCollectsNothing &&
      installmentPaymentMethod === 'credit_card')
  // Same for Cash's own sub-choice (Cash on Hand/Bank Transfer/QR). Also
  // covers the down payment's cash tendering now that it shares this pool —
  // cash-lines and installment-lines never coexist in one cart, so only one
  // of the two OR branches is ever true.
  const hasCashLine =
    (cashCartLines.length > 0 && paymentMode !== 'installment') ||
    (installmentCartLines.length > 0 && !dpCollectsNothing && installmentPaymentMethod === 'cash')

  // What's actually collectible at POS right now: cash-mode lines' full
  // value (net of promo discount, prorated by the cash lines' share of the
  // cart — for an all-cash cart that share is 1, so this reduces to exactly
  // the old subtotal-minus-discount total) plus every installment line's
  // own down payment. Charge-mode lines are excluded entirely (billed later
  // via AR) and an installment line's financed remainder is excluded too
  // (billed via its own schedule).
  const cashLinesGross =
    Math.round(
      cashCartLines.reduce(
        (s, l) =>
          s + effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity,
        0
      ) * 100
    ) / 100
  const cashShareOfPromo = subtotal > 0 ? Math.min(1, cashLinesGross / subtotal) * promoDiscount : 0
  const cashLinesTotal = Math.max(0, Math.round((cashLinesGross - cashShareOfPromo) * 100) / 100)
  // TPF lines are collectible in full right now — but split across two
  // payers: the customer hands over the down payment at the register, the
  // financier funds the balance. tpfLinesTotal below is the gross of both.
  const tpfLinesGross =
    Math.round(
      tpfInstallmentCartLines.reduce(
        (s, l) =>
          s + effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity,
        0
      ) * 100
    ) / 100
  const tpfShareOfPromo = subtotal > 0 ? Math.min(1, tpfLinesGross / subtotal) * promoDiscount : 0
  const tpfLinesTotal = Math.max(0, Math.round((tpfLinesGross - tpfShareOfPromo) * 100) / 100)
  // Scenario 60 — both totals collapse to 0 for an Employee Appliance
  // Loan, overriding whatever's left in downPaymentInput from before the
  // checkbox was checked; nothing is collected at the register for it.
  const installmentDownPaymentsTotal =
    Math.round(inhouseInstallmentCartLines.reduce((s, l) => s + lineDownPayment(l), 0) * 100) / 100
  const tpfDownPaymentsTotal =
    Math.round(tpfInstallmentCartLines.reduce((s, l) => s + lineDownPayment(l), 0) * 100) / 100
  // Every down payment being collected at this register, whoever carries the
  // balance afterwards — inhouse and TPF share one tender method and one
  // pool, so the toggle labels itself with the combined figure.
  const allDownPaymentsTotal =
    Math.round((installmentDownPaymentsTotal + tpfDownPaymentsTotal) * 100) / 100
  // A cart that's nothing BUT TPF lines is the one case the backend records
  // the financier's own settlement for by itself, at create time (see
  // transactions.service.ts's pure-TPF block) — so the register must collect
  // only the down payment here, or the financed half lands twice. A cart
  // that mixes TPF with cash/inhouse lines gets no such backend row, so it
  // keeps tendering the full TPF amount exactly as it always has.
  // A freebie or tie-up (Nov UAT #28) is a ₱0 cash line with nothing to
  // collect, so it doesn't stop a TPF sale from being pure — the backend's own
  // pure-TPF check ignores cash lines too. Pilot (Caravan): a TPF sale with a
  // freebie asked for the full sale instead of the down payment + delivery.
  const isPureTpfCart =
    tpfInstallmentCartLines.length > 0 &&
    cashCartLines.every((l) => l.promoTag) &&
    chargeCartLines.length === 0 &&
    inhouseInstallmentCartLines.length === 0
  const tpfCollectedAtRegister = isPureTpfCart ? tpfDownPaymentsTotal : tpfLinesTotal

  // The down payment is tendered through this same Total pool — one CR
  // Number, one payment method, one balance. It's split back out only when
  // posting against each installment schedule at submit time (see
  // regularTenderTarget in handleConfirm), not in the UI.
  // Docket NIG #121 — withholding is for a cash or in-house installment sale to
  // a business customer, made online (the same cases the server accepts). What
  // the customer withholds is not handed over, so it comes off what is
  // collected here — the down payment on an installment sale; the invoice total
  // (totalAmount) stays gross. withheldTotal is 0 while the card is off,
  // ineligible, or has a problem to fix.
  const whtEligible = withholdingEligible({
    saleMode,
    customerType: selectedCustomer?.customerType,
    cartLineModes: cart.map((l) => l.invoiceType),
    hasTpfLine: tpfInstallmentCartLines.length > 0,
    xDeal: xDealActive,
    employeeApplianceLoan: employeeApplianceLoanActive,
    alreadyCreated: !!fromTab?.posTransactionId,
    offline: isOffline,
  })
  const whtVatInTotal = subtotal > 0 ? round2Wht((taxTotal * totalAmount) / subtotal) : 0
  const whtDefaultBase = defaultWithholdingBase(totalAmount, whtVatInTotal, isTaxExempt)
  const whtActive = whtEligible && hasWht
  const whtResolved = whtActive
    ? resolveWithholdings(whtRows, totalAmount, whtDefaultBase)
    : { entries: [], withheld: 0, issues: [] as string[] }
  // The card is cleared the moment the sale stops qualifying — the customer
  // switched to a non-business one, a line went to charge or a financing
  // partner, an X-Deal was ticked — so nothing withheld is carried onto a sale
  // that cannot take it.
  useEffect(() => {
    if (!whtEligible && (hasWht || whtRows.length > 0)) {
      setHasWht(false)
      setWhtRows([])
    }
  }, [whtEligible, hasWht, whtRows.length])
  const updateWhtRow = (key: number, patch: Partial<WithholdingRow>) =>
    setWhtRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  // Docket NIG #123 — a VIP coupon is not handed over: it comes off the cash
  // lines, else the in-house down payment. The sale total stays as it is.
  const vipEligible =
    saleMode === 'sale' &&
    !isOffline &&
    !xDealActive &&
    !employeeApplianceLoanActive &&
    tpfInstallmentCartLines.length === 0 &&
    !fromTab?.posTransactionId &&
    cart.length > 0 &&
    !!selectedCustomer
  // A coupon is one customer's: another customer never inherits it.
  const appliedCoupon =
    vipEligible && vipCoupon?.customerId === selectedCustomer?.id ? vipCoupon : null
  const couponTarget = appliedCoupon
    ? checkoutCouponTarget(appliedCoupon, {
        total: totalAmount,
        // Withholding only comes off the cash lines when they cover it (see
        // placeWithholding); otherwise they are all there for the coupon.
        cashDue:
          inhouseInstallmentCartLines.length === 0 || cashLinesTotal > whtResolved.withheld
            ? Math.round((cashLinesTotal - whtResolved.withheld) * 100) / 100
            : cashLinesTotal,
        downPayment: installmentDownPaymentsTotal,
      })
    : null
  const couponProblem = couponTarget && 'problem' in couponTarget ? couponTarget.problem : null
  const couponUse = couponTarget && 'usage' in couponTarget ? couponTarget : null
  const couponOnCash = couponUse?.usage === 'cash_sale' ? couponUse.amount : 0
  const couponOnDownPayment = couponUse?.usage === 'down_payment' ? couponUse.amount : 0
  const couponTotal = couponOnCash + couponOnDownPayment
  // Docket NIG #121 — after the coupon, which takes its share first.
  const whtPlacement = placeWithholding({
    withheld: whtResolved.withheld,
    cashDue: cashLinesTotal - couponOnCash,
    downPayment: installmentDownPaymentsTotal - couponOnDownPayment,
    hasInstallment: inhouseInstallmentCartLines.length > 0,
  })
  const withheldTotal = whtResolved.withheld
  // What comes off the money collected today: nothing when the tax went to the
  // monthly dues instead.
  const withheldToday = whtPlacement.onCash + whtPlacement.onDownPayment
  const regularTenderTarget =
    Math.round(
      (cashLinesTotal - whtPlacement.onCash - couponOnCash + tpfCollectedAtRegister) * 100
    ) / 100
  const tenderTarget =
    Math.round(
      (regularTenderTarget +
        installmentDownPaymentsTotal -
        couponOnDownPayment -
        whtPlacement.onDownPayment) *
        100
    ) / 100

  // Docket NIG #104 — the customer's deposit, applied, pays what is due now
  // (a cash sale's total, an in-house plan's down payment) up to that and no
  // more; the cash/card rows only cover what is left (payTarget). Not on a TPF
  // or X-Deal cart, in reserve mode or offline. "Total due now" stays the
  // sale's own figure.
  const depositEligible =
    saleMode === 'sale' &&
    !isOffline &&
    !xDealActive &&
    tpfInstallmentCartLines.length === 0 &&
    !!selectedCustomer &&
    tenderTarget > 0
  // Why the deposit box shows but no Apply button will: said in the box, so
  // the cashier doesn't go looking for it. An empty cart says nothing yet.
  const depositBlockedReason = xDealActive
    ? "Can't be used on an X-Deal sale."
    : tpfInstallmentCartLines.length > 0
      ? "Can't be used on a TPF sale."
      : cart.length > 0 && tenderTarget <= 0
        ? "Nothing is due at checkout on this sale, so it can't be used here."
        : null
  const depositBranches = customerDeposit?.branches ?? []
  const usableDeposits = depositBranchId
    ? depositBranches.filter((b) => b.branchId === depositBranchId)
    : depositBranches
  const depositAvailable =
    Math.round(usableDeposits.reduce((sum, b) => sum + b.available, 0) * 100) / 100
  const depositOldestDate = usableDeposits[0]?.oldestDate ?? null
  const depositCap = depositEligible
    ? Math.round(Math.min(depositAvailable, tenderTarget) * 100) / 100
    : 0
  const depositUsed = depositOn ? depositCap : 0
  const payTarget = Math.round((tenderTarget - depositUsed) * 100) / 100
  const depositCoversAll = depositUsed > 0 && payTarget <= 0.009
  // The mockup's wording: a down payment when the cart has no cash lines.
  const depositPaysDownPayment =
    inhouseInstallmentCartLines.length > 0 && cashCartLines.length === 0

  // CR Number (collection receipt) is optional, a down payment's included
  // (Oct 29 UAT POS-14). A payment's own reference stays required where it
  // can't go through without one: QR / Billers / etc. (or whatever the
  // method's own config says).
  const saleHasDownPayment = allDownPaymentsTotal > 0
  const crIsRequired = (p: PaymentRow) =>
    !noReference(p) && (REF_METHODS.includes(p.method) || p.refRequired === true)

  // Scenario 66 — the delivery fee as entered (0 while blank or not yet a
  // valid amount).
  const deliveryFeeAmount = delivery.enabled ? (parseDeliveryFee(delivery.fee) ?? 0) : 0
  // Scenario 70 — the fee is paid with its own tender (the Delivery section's
  // Paid with) and recorded on its own CR; the invoice and journal entries
  // carry the sale alone. The two Totals (Order Summary and the block above
  // Confirm) list Amount + Delivery fee, so the cashier sees everything the
  // customer hands over at a glance.
  const totalWithDeliveryFee = Math.round((totalAmount + deliveryFeeAmount) * 100) / 100
  const tenderTargetWithDeliveryFee = Math.round((tenderTarget + deliveryFeeAmount) * 100) / 100

  // The first row follows Item Payment Mode: a Check there is not cash on hand.
  const firstRowIsCheck = hasCashLine && cashSubMode === 'check'

  // Pilot (Caravan) — a delivery fee paid in cash is handed over in the same
  // breath as the sale's cash, so the payment box counts it: Use exact, the
  // Amount received, "Still to collect" and the Change all measure sale + fee.
  // It is the box's figure only. At Confirm the fee comes back off the cash
  // rows, so the sale's payments still total the sale alone and the fee is
  // recorded on its own CR, as before. A fee paid any other way (card, GCash,
  // transfer, ...) is not cash at the counter, and a sale paid with no cash at
  // all has nothing to take the fee out of: the box stays the sale's own figure.
  const feeInPaymentBox =
    saleMode === 'sale' &&
    !isOffline &&
    payTarget > 0 &&
    deliveryFeeAmount > 0 &&
    delivery.tender === 'cash_on_hand' &&
    payments.some((p) => canGiveChange(p, firstRowIsCheck))
      ? deliveryFeeAmount
      : 0
  const paymentBoxTarget = Math.round((payTarget + feeInPaymentBox) * 100) / 100

  const totalPaid = Math.round(payments.reduce((s, p) => s + (p.amount || 0), 0) * 100) / 100
  const balance = Math.max(0, Math.round((paymentBoxTarget - totalPaid) * 100) / 100)
  const change =
    totalPaid > paymentBoxTarget ? Math.round((totalPaid - paymentBoxTarget) * 100) / 100 : 0

  // ─── Mixed payment ──────────────────────────────────────────────────────────
  // One sale can be tendered with several methods. Not on an X-Deal or a
  // pure-TPF cart: their down payment is recorded inside the create request,
  // under the one method Item Payment Mode describes.
  const mixedPaymentAllowed =
    saleMode === 'sale' && !isOffline && !xDealActive && !isPureTpfCart && payTarget > 0
  const mixedPaymentActive = saleMode === 'sale' && payments.length > 1
  const tenderChoices = availableTenders(enabledPaymentMethods)
  const firstRowTender: DeliveryFeeTender = (() => {
    const m = payments[0]?.method ?? preferredPaymentMethodKey() ?? 'cash'
    if (m === 'card') return 'card'
    if (m === 'bank_transfer') return 'bank_transfer'
    if (m === 'qr') return cashSubMode === 'gcash' || cashSubMode === 'billers' ? cashSubMode : 'qr'
    return firstRowIsCheck ? 'check' : 'cash_on_hand'
  })()
  const noReference = (p: PaymentRow) =>
    takesNoReference(p, p === payments[0] ? firstRowTender : undefined)
  // ─── CR Number / reference ────────────────────────────────────────────────
  // A CR Number exists only where there is a down payment (installment / TPF):
  // ONE for the whole transaction, held on the first payment row and stamped on
  // every payment. A sale without one shows no CR at all; its QR/GCash/Billers,
  // card and bank-transfer payments each ask for their own reference number.
  const saleCr = (payments[0]?.referenceNumber ?? '').trim()
  const rowShowsReference = (p: PaymentRow) =>
    !saleHasDownPayment &&
    !noReference(p) &&
    (REF_METHODS.includes(p.method) || p.refRequired === true || !!p.refFieldLabel)
  const effectiveReference = (p: PaymentRow) =>
    saleHasDownPayment ? saleCr : rowShowsReference(p) ? p.referenceNumber.trim() : ''
  const referenceLabelFor = (p: PaymentRow, i: number) =>
    p.refFieldLabel ??
    `${DELIVERY_FEE_TENDER_LABELS[p.tender ?? (i === 0 ? firstRowTender : 'cash_on_hand')]} reference`
  const paymentIssues = mixedPaymentActive
    ? mixedPaymentIssues({
        payments,
        tenderTarget: payTarget,
        balance,
        transactionCr: saleHasDownPayment,
        reference: (p, i) => ({
          shown: rowShowsReference(p),
          required: crIsRequired(p),
          label: referenceLabelFor(p, i),
        }),
        firstRowIsCheck,
        firstRowCheckNumber: checkNumber,
        firstRowMissingTerm:
          payments[0]?.method === 'card' &&
          !payments[0].tender &&
          cardTxnMode === 'installment' &&
          !cardInstallmentTerm,
        fmt,
      })
    : []
  const shownPaymentIssues = showPaymentIssues ? paymentIssues : []

  // Nov UAT #28 — which steps of the sale are filled in: the tick on each card
  // and the chips above them.
  const serialsMissingOnCart = cart.some(
    (l) =>
      (l.isSerialTracked && !l.serialNumberId) ||
      (l.requiresSecondarySerial && !l.secondarySerialNumberId)
  )
  const documentDone = invoiceNumberInput.trim() !== ''
  const whoDone = !!selectedCustomer && (saleMode !== 'sale' || !!sellingAgentId)
  const itemsDone = cart.length > 0 && cart.every((l) => l.priceResolved) && !serialsMissingOnCart
  const paymentDone =
    cart.length > 0 && (saleMode === 'reserve' || (balance <= 0.009 && paymentIssues.length === 0))
  const checkoutSteps: CheckoutStep[] = [
    ...(saleMode === 'sale'
      ? [{ id: 'checkout-document', label: 'Document', done: documentDone }]
      : []),
    { id: 'checkout-who', label: 'Who', done: whoDone },
    { id: 'checkout-items', label: 'Items', done: itemsDone },
    { id: 'checkout-payment', label: 'Payment', done: paymentDone },
  ]
  const crInvalid = shownPaymentIssues.some((i) => i.row === null && i.field === 'reference')
  const invalidFieldsOfRow = (row: number): ReadonlySet<PaymentIssueField> =>
    new Set(
      shownPaymentIssues
        .filter((i) => i.row === row && i.field !== 'balance')
        .map((i) => i.field as PaymentIssueField)
    )

  // Reserve mode has no tax/promo concept — SkuReservationsService values a
  // reservation as a flat item.sellingPrice × quantity, so the deposit cap
  // and "remaining at fulfilment" figure must track that instead of the
  // shared VAT/promo-inclusive totalAmount above.
  const reserveValue =
    saleMode === 'reserve' && cart.length === 1
      ? Math.round(cart[0].unitPrice * cart[0].quantity * 100) / 100
      : 0
  const reserveBalance = Math.max(0, Math.round((reserveValue - totalPaid) * 100) / 100)

  // Loyalty balance check
  const loyaltyPointsValue = loyaltyProgram?.pointsValue || 1
  const loyaltyPaymentRow = payments.find((p) => p.method === 'loyalty_points')
  const loyaltyPointsNeeded =
    loyaltyPaymentRow && loyaltyPaymentRow.amount > 0
      ? Math.max(1, Math.round(loyaltyPaymentRow.amount / loyaltyPointsValue))
      : 0
  const loyaltyOverBalance =
    loyaltyAccount != null &&
    loyaltyPointsNeeded > 0 &&
    loyaltyPointsNeeded > loyaltyAccount.currentPoints

  // Manager override check
  const discountPct = subtotal > 0 && promoDiscount > 0 ? (promoDiscount / subtotal) * 100 : 0
  const needsManagerOverride = discountThreshold > 0 && discountPct > discountThreshold
  // Docket #92 — what each line's price use allows: the payment types, the
  // terms, and whether a 0% needs a reason. A typed plan is allowed on every
  // price use (the client, 2026-12-07), held only to a cap. A cart's payment mode
  // is one choice for the whole cart, so what is offered is what every price use
  // on it allows. A price use with no rules (or none loaded) restricts nothing;
  // the server holds the same rules and is the one that counts.
  const priceUseRulesOf = (l: CartLine): PosPriceUseType | undefined =>
    priceUseTypes.find((t) => t.id === l.priceUseTypeId)
  // A freebie / tie-up is free and never financed, so it limits nothing.
  const cartRulesList = cart
    .filter((l) => !l.promoTag)
    .map(priceUseRulesOf)
    .filter((r): r is PosPriceUseType => r != null && hasRules(r))
  const inhouseRulesList = inhouseInstallmentCartLines
    .map(priceUseRulesOf)
    .filter((r): r is PosPriceUseType => r != null && hasRules(r))
  // Why a payment choice is out (its tooltip); null while it is open.
  const cashBlockedReason = paymentBlockReason(cartRulesList, ['cash'])
  const installmentBlockedReason = paymentBlockReason(cartRulesList, ['inhouse', 'tpf'])
  const inhouseBlockedReason = paymentBlockReason(cartRulesList, ['inhouse'])
  const tpfBlockedReason = paymentBlockReason(cartRulesList, ['tpf'])
  // The terms on offer: the ones every in-house line's price use allows.
  const planTermOptions = financingTerms.filter((t) =>
    inhouseRulesList.every((r) => isTermAllowed(r, t.termMonths))
  )
  const typedCapMessage = planTyped
    ? typedPlanCapMessage(inhouseRulesList, Number(inhouseInstallmentCartLines[0]?.manualTermInput))
    : null
  // A 0% in-house installment on a price use that asks a reason for it (SPLIT
  // REGULAR, SPLIT OUT OF TOWN) is an exception like any other. The plan is one
  // schedule for the whole cart, so its preview says whether it collects no more
  // than the cash price; a typed plan already asks for a reason.
  const zeroPercentUseNames = [
    ...new Set(inhouseRulesList.filter((r) => r.zeroPercentNeedsReason).map((r) => r.name)),
  ]
  const planTermMonths = financingTerms.find((t) => t.id === planTermId)?.termMonths ?? null
  const previewZeroPercent =
    !planIsTpf &&
    !planTyped &&
    zeroPercentUseNames.length > 0 &&
    planTermMonths != null &&
    planPreview != null &&
    planPreview.amountFinanced > 0 &&
    isZeroPercentPlan(planPreview.totalPayable - planPreview.amountFinanced, planTermMonths)
  // Docket #92 — what to say where the rules leave nothing to choose from.
  const activeTermMonths = financingTerms.map((t) => t.termMonths)
  const noCommonPaymentType =
    cartRulesList.length >= 2 && commonPaymentTypes(cartRulesList).length === 0
  const uniqueInhouseRules = inhouseRulesList.filter(
    (r, i) => inhouseRulesList.findIndex((x) => x.name === r.name) === i
  )
  // "Type the terms yourself" is offered as a way out, except where its buttons
  // are hidden (an X-Deal or an employee appliance loan).
  const typedPlanAvailable = !xDealActive && !employeeApplianceLoanActive
  const noTermMessage =
    financingTerms.length > 0 && planTermOptions.length === 0 && uniqueInhouseRules.length > 0
      ? uniqueInhouseRules.length >= 2
        ? noCommonTermMessage(uniqueInhouseRules, activeTermMonths, {
            tpfAvailable: commonPaymentTypes(cartRulesList).includes('tpf'),
            typedPlanAvailable,
          })
        : noActiveTermMessage(uniqueInhouseRules[0], { typedPlanAvailable })
      : null
  // Docket NIG #118 — the picked application fills the plan. Any of it may be
  // changed, and "Type the terms yourself" stays.
  const pickedApplication =
    !skipsCreditApplication && !creditApplicationOverriddenActive
      ? (approvedCreditApplications.find((a) => a.id === creditApplicationId) ?? null)
      : null
  /** Its rebate, while the plan is on the term it was written for. */
  const applicationRebate =
    pickedApplication?.ppdRebate != null &&
    (!pickedApplication.financingTermId || pickedApplication.financingTermId === planTermId)
      ? pickedApplication.ppdRebate
      : null
  const typedRebateShares = (() => {
    const typed = planTyped ? inhouseInstallmentCartLines[0]?.manualRebateInput : undefined
    return typed ? shareByAmount(planRows, Number(typed)) : null
  })()
  // A price-use change can leave the cart on something its price use does not
  // allow: the cash / installment mode, the in-house / TPF provider, a term (a
  // typed plan is allowed on every use, so it is never cleared here; a cap it
  // goes over is said in the panel). Rather than leave the cashier on a choice that will be
  // refused, switch to the one that is open, or clear the one that is not, and
  // SAY so (the notice above the toggles). One fix per pass; each leaves the
  // cart valid for it, so the next pass finds the next thing, or nothing.
  // A sale invoicing a Delivery Receipt is cash only (the server refuses an
  // installment on it), so it is never switched off cash: say so instead.
  const drSale = deliveryReceipt != null || arrivingDr != null
  const drCashOnlyReason = drSale ? cashBlockedReason : null
  const xDealUseReason = xDealActive ? inhouseBlockedReason : null
  const ruleSignature = [
    drSale,
    paymentMode,
    saleMode,
    xDealActive,
    priceUseTypes.length,
    financingTerms.length,
    ...cart.map((l) =>
      [
        l.priceUseTypeId,
        l.invoiceType,
        l.installmentProvider,
        l.financingTermId,
        l.manualPlan,
        l.promoTag,
      ].join(':')
    ),
  ].join('|')
  // The server decides what is 0% from what it will post (a price row's own
  // monthly), which the preview cannot always see. When it asks for the reason,
  // show where to give it, for as long as the plan stays as it was refused.
  const zeroPlanKey = [
    ruleSignature,
    planDownPayment,
    ...cart.map((l) => [l.itemId, l.quantity, l.unitPrice].join(':')),
  ].join('|')
  const anyZeroPercent = previewZeroPercent || serverZeroPlanKey === zeroPlanKey
  // A notice is about the price uses it was said for; a cleared term's is also
  // answered when the cashier picks a term (the term Select does that). This
  // effect stays ABOVE the one that switches, so what it says is kept.
  const priceUseKey = cart.map((l) => l.priceUseTypeId).join('|')
  useEffect(() => {
    setRuleNotice(null)
  }, [priceUseKey])
  useEffect(() => {
    if (saleMode !== 'sale' || cart.length === 0) return
    const lineIds = cart.map((l) => l.lineId)
    // An X-Deal is in-house installment: its mode and provider are not switched.
    const fixed = xDealActive
    if (
      !fixed &&
      paymentMode === 'cash' &&
      cashBlockedReason &&
      !installmentBlockedReason &&
      !drSale
    ) {
      setPaymentMode('installment')
      if (cashSubMode === 'card') setCashSubMode('cash_on_hand')
      setLineInvoiceType(lineIds, 'installment')
      setRuleNotice(`Switched to Installment: ${cashBlockedReason}`)
      return
    }
    if (!fixed && paymentMode === 'installment' && installmentBlockedReason && !cashBlockedReason) {
      setPaymentMode('cash')
      setLineInvoiceType(lineIds, 'cash')
      setRuleNotice(`Switched to Cash: ${installmentBlockedReason}`)
      return
    }
    if (!fixed && installmentCartLines.length > 0) {
      if (planProvider === 'inhouse' && inhouseBlockedReason && !tpfBlockedReason) {
        setLineInstallmentProvider(planLineIds, 'tpf')
        setRuleNotice(`Switched to TPF: ${inhouseBlockedReason}`)
        return
      }
      if (planProvider === 'tpf' && tpfBlockedReason && !inhouseBlockedReason) {
        setLineInstallmentProvider(planLineIds, 'inhouse')
        setRuleNotice(`Switched to Inhouse Installment: ${tpfBlockedReason}`)
        return
      }
    }
    if (planTermId && planTermMonths != null && !planTermOptions.some((t) => t.id === planTermId)) {
      const stoppedBy = inhouseRulesList.find((r) => !isTermAllowed(r, planTermMonths))
      const ids = new Set(
        inhouseInstallmentCartLines.filter((l) => !l.manualPlan).map((l) => l.lineId)
      )
      setCart((prev) =>
        prev.map((l) => (ids.has(l.lineId) ? { ...l, financingTermId: undefined } : l))
      )
      setRuleNotice(
        `The ${planTermMonths}-month term was cleared: ${stoppedBy ? termRuleReason(stoppedBy) : 'the price use does not allow it.'}`
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleSignature])
  // Scenario 71 — any line with a typed-over price makes the sale carry a
  // reason and a note.
  const anyPriceOverridden = cart.some((l) => l.priceOverridden)
  // Scenario 71 — typed terms need a reason and a note just as an override does.
  const anyTypedPlan = cart.some((l) => l.manualPlan)
  const anyException =
    anyPriceOverridden ||
    anyTypedPlan ||
    anyZeroPercent ||
    creditApplicationWaivedActive ||
    creditApplicationOverriddenActive
  // Only a TPF installment sale still waits for approval (Scenario 71): an
  // in-house one posts the moment it is confirmed, whoever rings it.
  const installmentHeldForApproval = tpfInstallmentCartLines.length > 0 && !canOverride
  const exceptionTitle =
    [
      anyPriceOverridden,
      anyTypedPlan,
      anyZeroPercent,
      creditApplicationWaivedActive,
      creditApplicationOverriddenActive,
    ].filter(Boolean).length > 1
      ? 'Exceptions on this Sale'
      : creditApplicationOverriddenActive
        ? 'Credit Application Override'
        : creditApplicationWaivedActive
          ? 'Credit Application Waived'
          : anyTypedPlan
            ? 'Typed Installment Terms'
            : anyZeroPercent
              ? '0% Installment'
              : 'Price Override'
  // Nov UAT #28 — what is still missing before the sale can go through, as the
  // footer's "N things left". Each is a check Confirm already makes; the reason
  // and its note count as one thing (they are one card).
  const thingsLeft: string[] = []
  if (saleMode === 'sale' && cart.length > 0) {
    if (!documentDone) thingsLeft.push('document number')
    if (!selectedCustomer) thingsLeft.push('customer')
    if (serialsMissingOnCart) thingsLeft.push('serial numbers')
    // Docket #92 — price uses on the cart that leave no payment type to sell with.
    if (noCommonPaymentType) thingsLeft.push('payment type')
    if (inhouseInstallmentCartLines.some((l) => !l.manualPlan && !l.financingTermId)) {
      thingsLeft.push('financing term')
    }
    if (tpfInstallmentCartLines.length > 0 && (!tpfProviderId || !tpfReferenceNumber.trim())) {
      thingsLeft.push('TPF provider and reference number')
    }
    if (
      delivery.enabled &&
      deliveryProblem(
        delivery,
        deliveryCustomerAddress,
        payments.filter((p) => p.amount > 0).map(effectiveReference)
      )
    ) {
      thingsLeft.push('delivery details')
    }
    if (balance > 0.009) thingsLeft.push('payment')
    if (anyException && (!exceptionReasonId || !exceptionNote.trim())) {
      thingsLeft.push('reason and note')
    }
  }
  // A zero-rated or VAT-exempt sale needs the same manager PIN approval a big
  // discount does — and shares its slot, so one approval covers both. A table
  // tab's sale already exists; nothing is classified at this point.
  const needsVatApproval = isTaxExempt && !fromTab?.posTransactionId
  // Scenario 69 Part I — a sale starts on VAT-OUT-12, or on VAT-OUT-EXEMPT when
  // its customer is tax-exempt. Any other class is a change from that, and needs
  // its reason (a restricted one keeps its manager's approval besides).
  const defaultOutputVat = selectedCustomer?.isTaxExempt ? OUTPUT_VAT_EXEMPT : OUTPUT_VAT_STANDARD
  const departsFromDefault = !fromTab?.posTransactionId && outputVatCode !== defaultOutputVat

  // The Payment section used to start on an empty "+ Add payment method"
  // placeholder for every sale, reading as a missing/broken step rather than
  // an optional one. Pre-open one payment row the moment there's something
  // to collect, same defaulting addPaymentRow already does on a manual
  // click — reserve mode's deposit stays untouched since it's genuinely
  // optional there. On an installment cart, wait for the cashier to
  // explicitly choose Cash or Credit/Debit first (installmentPaymentMethod)
  // rather than silently defaulting to whatever's first configured.
  useEffect(() => {
    if (saleMode !== 'sale' || payTarget <= 0 || payments.length > 0) return
    if (installmentCartLines.length > 0 && !installmentPaymentMethod) return
    addPaymentRow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleMode, payTarget, payments.length, installmentCartLines.length, installmentPaymentMethod])

  // Symmetric cleanup: if every cart line moves off cash/TPF (e.g. the last
  // one gets switched to installment), the row the effect above added must
  // not linger — otherwise payments.length > 0 keeps satisfying the Totals
  // block below and shows a stale, meaningless "Total Tendered" for a bucket
  // that no longer has anything in it.
  useEffect(() => {
    if (saleMode !== 'sale' || payTarget > 0 || payments.length === 0) return
    setPayments([])
  }, [saleMode, payTarget, payments.length])

  // Scenario 37 — keep every payment row that's still on its default (the
  // cashier hasn't picked a different method from the row's own dropdown)
  // live-synced with Item Payment Mode's current selection. Without this,
  // switching Item Payment Mode after a row already exists leaves the row
  // silently showing a stale method.
  useEffect(() => {
    const preferredKey = preferredPaymentMethodKey()
    if (!preferredKey) return
    const cfg = configuredMethods.find((m) => m.key === preferredKey)
    setPayments((prev) => {
      let changed = false
      const next = prev.map((p, i) => {
        if (paymentMethodEditOpen[i]) return p
        // A row added with "Add another payment method" owns its method.
        if (p.tender) return p
        if (p.method === preferredKey && p.configId === cfg?.id) return p
        changed = true
        return {
          ...p,
          method: preferredKey,
          configId: cfg?.id,
          // A down-payment sale's one CR is not tied to the method.
          referenceNumber: saleHasDownPayment ? p.referenceNumber : '',
          refFieldLabel: cfg?.referenceFieldLabel ?? undefined,
          refRequired: cfg?.referenceIsRequired,
          refRegex: cfg?.referenceFieldRegex ?? undefined,
        }
      })
      return changed ? next : prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasCreditCardLine, hasCashLine, cashSubMode, configuredMethods, paymentMethodEditOpen])

  // Mixed payment — the extra rows go when the cart no longer allows them
  // (an X-Deal or a pure-TPF cart takes its down payment under one method).
  useEffect(() => {
    if (mixedPaymentAllowed || !payments.some((p) => p.tender)) return
    setPayments((prev) => prev.filter((p) => !p.tender))
  }, [mixedPaymentAllowed, payments])

  // Back on a single payment (or the list of gaps is all filled): nothing left
  // to show.
  useEffect(() => {
    if (!mixedPaymentActive) setShowPaymentIssues(false)
  }, [mixedPaymentActive])

  // Several payments are already entered and the Total moves under them (a
  // line added, a discount): the amounts are left alone, the cashier is told.
  useEffect(() => {
    const previous = lastTenderTargetRef.current
    lastTenderTargetRef.current = paymentBoxTarget
    if (mixedPaymentActive && previous > 0 && Math.abs(previous - paymentBoxTarget) > 0.009) {
      setTotalChangedFrom(previous)
    }
    if (!mixedPaymentActive) setTotalChangedFrom(null)
  }, [paymentBoxTarget, mixedPaymentActive])
  useEffect(() => {
    if (balance <= 0.009) setTotalChangedFrom(null)
  }, [balance])

  // ─── Installment financing (per-line) ──────────────────────────────────────

  useEffect(() => {
    if (saleMode !== 'sale' || installmentCartLines.length === 0) return
    getActiveFinancingTerms(activeBranchId ?? undefined).then((res) => {
      setFinancingTerms(res.data ?? [])
    })
    // Only re-fetch when a line first enters installment mode, not on every
    // keystroke — length-gated intentionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleMode, activeBranchId, installmentCartLines.length > 0])

  useEffect(() => {
    if (saleMode !== 'sale' || tpfInstallmentCartLines.length === 0) {
      // No TPF line left in the cart — clear stale provider/reference state
      // so it can't silently carry over into a later, unrelated TPF line.
      setTpfProviderId('')
      setTpfReferenceNumber('')
      return
    }
    getActiveTpfProviders().then((res) => {
      setTpfProviders(res.data ?? [])
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleMode, tpfInstallmentCartLines.length > 0])

  // One debounced preview per installment line, keyed by lineId — each line
  // has its own amount/term/down-payment, so each gets its own preview call
  // (POST /pos/financing-terms/preview is already single-amount-scoped, no
  // backend change needed to call it once per line instead of once per cart).
  const installmentLinesDepKey =
    installmentCartLines
      .map(
        (l) =>
          `${l.lineId}:${l.financingTermId ?? ''}:${l.downPaymentInput ?? ''}:${l.unitPrice}:${l.quantity}:${l.priceListItemId ?? ''}:${l.manualPlan ? `${l.manualTermInput}/${l.manualMonthlyInput}/${l.firstDueDateInput}` : ''}`
      )
      .join('|') +
    `|dpWaived:${downPaymentZeroed}|emp:${employeeApplianceLoanActive}|card:${planUsesCardMonthly}|fmi:${fmiDateInput}`

  // Approval happens in someone ELSE's session — only Business Owner holds
  // pos:application:approve — so "approve in another tab, come back to the
  // till" is the normal path, not an edge case. Neither dependency below
  // changes on that return trip, so the cart kept showing the pre-approval
  // (empty) list: no application to apply, no down payment on the line, and
  // therefore nothing to collect, which reaches the cashier as a payment
  // box that will not accept a number. The only way out was re-entering the
  // whole cart, which changed the deps and refetched by accident.
  //
  // Bumping this on focus/visibility re-runs the fetch below with the same
  // context, so a freshly-approved application is picked up on return.
  const [creditAppsRefreshNonce, setCreditAppsRefreshNonce] = useState(0)

  // Focus alone only covers a cashier who LEAVES and returns. One who stays
  // on this screen while the owner approves from another machine never fires
  // a focus event, so the list would sit stale indefinitely.
  //
  // CreditApplicationService.notifyResolved() already pushes
  // 'credit_application_resolved' to the user who submitted the application
  // — i.e. this cashier — so the event needed is already on the wire. Listen
  // for it rather than polling: the refresh lands the moment the decision is
  // made, and a till that is simply waiting makes no requests at all.
  useNotificationsSocket(true, {
    onNotificationCreated: (payload) => {
      if (payload.eventType === 'credit_application_resolved') {
        setCreditAppsRefreshNonce((v) => v + 1)
      }
    },
  })

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') setCreditAppsRefreshNonce((v) => v + 1)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // Tells a real context change (different customer, different line count)
  // from a plain refresh. Only the former may clear the cashier's choice —
  // wiping it on every tab-focus would be its own bug.
  const creditAppsContextKey = `${selectedCustomer?.id ?? ''}:${installmentCartLines.length}`
  const lastCreditAppsContextRef = useRef<string | null>(null)
  // This fetch now fires on focus and on a socket event, not just on a cart
  // change, so two can genuinely be in flight at once — alt-tab twice and
  // the first response can land after the second and overwrite it, leaving a
  // stale list that may auto-select an application already consumed
  // elsewhere. Same requestIdRef guard usePriceResolution.ts uses.
  const creditAppsRequestIdRef = useRef(0)

  // Scenario 60 — resets the Employee Appliance Loan checkbox + HR
  // reference whenever the selected customer actually changes (not on
  // every re-render): auto-checks for a newly-selected employee-tagged
  // customer, clears for anyone else, so a previous customer's choice
  // never silently carries over onto a new one.
  const lastEmployeeLoanCustomerIdRef = useRef<string | null>(null)
  useEffect(() => {
    const customerId = selectedCustomer?.id ?? null
    if (lastEmployeeLoanCustomerIdRef.current === customerId) return
    lastEmployeeLoanCustomerIdRef.current = customerId
    setHrApplianceLoanApplicationNumber('')
    // Scenario 67 — same reset for the X-Deal, except when this customer is
    // the one a resumed parked X-Deal was waiting for.
    const resumedXDeal = customerId ? pendingResumedXDealRef.current : null
    pendingResumedXDealRef.current = null
    setXDealChecked(!!resumedXDeal)
    setXDealReference(resumedXDeal?.reference ?? '')
    // A waiver belongs to the customer it was given for (Scenario 71) — except
    // when this is the customer a resumed parked sale was waiting for.
    setCreditApplicationWaived(customerId ? pendingResumedWaiverRef.current : false)
    pendingResumedWaiverRef.current = false
    // Same for an override — it names one of THIS customer's applications.
    setCreditApplicationOverridden(
      SHOW_CREDIT_OVERRIDE && customerId ? pendingResumedOverrideRef.current : false
    )
    pendingResumedOverrideRef.current = false
    setEmployeeApplianceLoanChecked(isEmployeeCustomer && !resumedXDeal)
  }, [selectedCustomer?.id, isEmployeeCustomer])

  // Scenario 17 Part 6 — reload this customer's approved, unused credit
  // applications whenever the customer or cart's installment-line count
  // changes; a stale selection from a previously-selected customer must
  // never carry over. One credit application covers every installment line
  // in the cart (the backend gate runs once per transaction, not per line).
  useEffect(() => {
    const contextChanged = lastCreditAppsContextRef.current !== creditAppsContextKey
    lastCreditAppsContextRef.current = creditAppsContextKey
    if (contextChanged) setCreditApplicationId('')
    if (installmentCartLines.length === 0 || !selectedCustomer) {
      setApprovedCreditApplications([])
      return
    }
    setCreditApplicationsLoading(true)
    const requestId = ++creditAppsRequestIdRef.current
    getCreditApplications({
      checkoutEligible: true, // Scenario 29 POS-02 — approved or partially_approved
      applicantCustomerId: selectedCustomer.id,
      unconsumed: true,
      limit: 50,
    })
      .then((res) => {
        // A newer request superseded this one — drop the stale response.
        if (requestId !== creditAppsRequestIdRef.current) return
        const list = (res.data?.data ?? [])
          .map((a) => {
            // Only the approved items are ever usable — a
            // partially_approved application's declined items are never
            // includable, so neither the displayed scope nor the total
            // should count them.
            const approvedOnly = (a.items ?? []).filter((i) => i.status === 'approved')
            return {
              id: a.id,
              applicationNumber: a.applicationNumber,
              // requestedAmount comes off the wire as a Prisma Decimal,
              // which JSON-serializes to a string — summing it unconverted
              // does string concatenation (0 + "8800" = "08800") instead
              // of addition.
              requestedAmount: approvedOnly.reduce((sum, i) => sum + Number(i.requestedAmount), 0),
              items: approvedOnly.map((i) => ({
                itemId: i.itemId,
                itemName: i.item?.name ?? '—',
                customPrice: i.customPrice != null ? Number(i.customPrice) : null,
              })),
              termMonths: a.financingTerm?.termMonths ?? null,
              manualMonthlyInstallment:
                a.manualMonthlyInstallment != null ? Number(a.manualMonthlyInstallment) : null,
              financingTermId: a.financingTermId ?? null,
              downPayment: a.downPayment != null ? Number(a.downPayment) : null,
              ppdRebate: a.ppdRebate != null ? Number(a.ppdRebate) : null,
              firstDueDate: a.firstDueDate ?? null,
            }
          })
          .filter((a) => a.items.length > 0)

        setApprovedCreditApplications(list)

        // One approved application and one cart waiting for it: there is
        // nothing to choose between, so choosing is just a step the cashier
        // can forget. Picking it also fills the term and down payment in,
        // which is the whole point of having approved them.
        //
        // Two or more is a real choice — which application this sale should
        // consume changes what gets marked used — so that still asks.
        // Never for an X-Deal, which must not consume an application.
        if (
          list.length === 1 &&
          !xDealCheckedRef.current &&
          !creditApplicationOverriddenRef.current
        ) {
          setCreditApplicationId(list[0].id)
          applyCreditApplicationTerms(list[0].id, list)
        }
      })
      .finally(() => {
        if (requestId !== creditAppsRequestIdRef.current) return
        setCreditApplicationsLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installmentCartLines.length, selectedCustomer, creditAppsRefreshNonce])

  // The customer's approved, unused credit applications, shown on the customer
  // card the moment they are picked — whatever the cart holds. The picker
  // further down only exists once the cart has an installment line, which
  // left a cashier unable to see whether a customer had an application at all
  // until they had built a cart around it. Same eligibility as the picker
  // (approved or partially approved, not yet consumed by a sale); null means
  // the lookup failed, which is not the same as "none on file".
  const [customerApplications, setCustomerApplications] = useState<
    { id: string; applicationNumber: string; requestedAmount: number; itemNames: string[] }[] | null
  >([])
  // True while the lookup above is in flight. The list sits at [] meanwhile,
  // which on its own read as "No approved credit application on file" — on a
  // slow till the cashier believed it, and keyed the cart by hand while the
  // application they had just come from was still loading.
  const [customerApplicationsLoading, setCustomerApplicationsLoading] = useState(false)
  const customerApplicationsRequestRef = useRef(0)
  const selectedCustomerId = selectedCustomer?.id ?? null
  // Nov UAT — rows the cashier dismissed (×) from the customer card, for this
  // sale only: nothing changes on the application itself. A different
  // customer (or a new sale, which clears the customer) brings them all back.
  const [dismissedApplicationIds, setDismissedApplicationIds] = useState<Set<string>>(
    () => new Set()
  )
  useEffect(() => {
    setDismissedApplicationIds(new Set())
  }, [selectedCustomerId])
  // Docket NIG #104 — the customer's deposit, looked up on pick (same stale-
  // response guard as the credit applications above). A new customer starts
  // with the deposit not applied.
  useEffect(() => {
    const requestId = ++customerDepositRequestRef.current
    setDepositOn(false)
    setDepositBranchId('')
    if (!selectedCustomerId || isOffline) {
      setCustomerDeposit(NO_CUSTOMER_DEPOSIT)
      setCustomerDepositLoading(false)
      return
    }
    setCustomerDeposit(NO_CUSTOMER_DEPOSIT)
    setCustomerDepositLoading(true)
    getCustomerDepositBalance(selectedCustomerId).then((res) => {
      if (requestId !== customerDepositRequestRef.current) return
      setCustomerDepositLoading(false)
      setCustomerDeposit(res.success && res.data ? res.data : null)
    })
  }, [selectedCustomerId, isOffline])
  useEffect(() => {
    const requestId = ++customerApplicationsRequestRef.current
    if (!selectedCustomerId) {
      setCustomerApplications([])
      setCustomerApplicationsLoading(false)
      return
    }
    setCustomerApplications([])
    setCustomerApplicationsLoading(true)
    getCreditApplications({
      checkoutEligible: true,
      applicantCustomerId: selectedCustomerId,
      unconsumed: true,
      limit: 50,
    })
      .then((res) => {
        if (requestId !== customerApplicationsRequestRef.current) return
        setCustomerApplicationsLoading(false)
        if (!res.success) {
          setCustomerApplications(null)
          return
        }
        setCustomerApplications(
          (res.data?.data ?? [])
            .map((a) => {
              // A partially approved application's declined items are never
              // usable, so neither the items nor the amount count them.
              const approvedOnly = (a.items ?? []).filter((i) => i.status === 'approved')
              return {
                id: a.id,
                applicationNumber: a.applicationNumber,
                // Decimals arrive as strings — summing unconverted concatenates.
                requestedAmount: approvedOnly.reduce(
                  (sum, i) => sum + Number(i.requestedAmount),
                  0
                ),
                itemNames: approvedOnly.map((i) => i.item?.name ?? '—'),
              }
            })
            .filter((a) => a.itemNames.length > 0)
        )
      })
      .catch(() => {
        if (requestId !== customerApplicationsRequestRef.current) return
        setCustomerApplicationsLoading(false)
        setCustomerApplications(null)
      })
  }, [selectedCustomerId, creditAppsRefreshNonce])

  /** Nov UAT — "approved credit application, auto-fill the item on the sale".
   *  Builds the cart from an application on the customer card, the same way
   *  arriving from the credit application page does (the arrival effects
   *  below): its approved items as installment lines, its remembered serial,
   *  Price Use, term and down payment, and the application picked. Replaces
   *  whatever the cart holds, once the cashier agrees — the arrival switches
   *  every line to installment, and an application covers only its own items. */
  function fillCartFromApplication(application: { id: string; applicationNumber: string }) {
    if (arrivingCreditApplication) return
    if (
      cart.length > 0 &&
      !window.confirm(
        `Replace the ${cart.length === 1 ? 'item' : `${cart.length} items`} in the cart with ${application.applicationNumber}'s approved items?`
      )
    ) {
      return
    }
    setError('')
    setCart([])
    // The guard is per application; a second fill of the same one (the cart was
    // cleared, or replaced) must be allowed to build again.
    arrivalBuiltRef.current = null
    setArrivingCreditApplication({
      id: application.id,
      applicationNumber: application.applicationNumber,
      stage: 'fetching',
    })
  }

  // Scenario 71 — with the override ticked, every application of this customer that
  // is not used, declined or cancelled is a candidate, whether or not it covers the
  // cart or has been decided. Loaded only while the override is on.
  useEffect(() => {
    const requestId = ++overrideApplicationsRequestRef.current
    if (!creditApplicationOverriddenActive || !selectedCustomerId) {
      setOverrideApplications([])
      setOverrideApplicationsLoading(false)
      return
    }
    setOverrideApplicationsLoading(true)
    getCreditApplications({
      applicantCustomerId: selectedCustomerId,
      unconsumed: true,
      limit: 50,
    })
      .then((res) => {
        if (requestId !== overrideApplicationsRequestRef.current) return
        setOverrideApplications(
          (res.data?.data ?? [])
            .filter((a) => OVERRIDABLE_APPLICATION_STATUSES.has(String(a.status)))
            .map((a) => {
              // What it covers: the approved items once decided, every item it names
              // before that (a draft has none approved yet).
              const covered = (a.items ?? []).filter((i) =>
                isDecidedApplication(String(a.status))
                  ? i.status === 'approved'
                  : i.status !== 'declined'
              )
              return {
                id: a.id,
                applicationNumber: a.applicationNumber,
                status: String(a.status),
                requestedAmount: covered.reduce((sum, i) => sum + Number(i.requestedAmount), 0),
                items: covered.map((i) => ({ itemId: i.itemId, itemName: i.item?.name ?? '—' })),
                financingTermId: a.financingTermId ?? null,
                downPayment: a.downPayment != null ? Number(a.downPayment) : null,
              }
            })
        )
      })
      .catch(() => {
        if (requestId === overrideApplicationsRequestRef.current) setOverrideApplications([])
      })
      .finally(() => {
        if (requestId === overrideApplicationsRequestRef.current) {
          setOverrideApplicationsLoading(false)
        }
      })
  }, [creditApplicationOverriddenActive, selectedCustomerId, creditAppsRefreshNonce])

  const overrideApplicationOptions = overrideApplications.map((a) => ({
    value: a.id,
    label: `${a.applicationNumber} · ${creditApplicationStatusLabel(a.status)} · ${a.items
      .map((i) => i.itemName)
      .join(', ')}`,
  }))

  /** What the picked application differs from the cart by — what the sale will keep
   * on record, and what the cashier is shown before confirming. Null until one is
   * picked. */
  function creditOverrideSnapshot(): CreditApplicationOverrideSnapshot | null {
    if (!creditApplicationOverriddenActive) return null
    const application = overrideApplications.find((a) => a.id === creditApplicationId)
    if (!application) return null
    const soldIds = new Set(inhouseInstallmentCartLines.map((l) => l.itemId))
    const coveredIds = new Set(application.items.map((i) => i.itemId))
    return {
      applicationId: application.id,
      applicationNumber: application.applicationNumber,
      applicationStatus: application.status,
      applicationItems: application.items.map((i) => i.itemName),
      soldItems: [...new Set(inhouseInstallmentCartLines.map((l) => l.itemName))],
      missing: application.items.filter((i) => !soldIds.has(i.itemId)).map((i) => i.itemName),
      extra: [
        ...new Set(
          inhouseInstallmentCartLines
            .filter((l) => !coveredIds.has(l.itemId))
            .map((l) => l.itemName)
        ),
      ],
    }
  }

  // applyCreditApplicationTerms() bails on an empty cart (`lines.length === 0`),
  // and on the way BACK to this page the applications fetch above resolves
  // before the cart has been restored. The auto-select still ran, so the
  // application showed as chosen while its down payment was never apportioned
  // — a cart that looks complete but collects nothing, which reaches the
  // cashier as "Nothing to collect at checkout for this cart" and a payment
  // box that will not take a number.
  //
  // Re-apply once the lines actually exist. Keyed on application + line count
  // so it runs once per real change rather than on every render — after that
  // the cashier is free to change the term or the down payment (Scenario 70:
  // nothing is locked, and the server doesn't check them against the
  // application).
  //
  // Two reasons to apply: a line has no down payment yet, or a line's term
  // isn't the one the application ended on. The second is the cart that went
  // out to raise the application on 5 months and came back restored "as the
  // cashier left it" — every line already had the 5-month down payment, so the
  // old down-payment-only guard skipped it and checkout kept 5 months though
  // the application said 12. What the cashier has changed at the till is not
  // touched either way (posEditedRef — applyCreditApplicationTerms only fills in
  // the rest), and an application with no term leaves the lines' own.
  const appliedTermsKeyRef = useRef<string | null>(null)
  // A new sale (the cart emptied) is a fresh start for what the till has changed
  // against an application's terms. Not a change of customer: a figure typed
  // before the customer was picked is still the cashier's.
  const cartIsEmpty = cart.length === 0
  useEffect(() => {
    posEditedRef.current = { term: false, dp: false }
  }, [cartIsEmpty])
  useEffect(() => {
    if (!creditApplicationId || inhouseInstallmentCartLines.length === 0) return
    const key = `${creditApplicationId}:${inhouseInstallmentCartLines.length}`
    if (appliedTermsKeyRef.current === key) return
    // The list may not have landed yet — try again when it does.
    const application = approvedCreditApplications.find((a) => a.id === creditApplicationId)
    if (!application) return
    appliedTermsKeyRef.current = key
    // A plan the cashier typed is theirs: the application's terms never
    // overwrite it (Scenario 71).
    const termedLines = inhouseInstallmentCartLines.filter((l) => !l.manualPlan)
    const missingDownPayment = termedLines.some((l) => !(parseFloat(l.downPaymentInput ?? '') > 0))
    const termDiffers =
      !!application.financingTermId &&
      termedLines.some((l) => l.financingTermId !== application.financingTermId)
    if (!missingDownPayment && !termDiffers) return
    applyCreditApplicationTerms(creditApplicationId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditApplicationId, inhouseInstallmentCartLines.length, approvedCreditApplications])

  // Docket NIG #105 — the picked application's own price shows on the cart in
  // place of the list price, with its down payment and typed monthly; taken off
  // the sale (or the sale gone to cash or TPF), the list price comes back.
  useEffect(() => {
    const activeId = skipsCreditApplication ? '' : creditApplicationId
    const application = approvedCreditApplications.find((a) => a.id === activeId)
    const listPriceOf = (l: CartLine) =>
      l.priceUseTypeId ? resolvedPrices[resolutionKey(l.itemId, l.priceUseTypeId)] : undefined
    const fmi = application?.firstDueDate?.slice(0, 10) ?? ''
    const fmiUsable =
      fmi >= dateInputFromToday({}) && fmi <= dateInputFromToday({ days: 366 }) ? fmi : ''
    setCart((prev) => {
      const released = releaseApplication(prev, activeId, listPriceOf)
      // Waits for the list prices, which the line keeps as what it was
      // overridden from.
      if (!application || isResolvingPrices) return released
      return applyApplicationPrice(released, application, {
        saleAmountOf,
        listPriceOf,
        firstDueDate: fmiUsable,
      })
    })
    // Re-run on the cart so a line added or restored later is priced too; both
    // helpers hand the same cart back when there is nothing to change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cart,
    creditApplicationId,
    approvedCreditApplications,
    skipsCreditApplication,
    isResolvingPrices,
  ])

  useEffect(() => {
    for (const line of installmentCartLines) {
      const lineAmount =
        Math.round(
          effectiveUnitPrice(line, activeTaxRate, inclusivePricing, isTaxExempt) *
            line.quantity *
            100
        ) / 100
      const financingTermId = line.financingTermId
      // Scenario 71 — a typed plan previews from what was typed, once it is
      // complete enough to mean something; the panel says what is missing.
      const typedReady =
        !!line.manualPlan &&
        typedPlanProblem({
          months: line.manualTermInput,
          monthly: line.manualMonthlyInput,
          firstDueDate: line.firstDueDateInput,
          downPayment: lineDownPayment(line),
          saleAmount: lineAmount,
          // One item's share of a plan: the plan as a whole has to cover the
          // sale (checked in the panel and at Confirm), not each share to the centavo.
          skipCoverage: installmentCartLines.length > 1,
        }) === null
      if (line.manualPlan ? !typedReady : !financingTermId || lineAmount <= 0) {
        setInstallmentPreviews((prev) => ({ ...prev, [line.lineId]: null }))
        setInstallmentPreviewErrors((prev) => ({ ...prev, [line.lineId]: null }))
        continue
      }
      if (installmentPreviewTimers.current[line.lineId]) {
        clearTimeout(installmentPreviewTimers.current[line.lineId])
      }
      installmentPreviewTimers.current[line.lineId] = setTimeout(async () => {
        setInstallmentPreviewLoading((prev) => ({ ...prev, [line.lineId]: true }))
        const downPayment = lineDownPayment(line)
        const res = line.manualPlan
          ? await previewInstallment({
              totalAmount: lineAmount,
              downPayment,
              manualTermMonths: Number(line.manualTermInput),
              manualMonthlyInstallment: Number(line.manualMonthlyInput),
              firstDueDate: line.firstDueDateInput,
            })
          : await previewInstallment({
              totalAmount: lineAmount,
              downPayment,
              financingTermId: financingTermId!,
              // Curated PriceListItemTerm (the real rate card) wins over the
              // generic factorRate calculation when one exists for this SKU +
              // term — matches the down-payment badge above, which already
              // sources from this same line.priceListItemId. Previously omitted
              // here, so the preview silently fell back to the generic formula
              // even for a rate-card SKU (found 2026-09-22: DP badge showed the
              // curated ₱3,590 but the monthly installment showed the generic
              // ₱4,575.60 instead of the rate card's ₱5,130).
              // Only while the plan is still on the price list's own down payment
              // (planUsesCardMonthly): the card's monthly was worked out from it,
              // so a changed down payment — or an Employee Appliance Loan that
              // takes one — is priced from the term's factor rate instead.
              priceListItemId: planUsesCardMonthly
                ? (line.priceListItemId ?? undefined)
                : undefined,
              // The FMI date entered on the sale starts the schedule shown here,
              // as it will the one posted.
              firstDueDate:
                fmiDateInput && !fmiDateProblem(fmiDateInput) ? fmiDateInput : undefined,
            })
        setInstallmentPreviews((prev) => ({
          ...prev,
          [line.lineId]: res.success ? (res.data ?? null) : null,
        }))
        setInstallmentPreviewErrors((prev) => ({
          ...prev,
          [line.lineId]: res.success ? null : (res.error ?? null),
        }))
        setInstallmentPreviewLoading((prev) => ({ ...prev, [line.lineId]: false }))
      }, 300)
    }
    const activeLineIds = new Set(installmentCartLines.map((l) => l.lineId))
    for (const lineId of Object.keys(installmentPreviewTimers.current)) {
      if (!activeLineIds.has(lineId)) {
        clearTimeout(installmentPreviewTimers.current[lineId])
        delete installmentPreviewTimers.current[lineId]
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installmentLinesDepKey])

  // ─── Push cart to customer display ────────────────────────────────────────

  const displayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!sessionId || success) return
    if (displayTimerRef.current) clearTimeout(displayTimerRef.current)
    displayTimerRef.current = setTimeout(() => {
      updateSessionDisplay(sessionId, {
        status: cart.length > 0 ? 'active' : 'idle',
        lines: cart.map((l) => {
          const displayUnitPrice = effectiveUnitPrice(
            l,
            activeTaxRate,
            inclusivePricing,
            isTaxExempt
          )
          return {
            itemName: l.itemName,
            quantity: l.quantity,
            unitPrice: displayUnitPrice,
            lineTotal: displayUnitPrice * l.quantity,
          }
        }),
        subtotal,
        discountTotal: promoDiscount,
        taxTotal,
        totalAmount,
        currency: 'PHP',
      })
    }, 400)
    return () => {
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current)
    }
  }, [sessionId, cart, subtotal, promoDiscount, taxTotal, totalAmount, success])

  // ─── Customer actions ──────────────────────────────────────────────────────

  // Resolves the employee to their real Customer record (get-or-create, see
  // PosCustomersService.getOrCreateFromEmployee) and picks that — from this
  // point on it's exactly a normal customer pick, tagged customerType
  // 'employee', which is what already drives the Employee Appliance Loan
  // option below (Scenario 60).
  async function selectEmployee(employee: PosEmployeeResult) {
    setResolvingEmployee(true)
    const res = await createCustomerFromEmployee(employee.id)
    setResolvingEmployee(false)
    if (!res.success || !res.data) {
      setError(res.error || 'Could not resolve this employee to a customer record.')
      return
    }
    await selectCustomer(res.data)
  }

  // Scenario 66 — the delivery's pre-fill, re-run when delivery is turned on
  // or the customer changes. Deliver to follows the customer's name until the
  // cashier types in it; the address follows the customer's own unless the
  // cashier picked another one in the address picker.
  useEffect(() => {
    if (!delivery.enabled) return
    const name = selectedCustomer?.name ?? ''
    setDelivery((d) => ({
      ...d,
      deliverTo: d.deliverToEdited ? d.deliverTo : name,
      // A picker following the customer starts over for the new one; one the
      // cashier picked in is left exactly as it is.
      pickerKey: d.addressSource === 'customer' ? d.pickerKey + 1 : d.pickerKey,
    }))

    const customerId = selectedCustomer?.id
    if (!customerId) {
      setDeliveryCustomerAddress(null)
      setDeliveryAddressLoading(false)
      return
    }
    let cancelled = false
    setDeliveryAddressLoading(true)
    getCustomerById(customerId).then((res) => {
      if (cancelled) return
      // Typed PosCustomer, but the endpoint returns the whole CRM customer.
      const full = res.success
        ? (res.data as { address?: string | null; barangayCode?: string | null } | undefined)
        : undefined
      const address = full?.address?.trim()
      setDeliveryCustomerAddress(
        address ? { address, barangayCode: full?.barangayCode ?? null } : null
      )
      setDeliveryAddressLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [delivery.enabled, selectedCustomer?.id, selectedCustomer?.name])

  async function selectCustomer(customer: PosCustomer) {
    setSelectedCustomer(customer)
    // A customer registered as tax-exempt starts the sale VAT-exempt, with the
    // certificate on their profile filled in. Only a default: the cashier can
    // change it, and the sale still needs a manager's approval. A table tab's
    // sale already exists, so there is nothing to classify.
    if (customer.isTaxExempt && !fromTab?.posTransactionId) {
      setOutputVatCode(OUTPUT_VAT_EXEMPT)
      setTaxExemptionRef(customer.taxExemptionRef ?? '')
    }
    setCustomerSearch('')
    setCustomerResults([])
    setEmployeeResults([])
    setCustomerSearchOpen(false)
    setLoyaltyAccount(null)
    setLoyaltyProgram(null)
    const loyaltyRes = await getLoyaltyByCustomer(customer.id)
    if (loyaltyRes.success && loyaltyRes.data) {
      setLoyaltyAccount(loyaltyRes.data)
      const programRes = await getActiveLoyaltyProgram()
      if (programRes.success && programRes.data) setLoyaltyProgram(programRes.data)
    }
  }

  // "New Customer" leaves checkout for POS's own create form
  // (2026-09-18 client request) instead of the old in-page modal, so walk-ins
  // and CRM-added customers go through one form and one endpoint. The cart is
  // plain React state and this is a real route change, so it has to be stashed
  // first or the in-progress sale is silently lost — reusing the same
  // localStorage handoff the parked-sales page already resumes through
  // (see the rehydrate effect above).
  /**
   * Creating a customer starts a new sale, so the till is left empty rather
   * than carrying the old cart through the detour (client decision,
   * 2026-09-19). Anything already rung up is PARKED first — cleared from
   * the screen, never discarded — so it can be picked back up from Parked
   * Sales by this cashier or anyone else at the branch.
   *
   * This deliberately replaces the old stash-and-restore handoff. That
   * carried the cart and the customer across in localStorage, and the
   * overlap between it, the ?customerId= return and the parked row is what
   * produced three separate lost-customer bugs. One rule now: leave the
   * till clean, put the sale somewhere durable, come back to a fresh
   * screen.
   */
  async function goToCreateCustomer() {
    // Any previous handoff is stale the moment we decide not to carry one.
    clearCheckoutHandoff()

    const session = openSessions.find((os) => os.id === sessionId)
    if (cart.length > 0 && session) {
      const res = await parkSale({
        sessionId: session.id,
        terminalId: session.terminalId,
        label: `Held to add a customer — ${selectedCustomer?.name?.trim() || 'Walk-in'}`,
        cartData: {
          lines: cart,
          customerId: selectedCustomer?.id,
          promoCodeId: promoResult?.promoCode?.id,
          isXDeal: xDealActive || undefined,
          xDealReference: xDealActive ? xDealReference.trim() : undefined,
          exceptionReasonId: exceptionReasonId || undefined,
          exceptionNote: exceptionNote.trim() || undefined,
          creditApplicationWaived: creditApplicationWaived || undefined,
          creditApplicationOverridden: creditApplicationOverridden || undefined,
        },
      })
      if (!res.success) {
        // Refuse to navigate rather than silently drop the sale: nothing
        // else is holding it, so leaving would destroy it.
        setError(
          res.error ?? 'Could not hold this sale. Complete or park it before adding a customer.'
        )
        return
      }
      resetSale()
    } else if (cart.length > 0 && !session) {
      setError('Select a session before adding a customer, so the current sale can be held.')
      return
    }

    router.push('/pos/customers/new?returnTo=/pos/checkout')
  }

  /**
   * Raises a credit application for the cart that's already on screen.
   *
   * An installment sale needs an APPROVED application, and approval is
   * Business Owner only — so this cannot make the sale completable in one
   * visit. What it removes is the retyping: the cashier used to leave
   * checkout, find the customer again, and re-enter every item by hand.
   *
   * Reuses the two handoffs that already exist rather than inventing a
   * third: the cart goes through pos_resumed_cart (same as "New Customer"),
   * and the application form's own draft key carries the customer and the
   * installment lines across, labels included, so its item pickers render
   * filled in rather than blank.
   */
  function goToRaiseCreditApplication() {
    if (cart.length > 0) {
      // Unlike "New Customer", this detour DOES carry the cart: the
      // application is raised for these exact items, so leaving them behind
      // would mean re-entering every one of them on the form. Stamped with
      // the session so a later shift can't inherit it.
      writeCheckoutHandoff({
        lines: cart,
        customerId: selectedCustomer?.id,
        sessionId: sessionId || undefined,
        // Both are read off physical booklets, so losing them on this detour
        // meant finding the same two booklets and copying the same numbers
        // again on the way back.
        ...(documentType === 'delivery_receipt'
          ? { deliveryReceiptNumber: invoiceNumberInput.trim() || undefined }
          : { salesInvoiceNumber: invoiceNumberInput.trim() || undefined }),
        paymentReferences: payments.map((p) => p.referenceNumber ?? ''),
        exceptionReasonId: exceptionReasonId || undefined,
        exceptionNote: exceptionNote.trim() || undefined,
      })
    }
    // Docket NIG #105 — with an override in the cart, the till's down payment
    // and typed monthly go along; typed months pick the matching term.
    const typedHolder = planTyped ? inhouseInstallmentCartLines[0] : undefined
    const draftTermId = typedHolder
      ? financingTerms.find((t) => t.termMonths === Number(typedHolder.manualTermInput))?.id
      : planTermId || undefined
    const draftPlan = inhouseInstallmentCartLines.some((l) => l.priceOverridden)
      ? {
          financingTermId: draftTermId,
          ...(typedHolder || draftTermId ? { downPayment: planDownPayment.toFixed(2) } : {}),
          ...(typedHolder
            ? {
                manualMonthlyInstallment: planTypedMonthly.toFixed(2),
                firstDueDate: typedHolder.firstDueDateInput,
              }
            : {}),
        }
      : {}
    localStorage.setItem(
      'credit_application_draft',
      JSON.stringify({
        ...draftPlan,
        applicantCustomerId: selectedCustomer?.id,
        items: inhouseInstallmentCartLines.map((l) => ({
          itemId: l.itemId,
          itemLabel: l.itemName,
          estimatedPrice: l.unitPrice,
          // Scenario 64 item 28 — the physical unit already picked at the
          // till, remembered on the application so coming back to sell it
          // does not ask for a serial that has already been chosen.
          serialNumberId: l.serialNumberId,
          // Nov UAT — the application takes a ₱0 down payment only when an
          // item on it was price-overridden, so the cart's override goes along.
          priceOverridden: l.priceOverridden === true ? true : undefined,
          // Docket NIG #105 — and the price it was overridden to.
          ...(l.priceOverridden
            ? { overridePrice: true, customPrice: String(Math.round(l.unitPrice * 100) / 100) }
            : {}),
          // Item 29 — so the form's unit picker shows that unit, and offers
          // one for a serial line whose unit was not picked yet.
          serialNumberLabel: l.serialNumberLabel,
          isSerialTracked: l.isSerialTracked,
        })),
        // Docket NIG #116 — the sale's override reason and note explain the
        // price carried above.
        ...(inhouseInstallmentCartLines.some((l) => l.priceOverridden)
          ? {
              overrideReasonId: exceptionReasonId || undefined,
              overrideNote: exceptionNote.trim() || undefined,
            }
          : {}),
      })
    )
    const params = new URLSearchParams({
      applicantCustomerId: selectedCustomer?.id ?? '',
      applicantName: selectedCustomer?.name ?? '',
    })
    router.push(`/pos/credit-applications/new?${params.toString()}`)
  }

  function clearCustomer() {
    setSelectedCustomer(null)
    setLoyaltyAccount(null)
    setLoyaltyProgram(null)
    setCustomerSearch('')
  }

  // ─── Cart actions ──────────────────────────────────────────────────────────

  // Scenario 64 item 28 — turn the arriving application into a cart.
  //
  // Two passes, because both halves depend on state this render does not have
  // yet: the items have to be in the cart before they can be switched to
  // installment, and the picker's own list is not fetched until an installment
  // line exists. `stage` walks it through rather than a chain of booleans.
  useEffect(() => {
    if (!arrivingCreditApplication || arrivingCreditApplication.stage !== 'fetching') return
    if (!selectedCustomer || catalogItems.length === 0) return
    // Not before a session is picked and its branch's catalogue is in: checkout
    // asks for the session first now (it used to be picked automatically), and
    // building from the branchless catalogue loaded behind the picker stranded
    // the arrival on "Loading items…".
    if (!sessionId || !catalogStockKnown) return
    // Once per application, and enforced with a ref rather than the `stage`
    // above, because `stage` only advances after the fetch resolves. The
    // customer and the catalogue both arrive asynchronously, so a dep landing
    // mid-flight re-entered this and added every line a second time — which
    // the till showed as being asked for a serial twice for one item, and for
    // a serial-tracked item with one serial on hand, the second was
    // unanswerable. (React's dev double-invoke reproduces the same thing.)
    if (arrivalBuiltRef.current === arrivingCreditApplication.id) return
    arrivalBuiltRef.current = arrivingCreditApplication.id

    let cancelled = false
    // Set only once the cart has actually been built. The ref guard above
    // stops a second run adding the lines twice — but an attempt that gets
    // CANCELLED must release the guard, or the next run returns at it and the
    // arrival is stranded forever. That deadlock is exactly what happened:
    // the catalogue reloads when the session auto-selects, this effect
    // re-runs, its cleanup cancels the in-flight attempt, and the new run
    // finds the guard already claimed. The till sat empty with the last
    // diagnostic still on screen.
    let completed = false
    void (async () => {
      try {
        const res = await getCreditApplications({
          checkoutEligible: true,
          applicantCustomerId: selectedCustomer.id,
          unconsumed: true,
          limit: 50,
        })
        if (cancelled) return

        const application = (res.data?.data ?? []).find(
          (a) => a.id === arrivingCreditApplication.id
        )
        // Only the approved items: a partially approved application's declined
        // items are never sellable, and silently carting one would have someone
        // promising a customer what the owner refused.
        const approved = (application?.items ?? []).filter((i) => i.status === 'approved')
        const approvedPriceUseTypeId = application?.priceUseTypeId ?? null
        // Scenario 64 item 28 — the unit the cashier had already picked when
        // this application was raised. A preference, never a hold: only reused
        // when that serial is STILL in stock, since nothing reserved it and it
        // may have been sold, transferred or written off while the application
        // waited for approval.
        // Docket NIG #116 — a price typed on the application (Docket NIG #105
        // puts it on the line when the application is picked).
        const hasTypedPrice = approved.some((line) => line.customPrice != null)
        const rememberedSerials = new Map<string, { id: string; label: string }>()
        for (const line of approved) {
          const sn = line.serialNumber
          if (sn?.status === 'in_stock') {
            rememberedSerials.set(line.itemId, { id: sn.id, label: sn.serialNumber })
          }
        }

        // `catalogItems` is the page's own lookup, and itemLookup caps at 500
        // rows against a catalogue of ~1,400 — so an application's item is very
        // often simply not in it, which showed up as arriving at an empty till.
        // Anything missing is fetched by its own SKU rather than assumed absent.
        const found: LookupItem[] = []
        for (const line of approved) {
          const local = catalogItems.find((c) => c.id === line.itemId)
          if (local) {
            found.push(local)
            continue
          }
          const sku = line.item?.sku
          if (!sku) continue
          // stockBranchId, like the catalog load: at a caravan's register the
          // stock is the caravan's, not the host's.
          const lookup = await itemLookup(sku, stockBranchId ?? undefined)
          if (cancelled) return
          const match = ((lookup.data ?? []) as LookupItem[]).find((c) => c.id === line.itemId)
          if (match) found.push(match)
        }

        if (found.length === 0) {
          // Say why, rather than landing on an empty till. Silently clearing the
          // arrival left the seller looking at a blank screen with no idea
          // whether the click had even registered.
          setError(
            application
              ? 'None of this application’s approved items could be loaded for this branch, so the cart could not be built. Add them by hand, then pick the application below.'
              : 'That credit application could not be loaded — it may already have been used for a sale.'
          )
          arrivalBuiltRef.current = null
          setArrivingCreditApplication(null)
          return
        }
        // A short cart is worth saying out loud rather than letting the seller
        // notice at payment.
        if (found.length < approved.length) {
          setError(
            `${found.length} of ${approved.length} approved items were added — the rest could not be loaded for this branch.`
          )
        }

        // Last gate before touching the cart. Cancellation was checked inside
        // the lookup loop but not here, so an attempt cancelled after its
        // final lookup still added its lines — and the retry, which now
        // correctly reclaims the released guard, added them again. Two lines
        // for one item, and a serial prompt for each.
        if (cancelled) return
        completed = true
        found.forEach((item) => addToCart(item))
        setArrivingCreditApplication({
          id: arrivingCreditApplication.id,
          applicationNumber: arrivingCreditApplication.applicationNumber,
          stage: 'adding',
          expectedLines: found.length,
          priceUseTypeId: approvedPriceUseTypeId,
          rememberedSerials,
          hasTypedPrice,
          overrideReasonId: application?.overrideReason?.id ?? null,
          overrideNote: application?.overrideNote ?? null,
        })
      } catch (e) {
        // Without this the arrival died silently. An unhandled rejection in a
        // void async IIFE leaves the page on whatever it last rendered — which
        // is precisely the "nothing at the till" this was reported as, with
        // the last diagnostic still on screen and no clue why.
        if (cancelled) return
        arrivalBuiltRef.current = null
        setArrivingCreditApplication(null)
        setError(
          `Could not build the cart from this application: ${
            e instanceof Error ? e.message : String(e)
          }`
        )
      }
    })()
    return () => {
      cancelled = true
      // Hand the guard back so a re-run can finish the job.
      if (!completed) arrivalBuiltRef.current = null
    }
    // addToCart is stable enough for this one-shot arrival; re-running on every
    // cart change would re-add the lines it just added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // Deliberately catalogReady, not catalogItems (or its length): the list
    // refreshes in the background while the till is open, and each change
    // cancelled an attempt that was already in flight. Only whether it has
    // loaded matters here —
    // anything missing from it is fetched by SKU above anyway.
  }, [arrivingCreditApplication, selectedCustomer, catalogReady, sessionId, catalogStockKnown])

  useEffect(() => {
    if (arrivingCreditApplication?.stage !== 'adding') return
    if (cart.length < (arrivingCreditApplication.expectedLines ?? 0)) return
    // Installment is the whole point of an application — leaving the lines on
    // cash would show the cashier a picker with nothing in it.
    const lineIds = cart.map((l) => l.lineId)
    // Put back the unit that was already chosen, so returning to sell an
    // application does not ask for a serial picked before it was even raised.
    // Only onto a line that has none — anything picked since is the cashier's
    // own, more recent, choice.
    const remembered = arrivingCreditApplication.rememberedSerials
    if (remembered && remembered.size > 0) {
      setCart((prev) =>
        prev.map((l) => {
          if (l.serialNumberId || !l.isSerialTracked) return l
          const hit = remembered.get(l.itemId)
          return hit ? { ...l, serialNumberId: hit.id, serialNumberLabel: hit.label } : l
        })
      )
    }
    // Price Use before the term and down payment: changing it re-resolves the
    // line's price, and the down payment the application approved is measured
    // against that price.
    if (arrivingCreditApplication.priceUseTypeId) {
      setLinePriceUseTypeId(lineIds, arrivingCreditApplication.priceUseTypeId)
    }
    setLineInvoiceType(lineIds, 'installment')
    // Docket NIG #116 — the price typed on the application is an override on
    // the line (Docket NIG #105 puts it there); its reason and note go to the
    // sale unless the cashier already gave one. The Price Override Log shows
    // it as set on the application.
    if (arrivingCreditApplication.hasTypedPrice) {
      if (!exceptionReasonId && arrivingCreditApplication.overrideReasonId) {
        setExceptionReasonId(arrivingCreditApplication.overrideReasonId)
      }
      if (!exceptionNote.trim() && arrivingCreditApplication.overrideNote) {
        setExceptionNote(arrivingCreditApplication.overrideNote)
      }
    }
    // The Cash/Installment toggle is its own state, separate
    // from the lines' invoice type — without this the lines read installment
    // while the toggle still highlights Cash.
    setPaymentMode('installment')
    if (cashSubMode === 'card') setCashSubMode('cash_on_hand')
    arrivalSelectRef.current = arrivingCreditApplication.id
    setCreditApplicationId(arrivingCreditApplication.id)
    setArrivingCreditApplication(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivingCreditApplication, cart.length])

  // Scenario 72 Part 6 — builds the cart from an arriving Delivery Receipt:
  // one line per held unit, plus one per non-serial item at the DR's
  // quantity. Once-only per DR (the ref), released if the attempt is
  // cancelled — the same deadlock the credit-application arrival guards
  // against above.
  useEffect(() => {
    if (!arrivingDr || arrivingDr.stage !== 'fetching') return
    if (!selectedCustomer || catalogItems.length === 0) return
    // As for a credit application: not before a session and its branch's
    // catalogue.
    if (!sessionId || !catalogStockKnown) return
    if (drBuiltRef.current === arrivingDr.id) return
    drBuiltRef.current = arrivingDr.id
    let cancelled = false
    let completed = false
    void (async () => {
      const res = await getDeliveryReceipt(arrivingDr.id)
      if (cancelled) return
      const dr = res.data
      if (!dr || dr.status !== 'approved' || dr.purpose !== 'sales_invoice_to_follow') {
        setError('That delivery receipt is not waiting for a sale — it may already be invoiced.')
        drBuiltRef.current = null
        setArrivingDr(null)
        return
      }
      const toAdd: { item: LookupItem; qty: number; serial?: { id: string; label: string } }[] = []
      for (const line of dr.lines) {
        let item: LookupItem | undefined = catalogItems.find((c) => c.id === line.itemId)
        if (!item) {
          const lookup = await itemLookup(line.item.sku, stockBranchId ?? undefined)
          if (cancelled) return
          item = ((lookup.data ?? []) as LookupItem[]).find((c) => c.id === line.itemId)
        }
        if (!item) continue
        toAdd.push({
          item,
          qty: line.serialNumber ? 1 : line.quantity,
          serial: line.serialNumber
            ? { id: line.serialNumber.id, label: line.serialNumber.serialNumber }
            : undefined,
        })
      }
      if (cancelled) return
      if (toAdd.length < dr.lines.length) {
        setError(
          `${toAdd.length} of ${dr.lines.length} items on ${dr.drNumber} could be loaded for this branch.`
        )
      }
      completed = true
      toAdd.forEach(({ item, qty, serial }) => addToCart(item, qty, serial))
      const serialLines = toAdd.filter(({ item }) => item.isSerialTracked).length
      const plainItems = new Set(
        toAdd.filter(({ item }) => !item.isSerialTracked).map(({ item }) => item.id)
      )
      setArrivingDr({
        id: dr.id,
        stage: 'adding',
        drNumber: dr.drNumber,
        expectedLines: serialLines + plainItems.size,
      })
    })().catch((e: unknown) => {
      if (cancelled) return
      drBuiltRef.current = null
      setArrivingDr(null)
      setError(
        `Could not build the cart from this delivery receipt: ${e instanceof Error ? e.message : String(e)}`
      )
    })
    return () => {
      cancelled = true
      if (!completed) drBuiltRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivingDr, selectedCustomer, catalogReady, sessionId, catalogStockKnown])

  // The DR's held units went onto its lines as they were created (addToCart's
  // presetSerial); this puts the cart on cash — a DR sale is cash / charge
  // only for now (developer decision, 2026-10-15) — and links the DR.
  useEffect(() => {
    if (arrivingDr?.stage !== 'adding') return
    if (cart.length < (arrivingDr.expectedLines ?? 0)) return
    setLineInvoiceType(
      cart.map((l) => l.lineId),
      'cash'
    )
    setPaymentMode('cash')
    // This sale invoices the DR, so its number is a Sales Invoice No. — a DR
    // number restored from a handoff belongs to the old booklet flow.
    if (documentType === 'delivery_receipt') {
      setDocumentType('sales_invoice')
      setInvoiceNumberInput('')
      setDocumentSwitchNote('')
    }
    setDeliveryReceipt({ id: arrivingDr.id, drNumber: arrivingDr.drNumber ?? '' })
    setArrivingDr(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivingDr, cart.length])

  // Reasserts the arrival's application once the picker's list has loaded it.
  // Runs at most once per arrival: the ref is cleared as soon as it takes, so
  // this can never fight a cashier who then picks a different application.
  useEffect(() => {
    const wanted = arrivalSelectRef.current
    if (!wanted) return
    if (!approvedCreditApplications.some((a) => a.id === wanted)) return
    arrivalSelectRef.current = null
    if (creditApplicationId !== wanted) setCreditApplicationId(wanted)
  }, [approvedCreditApplications, creditApplicationId])

  /** `presetSerial` — Scenario 72 Part 6: a unit already chosen elsewhere
   *  (a Delivery Receipt's held unit), put on the line as it is created
   *  rather than patched on afterwards, and with no picker opened for it. */
  function addToCart(item: LookupItem, qty = 1, presetSerial?: { id: string; label: string }) {
    // Reserve mode (Scenario 03, Part 3): a SkuReservation is one item +
    // quantity, no serial required — treat every item as plain SKU+qty and
    // cap the cart at a single line (a new pick replaces it, matching this
    // page's no-toast convention of just updating the visible state).
    const isReserveMode = saleMode === 'reserve'
    const lineId = crypto.randomUUID()
    // Docket NIG #116 — every new sale-mode line starts on CR-BR, or on the
    // item's lowest in-house price when CR-BR does not price it (the catalog
    // says which); the cashier can switch it per line afterward. An item the
    // catalog had no default for still starts on CR-BR, which then shows it
    // as unpriced. Reserve mode never resolves Price Use at all.
    const crbrTypeId = priceUseTypes.find((t) => t.name.trim().toUpperCase() === 'CR-BR')?.id
    const catalogDefault = item.defaultPriceUseTypeId
    const defaultPriceUseTypeId = isReserveMode
      ? undefined
      : catalogDefault && priceUseTypes.some((t) => t.id === catalogDefault)
        ? catalogDefault
        : crbrTypeId
    setCart((prev) => {
      const existing = prev.find((l) => l.itemId === item.id)
      if (existing && !isReserveMode) {
        if (existing.isSerialTracked) {
          // Another physical unit of the same item — a sibling line, not a
          // quantity bump, since it needs its own serial picked separately.
          const siblingLine: CartLine = {
            lineId,
            itemId: item.id,
            itemName: item.name,
            sku: item.sku,
            brandName: item.brandName,
            categoryName: item.category?.name,
            modelNumber: item.modelNumber,
            // This branch only runs when !isReserveMode (see the outer if) —
            // a real sale line, so pricing defers to Price Use, not the
            // catalog's reference price (never show a price before it's
            // actually resolved — that's exactly what the item price cell
            // and the Order Summary total must agree on).
            unitPrice: 0,
            // One payment mode per cart, never per item — a newly added line
            // joins whatever mode the cart is already in.
            invoiceType: cartInvoiceMode,
            quantity: 1,
            taxRate: item.taxRate ?? null,
            uomCode: item.uomCode,
            allowDecimal: item.allowDecimal ?? false,
            pricingMode: item.pricingMode ?? null,
            isSerialTracked: true,
            requiresSecondarySerial: item.requiresSecondarySerial ?? false,
            serialNumberId: presetSerial?.id,
            serialNumberLabel: presetSerial?.label,
            priceResolved: false,
            priceListItemId: null,
            priceUseTypeId: defaultPriceUseTypeId,
            ...freebieDefaults(item, prev),
          }
          return [...prev, siblingLine]
        }
        return prev.map((l) =>
          l.itemId === item.id ? { ...l, quantity: parseFloat((l.quantity + qty).toFixed(3)) } : l
        )
      }
      const newLine: CartLine = {
        lineId,
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        brandName: item.brandName,
        categoryName: item.category?.name,
        modelNumber: item.modelNumber,
        // Reserve mode never submits as a real sale, so Price Use resolution
        // doesn't apply there — it keeps the catalog reference price. A real
        // sale line starts at 0, not item.price: showing any price before
        // Price Use resolves it would leak the un-resolved reference price
        // into the Order Summary total, same thing the per-line "Select
        // Price Use" placeholder exists to prevent.
        unitPrice: isReserveMode ? item.price : 0,
        // One payment mode per cart, never per item — a newly added line
        // joins whatever mode the cart is already in.
        invoiceType: isReserveMode ? undefined : cartInvoiceMode,
        quantity: isReserveMode ? qty : item.isSerialTracked ? 1 : qty,
        taxRate: item.taxRate ?? null,
        uomCode: item.uomCode,
        allowDecimal: item.allowDecimal ?? false,
        pricingMode: item.pricingMode ?? null,
        isSerialTracked: isReserveMode ? false : (item.isSerialTracked ?? false),
        requiresSecondarySerial: item.requiresSecondarySerial ?? false,
        serialNumberId: presetSerial?.id,
        serialNumberLabel: presetSerial?.label,
        // Reserve mode never submits as a real sale, so Price Use resolution
        // doesn't apply — treat it as already "resolved" so it never blocks.
        priceResolved: isReserveMode,
        priceListItemId: null,
        priceUseTypeId: defaultPriceUseTypeId,
        ...(isReserveMode ? {} : freebieDefaults(item, prev)),
      }
      return isReserveMode ? [newLine] : [...prev, newLine]
    })
    if (item.isSerialTracked && !isReserveMode && !presetSerial) {
      setSerialPickerStage('primary')
      setSerialPickerTarget({
        lineId,
        itemId: item.id,
        itemName: item.name,
        unitPrice: item.price,
        quantity: 1,
        isSerialTracked: true,
        requiresSecondarySerial: item.requiresSecondarySerial ?? false,
      })
    }
  }

  // Cart lines carry mode-specific shape (e.g. addToCart forces
  // isSerialTracked: false while in reserve mode) — a stale cart from a
  // different mode could silently skip serial selection or trip the
  // reserve mode's exactly-one-line check, so switching modes clears it.
  function handleSaleModeChange(mode: 'sale' | 'reserve') {
    if (mode !== saleMode) setCart([])
    setSaleMode(mode)
  }

  // Per-line payment mode (Pay Now/Installment) — switching a line away
  // from installment clears its financing term/down-payment/provider so
  // stale state doesn't linger if it's switched back later; switching away
  // from cash clears its payNowMethod tag the same way.
  // lineIds accepts an array so a displayed row that collapses several
  // physical-unit CartLines (grouped serial-tracked items, same item/qty>1)
  // updates them all together — a customer doesn't split identical units of
  // one item across different payment modes within a single row.
  function setLineInvoiceType(lineIds: string | string[], mode: PosInvoiceType) {
    const ids = new Set(Array.isArray(lineIds) ? lineIds : [lineIds])
    setCart((prev) =>
      prev.map((l) =>
        // A freebie / tie-up is never financed — it stays on cash (Nov UAT #28).
        ids.has(l.lineId) && !(l.promoTag && mode === 'installment')
          ? {
              ...l,
              invoiceType: mode,
              ...(mode !== 'installment'
                ? {
                    financingTermId: undefined,
                    downPaymentInput: undefined,
                    downPaymentAutoForPriceListItemId: undefined,
                    installmentProvider: undefined,
                  }
                : {}),
              ...(mode !== 'cash' ? { payNowMethod: undefined } : {}),
            }
          : l
      )
    )
  }

  // Changing a line's own Price Use just updates the field — the back-fill
  // effect above reacts to the resulting resolution fetch and fills/clears
  // unitPrice/priceListItemId/priceResolved the same way it does on initial
  // add, skipping this line entirely if it already carries a typed-over
  // price (priceOverridden).
  function setLinePriceUseTypeId(lineIds: string | string[], priceUseTypeId: string) {
    const ids = new Set(Array.isArray(lineIds) ? lineIds : [lineIds])
    setCart((prev) => prev.map((l) => (ids.has(l.lineId) ? { ...l, priceUseTypeId } : l)))
  }

  // A typed plan only exists on an in-house installment line of an ordinary
  // sale (the server refuses it anywhere else), so it is dropped the moment the
  // line goes to cash or TPF, or the sale becomes an X-Deal or an Employee
  // Appliance Loan — rather than leaving the cashier to find out at Confirm.
  useEffect(() => {
    setCart((prev) => {
      let changed = false
      const next = prev.map((l) => {
        if (!l.manualPlan) return l
        const stillValid =
          l.invoiceType === 'installment' &&
          l.installmentProvider !== 'tpf' &&
          !xDealActive &&
          !employeeApplianceLoanActive
        if (stillValid) return l
        changed = true
        return withoutTypedPlan(l)
      })
      return changed ? next : prev
    })
  }, [cart, xDealActive, employeeApplianceLoanActive])

  // Switching an installment line's provider clears whatever the OTHER
  // provider's fields held — inhouse's financingTermId doesn't apply to TPF,
  // and there's nothing for TPF to clear going the other way. The down
  // payment survives the switch in both directions: both providers collect
  // one at the register, under the same 10% floor.
  function setLineInstallmentProvider(lineIds: string | string[], provider: InstallmentProvider) {
    const ids = new Set(Array.isArray(lineIds) ? lineIds : [lineIds])
    setCart((prev) =>
      prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        if (provider !== 'tpf') return { ...l, installmentProvider: provider }
        // TPF has no financing term to pick, so there's no term-selection
        // moment to hang the down-payment pre-fill off the way inhouse does
        // (see setLineFinancingTermId) — seed it here instead, so the panel
        // never opens on a blank field that reads as "nothing to collect".
        // Same price-list-over-10% priority as an inhouse line's.
        return {
          ...l,
          installmentProvider: provider,
          financingTermId: undefined,
          downPaymentInput: l.downPaymentInput ?? defaultLineDownPayment(l).toFixed(2),
          downPaymentAutoForPriceListItemId: l.downPaymentInput
            ? l.downPaymentAutoForPriceListItemId
            : (l.priceListItemId ?? null),
        }
      })
    )
  }

  /**
   * Scenario 71 — waives the credit application. The rows then take what the
   * price list quotes: any in-house row with no term yet gets its rate card's
   * first quoted term, which fills the down payment and the monthly as picking
   * a term always does. Everything stays editable ("Type the terms yourself"
   * starts from what the row quotes).
   */
  function toggleCreditApplicationWaiver(on: boolean) {
    setCreditApplicationWaived(on)
    if (!on) {
      // The TPF reason only explains a waiver (Oct 29 UAT CA-02).
      const picked = overrideReasons.find((r) => r.id === exceptionReasonId)
      if (picked?.name === TPF_WAIVER_REASON) setExceptionReasonId('')
      return
    }
    setCreditApplicationOverridden(false)
    setCreditApplicationId('')
    const termFor = (l: CartLine) =>
      [...(l.priceListCardTermMonths ?? [])]
        .sort((a, b) => a - b)
        .map((months) => financingTerms.find((t) => t.termMonths === months)?.id)
        .find(Boolean)
    const idsByTerm = new Map<string, string[]>()
    for (const l of inhouseInstallmentCartLines) {
      if (l.financingTermId || l.manualPlan) continue
      const termId = termFor(l)
      if (!termId) continue
      idsByTerm.set(termId, [...(idsByTerm.get(termId) ?? []), l.lineId])
    }
    for (const [termId, lineIds] of idsByTerm) setLineFinancingTermId(lineIds, termId)
  }

  /**
   * Scenario 71 — overrides the credit application: the cashier picks one of the
   * customer's applications that does not cover the cart or is not approved yet,
   * and the sale goes ahead on it with a reason and a note. Starts with nothing
   * picked either way, so an application chosen for the ordinary route (or for
   * the override) never carries across by accident.
   */
  function toggleCreditApplicationOverride(on: boolean) {
    setCreditApplicationOverridden(on)
    setCreditApplicationId('')
    if (on) setCreditApplicationWaived(false)
  }

  /**
   * Scenario 67 — ticking X-Deal puts the whole cart in the only shape an
   * X-Deal can take (inhouse installment, no credit application) rather than
   * leaving the cashier to find out at Confirm. Unticking leaves the cart
   * as it is; the usual down-payment floor and credit-application
   * requirement simply apply again.
   */
  function toggleXDeal(on: boolean) {
    setXDealChecked(on)
    if (!on) {
      // The box the X-Deal left blank goes back to what a plan starts at.
      setCart((prev) =>
        prev.map((l) =>
          l.invoiceType === 'installment' && !l.downPaymentInput
            ? {
                ...l,
                downPaymentInput: defaultLineDownPayment(l).toFixed(2),
                downPaymentAutoForPriceListItemId: l.priceListItemId ?? null,
              }
            : l
        )
      )
      return
    }
    setCreditApplicationWaived(false)
    setCreditApplicationOverridden(false)
    setEmployeeApplianceLoanChecked(false)
    setCreditApplicationId('')
    setPaymentMode('installment')
    if (cashSubMode === 'card') setCashSubMode('cash_on_hand')
    const lineIds = cart.map((l) => l.lineId)
    setLineInvoiceType(lineIds, 'installment')
    setLineInstallmentProvider(lineIds, 'inhouse')
    // Scenario 68 — starts fully bartered (₱0 now); the cashier types in
    // whatever part is paid at the register.
    setCart((prev) =>
      prev.map((l) => ({
        ...l,
        downPaymentInput: '',
        downPaymentAutoForPriceListItemId: undefined,
      }))
    )
  }

  /**
   * Copies an approved application's agreed terms onto the cart.
   *
   * Without this the cashier re-keys the down payment and term at checkout,
   * with the line defaulting to a generic 10% — so the figures actually
   * charged could differ from the ones the customer agreed to and the owner
   * approved, and nothing would object. The application is the record of
   * that agreement, so selecting one should carry it.
   *
   * An application holds ONE term and ONE total down payment for the whole
   * bundle, while the cart tracks them per line, so a multi-item bundle
   * apportions the down payment pro-rata by line value — with any rounding
   * remainder pushed onto the last line so the parts still sum to the
   * approved total.
   */
  function applyCreditApplicationTerms(
    applicationId: string,
    /** The list to look the application up in. The auto-apply below calls
     * this from inside the fetch that produced the list, before React has
     * committed it to state, so it has to pass its own copy. */
    from?: typeof approvedCreditApplications,
    /** The cashier picked the application, asking for ITS figures. */
    startOver = false
  ) {
    const application = (from ?? approvedCreditApplications).find((a) => a.id === applicationId)
    if (!application) return
    // Docket NIG #105 — one with its own price brings it all (price, down
    // payment, monthly) in the effect below.
    if (hasOwnPrice(application)) return
    // Not a plan the cashier typed — those stay as typed (Scenario 71).
    const lines = inhouseInstallmentCartLines.filter((l) => !l.manualPlan)
    if (lines.length === 0) return

    // Apportion on the SAME amount the submit check measures against —
    // effectiveUnitPrice × quantity, tax included. Splitting on the raw
    // unitPrice instead left every share about 12% short under exclusive
    // pricing, so a sale built from an approved application was refused
    // with "down payment must be at least the floor % of its sale amount".
    const lineAmount = (l: CartLine) =>
      effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity
    const approvedDp = application.downPayment ?? null
    // The approved down payment is the plan's one figure, shared out across the
    // lines by price. (It is also the price list's own figure whenever the list
    // quotes the term — the application is held to that when it is raised — so
    // the plan keeps the price list's monthly.)
    const total = lines.reduce((sum, l) => sum + lineAmount(l), 0)

    let allocated = 0
    const dpByLine = new Map<string, string>()
    if (approvedDp != null && total > 0) {
      lines.forEach((l, idx) => {
        const isLast = idx === lines.length - 1
        const rawShare = isLast
          ? approvedDp - allocated
          : Math.round(approvedDp * (lineAmount(l) / total) * 100) / 100
        allocated += rawShare
        // The approved down payment is shared out as approved. There is no
        // 10% floor to raise a share to any more (2026-10-20: an application
        // may be approved below it, and the till takes it as approved) — only
        // "never 0", so a share that rounds away still collects a centavo.
        const share = Math.max(rawShare, 0.01)
        dpByLine.set(l.lineId, share.toFixed(2))
      })
    }

    // The application only fills in what the cashier has not changed (see
    // posEditedRef) — their figure, higher or lower, is the one that stands.
    const keepTerm = !startOver && (posEditedRef.current.term || lines.some((l) => l.tillTerm))
    const keepDownPayment =
      !startOver && (posEditedRef.current.dp || lines.some((l) => l.tillDownPayment))
    if (keepTerm && keepDownPayment) return
    setCart((prev) =>
      prev.map((l) => {
        if (!lines.some((x) => x.lineId === l.lineId)) return l
        let next = startOver ? { ...l, tillTerm: undefined, tillDownPayment: undefined } : l
        if (!keepTerm && application.financingTermId) {
          next = { ...next, financingTermId: application.financingTermId }
        }
        if (!keepDownPayment && dpByLine.has(l.lineId)) {
          next = {
            ...next,
            downPaymentInput: dpByLine.get(l.lineId)!,
            // An approved application's figure is authoritative until the
            // cashier says otherwise — a later Price Use change must not treat
            // it as a stale auto-fill and silently recompute it away.
            downPaymentAutoForPriceListItemId: undefined,
          }
        }
        return next
      })
    )
  }

  function setLineFinancingTermId(lineIds: string | string[], financingTermId: string) {
    const ids = new Set(Array.isArray(lineIds) ? lineIds : [lineIds])
    setCart((prev) =>
      prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        // Scenario 68 — not on an X-Deal: its down payment is whatever part
        // the cashier says is paid now, blank meaning fully bartered.
        if (xDealActive) return { ...l, financingTermId }
        // A figure the cashier typed stays (2026-10-28: the down payment is a
        // field, whatever the price list says). Anything the system put there
        // is refreshed — pre-filled as soon as a term is picked, so the cart
        // never sits at a blank/0 that reads as "nothing to collect" — from
        // the price list's down payment, else the 10% default. Whole pesos,
        // rounded UP for the 10%, so never centavos.
        const typed = !!l.downPaymentInput && l.downPaymentAutoForPriceListItemId === undefined
        if (typed) return { ...l, financingTermId }
        return {
          ...l,
          financingTermId,
          downPaymentInput: defaultLineDownPayment(l).toFixed(2),
          downPaymentAutoForPriceListItemId: l.priceListItemId ?? null,
        }
      })
    )
  }

  // ─── Typed installment plan (Scenario 71) ──────────────────────────────────
  //
  // A row's figures are per unit, like its down payment: every unit of a row
  // gets the same months, installment and first due date, and the server adds
  // them up when units (or rows) share a plan.

  /** The line's sale amount, measured the way the submit checks do. */
  function saleAmountOf(l: CartLine): number {
    return (
      Math.round(
        effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity * 100
      ) / 100
    )
  }

  /** Turns the typed plan on for a row, seeded from what the row shows now, so
   * the cashier edits a plan instead of starting from a blank. */
  function startTypedPlan(lineIds: string[]) {
    const ids = new Set(lineIds)
    // The date entered on the sale, else the application's while it can still be
    // used, else a month out; the application's rebate, else the automatic one.
    const applicationDate =
      pickedApplication?.firstDueDate &&
      applicationFmiNote(pickedApplication.firstDueDate)?.warn === false
        ? pickedApplication.firstDueDate.slice(0, 10)
        : null
    const enteredDate = fmiDateInput && !fmiDateProblem(fmiDateInput) ? fmiDateInput : null
    const firstDueDate = enteredDate ?? applicationDate ?? dateInputFromToday({ months: 1 })
    setCart((prev) =>
      prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        const sale = saleAmountOf(l)
        const months = financingTerms.find((t) => t.id === l.financingTermId)?.termMonths ?? 12
        const enteredDownPayment = parseFloat(l.downPaymentInput ?? '')
        const downPayment = Number.isFinite(enteredDownPayment)
          ? enteredDownPayment
          : Math.ceil(sale * DOWN_PAYMENT_FLOOR_RATE)
        // What the row is quoting right now (a rate card's monthly included)
        // when a term is picked; otherwise the figure that just covers the sale.
        const shown = l.financingTermId ? installmentPreviews[l.lineId] : null
        const monthly = shown
          ? Number(shown.monthlyInstallment)
          : coveringMonthly(sale, downPayment, months)
        return {
          ...l,
          manualPlan: true,
          manualTermInput: String(months),
          manualMonthlyInput: monthly.toFixed(2),
          manualRebateInput: applicationRebate?.toFixed(2),
          firstDueDateInput: firstDueDate,
          downPaymentInput: downPayment.toFixed(2),
          downPaymentAutoForPriceListItemId: undefined,
        }
      })
    )
  }

  function patchTypedPlan(
    lineIds: string[],
    patch: Partial<
      Pick<
        CartLine,
        | 'manualTermInput'
        | 'manualMonthlyInput'
        | 'manualRebateInput'
        | 'firstDueDateInput'
        | 'downPaymentInput'
      >
    >
  ) {
    const ids = new Set(lineIds)
    setCart((prev) => prev.map((l) => (ids.has(l.lineId) ? { ...l, ...patch } : l)))
  }

  // The typed plan's down payment and monthly are the PLAN's, typed once; the
  // lines carry shares of them. What was typed is kept as typed while the field
  // has it, so a half-typed "12." is not reformatted under the cashier's fingers.
  const [planTypedDraft, setPlanTypedDraft] = useState<{
    downPaymentInput?: string
    manualMonthlyInput?: string
  }>({})
  const planTypedMonthly =
    Math.round(
      inhouseInstallmentCartLines.reduce(
        (s, l) => s + (parseFloat(l.manualMonthlyInput ?? '') || 0),
        0
      ) * 100
    ) / 100
  useEffect(() => {
    // A draft that no longer says what the lines add up to (a one-tap plan, the
    // rate card's values, an item added) gives way to the real figure.
    setPlanTypedDraft((d) => {
      const dp = parseFloat(d.downPaymentInput ?? '')
      const monthly = parseFloat(d.manualMonthlyInput ?? '')
      const next = {
        downPaymentInput:
          Number.isFinite(dp) && Math.abs(dp - planDownPayment) > 0.004
            ? undefined
            : d.downPaymentInput,
        manualMonthlyInput:
          Number.isFinite(monthly) && Math.abs(monthly - planTypedMonthly) > 0.004
            ? undefined
            : d.manualMonthlyInput,
      }
      return next.downPaymentInput === d.downPaymentInput &&
        next.manualMonthlyInput === d.manualMonthlyInput
        ? d
        : next
    })
  }, [planDownPayment, planTypedMonthly])

  /** The typed panel's edits, for a plan of several items: months and the first
   * due date go on every line as they are; the down payment and the monthly are
   * totals, shared out across the lines by price. */
  function patchTypedPlanTotals(
    _lineIds: string[],
    patch: Partial<
      Pick<
        CartLine,
        | 'manualTermInput'
        | 'manualMonthlyInput'
        | 'manualRebateInput'
        | 'firstDueDateInput'
        | 'downPaymentInput'
      >
    >
  ) {
    const { downPaymentInput, manualMonthlyInput, ...shared } = patch
    if (Object.keys(shared).length > 0) patchTypedPlan(planLineIds, shared)
    if (downPaymentInput !== undefined) {
      setPlanTypedDraft((d) => ({ ...d, downPaymentInput }))
      const n = parseFloat(downPaymentInput)
      if (Number.isFinite(n) && n >= 0 && n <= planSaleAmount) setPlanDownPayment(n)
    }
    if (manualMonthlyInput !== undefined) {
      setPlanTypedDraft((d) => ({ ...d, manualMonthlyInput }))
      const n = parseFloat(manualMonthlyInput)
      if (Number.isFinite(n) && n > 0) {
        const shares = shareByAmount(planRows, n)
        setCart((prev) =>
          prev.map((l) =>
            shares.has(l.lineId)
              ? { ...l, manualMonthlyInput: shares.get(l.lineId)!.toFixed(2) }
              : l
          )
        )
      }
    }
  }

  // One plan per cart: every installment line carries the plan of the first one
  // — its provider, and its term (or its typed months and first due date). A line
  // added to the cart afterwards, or a restored or resumed cart still in the old
  // item-by-item shape, comes into line here. And every line has a down payment
  // from the start (its price-list figure, else the 10% default), so the plan's
  // field shows what the sale will use before a term is even picked.
  useEffect(() => {
    const lines = cart.filter((l) => l.invoiceType === 'installment')
    if (lines.length === 0) return
    const holder = lines[0]
    const holderProvider = holder.installmentProvider ?? 'inhouse'
    const off = lines
      .slice(1)
      .filter(
        (l) =>
          (l.installmentProvider ?? 'inhouse') !== holderProvider ||
          (holderProvider !== 'tpf' &&
            (!!l.manualPlan !== !!holder.manualPlan ||
              (holder.manualPlan
                ? l.manualTermInput !== holder.manualTermInput ||
                  l.manualRebateInput !== holder.manualRebateInput ||
                  l.firstDueDateInput !== holder.firstDueDateInput
                : (l.financingTermId ?? '') !== (holder.financingTermId ?? ''))))
      )
    const unseeded = xDealActive ? [] : lines.filter((l) => l.downPaymentInput === undefined)
    if (off.length === 0 && unseeded.length === 0) return
    const offIds = new Set(off.map((l) => l.lineId))
    const unseededIds = new Set(unseeded.map((l) => l.lineId))
    setCart((prev) =>
      prev.map((l) => {
        let next = l
        if (offIds.has(l.lineId)) {
          if (holderProvider === 'tpf') {
            next = {
              ...withoutTypedPlan(l),
              installmentProvider: 'tpf',
              financingTermId: undefined,
            }
          } else if (holder.manualPlan) {
            const months = Number(holder.manualTermInput) || 12
            const sale = saleAmountOf(l)
            const dp = parseFloat(l.downPaymentInput ?? '') || defaultLineDownPayment(l)
            next = {
              ...l,
              installmentProvider: 'inhouse',
              financingTermId: undefined,
              manualPlan: true,
              manualTermInput: holder.manualTermInput,
              manualRebateInput: holder.manualRebateInput,
              firstDueDateInput: holder.firstDueDateInput,
              manualMonthlyInput: coveringMonthly(sale, dp, months).toFixed(2),
            }
          } else {
            next = {
              ...withoutTypedPlan(l),
              installmentProvider: 'inhouse',
              financingTermId: holder.financingTermId,
            }
          }
        }
        if (unseededIds.has(l.lineId) && next.downPaymentInput === undefined) {
          next = {
            ...next,
            downPaymentInput: defaultLineDownPayment(next).toFixed(2),
            downPaymentAutoForPriceListItemId: next.priceListItemId ?? null,
          }
        }
        return next
      })
    )
    // saleAmountOf / defaultLineDownPayment read only the line and the sale's
    // tax settings, which are what re-run this through `cart`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, xDealActive])

  // A line's down payment share is written once, when the plan's figure is typed
  // or seeded; a later quantity, price override or Price Use change does not move
  // it. When a share ends up above what its line now costs, share the plan's
  // figure out again (capped at what the items cost) instead of refusing the
  // sale at submit with "<item>'s down payment must be between 0 and its sale
  // amount" — the server holds every line to the same cap.
  useEffect(() => {
    const overShared = installmentCartLines.some(
      (l) => lineDownPayment(l) > saleAmountOf(l) + 0.005
    )
    if (!overShared) return
    const split = splitDownPayment(planRows, Math.min(planDownPayment, planSaleAmount), {
      allowZero: true,
    })
    if (!split.ok) return
    setCart((prev) =>
      prev.map((l) =>
        split.byLine.has(l.lineId)
          ? {
              ...l,
              downPaymentInput: split.byLine.get(l.lineId)!.toFixed(2),
              downPaymentAutoForPriceListItemId: undefined,
            }
          : l
      )
    )
    // planRows / planDownPayment / planSaleAmount all derive from `cart`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, activeTaxRate, inclusivePricing, isTaxExempt])

  // The typed monthly is the plan's, typed once; each line holds a share of it,
  // and a line's share has to follow what the line costs: above 0 for a line that
  // costs something (the server refuses it otherwise — "lines.1
  // .manualMonthlyInstallment must be a positive number"), and 0 for a ₱0.00 line
  // (an outdoor unit overridden to nothing), which has nothing to pay. A line
  // that is priced AFTER its share was written — an unpriced item (INSTALLATION)
  // given its price by an override, a Price Use back-fill, a quantity change —
  // still holds the 0.00 it had while it cost nothing, and the sum the till
  // checks hides it; the same the other way round when a line holding a share is
  // overridden to ₱0.00. When that happens, share the plan's monthly out again by
  // price; its total stays exactly as typed.
  useEffect(() => {
    const typedLines = inhouseInstallmentCartLines.filter((l) => l.manualPlan)
    const outOfStep = typedLines.some((l) => {
      const holdsShare = parseFloat(l.manualMonthlyInput ?? '') > 0
      return saleAmountOf(l) > 0 ? !holdsShare : holdsShare
    })
    // Nothing to share out to when no line costs anything.
    const anythingToPay = typedLines.some((l) => saleAmountOf(l) > 0)
    if (!outOfStep || !anythingToPay || !(planTypedMonthly > 0)) return
    const typedIds = new Set(typedLines.map((l) => l.lineId))
    const rows = planRows.filter((r) => r.lineIds.every((id) => typedIds.has(id)))
    const shares = shareByAmount(rows, planTypedMonthly)
    const next = new Map<string, string>()
    let changed = false
    for (const l of typedLines) {
      const share = shares.get(l.lineId)
      if (share === undefined) continue
      const value = share.toFixed(2)
      if (value !== l.manualMonthlyInput) changed = true
      next.set(l.lineId, value)
    }
    // A share that still rounds to nothing leaves nothing to change: stop here
    // rather than write the same figures back in a loop.
    if (!changed) return
    setCart((prev) =>
      prev.map((l) => (next.has(l.lineId) ? { ...l, manualMonthlyInput: next.get(l.lineId)! } : l))
    )
    // saleAmountOf / planRows / planTypedMonthly all derive from `cart` and the
    // sale's tax settings, which are what re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, activeTaxRate, inclusivePricing, isTaxExempt])

  /** "50% down, the balance in 60 days" — the common case in one tap. */
  function applySixtyDayPlan(lineIds: string[]) {
    const ids = new Set(lineIds)
    setCart((prev) =>
      prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        const sale = saleAmountOf(l)
        const downPayment = Math.ceil(toCents(sale) / 2) / 100
        return {
          ...l,
          manualPlan: true,
          manualTermInput: '1',
          manualMonthlyInput: coveringMonthly(sale, downPayment, 1).toFixed(2),
          manualRebateInput: undefined,
          firstDueDateInput: dateInputFromToday({ days: 60 }),
          downPaymentInput: downPayment.toFixed(2),
          downPaymentAutoForPriceListItemId: undefined,
        }
      })
    )
  }

  /** Back to the rate card / Financing Term plan the row had. */
  function applyRateCardPlan(lineIds: string[]) {
    const ids = new Set(lineIds)
    const termId = cart.find((l) => ids.has(l.lineId))?.financingTermId
    setCart((prev) =>
      prev.map((l) =>
        ids.has(l.lineId)
          ? {
              ...withoutTypedPlan(l),
              downPaymentInput: undefined,
              downPaymentAutoForPriceListItemId: undefined,
              tillDownPayment: undefined,
            }
          : l
      )
    )
    // The term the row had comes back with its own down payment.
    if (termId) setLineFinancingTermId(lineIds, termId)
  }

  function setQty(itemId: string, qty: number) {
    const line = cart.find((l) => l.itemId === itemId)
    if (line?.isSerialTracked) {
      if (qty < 1) removeFromCart(itemId)
      return
    }
    const min = line?.allowDecimal ? 0.001 : 1
    if (qty < min) {
      removeFromCart(itemId)
      return
    }
    setCart((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, quantity: qty } : l)))
  }

  function removeFromCart(itemId: string) {
    setCart((prev) => prev.filter((l) => l.itemId !== itemId))
  }

  function removeCartLine(lineId: string) {
    setCart((prev) => prev.filter((l) => l.lineId !== lineId))
  }

  // Multiple serial-tracked units of the same item are grouped into one
  // cart row (see displayGroups) — its stepper adds/removes a whole line
  // at a time (each unit needs its own serial), rather than adjusting a
  // single line's quantity number the way non-serial items do.
  function addUnitOfItem(itemId: string) {
    const template = cart.find((l) => l.itemId === itemId)
    if (!template) return
    const siblingLine: CartLine = {
      ...template,
      lineId: crypto.randomUUID(),
      serialNumberId: undefined,
      serialNumberLabel: undefined,
      secondarySerialNumberId: undefined,
      secondarySerialNumberLabel: undefined,
    }
    setCart((prev) => [...prev, siblingLine])
    setSerialPickerStage('primary')
    setSerialPickerTarget(siblingLine)
  }

  function removeLastUnitOfItem(itemId: string) {
    setCart((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].itemId === itemId) return prev.filter((_, idx) => idx !== i)
      }
      return prev
    })
  }

  // ─── Promo actions ─────────────────────────────────────────────────────────

  async function applyPromo() {
    if (!promoInput.trim()) return
    setPromoError('')
    setValidatingPromo(true)
    const res = await validatePromoCode({
      code: promoInput.trim().toUpperCase(),
      orderTotal: rawSubtotal,
      itemIds: cart.map((l) => l.itemId),
    })
    setValidatingPromo(false)
    if (!res.success) {
      setPromoError(res.error ?? 'Validation failed')
      return
    }
    if (!res.data?.valid) {
      setPromoError(res.data?.message ?? 'Invalid promo code')
      return
    }
    setPromoResult(res.data)
  }

  function clearPromo() {
    setPromoResult(null)
    setPromoInput('')
    setPromoError('')
    setManagerOverrideApproved(false)
    setOverrideManagerName('')
  }

  async function handleManagerOverride() {
    setOverrideError('')
    if (!overridePin.trim()) {
      setOverrideError("Enter the manager's PIN.")
      return
    }
    setOverridePending(true)
    const res = await validateManagerByPin(overridePin.trim())
    setOverridePending(false)
    if (!res.success || !res.data) {
      setOverrideError(res.error ?? 'Override failed')
      return
    }
    setManagerOverrideApproved(true)
    setOverrideManagerId(res.data.managerId)
    setOverrideManagerName(res.data.managerName ?? 'Manager')
    setShowOverrideDialog(false)
    setOverridePin('')
    setOverrideError('')
  }

  // Scenario 71 — a price override needs no manager and no PIN: whoever is at
  // the till types the price. It keeps the price-list row the line started from
  // (the server reads the list price off it) and leaves the sale needing a
  // reason and a note, asked for once in the order summary.
  // The price-list price a line resolves to under its Price Use — what an
  // override is measured against. Decimal columns arrive as strings, so it is
  // made a number here, once.
  function listPriceFor(line: CartLine): number | null {
    if (!line.priceUseTypeId) return null
    const resolved = resolvedPrices[resolutionKey(line.itemId, line.priceUseTypeId)]
    return resolved ? Number(resolved.price) : null
  }

  /** Nov UAT #28 — the unit a price override is applied to: Brand, Type and the
   * serial number(s) picked on the line. The Type comes from the loaded
   * catalog (cart lines don't carry it), so it reads blank for a line whose
   * item isn't in it. */
  function overrideUnitFor(line: CartLine): OverrideUnit {
    return {
      brand: line.brandName ?? null,
      type: catalogItems.find((i) => i.id === line.itemId)?.itemType?.name ?? null,
      serials: [line.serialNumberLabel, line.secondarySerialNumberLabel].filter(
        (s): s is string => !!s
      ),
    }
  }

  // What a line would have cost at its price-list price, on the same VAT basis
  // as the figure shown beside it (so the struck-through number and the
  // charged number compare like for like). Null when no list price resolves.
  function listLineTotal(line: CartLine, qty: number): number | null {
    const list = listPriceFor(line)
    if (list === null) return null
    return (
      effectiveUnitPrice(
        { ...line, unitPrice: list },
        activeTaxRate,
        inclusivePricing,
        isTaxExempt
      ) * qty
    )
  }

  // A row of several units of one serialized item shows a single price, so the
  // override goes on every line in that row, not just the first.
  function overrideTargets(prev: CartLine[], lineId: string): Set<string> {
    const target = prev.find((l) => l.lineId === lineId)
    if (!target) return new Set()
    return new Set(
      target.isSerialTracked
        ? prev.filter((l) => l.itemId === target.itemId).map((l) => l.lineId)
        : [lineId]
    )
  }

  function applyPriceOverride(lineId: string, newPrice: number) {
    setCart((prev) => {
      const ids = overrideTargets(prev, lineId)
      return prev.map((l) =>
        ids.has(l.lineId)
          ? {
              ...l,
              unitPrice: newPrice,
              priceOverridden: true,
              // A line already overridden keeps what it was first priced from.
              overriddenFromPriceListItemId: l.priceOverridden
                ? l.overriddenFromPriceListItemId
                : (l.priceListItemId ?? null),
              priceResolved: true,
              priceListItemId: null,
              priceListDownPayment: null,
            }
          : l
      )
    })
    setPriceOverrideTargetLineId(null)
  }

  // Puts the line back on its price-list price. The back-fill effect does not
  // re-run for a price that has not changed, so the resolved price is applied
  // here directly; with no match it goes back to "No price — Override".
  function clearPriceOverride(lineId: string) {
    setCart((prev) => {
      const ids = overrideTargets(prev, lineId)
      return prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        const resolved = l.priceUseTypeId
          ? resolvedPrices[resolutionKey(l.itemId, l.priceUseTypeId)]
          : undefined
        const cleared = { ...l, priceOverridden: false, overriddenFromPriceListItemId: null }
        return resolved
          ? {
              ...cleared,
              unitPrice: resolved.price,
              priceListItemId: resolved.priceListItemId,
              priceListDownPayment: resolved.downPayment,
              priceListCardTermMonths: resolved.cardTermMonths ?? null,
              priceResolved: true,
            }
          : { ...cleared, unitPrice: 0, priceResolved: false, priceListItemId: null }
      })
    })
  }

  // ─── Freebie / tie-up (Nov UAT #28) ────────────────────────────────────────

  /** The sold item a freebie or tie-up goes with: the one it was tied to while
   * that is still in the cart as a sold line, else the cart's first sold line.
   * Null when nothing in the cart is sold. */
  function coreItemIdFor(line: CartLine): string | null {
    const sold = cart.filter((l) => !l.promoTag)
    if (line.tiedToItemId && sold.some((l) => l.itemId === line.tiedToItemId)) {
      return line.tiedToItemId
    }
    return sold[0]?.itemId ?? null
  }

  /** Tags a row a freebie or a tie-up, or (null) puts it back on its price.
   * Like an override it acts on every unit of a serialized row. A freebie is
   * ₱0.00, not an override — no reason, no note — and is never financed. */
  function setPromoTag(lineId: string, tag: PromoTag | null) {
    setCart((prev) => {
      const ids = overrideTargets(prev, lineId)
      if (ids.size === 0) return prev
      if (tag) {
        // It has to go with something that is sold.
        const core = prev.find((l) => !ids.has(l.lineId) && !l.promoTag)
        if (!core) return prev
        return prev.map((l) =>
          ids.has(l.lineId)
            ? {
                ...l,
                promoTag: tag,
                tiedToItemId: l.tiedToItemId ?? core.itemId,
                unitPrice: 0,
                priceResolved: true,
                priceListItemId: null,
                priceListDownPayment: null,
                priceListCardTermMonths: null,
                priceOverridden: false,
                overriddenFromPriceListItemId: null,
                manualPlan: false,
                invoiceType: l.invoiceType === 'installment' ? 'cash' : l.invoiceType,
                financingTermId: undefined,
                downPaymentInput: undefined,
                downPaymentAutoForPriceListItemId: undefined,
                installmentProvider: undefined,
              }
            : l
        )
      }
      // Back to the sale's own payment mode and the item's price-list price.
      const sold = prev.find((l) => !ids.has(l.lineId) && !l.promoTag)
      return prev.map((l) => {
        if (!ids.has(l.lineId)) return l
        const resolved = l.priceUseTypeId
          ? resolvedPrices[resolutionKey(l.itemId, l.priceUseTypeId)]
          : undefined
        const untagged = {
          ...l,
          promoTag: undefined,
          tiedToItemId: undefined,
          invoiceType: sold?.invoiceType ?? l.invoiceType,
          installmentProvider: sold?.installmentProvider,
          financingTermId: sold?.financingTermId,
        }
        return resolved
          ? {
              ...untagged,
              unitPrice: resolved.price,
              priceListItemId: resolved.priceListItemId,
              priceListDownPayment: resolved.downPayment,
              priceListCardTermMonths: resolved.cardTermMonths ?? null,
              priceResolved: true,
            }
          : { ...untagged, unitPrice: 0, priceResolved: false, priceListItemId: null }
      })
    })
  }

  /** Which sold item a freebie or tie-up row goes with (when several are sold). */
  function setPromoTiedTo(lineId: string, itemId: string) {
    setCart((prev) => {
      const ids = overrideTargets(prev, lineId)
      return prev.map((l) => (ids.has(l.lineId) ? { ...l, tiedToItemId: itemId } : l))
    })
  }

  // ─── Payment actions ───────────────────────────────────────────────────────

  // Scenario 37 — a new payment row defaults to whatever Item Payment Mode
  // already decided (Credit Card → card; Cash's own sub-choice → cash/
  // bank_transfer/qr), so the cashier isn't asked to re-pick a method that
  // was already chosen above. Still just a default — freely changeable via
  // the row's own dropdown for split-tender or anything else.
  /**
   * Scenario 68 — an X-Deal's down payment, in the create request: the
   * tender the Down Payment toggle and Cash's sub-choice already describe
   * (a check is cash with its number; GCash and Billers are QR options), and
   * the CR from the payment row. Nothing at all when nothing is paid now.
   */
  function xDealDownPaymentPayload(): {
    xDealDownPaymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'qr'
    xDealDownPaymentReferenceNumber?: string
    xDealDownPaymentCheckNumber?: string
    xDealDownPaymentMethodOptionId?: string
  } {
    if (!xDealActive || xDealDownPaymentTotal <= 0) return {}
    const method = (preferredPaymentMethodKey() ?? 'cash') as
      | 'cash'
      | 'card'
      | 'bank_transfer'
      | 'qr'
    const reference = Array.from(
      new Set(
        payments
          .filter((p) => p.amount > 0)
          .map(effectiveReference)
          .filter(Boolean)
      )
    ).join(', ')
    return {
      xDealDownPaymentMethod: method,
      xDealDownPaymentReferenceNumber: reference || undefined,
      ...(method === 'cash' && cashSubMode === 'check'
        ? { xDealDownPaymentCheckNumber: checkNumber.trim() || undefined }
        : {}),
      ...(method === 'card' && cardTerminalOptionId
        ? { xDealDownPaymentMethodOptionId: cardTerminalOptionId }
        : (method === 'bank_transfer' || method === 'qr') && cashPaymentOptionId
          ? { xDealDownPaymentMethodOptionId: cashPaymentOptionId }
          : {}),
    }
  }

  function preferredPaymentMethodKey(): PosPaymentMethod | null {
    if (hasCreditCardLine) return 'card'
    if (hasCashLine) {
      return cashSubMode === 'cash_on_hand' || cashSubMode === 'check'
        ? 'cash'
        : cashSubMode === 'bank_transfer'
          ? 'bank_transfer'
          : 'qr' // qr, gcash and billers all tender through 'qr'
    }
    return null
  }

  function addPaymentRow() {
    if (configuredMethods.length > 0) {
      const eligible = configuredMethods.filter((m) => {
        if (isOffline) return m.key === 'cash'
        return m.key === null
          ? enabledPaymentMethods.includes('custom')
          : enabledPaymentMethods.includes(m.key as PosPaymentMethod)
      })
      const preferredKey = preferredPaymentMethodKey()
      const preferred = preferredKey ? eligible.find((m) => m.key === preferredKey) : undefined
      const first = preferred ?? eligible[0]
      if (first) {
        setPayments((prev) => [
          ...prev,
          {
            method:
              first.type === 'custom' ? 'custom' : ((first.key as PosPaymentMethod) ?? 'custom'),
            amount: 0,
            referenceNumber: '',
            configId: first.id,
            refFieldLabel: first.referenceFieldLabel ?? undefined,
            refRequired: first.referenceIsRequired,
            refRegex: first.referenceFieldRegex ?? undefined,
          },
        ])
        return
      }
    }
    const preferredKey = preferredPaymentMethodKey()
    const defaultMethod = isOffline ? 'cash' : (preferredKey ?? enabledPaymentMethods[0] ?? 'cash')
    setPayments((prev) => [...prev, { method: defaultMethod, amount: 0, referenceNumber: '' }])
  }

  // Mixed payment — a new row opens on the next sensible method with what is
  // still unpaid already in it (nothing, if nothing has been entered yet).
  function addAnotherPayment() {
    const tender = nextTender(tenderChoices, [
      firstRowTender,
      ...payments.flatMap((p) => (p.tender ? [p.tender] : [])),
    ])
    const newIndex = payments.length
    setPayments((prev) => [
      ...prev,
      rowForTender(tender, configuredMethods, totalPaid > 0.009 ? balance : 0),
    ])
    // The new payment opens under the last one, down with the amounts: take
    // the cashier to it, whichever of the two buttons they pressed.
    window.setTimeout(() => {
      document
        .querySelector(`[data-testid="payment-unit-${newIndex}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 60)
  }

  // Offered under the payment method (where the method is chosen) and again
  // under the amount fields, while something is still unpaid.
  const addAnotherPaymentButton = (testId: string) =>
    mixedPaymentAllowed && payments.length > 0 && balance > 0.009 ? (
      <button
        type="button"
        onClick={addAnotherPayment}
        data-testid={testId}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-purple-300 py-3 text-sm text-gray-700 transition-colors hover:border-purple-500 hover:bg-purple-50 hover:text-purple-600 active:scale-[0.98]"
      >
        <Plus size={14} /> Add another payment method
      </button>
    ) : null

  // Takes the cashier to the first gap Confirm found, and into its field.
  function scrollToPaymentIssue(issue: { row: number | null; field: string }) {
    const target =
      issue.row === null
        ? document.querySelector(
            issue.field === 'reference'
              ? '[data-testid="sale-cr-number"]'
              : '[data-testid="payment-summary"]'
          )
        : (document.querySelector(`[data-testid="payment-${issue.field}-${issue.row}"]`) ??
          document.querySelector(`[data-testid="payment-row-${issue.row}"]`))
    if (!(target instanceof HTMLElement)) return
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (target instanceof HTMLInputElement) target.focus({ preventScroll: true })
  }

  // A new method starts its details over, keeping only the amount.
  function changeRowTender(idx: number, tender: DeliveryFeeTender) {
    setPayments((prev) =>
      prev.map((p, i) => (i === idx ? rowForTender(tender, configuredMethods, p.amount) : p))
    )
  }

  function updatePayment(idx: number, patch: Partial<PaymentRow>) {
    setPayments((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)))
  }

  function removePaymentRow(idx: number) {
    setPayments((prev) => prev.filter((_, i) => i !== idx))
  }

  // ─── Park sale ─────────────────────────────────────────────────────────────

  async function handleParkSale() {
    if (!parkLabel.trim() || cart.length === 0) return
    const session = openSessions.find((s) => s.id === sessionId)
    if (!session) {
      setError('Select a session first.')
      return
    }
    setParking(true)
    const res = await parkSale({
      sessionId: session.id,
      terminalId: session.terminalId,
      label: parkLabel.trim(),
      cartData: {
        lines: cart,
        customerId: selectedCustomer?.id,
        promoCodeId: promoResult?.promoCode?.id,
        isXDeal: xDealActive || undefined,
        xDealReference: xDealActive ? xDealReference.trim() : undefined,
        exceptionReasonId: exceptionReasonId || undefined,
        exceptionNote: exceptionNote.trim() || undefined,
        creditApplicationWaived: creditApplicationWaived || undefined,
        creditApplicationOverridden: creditApplicationOverridden || undefined,
      },
    })
    setParking(false)
    if (!res.success) {
      setError(res.error ?? 'Failed to park sale')
      return
    }
    setCart([])
    setSelectedCustomer(null)
    setLoyaltyAccount(null)
    setLoyaltyProgram(null)
    setPromoResult(null)
    setPromoInput('')
    setPayments([])
    setShowParkModal(false)
    setParkLabel('')
  }

  // ─── Confirm sale ──────────────────────────────────────────────────────────

  // The offline queue drops sale-level fields (plan decision D9), and a sale
  // resumed from a table tab already exists — neither can carry a delivery.
  const deliveryUnavailableReason = isOffline
    ? 'Delivery needs a connection — add it once the POS is back online.'
    : fromTab?.posTransactionId
      ? "This sale was opened from a table tab, so a delivery can't be added to it."
      : null

  async function handleConfirm() {
    if (!sessionId) {
      setError('Select an open session first.')
      return
    }
    if (cart.length === 0) {
      setError('Cart is empty.')
      return
    }

    // Reserve mode never creates a PosTransaction — its own submit path,
    // bypassing every transaction-specific check/branch below.
    if (saleMode === 'reserve') {
      return handleConfirmReserve()
    }

    // Nov UAT #28 — a freebie or tie-up goes with something that is sold.
    if (cart.some((l) => l.promoTag) && !cart.some((l) => !l.promoTag)) {
      setError('A freebie or tie-up goes with an item that is sold — add that item first.')
      return
    }

    const anySerialMissing = cart.some(
      (l) =>
        (l.isSerialTracked && !l.serialNumberId) ||
        (l.requiresSecondarySerial && !l.secondarySerialNumberId)
    )
    if (anySerialMissing) {
      setError('Select serial numbers for every serialized item to continue.')
      return
    }
    if (cart.some((l) => !l.priceUseTypeId)) {
      setError('Select a Price Use for every item before checking out.')
      return
    }
    if (cart.some((l) => !l.priceResolved)) {
      setError(
        'One or more items have no price for their selected Price Use — set an override price for them or pick a different Price Use.'
      )
      return
    }
    if (needsManagerOverride && !managerOverrideApproved) {
      setError('This discount needs a manager override before checking out.')
      return
    }
    // Scenario 71 — a price override needs no approval, only a reason and a
    // note. The offline queue drops sale-level fields, so it cannot carry them.
    if (anyException) {
      const what = [
        anyPriceOverridden && 'the price override',
        anyTypedPlan && 'the typed terms',
        anyZeroPercent && `the 0% installment on ${zeroPercentUseNames.join(' and ')}`,
        creditApplicationWaivedActive && 'the credit application waiver',
        creditApplicationOverriddenActive && 'the credit application override',
      ]
        .filter(Boolean)
        .join(' and ')
      if (isOffline) {
        setError(
          `The reason for ${what} needs a network connection — clear it, or wait until the POS is back online.`
        )
        return
      }
      if (!exceptionReasonId) {
        setError(`Pick a reason for ${what}.`)
        exceptionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      if (!exceptionNote.trim()) {
        setError(`Add a note for ${what}.`)
        exceptionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
    }

    if (needsVatApproval && !taxExemptionRef.trim()) {
      setError(
        `Enter the certificate or reference that supports this ${restrictedKind(outputVatCode)} sale.`
      )
      return
    }
    if (needsVatApproval && isOffline) {
      setError(
        `A ${restrictedKind(outputVatCode)} sale needs a manager's approval, which needs a network connection.`
      )
      return
    }
    if (needsVatApproval && !managerOverrideApproved) {
      setError(
        `A ${restrictedKind(outputVatCode)} sale needs a manager's approval before checking out.`
      )
      return
    }
    if (departsFromDefault && taxOverrideReason.trim().length < 3) {
      setError(
        `Say why this sale is not ${shortVatName(defaultOutputVat)} (at least 3 characters).`
      )
      return
    }
    // Docket NIG #121 — Has WHT is ticked: the card has to be complete.
    if (whtActive && whtRows.length === 0) {
      setError('Enter the tax withheld, or untick Has WHT.')
      return
    }
    if (whtActive && whtResolved.issues.length > 0) {
      setError(whtResolved.issues[0])
      return
    }

    if (hasChargeOrInstallmentLine) {
      if (!selectedCustomer) {
        setError('A customer must be selected — this cart has a charge or installment item.')
        return
      }
      if (isOffline) {
        setError('Charge and installment items require an active network connection.')
        return
      }
    } else if (!selectedCustomer) {
      setError('A customer must be selected before completing a sale.')
      return
    }

    // Scenario 78 Part 3 — required. Only enforced once OFFICE has loaded:
    // if it couldn't, the server credits the sale to OFFICE anyway.
    if (saleMode === 'sale' && officeAgentIdRef.current && !sellingAgentId) {
      setError('Pick the Selling Agent — OFFICE for a walk-in.')
      return
    }

    if (!invoiceNumberInput.trim()) {
      setError(`Enter the ${documentLabel} for this sale.`)
      return
    }

    // Scenario 66 — the delivery, checked the way the server will (R1–R6).
    // The fee's CR is compared with the payment rows' CR, which the down
    // payment shares, so the two stay separate receipts.
    if (delivery.enabled) {
      if (deliveryUnavailableReason) {
        setError(deliveryUnavailableReason)
        return
      }
      const problem = deliveryProblem(
        delivery,
        deliveryCustomerAddress,
        payments.filter((p) => p.amount > 0).map(effectiveReference)
      )
      if (problem) {
        setError(problem)
        return
      }
    }

    if (employeeApplianceLoanActive && !hrApplianceLoanApplicationNumber.trim()) {
      setError('Enter the HR appliance loan application number.')
      return
    }

    // Scenario 67 — the same cart-shape rules the backend enforces, checked
    // here so the cashier gets a plain message instead of a rejected sale.
    // The Payment Mode / provider locks below normally make the first two
    // unreachable; these are the backstop for a cart that changed after
    // X-Deal was ticked.
    if (xDealActive) {
      if (!xDealReference.trim()) {
        setError('Enter the X-Deal reference.')
        return
      }
      if (cart.some((l) => l.invoiceType !== 'installment' || l.installmentProvider === 'tpf')) {
        setError('Every item in an X-Deal must be on inhouse installment.')
        return
      }
      if (new Set(cart.map((l) => l.financingTermId ?? '')).size > 1) {
        setError('Every item in an X-Deal must use the same financing term.')
        return
      }
      // Scenario 68 — some of it has to be bartered, or it's a cash sale.
      const xDealSaleTotal = cart.reduce(
        (s, l) =>
          s + effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity,
        0
      )
      if (xDealDownPaymentTotal >= Math.round(xDealSaleTotal * 100) / 100 - 0.005) {
        setError(
          "An X-Deal's cash portion must be less than the sale total — a sale paid in full is not an X-Deal."
        )
        return
      }
    }

    const lineMissingTerm = inhouseInstallmentCartLines.find(
      (l) => !l.manualPlan && !l.financingTermId
    )
    if (lineMissingTerm) {
      setError(`Select a financing term for ${lineMissingTerm.itemName}.`)
      return
    }
    if (fmiDateError) {
      setError(fmiDateError)
      return
    }
    // Oct 29 UAT POS-11 — an in-house plan (typed or from a term) takes a
    // down payment above 0; the backend refuses one without. Not with a price
    // override or for a business customer (Nov UAT).
    if (
      inhouseInstallmentCartLines.length > 0 &&
      !xDealActive &&
      !employeeApplianceLoanActive &&
      !inhouseZeroDownAllowed &&
      planDownPayment <= 0
    ) {
      setError('An in-house installment sale needs a down payment above ₱0.')
      return
    }
    if (
      inhouseInstallmentCartLines.length > 0 &&
      !creditApplicationId &&
      !isInstitutionalCustomer &&
      !skipsCreditApplication
    ) {
      setError(
        'Select the approved credit application for this customer — every installment sale requires one.'
      )
      return
    }
    if (tpfInstallmentCartLines.length > 0) {
      if (!tpfProviderId) {
        setError('Select a TPF provider for the TPF-financed item(s).')
        return
      }
      if (!tpfReferenceNumber.trim()) {
        setError("Enter the financier's reference number for the TPF-financed item(s).")
        return
      }
      // A TPF sale may take 0 down, the same as an in-house plan (2026-10-29,
      // client request) — the financier then funds the whole sale. There is no
      // percentage floor (2026-10-15) either.
      for (const l of tpfInstallmentCartLines) {
        const lineAmount =
          effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity
        const downPayment = lineDownPayment(l)
        if (downPayment > lineAmount) {
          setError(`${l.itemName}'s down payment must be between 0 and its sale amount.`)
          return
        }
      }
    }
    // Scenario 71 — a typed plan answers to its own rules, not a Financing Term's
    // or the price list's, and is weighed as ONE plan: its down payment and
    // monthly are the lines' shares added up.
    if (planTyped) {
      const holder = inhouseInstallmentCartLines[0]
      const problem =
        typedCapMessage ??
        typedPlanProblem({
          months: holder.manualTermInput,
          monthly: String(planTypedMonthly),
          firstDueDate: holder.firstDueDateInput,
          downPayment: planDownPayment,
          saleAmount: planSaleAmount,
          rebate: holder.manualRebateInput,
        })
      if (problem) {
        setError(problem)
        return
      }
    }
    for (const l of inhouseInstallmentCartLines) {
      if (l.manualPlan) continue
      const lineAmount =
        effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity
      const downPayment = lineDownPayment(l)
      // The down payment is the cashier's to set — any amount, even 0
      // (2026-10-28). Where it is not the price list's own, the monthly is
      // priced from the term's factor rate instead (see planUsesCardMonthly).
      if (downPayment < 0 || downPayment > lineAmount) {
        setError(`The down payment must be between 0 and what the items cost.`)
        return
      }
    }

    // Down payment — forced explicit choice before its amount can even be
    // tendered, same as before the down payment shared this pool.
    // An X-Deal with nothing paid now has nothing to choose a method for.
    if (
      installmentCartLines.length > 0 &&
      !installmentPaymentMethod &&
      !dpCollectsNothing &&
      payTarget > 0.009
    ) {
      setError(
        xDealActive
          ? 'Choose how the cash portion will be paid — Cash or Credit/Debit Card.'
          : 'Choose how the down payment will be paid — Cash or Credit/Debit Card.'
      )
      return
    }

    // Docket NIG #123 — an applied coupon that no longer fits is removed by the
    // cashier, never silently dropped from the sale.
    if (couponProblem) {
      setError(couponProblem)
      return
    }

    // Past date mode: the date (when several are ON) and remarks are required, and the sale must
    // reach the server now (an offline sale is dated when it syncs).
    if (pastDateMode.active) {
      const issue = pastDateIssue(pastDateMode)
      if (issue) {
        setShowPastDateError(true)
        setError(issue)
        return
      }
      if (isOffline) {
        setError('A past date sale cannot be saved offline. Reconnect, then save it.')
        return
      }
    }

    if (payTarget > 0) {
      if (payments.length === 0) {
        setError('Add at least one payment method.')
        return
      }
      // Mixed payment — list everything that's missing at once, mark the
      // fields, and take the cashier to the first one. Nothing is sent.
      if (mixedPaymentActive && paymentIssues.length > 0) {
        setError('')
        setShowPaymentIssues(true)
        scrollToPaymentIssue(paymentIssues[0])
        return
      }
      if (balance > 0.009) {
        setError(`Underpaid by ${fmt(balance)}.`)
        return
      }
      if (isOffline && payments.some((p) => p.amount > 0 && p.method !== 'cash')) {
        setError('Only cash payments are accepted while offline.')
        return
      }
      // A sale has a CR Number only with a down payment: one for the whole
      // transaction, optional (Oct 29 UAT POS-14). Without one, QR and Billers
      // each need their own reference number. Reserve mode only asks for a
      // reference on REF_METHODS.
      const missingRefIndex =
        saleMode === 'sale'
          ? saleHasDownPayment
            ? -1
            : payments.findIndex(
                (p) =>
                  p.amount > 0 &&
                  rowShowsReference(p) &&
                  crIsRequired(p) &&
                  !p.referenceNumber.trim()
              )
          : payments.findIndex(
              (p) =>
                p.amount > 0 &&
                !p.referenceNumber.trim() &&
                REF_METHODS.includes(p.method) &&
                !noReference(p)
            )
      const missingRef = missingRefIndex >= 0 ? payments[missingRefIndex] : undefined
      if (
        hasCashLine &&
        cashSubMode === 'check' &&
        !checkNumber.trim() &&
        payments.some((p) => p.method === 'cash' && p.amount > 0)
      ) {
        setError('Check Number is required for check payments.')
        return
      }
      if (missingRef) {
        setError(
          saleMode !== 'sale'
            ? `CR Number is required for ${PAYMENT_LABELS[missingRef.method]}.`
            : `${referenceLabelFor(missingRef, missingRefIndex)} is required.`
        )
        return
      }
      // A mixed row's card carries its own Straight / Installment and Term.
      const cardPaymentPending = payments.some(
        (p) => !p.tender && p.method === 'card' && p.amount > 0
      )
      if (cardPaymentPending && cardTxnMode === 'installment' && !cardInstallmentTerm) {
        setError('Select a Term for the card installment payment (Payment Mode).')
        return
      }
    }

    if (loyaltyOverBalance && loyaltyAccount) {
      const maxPhp = loyaltyAccount.currentPoints * loyaltyPointsValue
      setError(
        `Insufficient loyalty points — have ${loyaltyAccount.currentPoints} pts (≈ ${fmt(maxPhp)}).`
      )
      return
    }

    // Offline: buffer to localStorage and show success
    if (isOffline) {
      const offlineTx: SyncTransactionItem = {
        isOfflineSynced: true,
        sessionId,
        transactionType: 'sale',
        customerId: selectedCustomer?.id,
        promoCodeId: promoResult?.promoCode?.id,
        discountAmount: promoDiscount,
        taxAmount: taxTotal,
        subtotal: vatExclSubtotalForBackend,
        totalAmount,
        ...documentNumberPayload(invoiceNumberInput.trim()),
        outputVatCode,
        taxExemptionRef: isTaxExempt ? taxExemptionRef : undefined,
        taxOverrideReason: departsFromDefault ? taxOverrideReason.trim() : undefined,
        offlinePaymentMethods: payments.filter((p) => p.amount > 0).map((p) => p.method),
        lines: cart.map((l) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          sku: l.sku,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountAmount: 0,
          taxAmount: lineTaxAmount(l, activeTaxRate, inclusivePricing),
          pricingMode: l.pricingMode ?? undefined,
          priceUseTypeId: l.priceUseTypeId ?? undefined,
        })),
      }
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY)
      const queue: SyncTransactionItem[] = raw ? JSON.parse(raw) : []
      queue.push(offlineTx)
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue))
      setSuccess({
        transactionId: '',
        transactionNumber: `OFFLINE-${Date.now()}`,
        change,
        loyaltyEarned: false,
        offlineBuffered: true,
        lineOutcomes: [],
      })
      return
    }

    setError('')
    setSubmitting(true)

    try {
      let txId = ''
      let txData: PosTransaction | null = null

      if (fromTab?.posTransactionId) {
        txId = fromTab.posTransactionId
      } else {
        const txRes = await createTransaction({
          sessionId,
          transactionType: 'sale',
          ...(pastDateMode.active && pastDateMode.entry
            ? {
                pastDateEntryId: pastDateMode.entry.id,
                pastDateBusinessDate: pastDateMode.entry.businessDate.slice(0, 10),
                pastDateRemarks: pastDateMode.remarks.trim(),
              }
            : {}),
          // No transaction-level invoiceType/financingTermId/downPayment/
          // priceUseTypeId — every line below sends its own explicit value,
          // so the backend's transaction-level fallback (for older/other
          // callers) never needs to apply here.
          // Never sent for an X-Deal — the backend rejects one outright, so
          // a barter can never consume an application.
          creditApplicationId:
            inhouseInstallmentCartLines.length > 0 &&
            saleCreditApplicationId &&
            !xDealActive &&
            !creditApplicationWaivedActive
              ? saleCreditApplicationId
              : undefined,
          // The FMI date entered on the sale — its own field, not part of an
          // override; only sent while a line that is not a typed plan can use it.
          fmiDate: fmiDateApplies && fmiDateInput ? fmiDateInput : undefined,
          // Scenario 72 Part 6 — lets this sale claim the units the DR holds.
          deliveryReceiptId: deliveryReceipt?.id,
          // Scenario 71 — no application, on the cashier's say-so (with a
          // reason and a note below).
          creditApplicationWaived: creditApplicationWaivedActive || undefined,
          // Scenario 71 — an application that does not cover the cart or is not
          // approved yet, sold on anyway (the id above is that application).
          creditApplicationOverridden: creditApplicationOverriddenActive || undefined,
          ...documentNumberPayload(invoiceNumberInput.trim()),
          // Scenario 66 — nothing at all when delivery is off.
          ...deliveryPayload(delivery, deliveryCustomerAddress),
          tpfProviderId: tpfInstallmentCartLines.length > 0 ? tpfProviderId : undefined,
          tpfReferenceNumber: tpfInstallmentCartLines.length > 0 ? tpfReferenceNumber : undefined,
          // tpfApprovedAmount is deliberately not sent (client request,
          // 2026-09-24 — Scenario 64). The column stays and stays null: it is
          // optional in the DTO and nullable in the schema, and nothing reads
          // it back, so the financier's reference number is the only TPF
          // detail the cashier is asked for.
          // Which register account the TPF down payment debits — the same
          // Cash/Debit-Credit choice (and Cash's own sub-mode) the cashier
          // made for the down payment above, not a separate control.
          tpfDownPaymentMethod:
            tpfInstallmentCartLines.length > 0
              ? ((preferredPaymentMethodKey() ?? 'cash') as
                  | 'cash'
                  | 'card'
                  | 'bank_transfer'
                  | 'qr')
              : undefined,
          // The CR number for a pure-TPF cart's own down payment — collected
          // via the same generic payment row(s) as everything else (see the
          // missingRef check above), joined in the rare split-tender case.
          tpfDownPaymentReferenceNumber:
            isPureTpfCart && tpfDownPaymentsTotal > 0
              ? Array.from(
                  new Set(
                    payments
                      .filter((p) => p.amount > 0)
                      .map(effectiveReference)
                      .filter(Boolean)
                  )
                ).join(', ') || undefined
              : undefined,
          customerId: selectedCustomer?.id,
          promoCodeId: promoResult?.promoCode?.id,
          discountAmount: promoDiscount,
          taxAmount: taxTotal,
          subtotal: vatExclSubtotalForBackend,
          totalAmount,
          outputVatCode,
          taxExemptionRef: isTaxExempt ? taxExemptionRef : undefined,
          taxOverrideReason: departsFromDefault ? taxOverrideReason.trim() : undefined,
          // Docket NIG #121 — tax the customer withholds; the server works the
          // amount out from rate and base and refuses it on a sale that is not
          // a plain cash one to a business customer.
          withholdings: whtActive ? withholdingPayload(whtResolved.entries) : undefined,
          vipCouponSerial: couponUse ? appliedCoupon?.serial : undefined,
          isEmployeeApplianceLoan: employeeApplianceLoanActive || undefined,
          hrApplianceLoanApplicationNumber: employeeApplianceLoanActive
            ? hrApplianceLoanApplicationNumber.trim()
            : undefined,
          isXDeal: xDealActive || undefined,
          xDealReference: xDealActive ? xDealReference.trim() : undefined,
          // Scenario 68 — an X-Deal's down payment travels with the sale: the
          // backend records it (before the X-Deal memo) when the sale is
          // created, at approval for a held one. Never through addPayment.
          ...xDealDownPaymentPayload(),
          // Scenario 71 — a price override no longer rides on this: no manager
          // approves it, so it sends a reason and a note instead.
          exceptionReasonId: anyException ? exceptionReasonId : undefined,
          exceptionNote: anyException ? exceptionNote.trim() : undefined,
          managerOverride: managerOverrideApproved || undefined,
          managerUserId: managerOverrideApproved ? overrideManagerId || undefined : undefined,
          allowNegativeStock: allowNegativeStock || undefined,
          // Scenario 57 — restored. Undefined rather than '' when unset, so
          // an agentless sale sends no agent at all instead of an empty
          // string the DTO would have to special-case.
          sellingAgentId: sellingAgentId || undefined,
          lines: cart.map((l) => ({
            itemId: l.itemId,
            itemName: l.itemName,
            sku: l.sku,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            discountAmount: 0,
            taxAmount: lineTaxAmount(l, activeTaxRate, inclusivePricing),
            pricingMode: l.pricingMode ?? undefined,
            serialNumberId: l.serialNumberId,
            secondarySerialNumberId: l.secondarySerialNumberId,
            priceListItemId: l.priceListItemId ?? undefined,
            priceUseTypeId: l.priceUseTypeId ?? undefined,
            priceOverride: l.priceOverridden ? true : undefined,
            promoTag: l.promoTag,
            tiedToItemId: l.promoTag ? (coreItemIdFor(l) ?? undefined) : undefined,
            overriddenFromPriceListItemId:
              l.priceOverridden && l.overriddenFromPriceListItemId
                ? l.overriddenFromPriceListItemId
                : undefined,
            invoiceType: l.invoiceType ?? 'cash',
            installmentProvider:
              l.invoiceType === 'installment' ? l.installmentProvider : undefined,
            payNowMethod: (l.invoiceType ?? 'cash') === 'cash' ? l.payNowMethod : undefined,
            financingTermId:
              l.invoiceType === 'installment' && l.installmentProvider !== 'tpf' && !l.manualPlan
                ? l.financingTermId
                : undefined,
            // Scenario 71 — a plan the cashier typed travels as typed.
            ...(l.manualPlan
              ? {
                  manualPlan: true,
                  manualTermMonths: Number(l.manualTermInput),
                  manualMonthlyInstallment: Number(l.manualMonthlyInput),
                  manualRebate: typedRebateShares?.get(l.lineId),
                  firstDueDate: l.firstDueDateInput,
                }
              : {}),
            // Both providers collect one — inhouse's funds its schedule,
            // TPF's is simply the slice the financier doesn't fund. Waived
            // to 0 for an Employee Appliance Loan (Scenario 60), overriding
            // whatever was typed/defaulted before the checkbox was checked.
            downPayment: l.invoiceType === 'installment' ? lineDownPayment(l) : undefined,
          })),
        })

        if (!txRes.success || !txRes.data) {
          // Head Office may have changed or turned OFF the past date: show the
          // one that stands now.
          if (pastDateMode.active) pastDateMode.retry()
          const rawMsg =
            DR_SALE_ERRORS[(txRes.error ?? txRes.message ?? '').trim()] ??
            txRes.error ??
            txRes.message ??
            'Failed to create transaction.'
          const idToName = Object.fromEntries(cart.map((l) => [l.itemId, l.itemName]))
          const errMsg = rawMsg.replace(
            /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
            (uuid) => idToName[uuid] ?? uuid
          )
          if (/0% installment on /.test(errMsg)) setServerZeroPlanKey(zeroPlanKey)

          // Backend has no dedicated error code yet for a serial that was reserved or
          // sold from under the cashier — detect it by message content defensively and
          // send them straight back to the picker instead of a dead-end error banner.
          if (errMsg.toLowerCase().includes('no longer available')) {
            const serialLines = cart.filter((l) => l.isSerialTracked && l.serialNumberId)
            const stale =
              serialLines.find(
                (l) =>
                  l.serialNumberLabel &&
                  errMsg.toLowerCase().includes(l.serialNumberLabel.toLowerCase())
              ) ?? serialLines[0]

            if (stale) {
              setCart((prev) =>
                prev.map((l) =>
                  l.lineId === stale.lineId
                    ? { ...l, serialNumberId: undefined, serialNumberLabel: undefined }
                    : l
                )
              )
              setError(
                `${stale.itemName}'s serial number is no longer available — please select another.`
              )
              setSubmitting(false)
              setSerialPickerTarget({
                lineId: stale.lineId,
                itemId: stale.itemId,
                itemName: stale.itemName,
                unitPrice: stale.unitPrice,
                quantity: stale.quantity,
                isSerialTracked: true,
              })
              return
            }
          }

          setError(errMsg)
          setSubmitting(false)
          return
        }

        // Installment line in the cart — backend deferred to manager approval
        // instead of completing the sale. Show the pending screen and bail out
        // before any payment/loyalty steps run (there is no transaction yet).
        if (isPendingApproval(txRes.data)) {
          const { releaseFormRequestId } = txRes.data
          const serialLines = cart
            .filter((l) => l.isSerialTracked)
            .map((l) => ({ itemName: l.itemName, serialNumberLabel: l.serialNumberLabel }))
          // A charge/installment sale can reach pending-approval with zero
          // serial-tracked lines (that's not just a serialized-item flow
          // anymore) — fall back to describing/listing the cart itself
          // rather than producing a nonsensical "0 serial-tracked items"
          // label and an empty line-items area on the pending screen.
          const displayLines =
            serialLines.length > 0
              ? serialLines
              : cart.map((l) => ({
                  itemName: l.itemName,
                  serialNumberLabel: `×${l.quantity}`,
                }))

          updateSessionDisplay(sessionId, {
            status: 'idle',
            lines: [],
            subtotal: 0,
            discountTotal: 0,
            taxTotal: 0,
            totalAmount: 0,
            currency: 'PHP',
          })

          setSubmitting(false)
          setPendingApproval({
            releaseFormRequestId,
            totalAmount,
            serialLines: displayLines,
            creditApplicationId:
              inhouseInstallmentCartLines.length > 0 &&
              !xDealActive &&
              !creditApplicationWaivedActive
                ? saleCreditApplicationId || undefined
                : undefined,
            isXDeal: xDealActive,
            xDealReference: xDealActive ? xDealReference.trim() : null,
            delivery: delivery.enabled
              ? {
                  deliverTo: delivery.deliverTo.trim(),
                  fee: deliveryFeeAmount,
                  feeCr: deliveryFeeAmount > 0 ? delivery.feeCr.trim() : null,
                }
              : null,
          })
          return
        }

        // Defensive — checkout only ever submits transactionType: 'sale', so the
        // backend should never defer here (that's the refund-specific path, which
        // lives on the Transactions page, not checkout). Narrows the type for the
        // PosTransaction access below.
        if (isRefundPendingApproval(txRes.data)) {
          setError('Unexpected response from server.')
          setSubmitting(false)
          return
        }

        txId = txRes.data.id
        txData = txRes.data
      }

      // Scenario 68 — an X-Deal's down payment was recorded with the sale.
      if (tenderTarget > 0 && !xDealActive) {
        // Docket NIG #104 — the customer's deposit is applied first, before any
        // cash is recorded: the sale's cash lines, then each in-house plan's
        // down payment, in the same order the rows below fill them. The rows
        // then only cover what the deposit left. If it fails, stop here — no
        // cash has been taken against the sale yet.
        const depositBySchedule = new Map<string, number>()
        let depositToRegular = 0
        // Docket NIG #123 — the server says which down payment the coupon came
        // off, and #121 which one any withheld tax did; that one takes that
        // much less, from the deposit and from cash.
        const downPaymentDue = (schedule: { id: string; downPayment: number | string }) =>
          Number(schedule.downPayment) -
          (schedule.id === txData?.vipCouponScheduleId ? Number(txData?.vipCouponAmount ?? 0) : 0) -
          (txData?.withholdings ?? [])
            .filter((w) => w.installmentScheduleId === schedule.id)
            .reduce((sum, w) => sum + Number(w.amount), 0)
        if (depositUsed > 0.009) {
          depositToRegular = Math.round(Math.min(depositUsed, regularTenderTarget) * 100) / 100
          let depositLeft = Math.round((depositUsed - depositToRegular) * 100) / 100
          const portions: { amount: number; installmentScheduleId?: string }[] = []
          if (depositToRegular > 0.009) portions.push({ amount: depositToRegular })
          for (const schedule of txData?.installmentSchedules ?? []) {
            if (depositLeft <= 0.009) break
            const take = Math.round(Math.min(depositLeft, downPaymentDue(schedule)) * 100) / 100
            if (take <= 0.009) continue
            portions.push({ amount: take, installmentScheduleId: schedule.id })
            depositBySchedule.set(schedule.id, take)
            depositLeft = Math.round((depositLeft - take) * 100) / 100
          }
          for (const portion of portions) {
            const depositRes = await applyCustomerDeposit(txId, {
              ...portion,
              depositBranchId: depositBranchId || undefined,
            })
            if (!depositRes.success) {
              setError(
                `Transaction created but the customer deposit could not be applied: ${depositRes.error}`
              )
              setSubmitting(false)
              return
            }
          }
        }

        // The merged payments pool covers cash/TPF first, then whatever's
        // left over goes to the down payment below — same rows can straddle
        // both if the cashier tendered it all in one go. (A delivery fee is
        // never in this pool: it has its own receipt, recorded at create.)
        const tendered = payments.filter((p) => p.amount > 0)
        // Mixed payment — the change comes off the cash rows, so a GCash, card
        // or transfer row is recorded for what actually went through it.
        // A delivery fee handed over in cash with the sale comes off the cash
        // rows too: it is recorded on its own CR, never as part of the sale.
        const takenFromCash = Math.round((change + feeInPaymentBox) * 100) / 100
        const rows =
          mixedPaymentActive && takenFromCash > 0.009
            ? withChangeTakenFromCash(tendered, takenFromCash, firstRowIsCheck)
            : tendered
        const consumed: number[] = rows.map(() => 0)
        const payRowPortion = async (
          row: PaymentRow,
          amount: number,
          installmentScheduleId?: string
        ) => {
          const payRes = await addPayment(txId, {
            paymentMethod: row.method,
            amount,
            referenceNumber: effectiveReference(row) || undefined,
            checkNumber: row.tender
              ? row.tender === 'check'
                ? row.checkNumber?.trim() || undefined
                : undefined
              : row.method === 'cash' && hasCashLine && cashSubMode === 'check'
                ? checkNumber.trim() || undefined
                : undefined,
            paymentMethodConfigId: row.configId,
            // Scenario 37 — card's terminal/txn-mode/term, and bank_transfer/qr's
            // bank/gateway, all come from the Payment Method toggle's
            // transaction-scoped state now, not this row.
            paymentMethodOptionId:
              (row.tender
                ? row.paymentMethodOptionId
                : row.method === 'card'
                  ? cardTerminalOptionId
                  : row.method === 'bank_transfer' || row.method === 'qr'
                    ? cashPaymentOptionId
                    : row.method === 'cash' && hasCashLine && cashSubMode === 'check'
                      ? configuredMethods
                          .find((m) => m.key === 'cash')
                          ?.options.find((o) => o.isEnabled && o.name === 'Check')?.id
                      : row.paymentMethodOptionId) ??
              // Oct 29 UAT POS-07 — GCash goes without a reference; the
              // backend knows it's GCash by its gateway, so a GCash payment
              // with none picked is sent under the first GCash gateway.
              (row.tender === 'gcash' ||
              (!row.tender && row.method === 'qr' && cashSubMode === 'gcash')
                ? configuredMethods
                    .find((m) => m.key === 'qr')
                    ?.options.find((o) => o.isEnabled && GCASH_OPTION_NAMES.includes(o.name))?.id
                : undefined),
            cardTxnMode:
              row.method === 'card' ? (row.tender ? row.cardTxnMode : cardTxnMode) : undefined,
            cardInstallmentTerm:
              row.method === 'card' ? (row.tender ? row.cardTerm : cardInstallmentTerm) : undefined,
            installmentScheduleId,
          })
          if (!payRes.success) {
            const isRefFail =
              payRes.error?.includes('REFERENCE_VALIDATION_FAILED') ||
              payRes.error?.toLowerCase().includes('reference validation')
            const label = row.refFieldLabel ?? PAYMENT_LABELS[row.method] ?? 'Reference'
            setError(
              isRefFail
                ? `Invalid ${label} format — please check the value and try again.`
                : installmentScheduleId
                  ? `Transaction created but the down payment failed: ${payRes.error}`
                  : `Transaction created but payment failed: ${payRes.error}`
            )
            setSubmitting(false)
            return false
          }
          return true
        }

        // A pure-TPF cart's down payment is already recorded by create()
        // (its own PosPayment row, CR number and JE line), so tendering it
        // again here would double the drawer cash and the posting.
        let remaining = isPureTpfCart
          ? 0
          : Math.round((regularTenderTarget - depositToRegular) * 100) / 100
        for (let i = 0; i < rows.length && remaining > 0.009; i++) {
          const take = parseFloat(Math.min(rows[i].amount, remaining).toFixed(2))
          if (take <= 0) continue
          if (!(await payRowPortion(rows[i], take))) return
          consumed[i] = take
          remaining = parseFloat((remaining - take).toFixed(2))
        }

        // Down payment: tagged to its own installment schedule instead of
        // being pooled as a plain sale payment. A cart can have more than
        // one schedule (distinct financing terms) even though the cashier
        // only picked one payment method for the whole sale, so whatever's
        // left of each row (after the regular target above) is greedily
        // split across each schedule's own downPayment amount, in order —
        // same technique as the backend's own allocatePayments, just scoped
        // to distributing same-method-family rows across schedules, never
        // mixing methods.
        if (installmentDownPaymentsTotal > 0 && txData?.installmentSchedules) {
          const leftover = (i: number) => parseFloat((rows[i].amount - consumed[i]).toFixed(2))
          let rowIdx = 0
          while (rowIdx < rows.length && leftover(rowIdx) <= 0.009) rowIdx++
          let remainingInRow = rowIdx < rows.length ? leftover(rowIdx) : 0
          for (const schedule of txData.installmentSchedules) {
            let need = downPaymentDue(schedule) - (depositBySchedule.get(schedule.id) ?? 0)
            while (need > 0.009 && rowIdx < rows.length) {
              const row = rows[rowIdx]
              const take = parseFloat(Math.min(need, remainingInRow).toFixed(2))
              if (take > 0.009) {
                if (!(await payRowPortion(row, take, schedule.id))) return
              }
              need -= take
              remainingInRow -= take
              if (remainingInRow <= 0.009) {
                rowIdx += 1
                while (rowIdx < rows.length && leftover(rowIdx) <= 0.009) rowIdx++
                remainingInRow = rowIdx < rows.length ? leftover(rowIdx) : 0
              }
            }
          }
        }
      }

      // Redeem loyalty points if that method was used
      if (loyaltyPaymentRow && loyaltyPaymentRow.amount > 0 && loyaltyAccount) {
        const pointsToRedeem = Math.max(
          1,
          Math.round(loyaltyPaymentRow.amount / loyaltyPointsValue)
        )
        const redeemRes = await redeemPoints(loyaltyAccount.id, {
          points: pointsToRedeem,
          orderTotal: regularTenderTarget,
          posTransactionId: txId,
        })
        if (!redeemRes.success) {
          setError(`Payment recorded but loyalty redemption failed: ${redeemRes.error}`)
          setSubmitting(false)
          return
        }
      }

      // Earn loyalty points — silent fail. Points accrue on everything
      // actually collected today, cash/TPF and down payment alike.
      let loyaltyEarned = false
      if (loyaltyAccount) {
        try {
          const collectedToday = tenderTarget
          const pointsEarned = Math.floor(collectedToday * (loyaltyProgram?.pointsPerUnit ?? 1))
          const earnRes = await earnPoints(loyaltyAccount.id, {
            points: pointsEarned,
            transactionAmount: collectedToday,
            posTransactionId: txId,
          })
          loyaltyEarned = !!earnRes.success
        } catch {
          // intentionally swallowed
        }
      }

      if (fromTab) {
        localStorage.removeItem(POS_FROM_TAB_KEY)
      }

      // Clear the customer display
      updateSessionDisplay(sessionId, {
        status: 'idle',
        lines: [],
        subtotal: 0,
        discountTotal: 0,
        taxTotal: 0,
        totalAmount: 0,
        currency: 'PHP',
      })

      // The sale moved stock, so the cached catalog is now behind. Marking it
      // stale makes the next Checkout / Product Catalog visit re-read it.
      void queryClient.invalidateQueries({ queryKey: [POS_CATALOG_KEY] })

      setSubmitting(false)
      setSuccess({
        transactionId: txId,
        transactionNumber: txData?.transactionNumber ?? txId,
        change,
        feeInPayments: feeInPaymentBox,
        depositApplied: tenderTarget > 0 && !xDealActive ? depositUsed : 0,
        journalEntryId: txData?.journalEntryId,
        arInvoiceId: txData?.arInvoiceId ?? null,
        salesInvoiceNumber: txData?.salesInvoiceNumber ?? null,
        deliveryReceiptNumber: txData?.deliveryReceiptNumber ?? null,
        loyaltyEarned,
        creditWarnings: Array.isArray(txData?.creditWarnings) ? txData.creditWarnings : [],
        exception: anyException
          ? {
              reason: overrideReasons.find((r) => r.id === exceptionReasonId)?.name ?? null,
              note: exceptionNote.trim() || null,
              creditApplicationWaived: creditApplicationWaivedActive,
              creditOverride: creditOverrideSnapshot(),
              typedTerms: anyTypedPlan,
              lineLists: Object.fromEntries(
                cart.filter((l) => l.priceOverridden).map((l) => [l.lineId, listPriceFor(l)])
              ),
            }
          : null,
        isXDeal: xDealActive,
        xDealReference: xDealActive ? xDealReference.trim() : null,
        invoices: txData?.invoices ?? [],
        delivery: delivery.enabled
          ? {
              deliverTo: delivery.deliverTo.trim(),
              address: resolveDeliveryAddress(delivery, deliveryCustomerAddress).address,
              fee: deliveryFeeAmount,
              // What the fee was paid with — its own tender, chosen in the
              // Delivery section.
              tenderLabel:
                deliveryFeeAmount > 0
                  ? deliveryFeeTenderLabel(
                      delivery,
                      deliveryFeeOptions(delivery.tender, configuredMethods).find(
                        (o) => o.id === delivery.optionId
                      )?.name
                    )
                  : null,
              feeCr: deliveryFeeAmount > 0 ? delivery.feeCr.trim() : null,
            }
          : null,
        lineOutcomes: cart.map((l) => ({
          lineId: l.lineId,
          itemName: l.itemName,
          invoiceType: l.invoiceType ?? 'cash',
          installmentProvider:
            l.invoiceType === 'installment' ? (l.installmentProvider ?? 'inhouse') : null,
          installmentPreview:
            l.invoiceType === 'installment' && l.installmentProvider !== 'tpf'
              ? (installmentPreviews[l.lineId] ?? null)
              : null,
          downPayment:
            l.invoiceType === 'installment' && l.installmentProvider === 'tpf'
              ? parseFloat(l.downPaymentInput ?? '0') || 0
              : null,
          financedBalance:
            l.invoiceType === 'installment' && l.installmentProvider === 'tpf'
              ? Math.max(
                  0,
                  effectiveUnitPrice(l, activeTaxRate, inclusivePricing, isTaxExempt) * l.quantity -
                    (parseFloat(l.downPaymentInput ?? '0') || 0)
                )
              : null,
        })),
      })
    } catch (err) {
      console.error('[POS] handleConfirm error:', err)
      setError('An unexpected error occurred. Please try again.')
      setSubmitting(false)
    }
  }

  function resetSale() {
    setCart([])
    setDeliveryReceipt(null)
    setSelectedCustomer(null)
    setLoyaltyAccount(null)
    setLoyaltyProgram(null)
    setCustomerSearch('')
    setPromoInput('')
    setPromoResult(null)
    setPromoError('')
    setPayments([])
    setShowPaymentIssues(false)
    setError('')
    setSuccess(null)
    setPendingApproval(null)
    setReservationSuccess(null)
    setOutputVatCode(OUTPUT_VAT_STANDARD)
    setTaxExemptionRef('')
    setTaxOverrideReason('')
    setHasWht(false)
    setWhtRows([])
    setVipCoupon(null)
    setExceptionReasonId('')
    setExceptionNote('')
    setCreditApplicationWaived(false)
    setFmiDateInput('')
    setInvoiceNumberInput('')
    setDocumentType('sales_invoice')
    setDocumentSwitchNote('')
    // The last sale's agent must not carry over onto the next customer.
    setSellingAgentId(officeAgentIdRef.current)
    setSellingAgentName(officeAgentNameRef.current)
    setDelivery(EMPTY_DELIVERY)
    setDeliveryCustomerAddress(null)
    setSearchQuery('')
    setManagerOverrideApproved(false)
    setOverrideManagerName('')
    setPriceOverrideTargetLineId(null)
    setFromTab(null)
    setSaleMode('sale')
    setTpfProviderId('')
    setTpfReferenceNumber('')
    setInstallmentPreviews({})
    setInstallmentPreviewErrors({})
    setInstallmentPreviewLoading({})
    localStorage.removeItem(POS_FROM_TAB_KEY)
    setCancellationReqId(null)
    if (cancellationPollRef.current) {
      clearInterval(cancellationPollRef.current)
      cancellationPollRef.current = null
    }
  }

  // Scenario 03, Part 3 — Reserve mode's own submit path. Creates a
  // SkuReservation (one item + quantity, no serial) and, only if a nonzero
  // amount was entered in the Payment card, a CustomerAdvance deposit
  // against it. Never touches /pos/transactions at all.
  async function handleConfirmReserve() {
    if (!selectedCustomer) {
      setError('A customer must be selected to reserve an item.')
      return
    }
    if (cart.length !== 1) {
      setError('Reserve one item at a time.')
      return
    }
    const line = cart[0]
    if (!(line.quantity > 0)) {
      setError('Enter a quantity greater than zero.')
      return
    }
    if (totalPaid > reserveValue + 0.01) {
      setError(
        `Deposit (${fmt(totalPaid)}) cannot exceed the reservation's value (${fmt(reserveValue)}).`
      )
      return
    }
    const missingRef = payments.find(
      (p) =>
        REF_METHODS.includes(p.method) &&
        !noReference(p) &&
        p.amount > 0 &&
        !p.referenceNumber.trim()
    )
    if (missingRef) {
      setError(`Reference number is required for ${PAYMENT_LABELS[missingRef.method]}.`)
      return
    }
    const cardDepositPending = payments.some((p) => p.method === 'card' && p.amount > 0)
    if (cardDepositPending && cardTxnMode === 'installment' && !cardInstallmentTerm) {
      setError('Select a Term for the card installment payment (Payment Mode).')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const resResult = await createSkuReservation({
        itemId: line.itemId,
        customerId: selectedCustomer.id,
        quantity: line.quantity,
      })
      if (!resResult.success || !resResult.data) {
        setError(resResult.error || 'Failed to create reservation.')
        return
      }
      const reservation = resResult.data

      let depositAmount = 0
      const firstPaidRow = payments.find((p) => p.amount > 0)
      if (totalPaid > 0 && firstPaidRow) {
        const advResult = await createCustomerAdvance({
          customerId: selectedCustomer.id,
          amount: totalPaid,
          referenceType: 'sku_reservation',
          referenceId: reservation.id,
          paymentMethod: firstPaidRow.method,
        })
        if (!advResult.success || !advResult.data) {
          // The reservation itself succeeded — don't lose it. Surface the
          // deposit failure distinctly so the cashier knows to retry just
          // the deposit, not the whole reservation.
          setError(
            `Reservation created (ref ${reservation.id.slice(0, 8)}), but recording the deposit failed: ${advResult.error || 'unknown error'}. The reservation stands — record the deposit separately.`
          )
          return
        }
        depositAmount = advResult.data.amount
      }

      setReservationSuccess({
        reservationId: reservation.id,
        itemName: line.itemName,
        quantity: line.quantity,
        customerName: customerDisplayName(selectedCustomer),
        depositAmount,
      })
    } catch {
      setError('Failed to create reservation.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRequestCancellation() {
    // Same guard handleConfirm already has. Without it, an unselected session
    // (the normal state whenever more than one is open) posted to
    // /pos/sessions//cancellation-requests — a doubled slash Nest matches no
    // route for, surfacing as a raw "Cannot POST" instead of a usable error.
    if (!sessionId) {
      setCancelError('Select an open session first.')
      return
    }
    if (!cancelReason.trim()) {
      setCancelError('Grounds for cancellation are required.')
      return
    }
    setCancelSubmitting(true)
    setCancelError('')
    const snapshot = cart.map((l) => ({
      itemId: l.itemId,
      itemName: l.itemName,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
    }))
    const res = await submitCancellationRequest(sessionId, {
      reason: cancelReason.trim(),
      cartSnapshot: snapshot,
    })
    setCancelSubmitting(false)
    if (!res.success || !res.data) {
      setCancelError(res.error ?? 'Failed to submit cancellation request.')
      return
    }
    setCancellationReqId(res.data.id)
    setShowCancelModal(false)
    setCancelReason('')
  }

  useEffect(() => {
    if (!cancellationReqId) return
    cancellationPollRef.current = setInterval(async () => {
      const res = await getCancellationRequestStatus(cancellationReqId)
      if (!res.success || !res.data) return
      if (res.data.status === 'approved') {
        clearInterval(cancellationPollRef.current!)
        cancellationPollRef.current = null
        resetSale()
      } else if (res.data.status === 'rejected') {
        clearInterval(cancellationPollRef.current!)
        cancellationPollRef.current = null
        setCancellationReqId(null)
        setError('Cancellation was rejected by the manager. You may continue the sale.')
      }
    }, 5000)
    return () => {
      if (cancellationPollRef.current) clearInterval(cancellationPollRef.current)
    }
  }, [cancellationReqId])

  // ─── Success screen ────────────────────────────────────────────────────────

  if (success) {
    return (
      <SuccessScreen
        success={success}
        totalAmount={totalAmount}
        selectedCustomer={selectedCustomer}
        onReset={resetSale}
        fmt={fmt}
        customerDisplayName={customerDisplayName}
        cart={cart}
        // A down-payment sale's one CR is shown once; otherwise each payment's
        // own reference number (only where its method asked for one).
        payments={payments.map((p) => ({
          ...p,
          referenceNumber: saleHasDownPayment ? '' : effectiveReference(p),
        }))}
        crNumber={saleHasDownPayment ? saleCr : ''}
        qrOptionName={
          configuredMethods
            .find((m) => m.key === 'qr')
            ?.options.find((o) => o.id === cashPaymentOptionId)?.name
        }
        promoDiscount={promoDiscount}
        activeTaxRate={activeTaxRate}
        inclusivePricing={inclusivePricing}
        isTaxExempt={isTaxExempt}
        withholdings={whtResolved.entries}
        vipCoupon={
          couponTotal > 0 && appliedCoupon
            ? { serial: appliedCoupon.serial, amount: couponTotal }
            : null
        }
      />
    )
  }

  if (pendingApproval) {
    return (
      <PendingApprovalScreen
        releaseFormRequestId={pendingApproval.releaseFormRequestId}
        totalAmount={pendingApproval.totalAmount}
        serialLines={pendingApproval.serialLines}
        creditApplicationId={pendingApproval.creditApplicationId}
        delivery={pendingApproval.delivery ?? null}
        isXDeal={pendingApproval.isXDeal}
        xDealReference={pendingApproval.xDealReference}
        canSignPromissoryNote={canSignPromissoryNote}
        onReset={resetSale}
        fmt={fmt}
      />
    )
  }

  if (reservationSuccess) {
    return (
      <ReserveSuccessScreen reservationSuccess={reservationSuccess} onReset={resetSale} fmt={fmt} />
    )
  }

  // ─── Restoring the kept session ────────────────────────────────────────────

  if (restoringKeptSession) {
    return (
      <div
        data-testid="checkout-session-restoring"
        className="flex min-h-full items-center justify-center gap-2 bg-zinc-50 p-10 text-sm text-gray-500"
      >
        <Loader2 size={16} className="animate-spin text-purple-600" />
        Opening your session…
      </div>
    )
  }

  // ─── Checking open sessions ────────────────────────────────────────────────
  // Nothing listed yet, but the first fresh list for this branch is still on
  // its way: the one showing is the previous branch's, or an older copy of
  // this one. Say so rather than "No Open Session" until the server answers.
  // A later background refresh does not bring this back.

  if (sessionsData && openSessions.length === 0 && sessionsFetching && !sessionsFreshSinceMount) {
    return (
      <div
        data-testid="checkout-sessions-checking"
        className="flex min-h-full items-center justify-center gap-2 bg-zinc-50 p-10 text-sm text-gray-500"
      >
        <Loader2 size={16} className="animate-spin text-purple-600" />
        Checking open sessions…
      </div>
    )
  }

  // ─── No open sessions ──────────────────────────────────────────────────────

  if (sessionsData && openSessions.length === 0) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-zinc-50 p-10">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-amber-100 bg-white p-8 text-center shadow-sm">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
            <AlertTriangle size={28} className="text-amber-500" />
          </div>
          <div>
            <p className="text-lg font-bold text-gray-900">No Open Session</p>
            <p className="mt-1 text-sm text-gray-500">
              You need an active cashier session before you can process sales.
            </p>
          </div>
          <a
            href="/pos/sessions"
            className="w-full rounded-xl bg-purple-700 py-3 text-center text-sm font-bold text-white hover:bg-purple-800"
          >
            Open a Session
          </a>
        </div>
      </div>
    )
  }

  // ─── Pick a session first ──────────────────────────────────────────────────
  // The cart stays in state behind this, so a sale whose session closed comes
  // back intact once another session is picked.

  if (sessionsData && !sessionId) {
    // Not until the login is known: the picker marks your own sessions, the
    // "whose drawer" check needs to know whose a session is, and a pick has to
    // be kept for this login.
    if (!currentUserId) {
      return (
        <div
          data-testid="checkout-sessions-checking"
          className="flex min-h-full items-center justify-center gap-2 bg-zinc-50 p-10 text-sm text-gray-500"
        >
          <Loader2 size={16} className="animate-spin text-purple-600" />
          Checking open sessions…
        </div>
      )
    }
    return (
      <SessionPicker
        sessions={openSessions}
        currentUserId={currentUserId}
        labelFor={sessionTerminalLabel}
        closedNotice={sessionClosedNotice}
        onPick={pickSession}
      />
    )
  }

  const activeSession = openSessions.find((s) => s.id === sessionId)

  // ─── Main layout ───────────────────────────────────────────────────────────

  // The first payment's method — Cash's pills and follow-ups, or the card
  // acquirer — drawn once and placed in one of two spots: up in Payment Mode
  // while there is a single payment (as it has always been), and inside
  // Payment 1's own block once there are several, so every block reads the same.
  const firstPaymentMethodPanels = (
    <>
      {hasCashLine && (
        <div
          data-testid="cash-sub-mode-toggle"
          className="rounded-lg border border-purple-100 p-2.5"
        >
          <p className="mb-1.5 text-xs font-medium text-gray-800">Cash</p>
          <div className="flex gap-1.5">
            {(paymentMode === 'installment'
              ? (['cash_on_hand', 'check', 'bank_transfer', 'gcash', 'billers', 'qr'] as const)
              : ([
                  'cash_on_hand',
                  'check',
                  'bank_transfer',
                  'gcash',
                  'billers',
                  'qr',
                  'card',
                ] as const)
            ).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setCashSubMode(mode)
                  setCashPaymentOptionId(undefined)
                }}
                className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                  cashSubMode === mode
                    ? 'bg-purple-200 text-purple-700'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                {mode === 'cash_on_hand'
                  ? 'Cash on Hand'
                  : mode === 'check'
                    ? 'Check'
                    : mode === 'bank_transfer'
                      ? 'Bank Transfer'
                      : mode === 'card'
                        ? 'Debit/Credit Card'
                        : mode === 'gcash'
                          ? 'GCash'
                          : mode === 'billers'
                            ? 'Billers'
                            : 'QR'}
              </button>
            ))}
          </div>
          {cashSubMode !== 'cash_on_hand' &&
            cashSubMode !== 'check' &&
            cashSubMode !== 'card' &&
            (() => {
              const config = configuredMethods.find(
                (m) =>
                  m.key ===
                  (cashSubMode === 'gcash' || cashSubMode === 'billers' ? 'qr' : cashSubMode)
              )
              const options =
                config?.options.filter((o) => {
                  if (!o.isEnabled) return false
                  const inGcash = GCASH_OPTION_NAMES.includes(o.name)
                  const inBillers = BILLER_OPTION_NAMES.includes(o.name)
                  if (cashSubMode === 'gcash') return inGcash
                  if (cashSubMode === 'billers') return inBillers
                  if (cashSubMode === 'qr') return !inGcash && !inBillers
                  return true
                }) ?? []
              if (options.length === 0) return null
              const label =
                cashSubMode === 'bank_transfer'
                  ? 'Bank'
                  : cashSubMode === 'billers'
                    ? 'Biller'
                    : 'Gateway'
              return (
                <PillCombobox
                  ariaLabel={label}
                  wrapperClassName="mt-1.5"
                  placeholder={`Select ${label.toLowerCase()}…`}
                  options={options.map((o) => ({ value: o.id, label: o.name }))}
                  value={cashPaymentOptionId}
                  onChange={setCashPaymentOptionId}
                />
              )
            })()}
          {cashSubMode === 'check' && (
            <input
              aria-label="Check Number"
              className="mt-1.5 w-full rounded-lg border-2 border-purple-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-gray-800 shadow-sm outline-none transition-colors placeholder:font-semibold placeholder:text-gray-600 hover:border-purple-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-200"
              placeholder="Check Number (required)"
              value={checkNumber}
              onChange={(e) => setCheckNumber(e.target.value)}
            />
          )}
        </div>
      )}
      {hasCreditCardLine && (
        <div
          data-testid="card-txn-mode-toggle"
          className="rounded-lg border border-purple-100 p-2.5"
        >
          {/* "Card Acquirer", not "POS Terminal" (2026-09-24):
                        these options — BDO/BPI/Metrobank/Maya — are the
                        institutions that provide the terminal and settle the
                        money, not the terminal itself. "Acquirer" rather
                        than "bank" deliberately: Maya is a non-bank acquirer,
                        so any bank-flavoured label is wrong for it. Not to be
                        confused with the ISSUING bank (the customer's own
                        card) or the network (Visa/Mastercard) — neither is
                        what's picked here. bank_transfer keeps its own plain
                        "Bank" label; both can be on screen at once. */}
          <p className="mb-1.5 text-xs font-medium text-gray-800">Select Card Acquirer</p>
          {(() => {
            const cardConfig = configuredMethods.find((m) => m.key === 'card')
            const terminalOptions = cardConfig?.options.filter((o) => o.isEnabled) ?? []
            return (
              <>
                {terminalOptions.length > 0 && (
                  <PillCombobox
                    ariaLabel="Card Acquirer"
                    wrapperClassName="mb-1.5"
                    placeholder="Select card acquirer…"
                    options={terminalOptions.map((o) => ({ value: o.id, label: o.name }))}
                    value={cardTerminalOptionId}
                    onChange={setCardTerminalOptionId}
                  />
                )}
                <div className="flex gap-1.5">
                  {(['straight', 'installment'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setCardTxnMode(mode)
                        if (mode === 'straight') setCardInstallmentTerm(undefined)
                      }}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                        cardTxnMode === mode
                          ? mode === 'installment'
                            ? 'bg-prominent-purple-100 text-prominent-purple-700'
                            : 'bg-purple-200 text-purple-700'
                          : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                      }`}
                    >
                      {mode === 'straight' ? 'Straight' : 'Installment'}
                    </button>
                  ))}
                </div>
                {cardTxnMode === 'installment' && (
                  <PillSelect
                    aria-label="Term"
                    filled={!!cardInstallmentTerm}
                    wrapperClassName="mt-1.5"
                    value={cardInstallmentTerm ?? ''}
                    onChange={(e) =>
                      setCardInstallmentTerm(e.target.value ? Number(e.target.value) : undefined)
                    }
                  >
                    <option value="">Select Term (required)</option>
                    {[3, 6, 9, 12, 18, 24].map((m) => (
                      <option key={m} value={m}>
                        {m} months
                      </option>
                    ))}
                  </PillSelect>
                )}
              </>
            )
          })()}
        </div>
      )}
    </>
  )

  return (
    <div className="flex h-full flex-col overflow-hidden bg-zinc-50">
      {/* Offline banner */}
      {isOffline && (
        <div className="flex items-center gap-2 bg-amber-500 px-5 py-2 text-sm font-medium text-white">
          <WifiOff size={14} />
          Offline — only cash payments accepted. Sales will sync automatically when reconnected.
        </div>
      )}
      {syncingOffline && (
        <div className="flex items-center gap-2 bg-blue-600 px-5 py-2 text-sm font-medium text-white">
          <Loader2 size={14} className="animate-spin" />
          Syncing offline transactions…
        </div>
      )}
      {pendingManagerReview.length > 0 && (
        <div className="flex items-center justify-between bg-orange-500 px-5 py-2 text-sm font-medium text-white">
          <span>
            {pendingManagerReview.length} offline transaction(s) need manager review after sync.
          </span>
          <button onClick={() => setPendingManagerReview([])} className="ml-4 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top bar */}
      <div className="flex items-center gap-2 sm:gap-4 border-b border-gray-200 bg-white px-3 sm:px-5 py-3">
        <div className="flex items-center gap-2 shrink-0">
          <ShoppingCart size={16} className="text-purple-600" />
          <span className="font-semibold text-gray-900 hidden sm:inline">New Sale</span>
        </div>

        {sessionsLoading ? (
          <Skeleton className="h-7 w-40 rounded-lg" />
        ) : activeSession ? (
          // The picked session, always in view, with whose drawer it is. Picked
          // already (the picker comes first), so there is no empty choice.
          <SessionSwitcher
            sessions={openSessions}
            currentUserId={currentUserId}
            labelFor={sessionTerminalLabel}
            value={sessionId}
            onChoose={switchSession}
            disabled={submitting || !!cancellationReqId}
          />
        ) : null}
        {activeSession && <PastDateTopBarButton mode={pastDateMode} />}

        {cart.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => {
                setShowParkModal(true)
                setParkLabel('')
              }}
              disabled={!!cancellationReqId}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40"
            >
              <PauseCircle size={13} /> Park Sale
            </button>
            <button
              onClick={() => {
                setShowCancelModal(true)
                setCancelError('')
              }}
              disabled={!!cancellationReqId || !sessionId}
              title={!sessionId ? 'Select an open session first' : undefined}
              className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40"
            >
              <XCircle size={13} /> Cancel Sale
            </button>
          </div>
        )}
      </div>

      <PastDateBanner mode={pastDateMode} />

      {/* Cancellation pending banner */}
      {cancellationReqId && (
        <div className="flex items-center gap-3 border-b border-orange-200 bg-orange-50 px-5 py-3">
          <Loader2 size={14} className="animate-spin shrink-0 text-orange-500" />
          <p className="text-sm font-medium text-orange-700">
            Cancellation request pending manager approval — cart is locked.
          </p>
        </div>
      )}

      {/* Installment banner. Only a sale with a TPF installment line still
          waits for approval (Scenario 71) — an in-house installment sale posts
          the moment it is confirmed, and a cash sale of a serialized appliance
          always did. */}
      {!cancellationReqId && installmentCartLines.length > 0 && (
        <div
          className={`flex items-center gap-3 border-b px-5 py-3 ${installmentHeldForApproval ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'}`}
        >
          {installmentHeldForApproval ? (
            <ShieldCheck size={14} className="shrink-0 text-amber-500" />
          ) : (
            <CheckCircle2 size={14} className="shrink-0 text-green-500" />
          )}
          <p
            className={`text-sm font-medium ${installmentHeldForApproval ? 'text-amber-700' : 'text-green-700'}`}
          >
            {installmentHeldForApproval
              ? 'This sale includes a TPF installment item — it will need Business Owner or Branch Manager approval before the invoice is created.'
              : canOverride && tpfInstallmentCartLines.length > 0
                ? 'This sale includes an installment item — since you can already approve sales, it will post immediately.'
                : 'This sale includes an installment item — it posts as soon as you confirm.'}
          </p>
        </div>
      )}

      {/* Mobile panel tabs — hidden on md+ */}
      <div className="flex md:hidden border-b border-gray-200 bg-white shrink-0">
        <button
          onClick={() => setMobilePanel('catalog')}
          className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            mobilePanel === 'catalog'
              ? 'border-purple-600 text-purple-700 bg-purple-50/60'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Search size={12} /> Items
        </button>
        <button
          onClick={() => setMobilePanel('checkout')}
          className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            mobilePanel === 'checkout'
              ? 'border-purple-600 text-purple-700 bg-purple-50/60'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Receipt size={12} /> Checkout
          {cart.length > 0 && (
            <span className="bg-purple-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center leading-none">
              {cart.length}
            </span>
          )}
        </button>
      </div>

      {/* Two-panel layout */}
      <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        {/* ── Left: Catalog + Cart ────────────────────────────────────────────── */}
        <div
          className={`flex-col overflow-hidden border-b md:border-b-0 md:border-r border-gray-200 bg-white ${mobilePanel === 'catalog' ? 'flex flex-1' : 'hidden md:flex md:flex-1'}`}
        >
          {/* Search bar */}
          <div className="shrink-0 border-b border-gray-100 px-4 py-3 space-y-2">
            {/* Mode toggle */}
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                autoFocus
                className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-4 text-sm outline-none focus:border-purple-400 focus:bg-white focus:ring-2 focus:ring-purple-100"
                placeholder="Search by name or serial"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {catalogItems.length > 0 && (
              <div className="flex items-center justify-between">
                <p className="text-[10px] text-gray-400">
                  {displayItems.length} item
                  {displayItems.length !== 1 ? 's' : ''}
                  {searchQuery && ` matching "${searchQuery}"`}
                </p>
                <div className="flex items-center gap-0.5 rounded-md border border-gray-200 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('grid')}
                    title="Grid view"
                    className={`rounded p-1 transition-colors ${catalogViewMode === 'grid' ? 'bg-purple-100 text-purple-700' : 'text-gray-400 hover:text-gray-600'}`}
                  >
                    <LayoutGrid size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('list')}
                    title="List view"
                    className={`rounded p-1 transition-colors ${catalogViewMode === 'list' ? 'bg-purple-100 text-purple-700' : 'text-gray-400 hover:text-gray-600'}`}
                  >
                    <List size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Building the cart from a credit application ("Continue to sale",
              or "Fill cart" on the customer card). On a slow till this takes
              long enough that an empty cart looked like the click had done
              nothing, and the cashier keyed the cart by hand — which the
              arrival then added the application's items on top of. Said out
              loud, and the catalogue holds still until it is done. */}
          {arrivingCreditApplication && (
            <div
              className="shrink-0 flex items-start gap-2 border-b border-purple-100 bg-purple-50 px-4 py-2.5"
              role="status"
              data-testid="arriving-credit-application"
            >
              <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin text-purple-600" />
              <div>
                <p className="text-xs font-medium text-purple-800">
                  Loading items from{' '}
                  {arrivingCreditApplication.applicationNumber ?? 'the credit application'}…
                </p>
                <p className="text-[11px] text-purple-700">
                  The cart fills in by itself. No need to add anything.
                </p>
              </div>
            </div>
          )}

          {/* Catalog grid */}
          <div
            className={`flex-1 overflow-y-auto bg-gray-50/60 p-3 ${arrivingCreditApplication ? 'pointer-events-none opacity-50' : ''}`}
            aria-busy={!!arrivingCreditApplication}
          >
            {catalogLoading ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-xl border border-gray-100 bg-gray-100"
                  />
                ))}
              </div>
            ) : catalogError ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-red-400">
                <AlertTriangle size={32} strokeWidth={1.2} />
                <p className="text-sm font-medium">Could not load items</p>
                <p className="text-xs text-red-400">{catalogError}</p>
              </div>
            ) : displayItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-gray-400">
                <Search size={32} strokeWidth={1.2} />
                <p className="text-sm">
                  {searchQuery ? `No items match "${searchQuery}"` : 'No items available'}
                </p>
              </div>
            ) : catalogViewMode === 'list' ? (
              <div className="flex flex-col gap-1.5">
                {displayItems.map((item) => (
                  <CatalogListRow
                    key={item.id}
                    item={item}
                    qty={cartQtyMap[item.id] ?? 0}
                    onAdd={!!cancellationReqId ? () => {} : addToCart}
                    onAddMeasured={!!cancellationReqId ? () => {} : setMeasuredItem}
                    stockKnown={catalogStockKnown}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                {displayItems.map((item) => (
                  <CatalogCard
                    key={item.id}
                    item={item}
                    qty={cartQtyMap[item.id] ?? 0}
                    onAdd={!!cancellationReqId ? () => {} : addToCart}
                    onAddMeasured={!!cancellationReqId ? () => {} : setMeasuredItem}
                    stockKnown={catalogStockKnown}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Empty cart hint — not while the cart is being built for them */}
          {cart.length === 0 && !catalogLoading && !arrivingCreditApplication && (
            <div className="shrink-0 border-t border-gray-100 px-4 py-3 text-center">
              <p className="text-xs text-gray-400">Click an item above to add it to the cart</p>
            </div>
          )}

          {/* Mobile go-to-checkout bar — sticky at the bottom of the catalog panel */}
          {cart.length > 0 && (
            <div className="md:hidden shrink-0 border-t border-purple-100 bg-purple-700 px-4 py-3 flex items-center justify-between gap-3">
              <div className="text-white min-w-0">
                <p className="text-[11px] opacity-75">
                  {cart.length} item{cart.length !== 1 ? 's' : ''}
                </p>
                <p className="text-base font-bold truncate">{fmt(totalAmount)}</p>
              </div>
              <button
                onClick={() => setMobilePanel('checkout')}
                className="shrink-0 bg-white text-purple-700 px-4 py-2 rounded-lg text-sm font-bold hover:bg-purple-50 active:scale-[0.97] transition-all"
              >
                Checkout →
              </button>
            </div>
          )}
        </div>

        {/* ── Right: Customer + Summary + Payment ─────────────────────────────── */}
        <div
          className={`flex-col overflow-y-auto border-purple-600 bg-purple-50/60 shadow-[-6px_0_16px_-6px_rgba(0,0,0,0.18)] md:flex-shrink-0 md:w-140 lg:w-165 xl:w-180 md:border-l-4 ${mobilePanel === 'checkout' ? 'flex flex-1' : 'hidden md:flex'}`}
        >
          {/* Scenario 72 Part 6 — the Delivery Receipt this sale invoices,
              first thing in the panel so the cashier sees it before ringing up. */}
          {deliveryReceipt && (
            <div className="flex items-start justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
              <p>
                <span className="font-semibold">Invoicing {deliveryReceipt.drNumber}</span> — its
                held units are on the lines. This sale marks the delivery receipt invoiced.
              </p>
              <button
                type="button"
                onClick={() => setDeliveryReceipt(null)}
                className="shrink-0 text-xs font-medium text-emerald-700 underline hover:text-emerald-900"
              >
                Unlink
              </button>
            </div>
          )}
          {/* QMS tab origin banner */}
          {fromTab && (
            <div className="flex items-center gap-2 px-5 py-2 bg-amber-50 border-b border-amber-200">
              <UtensilsCrossed className="w-4 h-4 text-amber-600 shrink-0" />
              <p className="text-xs text-amber-800 font-medium">
                From QMS — Table {fromTab.tableName}. Table will be set to Needs Bussing after
                payment.
              </p>
            </div>
          )}

          <CheckoutSteps steps={checkoutSteps} />

          <PastDateEntryCard mode={pastDateMode} showError={showPastDateError} />

          {/* Leads the panel, above Customer. Required on every sale — the
              number off the physical booklet: a Sales Invoice No., or a
              Delivery Receipt No. when the sale is covered by a DR instead.
              Same field, same rules; the toggle only changes which number we
              ask for. Deliberately never abbreviated "SI" here: that
              abbreviation already means Supplier Invoice on the AP Bills /
              goods-receiving side. */}
          {saleMode === 'sale' && (
            <CheckoutCard id="checkout-document" step={1} title="Document" done={documentDone}>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-700">
                  {documentLabel} *
                </p>
                <div
                  role="radiogroup"
                  aria-label="Document type"
                  className="mb-2 flex gap-1.5 rounded-lg border border-purple-200 bg-white p-1"
                >
                  {(['sales_invoice', 'delivery_receipt'] as const).map((type) => {
                    const selected = documentType === type
                    // Scenario 72 — a sale invoicing a linked DR is a Sales Invoice.
                    const locked = Boolean(deliveryReceipt) && type === 'delivery_receipt'
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`document-type-${type}`}
                        disabled={locked}
                        onClick={() => {
                          if (selected) return
                          setDocumentType(type)
                          setDocumentSwitchNote('')
                          // The typed number belongs to the document it was read
                          // off — never carried across to the other kind.
                          setInvoiceNumberInput('')
                        }}
                        className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                          selected
                            ? 'bg-prominent-purple-200 text-prominent-purple-800'
                            : locked
                              ? 'cursor-not-allowed bg-white text-gray-300'
                              : 'bg-white text-gray-500 hover:bg-gray-100'
                        }`}
                      >
                        {type === 'sales_invoice' ? 'Sales Invoice' : 'Delivery Receipt'}
                      </button>
                    )
                  })}
                </div>
                <input
                  type="text"
                  aria-label={documentLabel}
                  data-testid="document-number-input"
                  value={invoiceNumberInput}
                  onChange={(e) => {
                    const next = e.target.value
                    setInvoiceNumberInput(next)
                    // "DR-1014" typed under Sales Invoice is a Delivery Receipt in the
                    // cashier's hand — it used to be saved as an invoice that happened
                    // to be numbered DR, and read "Sales Invoice No." everywhere.
                    const detected = detectDocumentType(next)
                    // Never flips away from the Sales Invoice a linked DR needs.
                    if (detected && detected !== documentType && !deliveryReceipt) {
                      setDocumentType(detected)
                      setDocumentSwitchNote(
                        detected === 'delivery_receipt'
                          ? 'Switched to Delivery Receipt — the number starts with DR.'
                          : 'Switched to Sales Invoice — the number starts with SI.'
                      )
                    }
                  }}
                  placeholder={
                    documentType === 'delivery_receipt'
                      ? 'Enter delivery receipt number'
                      : 'Enter sales invoice number'
                  }
                  maxLength={100}
                  // Same look as the CR Number field — the number is read off a
                  // paper booklet, so it is typed large and bold.
                  className="w-full rounded-lg border-2 border-purple-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-gray-800 shadow-sm outline-none transition-colors placeholder:font-normal placeholder:text-gray-400 hover:border-purple-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-200"
                />
                {documentSwitchNote && (
                  <p
                    className="mt-1.5 text-xs font-medium text-prominent-purple-700"
                    data-testid="document-switch-note"
                  >
                    {documentSwitchNote}
                  </p>
                )}
                {deliveryReceipt && (
                  <p
                    className="mt-1.5 text-xs font-medium text-emerald-700"
                    data-testid="document-type-locked-note"
                  >
                    This sale invoices {deliveryReceipt.drNumber} — enter its Sales Invoice No.
                  </p>
                )}
              </div>
            </CheckoutCard>
          )}

          <CheckoutCard id="checkout-who" step={2} title="Customer and agent" done={whoDone}>
            {/* Customer */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-700">
                Customer
              </p>

              {selectedCustomer ? (
                <div>
                  <div className="flex items-center justify-between rounded-lg bg-purple-200 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-200">
                        <User size={13} className="text-purple-600" />
                      </div>
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                          {customerDisplayName(selectedCustomer)}
                          {isEmployeeCustomer && (
                            <span className="rounded-full bg-prominent-purple-200 px-1.5 py-0.5 text-[10px] font-medium text-prominent-purple-900">
                              Employee
                            </span>
                          )}
                        </p>
                        <div className="flex items-center gap-2">
                          {selectedCustomer.phone && (
                            <p className="text-xs text-gray-700">{selectedCustomer.phone}</p>
                          )}
                          {/* The points balance that sat here is hidden (client,
                            2026-10-01). Only the display is gone — the loyalty
                            account is still loaded and still earns and redeems,
                            so nothing is lost if it comes back. Deleting the
                            data path would have taken the Loyalty Points
                            payment method with it, which was not what was
                            asked for. */}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={clearCustomer}
                        aria-label="Clear customer"
                        className="text-purple-300 hover:text-purple-600"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Docket NIG #104 — the customer's unapplied deposit, so the
                    cashier knows it can pay this sale. */}
                  {saleMode === 'sale' &&
                    !isOffline &&
                    (customerDepositLoading ? (
                      <p
                        className="mt-2 flex items-center gap-1.5 text-xs text-gray-600"
                        data-testid="customer-deposit-loading"
                      >
                        <Loader2 size={12} className="animate-spin" />
                        Checking customer deposit…
                      </p>
                    ) : customerDeposit === null ? (
                      <p
                        className="mt-2 text-xs text-gray-500"
                        data-testid="customer-deposit-error"
                      >
                        Couldn&apos;t check the customer&apos;s deposit.
                      </p>
                    ) : depositAvailable > 0.009 ? (
                      <div
                        className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2"
                        data-testid="customer-deposit-available"
                      >
                        <div>
                          <p className="text-[13px] font-semibold text-green-800">
                            Customer deposit available
                          </p>
                          <p className="text-[12px] text-green-800">
                            {depositOldestDate
                              ? `Received ${new Date(depositOldestDate).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })} · unapplied`
                              : 'Unapplied'}
                          </p>
                          {customerDeposit.canChooseBranch && (
                            <div data-testid="customer-deposit-branch" className="my-1">
                              <SearchableSelect
                                ariaLabel="Use the deposit received at"
                                portal
                                // '' (All branches) is a real choice here, so it
                                // gets its own option instead of the placeholder.
                                value={depositBranchId || ALL_DEPOSIT_BRANCHES}
                                onChange={(v) => {
                                  setDepositBranchId(v === ALL_DEPOSIT_BRANCHES ? '' : v)
                                  setDepositOn(false)
                                }}
                                options={[
                                  { value: ALL_DEPOSIT_BRANCHES, label: 'All branches' },
                                  ...depositBranches.flatMap((b) =>
                                    b.branchId
                                      ? [
                                          {
                                            value: b.branchId,
                                            label: b.branchName ?? 'Unnamed branch',
                                            description: fmt(b.available),
                                          },
                                        ]
                                      : []
                                  ),
                                ]}
                                chrome={{
                                  idle: 'border-green-300',
                                  focused: 'border-green-500 ring-1 ring-green-500',
                                }}
                              />
                            </div>
                          )}
                          {depositBlockedReason ? (
                            <p
                              className="text-[12px] font-medium text-amber-700"
                              data-testid="customer-deposit-blocked"
                            >
                              {depositBlockedReason}
                            </p>
                          ) : (
                            <p className="text-[12px] text-green-800">
                              {depositPaysDownPayment
                                ? 'Cashier can use up to the down payment only'
                                : 'Cashier can use up to the amount due only'}
                            </p>
                          )}
                        </div>
                        <p
                          className="text-lg font-bold text-green-800"
                          data-testid="customer-deposit-amount"
                        >
                          {fmt(depositAvailable)}
                        </p>
                      </div>
                    ) : null)}

                  {/* Approved credit applications on file — visible as soon as the
                    customer is picked, not only once the cart has an installment
                    line. Nothing for a customer who never needs one (employee,
                    institution) unless they happen to have one. */}
                  {!isOffline &&
                    (customerApplications === null ||
                      customerApplications.length > 0 ||
                      (!isEmployeeCustomer && !isInstitutionalCustomer)) && (
                      <div className="mt-2" data-testid="customer-credit-applications">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-prominent-purple-700">
                          Approved credit applications
                        </p>
                        {customerApplicationsLoading ? (
                          <p
                            className="flex items-center gap-1.5 text-xs text-gray-600"
                            data-testid="customer-credit-applications-loading"
                          >
                            <Loader2 size={12} className="animate-spin" />
                            Checking credit applications…
                          </p>
                        ) : customerApplications === null ? (
                          <p className="text-xs text-gray-600">
                            Couldn&apos;t check credit applications.
                          </p>
                        ) : customerApplications.length === 0 ? (
                          <p className="text-xs text-gray-600">
                            No approved credit application on file.
                          </p>
                        ) : customerApplications.every((a) => dismissedApplicationIds.has(a.id)) ? (
                          // Every row dismissed — say so, and offer them back.
                          <p className="text-xs text-gray-600">
                            {customerApplications.length === 1
                              ? '1 application hidden.'
                              : `${customerApplications.length} applications hidden.`}{' '}
                            <button
                              type="button"
                              data-testid="show-dismissed-applications"
                              onClick={() => setDismissedApplicationIds(new Set())}
                              className="font-medium text-prominent-purple-700 hover:underline"
                            >
                              Show
                            </button>
                          </p>
                        ) : (
                          <ul className="divide-y divide-gray-300 rounded-lg border border-purple-200 bg-gray-200">
                            {customerApplications
                              .filter((a) => !dismissedApplicationIds.has(a.id))
                              .map((a) => (
                                <li
                                  key={a.id}
                                  data-testid="customer-credit-application"
                                  className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs"
                                >
                                  <span
                                    className="min-w-0 flex-1 truncate text-gray-700"
                                    title={a.itemNames.join(', ')}
                                  >
                                    <span className="font-semibold text-gray-900">
                                      {a.applicationNumber}
                                    </span>{' '}
                                    · {a.itemNames.join(', ')}
                                  </span>
                                  <span className="shrink-0 font-semibold text-gray-800">
                                    {fmt(a.requestedAmount)}
                                  </span>
                                  {/* Nov UAT — one click puts the approved items on
                                  the sale. Not while it is already the sale's
                                  application, and never for an X-Deal, which
                                  must not consume one. */}
                                  {saleMode === 'sale' &&
                                    !xDealActive &&
                                    creditApplicationId !== a.id && (
                                      <button
                                        type="button"
                                        data-testid="fill-cart-from-application"
                                        onClick={() => fillCartFromApplication(a)}
                                        disabled={!!arrivingCreditApplication}
                                        className="shrink-0 rounded-md bg-prominent-purple-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-prominent-purple-800 disabled:opacity-50"
                                      >
                                        {arrivingCreditApplication?.id === a.id
                                          ? 'Filling…'
                                          : 'Fill cart'}
                                      </button>
                                    )}
                                  {/* Nov UAT — dismiss this row from the card for
                                  this sale; the application is untouched. */}
                                  <button
                                    type="button"
                                    data-testid="dismiss-customer-application"
                                    onClick={() =>
                                      setDismissedApplicationIds((prev) => new Set(prev).add(a.id))
                                    }
                                    disabled={arrivingCreditApplication?.id === a.id}
                                    aria-label={`Dismiss ${a.applicationNumber}`}
                                    title="Hide for this sale"
                                    // Far right, set apart from Fill cart by a gap
                                    // and a divider, so a near-miss on one never
                                    // lands on the other.
                                    className="ml-1 shrink-0 border-l border-gray-300 pl-2 text-gray-500 hover:text-gray-800 disabled:opacity-40"
                                  >
                                    <X size={12} />
                                  </button>
                                </li>
                              ))}
                          </ul>
                        )}
                        {/* Some (not all) dismissed — a quiet way back. */}
                        {customerApplications &&
                          customerApplications.some((a) => dismissedApplicationIds.has(a.id)) &&
                          !customerApplications.every((a) => dismissedApplicationIds.has(a.id)) && (
                            <button
                              type="button"
                              data-testid="show-dismissed-applications"
                              onClick={() => setDismissedApplicationIds(new Set())}
                              className="mt-1 text-[11px] font-medium text-prominent-purple-700 hover:underline"
                            >
                              Show{' '}
                              {(() => {
                                const n = customerApplications.filter((a) =>
                                  dismissedApplicationIds.has(a.id)
                                ).length
                                return n === 1 ? '1 hidden application' : `${n} hidden applications`
                              })()}
                            </button>
                          )}
                      </div>
                    )}
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search
                      size={12}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-700"
                    />
                    <input
                      className="w-full rounded-lg border border-purple-200 bg-white py-2 pl-8 pr-7 text-xs outline-none focus:border-purple-400 focus:bg-white focus:ring-2 focus:ring-purple-100"
                      placeholder="Search by name or phone…"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      onBlur={() => setTimeout(() => setCustomerSearchOpen(false), 150)}
                      onFocus={() => customerResults.length > 0 && setCustomerSearchOpen(true)}
                    />
                    {searchingCustomers && (
                      <Loader2
                        size={11}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-gray-700"
                      />
                    )}
                  </div>

                  {customerSearchOpen && (
                    <div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-purple-200 bg-white shadow-lg">
                      {customerResults.length === 0 && employeeResults.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-gray-700">
                          No customers or employees found
                        </p>
                      ) : (
                        <>
                          {customerResults.map((c) => (
                            <button
                              key={c.id}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-purple-50"
                              onMouseDown={() => selectCustomer(c)}
                            >
                              <User size={11} className="shrink-0 text-gray-700" />
                              <div>
                                <p className="flex items-center gap-1.5 font-medium text-gray-900">
                                  {customerDisplayName(c)}
                                  {c.customerType === 'employee' && (
                                    <span className="rounded-full bg-prominent-purple-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-prominent-purple-700">
                                      Employee
                                    </span>
                                  )}
                                </p>
                                {c.phone && <p className="text-xs text-gray-700">{c.phone}</p>}
                              </div>
                            </button>
                          ))}
                          {employeeResults.length > 0 && (
                            <p className="border-t border-gray-100 px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                              Employees
                            </p>
                          )}
                          {employeeResults.map((emp) => (
                            <button
                              key={emp.id}
                              disabled={resolvingEmployee}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-purple-50 disabled:opacity-50"
                              onMouseDown={() => selectEmployee(emp)}
                            >
                              <IdCard size={11} className="shrink-0 text-gray-700" />
                              <div>
                                <p className="font-medium text-gray-900">
                                  {[emp.firstName, emp.middleName, emp.lastName]
                                    .filter(Boolean)
                                    .join(' ')}
                                </p>
                                <p className="text-xs text-gray-700">
                                  {emp.employeeCode}
                                  {emp.branch ? ` · ${emp.branch.name}` : ''}
                                </p>
                              </div>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}

                  <button
                    onClick={goToCreateCustomer}
                    className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-purple-300 py-2 text-xs text-gray-700 transition-colors hover:border-purple-500 hover:bg-purple-50 hover:text-purple-600 active:scale-[0.98]"
                  >
                    <UserPlus size={12} /> New Customer
                  </button>
                </>
              )}

              {/* Scenario 60 — only shown for a customer already tagged as an
                employee; the cashier still explicitly confirms it rather
                than this being fully automatic like the
                institutional skip below. */}
              {selectedCustomer && isEmployeeCustomer && (
                <div className="mt-2 rounded-lg border border-prominent-purple-200 bg-white p-2.5">
                  <label className="flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={employeeApplianceLoanChecked}
                      onChange={(e) => {
                        setEmployeeApplianceLoanChecked(e.target.checked)
                        if (e.target.checked) setXDealChecked(false)
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium text-prominent-purple-900">
                        Employee Appliance Loan
                      </span>
                      <span className="block text-gray-700">
                        Down payment is optional, no credit application required
                      </span>
                    </span>
                  </label>
                  {employeeApplianceLoanChecked && (
                    <input
                      className="mt-2 w-full rounded-lg border border-purple-200 bg-white px-3 py-2 text-xs outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                      placeholder="HR Appliance Loan Application Number *"
                      value={hrApplianceLoanApplicationNumber}
                      onChange={(e) => setHrApplianceLoanApplicationNumber(e.target.value)}
                    />
                  )}
                </div>
              )}

              {/* Scenario 67 — any customer can be on the other side of a
                barter, so unlike the employee loan above this isn't gated on
                a customer tag. Offline is excluded: an installment sale
                already can't complete offline, and the offline queue drops
                sale-level flags. */}
              {selectedCustomer && saleMode === 'sale' && (
                <div
                  data-testid="x-deal-panel"
                  className="mt-2 rounded-lg border border-prominent-purple-200 bg-white p-2.5"
                >
                  <label className="flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      data-testid="x-deal-checkbox"
                      checked={xDealChecked}
                      disabled={isOffline}
                      onChange={(e) => toggleXDeal(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium text-prominent-purple-900">X-Deal</span>
                      {isOffline && (
                        <span className="block text-gray-700">Unavailable offline</span>
                      )}
                    </span>
                  </label>
                  {xDealChecked && (
                    <input
                      data-testid="x-deal-reference"
                      className="mt-2 w-full rounded-lg border border-purple-200 bg-white px-3 py-2 text-xs outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                      placeholder="X-Deal Reference (agreement no.) *"
                      maxLength={100}
                      value={xDealReference}
                      onChange={(e) => {
                        setXDealReference(e.target.value)
                        // The "Enter the X-Deal reference." error would otherwise
                        // linger beside a button that already reads "Create
                        // Installment Plan", reading as if the reference were refused.
                        if (error === 'Enter the X-Deal reference.') setError('')
                      }}
                    />
                  )}
                </div>
              )}
            </div>
            {/* Scenario 57 — who sold it. Scenario 78 Part 3 — required, as the
              client asked: a walk-in is credited to OFFICE (preselected, and
              what every new sale starts on) rather than to no one, so every
              sale names someone. Not clearable.
              A server-side type-ahead, not a list loaded once: /pos/agents
              caps at 100 agents by name, so a picker that only filtered what
              it had loaded could never reach an agent past the first 100.
              SearchCombobox only learns its label from `initialLabel` at
              mount, so it is re-keyed on the agent — that is what shows
              OFFICE once it loads and again when a new sale resets to it. */}
            {saleMode === 'sale' && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-700">
                  Selling Agent *{' '}
                  <span className="font-normal normal-case tracking-normal text-gray-500">
                    — OFFICE for a walk-in
                  </span>
                </p>
                <SearchCombobox
                  key={sellingAgentId}
                  value={sellingAgentId}
                  onChange={setSellingAgentId}
                  onSelect={(option) => setSellingAgentName(option.primary)}
                  initialLabel={sellingAgentName}
                  queryKey="pos-selling-agents"
                  search={searchSellingAgents}
                  placeholder="Select the selling agent"
                  typeToSearchMessage="Type an agent's name"
                  clearable={false}
                />
              </div>
            )}
          </CheckoutCard>

          <CheckoutCard id="checkout-items" step={3} title="Items and VAT" done={itemsDone}>
            {/* Order summary */}
            <div>
              <div className="space-y-2 text-base">
                {/* Cart — moved into Order Summary so it's always visible next
                  to the totals, instead of scrolled past at the bottom of
                  the catalog list. */}
                {cart.length > 0 && (
                  <>
                    <input
                      type="search"
                      data-testid="cart-search"
                      aria-label="Search in cart by name or serial"
                      placeholder="Search in cart by name or serial"
                      value={cartSearch}
                      onChange={(e) => setCartSearch(e.target.value)}
                      className="w-full rounded-lg border border-purple-200 bg-white px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                    />
                    <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm">
                      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <ShoppingCart size={16} className="text-purple-500" />
                          <span
                            className="text-sm font-semibold text-gray-700"
                            data-testid="cart-count"
                          >
                            {displayGroups.length} item{displayGroups.length !== 1 ? 's' : ''} ·{' '}
                            {Number(cartUnits.toFixed(3))} unit{cartUnits !== 1 ? 's' : ''}
                          </span>
                        </div>
                        {cartOverriddenCount > 0 && (
                          <span
                            data-testid="cart-overridden-count"
                            className="whitespace-nowrap rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700"
                          >
                            {cartOverriddenCount} overridden · for review
                          </span>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-base">
                          <tbody className="divide-y divide-gray-100">
                            {cartSearchQuery && visibleGroups.length === 0 && (
                              <tr>
                                <td
                                  data-testid="cart-search-empty"
                                  className="px-4 py-6 text-center text-sm text-gray-500"
                                >
                                  No line matches &ldquo;{cartSearch.trim()}&rdquo;.
                                </td>
                              </tr>
                            )}
                            {visibleGroups.map((group) => {
                              const line = group[0]
                              const groupQty = group.length
                              const lineTaxRate = resolveLineTaxRate(line, activeTaxRate)
                              const isGrouped = groupQty > 1

                              // The item's small print, on one muted line: SKU, serial, tax.
                              // A serial is plain text once assigned and turns amber only
                              // when one is still needed, so the row's colour means
                              // "attention", not decoration.
                              const serialPart = !line.isSerialTracked ? null : isGrouped ? (
                                group.some((l) => !l.serialNumberId) ? (
                                  <button
                                    onClick={() =>
                                      setSerialPickerTarget(group.find((l) => !l.serialNumberId)!)
                                    }
                                    className="font-semibold text-amber-600 underline-offset-2 hover:underline"
                                  >
                                    ⚠ {group.filter((l) => !l.serialNumberId).length} of {groupQty}{' '}
                                    serial{groupQty !== 1 ? 's' : ''} needed
                                  </button>
                                ) : (
                                  <span className="flex flex-wrap gap-x-1">
                                    <span>SN:</span>
                                    {group.map((l, i) => (
                                      <button
                                        key={l.lineId}
                                        onClick={() => setSerialPickerTarget(l)}
                                        className="font-medium text-gray-700 underline-offset-2 hover:text-green-700 hover:underline"
                                      >
                                        {l.serialNumberLabel}
                                        {i < group.length - 1 ? ',' : ''}
                                      </button>
                                    ))}
                                  </span>
                                )
                              ) : (
                                <button
                                  onClick={() => setSerialPickerTarget(line)}
                                  className={`underline-offset-2 hover:underline ${line.serialNumberId ? 'font-medium text-gray-700 hover:text-green-700' : 'font-semibold text-amber-600'}`}
                                >
                                  {line.serialNumberId
                                    ? `SN: ${line.serialNumberLabel}`
                                    : '⚠ Select serial'}
                                </button>
                              )
                              const metaParts: React.JSX.Element[] = [
                                line.sku ? <span key="sku">{line.sku}</span> : null,
                                serialPart,
                                lineTaxRate != null ? (
                                  <span key="tax">
                                    {line.taxRate == null
                                      ? (activeTaxRate?.name ?? `VAT ${lineTaxRate}%`)
                                      : `VAT ${lineTaxRate}%`}
                                  </span>
                                ) : (
                                  <span key="tax">No tax</span>
                                ),
                              ].filter((part): part is React.JSX.Element => part !== null)

                              return (
                                <Fragment key={line.lineId}>
                                  <tr className="group">
                                    <td className="px-4 py-3">
                                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-1.5">
                                        <div className="col-start-1 row-start-1 min-w-0">
                                          <p className="text-[15px] font-medium text-prominent-purple-900">
                                            {itemDisplayLabel({
                                              name: line.itemName,
                                              brandName: line.brandName,
                                              categoryName: line.categoryName,
                                              modelNumber: line.modelNumber,
                                            })}
                                            {isGrouped && (
                                              <span className="ml-1.5 font-medium text-gray-500">
                                                × {groupQty}
                                              </span>
                                            )}
                                          </p>
                                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
                                            {metaParts.map((part, i) => (
                                              <Fragment key={i}>
                                                {i > 0 && (
                                                  <span aria-hidden className="text-gray-300">
                                                    ·
                                                  </span>
                                                )}
                                                {part}
                                              </Fragment>
                                            ))}
                                          </p>
                                        </div>
                                        <div className="col-start-1 flex flex-col items-start gap-2">
                                          {saleMode !== 'reserve' && (
                                            <div className="min-w-0">
                                              <PriceUseSelector
                                                priceUseTypes={priceUseTypes}
                                                value={line.priceUseTypeId ?? ''}
                                                onChange={(id) =>
                                                  setLinePriceUseTypeId(
                                                    group.map((l) => l.lineId),
                                                    id
                                                  )
                                                }
                                                isLoading={isResolvingPrices}
                                                bare
                                              />
                                            </div>
                                          )}
                                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                                            <div className="flex shrink-0 items-center justify-center gap-1.5">
                                              <button
                                                onClick={() =>
                                                  line.isSerialTracked
                                                    ? removeLastUnitOfItem(line.itemId)
                                                    : line.allowDecimal
                                                      ? removeFromCart(line.itemId)
                                                      : setQty(line.itemId, line.quantity - 1)
                                                }
                                                disabled={!!cancellationReqId}
                                                aria-label="Decrease quantity"
                                                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-purple-100 hover:text-purple-700 disabled:opacity-40"
                                              >
                                                <Minus size={16} />
                                              </button>
                                              {line.allowDecimal ? (
                                                <div className="flex flex-col items-center gap-0.5">
                                                  <input
                                                    type="number"
                                                    min="0.001"
                                                    step="0.1"
                                                    value={line.quantity}
                                                    onChange={(e) => {
                                                      const v = parseFloat(e.target.value)
                                                      if (!isNaN(v) && v > 0) setQty(line.itemId, v)
                                                    }}
                                                    className="w-20 rounded-lg border border-gray-300 px-2 py-2 text-center text-base font-semibold outline-none focus:border-purple-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                  />
                                                  {line.uomCode && (
                                                    <span className="text-[11px] text-gray-500 uppercase">
                                                      {line.uomCode}
                                                    </span>
                                                  )}
                                                </div>
                                              ) : (
                                                <span className="min-w-6 text-center text-base font-semibold text-gray-900">
                                                  {line.isSerialTracked ? groupQty : line.quantity}
                                                </span>
                                              )}
                                              <button
                                                onClick={() =>
                                                  line.isSerialTracked
                                                    ? addUnitOfItem(line.itemId)
                                                    : line.allowDecimal
                                                      ? setMeasuredItem({
                                                          id: line.itemId,
                                                          name: line.itemName,
                                                          sku: line.sku,
                                                          price: line.unitPrice,
                                                          taxRate: line.taxRate,
                                                          uomCode: line.uomCode,
                                                          allowDecimal: true,
                                                        })
                                                      : setQty(line.itemId, line.quantity + 1)
                                                }
                                                aria-label="Increase quantity"
                                                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-purple-100 hover:text-purple-700"
                                              >
                                                <Plus size={16} />
                                              </button>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() => removeFromCart(line.itemId)}
                                              aria-label="Remove item"
                                              title="Remove item"
                                              className="ml-2 flex items-center gap-1 text-sm font-medium text-gray-500 hover:text-red-600"
                                            >
                                              <Trash2 size={14} />
                                              Remove
                                            </button>
                                          </div>
                                          {/* Nov UAT #28 — Freebie / Tie-up: given with a sold item
                                          at ₱0.00, tied to it. Needs a sold item in the cart. */}
                                          {saleMode !== 'reserve' &&
                                            (() => {
                                              const tagged = !!line.promoTag
                                              const noCore = !cart.some(
                                                (l) => !l.promoTag && l.itemId !== line.itemId
                                              )
                                              const blocked = !tagged && noCore
                                              const coreId = tagged ? coreItemIdFor(line) : null
                                              const coreChoices = Array.from(
                                                new Map(
                                                  cart
                                                    .filter((l) => !l.promoTag)
                                                    .map((l) => [l.itemId, l.itemName] as const)
                                                ).entries()
                                              )
                                              const coreName =
                                                coreChoices.find(([id]) => id === coreId)?.[1] ??
                                                null
                                              return (
                                                <div
                                                  data-testid="promo-tags"
                                                  className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-700"
                                                >
                                                  {(['freebie', 'tie_up'] as const).map((tag) => (
                                                    <label
                                                      key={tag}
                                                      title={
                                                        blocked
                                                          ? 'Add the item it goes with first'
                                                          : undefined
                                                      }
                                                      className={`inline-flex items-center gap-1.5 ${
                                                        blocked
                                                          ? 'cursor-not-allowed opacity-50'
                                                          : 'cursor-pointer'
                                                      }`}
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        data-testid={`tag-${tag}`}
                                                        checked={line.promoTag === tag}
                                                        disabled={blocked}
                                                        onChange={(e) =>
                                                          setPromoTag(
                                                            line.lineId,
                                                            e.target.checked ? tag : null
                                                          )
                                                        }
                                                        className="h-3.5 w-3.5 accent-purple-600"
                                                      />
                                                      {PROMO_TAG_LABEL[tag]}
                                                    </label>
                                                  ))}
                                                  {tagged &&
                                                    coreName &&
                                                    (coreChoices.length > 1 ? (
                                                      <span
                                                        data-testid="promo-tied-to"
                                                        className="inline-flex items-center gap-1.5"
                                                      >
                                                        Goes with
                                                        <span className="inline-block w-52">
                                                          <Select
                                                            value={coreId ?? ''}
                                                            onChange={(id) =>
                                                              setPromoTiedTo(line.lineId, id)
                                                            }
                                                            options={coreChoices.map(
                                                              ([id, name]) => ({
                                                                value: id,
                                                                label: name,
                                                              })
                                                            )}
                                                            compact
                                                          />
                                                        </span>
                                                      </span>
                                                    ) : (
                                                      <span data-testid="promo-tied-to">
                                                        Goes with{' '}
                                                        <span className="font-semibold">
                                                          {coreName}
                                                        </span>
                                                      </span>
                                                    ))}
                                                </div>
                                              )
                                            })()}
                                        </div>
                                        <div className="col-start-2 row-span-3 row-start-1 flex flex-col items-end justify-start text-right text-lg font-bold text-gray-900">
                                          {line.priceResolved ? (
                                            <div className="flex flex-col items-end gap-1">
                                              {line.priceOverridden &&
                                                (() => {
                                                  const listTotal = listLineTotal(line, groupQty)
                                                  const charged =
                                                    effectiveUnitPrice(
                                                      line,
                                                      activeTaxRate,
                                                      inclusivePricing,
                                                      isTaxExempt
                                                    ) * groupQty
                                                  return listTotal !== null &&
                                                    Math.abs(listTotal - charged) >= 0.005 ? (
                                                    <span
                                                      data-testid="override-list-price"
                                                      className="text-sm font-medium text-gray-400 line-through"
                                                    >
                                                      {fmt(listTotal)}
                                                    </span>
                                                  ) : null
                                                })()}
                                              {fmt(
                                                effectiveUnitPrice(
                                                  line,
                                                  activeTaxRate,
                                                  inclusivePricing,
                                                  isTaxExempt
                                                ) * groupQty
                                              )}
                                              {line.priceOverridden && (
                                                <span
                                                  data-testid="override-badge"
                                                  className="whitespace-nowrap rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700"
                                                >
                                                  Overridden · for review
                                                </span>
                                              )}
                                              {line.promoTag && (
                                                <span
                                                  data-testid="promo-badge"
                                                  className="whitespace-nowrap rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700"
                                                >
                                                  {PROMO_TAG_LABEL[line.promoTag]}
                                                </span>
                                              )}
                                              <div className="mt-1 flex flex-col items-end gap-0.5 text-sm font-medium">
                                                {line.priceResolved &&
                                                  !line.priceOverridden &&
                                                  !line.promoTag && (
                                                    <button
                                                      type="button"
                                                      data-testid="override-price"
                                                      onClick={() =>
                                                        setPriceOverrideTargetLineId(line.lineId)
                                                      }
                                                      disabled={isOffline}
                                                      className="text-purple-600 hover:text-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                      title={
                                                        isOffline
                                                          ? 'A price override needs a connection.'
                                                          : 'Type a different price for this item'
                                                      }
                                                    >
                                                      Override price
                                                    </button>
                                                  )}
                                                {line.priceOverridden && (
                                                  <>
                                                    <button
                                                      type="button"
                                                      data-testid="change-override"
                                                      onClick={() =>
                                                        setPriceOverrideTargetLineId(line.lineId)
                                                      }
                                                      disabled={isOffline}
                                                      className="text-purple-600 hover:text-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                      title={
                                                        isOffline
                                                          ? 'A price override needs a connection.'
                                                          : 'Price typed over the list price — click to change it'
                                                      }
                                                    >
                                                      Change override
                                                    </button>
                                                    <button
                                                      type="button"
                                                      data-testid="clear-override"
                                                      onClick={() =>
                                                        clearPriceOverride(line.lineId)
                                                      }
                                                      className="text-gray-500 hover:text-gray-800"
                                                      title="Go back to the list price"
                                                    >
                                                      Clear override
                                                    </button>
                                                  </>
                                                )}
                                              </div>
                                            </div>
                                          ) : !line.priceUseTypeId ? (
                                            <span className="text-xs font-medium text-gray-500">
                                              — Select Price Use
                                            </span>
                                          ) : (
                                            <button
                                              onClick={() =>
                                                setPriceOverrideTargetLineId(line.lineId)
                                              }
                                              disabled={isOffline}
                                              title={
                                                isOffline
                                                  ? 'A price override needs a connection.'
                                                  : undefined
                                              }
                                              className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                              No price — Override
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                </Fragment>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500" data-testid="cart-scroll-hint">
                      Scroll to see all lines. Tap Override next to the quantity to change a
                      line&apos;s price. Freebie and Tie-up lines are priced at ₱0.00.
                    </p>
                  </>
                )}

                <div className="flex justify-between pt-1 text-base text-gray-700">
                  <span>
                    Subtotal ({cart.length} item{cart.length !== 1 ? 's' : ''})
                  </span>
                  <span className="font-medium">{fmt(vatExclSubtotalForBackend)}</span>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Discount</span>
                    <span>−{fmt(promoDiscount)}</span>
                  </div>
                )}
                {cart.length > 0 &&
                  !isTaxExempt &&
                  (hasMixedTaxRates || uniformLineTaxRate != null) && (
                    <div className="flex justify-between text-sm text-gray-600">
                      <span>
                        {hasMixedTaxRates
                          ? 'Mixed VAT rates'
                          : uniformLineTaxRate != null
                            ? `${uniformLineTaxRate === activeTaxRate?.rate ? (activeTaxRate?.name ?? 'VAT') : 'VAT'} (${uniformLineTaxRate}%)`
                            : (activeTaxRate?.name ?? 'VAT')}
                      </span>
                      <span>{fmt(taxTotal)}</span>
                    </div>
                  )}
                {isTaxExempt && (
                  <div className="flex justify-between text-sm text-green-700">
                    <span>
                      {outputVatCode === OUTPUT_VAT_ZERO_RATED ? 'Zero-rated' : 'VAT-exempt'}
                    </span>
                    <span>—</span>
                  </div>
                )}
              </div>
              {/* Amount + Delivery fee = Total, for the cashier's eyes only: the
                invoice and the journal entries still carry the sale alone. */}
              <div className="mt-3 border-t border-purple-200 pt-3">
                {deliveryFeeAmount > 0 && (
                  <>
                    <div
                      className="flex justify-between text-base text-gray-700"
                      data-testid="order-summary-amount"
                    >
                      <span>Amount</span>
                      <span className="font-medium">{fmt(totalAmount)}</span>
                    </div>
                    <div
                      className="flex justify-between text-base text-gray-700"
                      data-testid="order-summary-delivery-fee"
                    >
                      <span>Delivery fee</span>
                      <span className="font-medium">{fmt(deliveryFeeAmount)}</span>
                    </div>
                  </>
                )}
                <div
                  className={`flex items-baseline justify-between ${deliveryFeeAmount > 0 ? 'mt-1' : ''}`}
                >
                  <span className="text-sm font-semibold text-gray-700">Total</span>
                  <span
                    className="text-2xl font-bold text-gray-900"
                    data-testid="order-summary-total"
                  >
                    {fmt(totalWithDeliveryFee)}
                  </span>
                </div>
                {deliveryFeeAmount > 0 && (
                  <p className="mt-1 text-xs text-purple-700">
                    The delivery fee is on its own CR — the invoice stays the sale amount.
                  </p>
                )}
                {withheldTotal > 0 && (
                  <div
                    className="mt-2 space-y-0.5 border-t border-purple-200 pt-2"
                    data-testid="order-summary-withholding"
                  >
                    {whtResolved.entries.map((e) => (
                      <div
                        key={e.type}
                        className="flex justify-between text-sm text-gray-700"
                        data-testid={`order-summary-withholding-${e.type}`}
                      >
                        <span>{withholdingLineLabel(e)}</span>
                        <span>−{fmt(e.amount)}</span>
                      </div>
                    ))}
                    {/* An installment sale collects only the down payment
                        today, so the payment box below carries the figure. */}
                    {inhouseInstallmentCartLines.length === 0 && (
                      <div className="flex items-baseline justify-between pt-1">
                        <span className="text-sm font-semibold text-gray-700">
                          Amount to collect
                        </span>
                        <span
                          className="text-xl font-bold text-gray-900"
                          data-testid="order-summary-amount-to-collect"
                        >
                          {fmt(round2Wht(totalWithDeliveryFee - withheldTotal))}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* VAT treatment (Scenario 69 Part F). Not offered on a table tab's
                sale: it already exists, so there is nothing left to classify. */}
              {!fromTab?.posTransactionId && (
                <div className="mt-3 border-t border-purple-200 pt-3" data-testid="vat-treatment">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <ShieldCheck
                      size={13}
                      className={isTaxExempt ? 'text-green-500' : 'text-gray-700'}
                    />
                    <span className="text-xs text-gray-700">VAT treatment</span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="VAT treatment"
                    className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-0.5"
                  >
                    {vatChoices.map((choice) => {
                      const selected = outputVatCode === choice.code
                      return (
                        <button
                          key={choice.code}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-testid={`vat-treatment-${choice.code}`}
                          title={choice.name}
                          onClick={() => {
                            if (selected) return
                            setOutputVatCode(choice.code)
                            // The certificate belongs to the class it supports.
                            setTaxExemptionRef('')
                          }}
                          className={`rounded-md px-1.5 py-1 text-xs font-medium transition-colors ${
                            selected
                              ? choice.requiresApproval
                                ? 'bg-green-500 text-white shadow-sm'
                                : 'bg-white text-gray-900 shadow-sm'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {shortVatName(choice.code)}
                        </button>
                      )
                    })}
                  </div>
                  {needsVatApproval && (
                    <div className="mt-2 space-y-2" data-testid="vat-treatment-restricted">
                      <input
                        className="w-full rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-xs outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100"
                        placeholder="Certificate / exemption reference"
                        aria-label="Certificate or exemption reference"
                        value={taxExemptionRef}
                        onChange={(e) => setTaxExemptionRef(e.target.value)}
                      />
                      {managerOverrideApproved ? (
                        <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700">
                          <ShieldCheck size={13} />
                          <span>
                            Approved by <span className="font-semibold">{overrideManagerName}</span>
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                          <div className="flex items-center gap-2 text-xs text-amber-700">
                            <AlertTriangle size={13} />
                            <span>
                              A {restrictedKind(outputVatCode)} sale needs a manager&apos;s approval
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideError('')
                              setShowOverrideDialog(true)
                            }}
                            className="ml-2 flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-600"
                          >
                            <KeyRound size={11} /> Approve
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {departsFromDefault && (
                    <div className="mt-2" data-testid="vat-override">
                      <input
                        className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                        placeholder={`Why is this not ${shortVatName(defaultOutputVat)}? (required)`}
                        aria-label="Reason the VAT treatment was changed"
                        maxLength={500}
                        value={taxOverrideReason}
                        onChange={(e) => setTaxOverrideReason(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Docket NIG #121 — Withholding tax. Offered only on a plain cash
                sale to a business (Institutional) customer: the customer pays the
                total less what they withhold, and the invoice stays the full
                amount. Ticking Has WHT opens up to two rows, one per type. */}
              {whtEligible && (
                <div className="mt-3 border-t border-purple-200 pt-3" data-testid="withholding-tax">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      data-testid="withholding-has-wht"
                      checked={hasWht}
                      onChange={(e) => {
                        const on = e.target.checked
                        setHasWht(on)
                        if (on && whtRows.length === 0) {
                          whtKeyRef.current += 1
                          setWhtRows([newWithholdingRow(whtKeyRef.current, [])])
                        }
                      }}
                    />
                    <span className="text-sm font-semibold text-prominent-purple-900">
                      Withholding tax
                    </span>
                    <span className="text-xs text-gray-700">Has WHT</span>
                  </label>
                  {hasWht && (
                    <div className="mt-3 space-y-4">
                      {whtRows.map((row, i) => {
                        const rate = rowRate(row)
                        const base = rowBase(row, whtDefaultBase)
                        const amount =
                          rate !== null && base !== null && rate > 0 && base > 0
                            ? round2Wht((base * rate) / 100)
                            : 0
                        const typeOptions = WITHHOLDING_TYPE_OPTIONS.filter(
                          (o) =>
                            o.value === row.type ||
                            !whtRows.some((r) => r.key !== row.key && r.type === o.value)
                        )
                        return (
                          <div
                            key={row.key}
                            className="space-y-3 rounded-lg border border-purple-200 p-3"
                            data-testid={`withholding-row-${i + 1}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                                Withholding {i + 1}
                              </span>
                              {whtRows.length > 1 && (
                                <button
                                  type="button"
                                  aria-label={`Remove withholding ${i + 1}`}
                                  data-testid={`withholding-remove-${i + 1}`}
                                  onClick={() =>
                                    setWhtRows((rows) => rows.filter((r) => r.key !== row.key))
                                  }
                                  className="text-gray-600 hover:text-red-600"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-700">
                                Type
                              </p>
                              <SearchableSelect
                                value={row.type}
                                onChange={(v) =>
                                  updateWhtRow(row.key, {
                                    type: v === 'income_tax' || v === 'vat' ? v : '',
                                  })
                                }
                                options={typeOptions}
                                placeholder="Choose type"
                                ariaLabel={`Withholding ${i + 1} type`}
                              />
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-700">
                                Rate
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {WITHHOLDING_RATE_CHIPS.map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    aria-pressed={row.rate === r}
                                    data-testid={`withholding-${i + 1}-rate-${r}`}
                                    onClick={() => updateWhtRow(row.key, { rate: r })}
                                    className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                                      row.rate === r
                                        ? 'border-purple-500 bg-purple-200 text-purple-700'
                                        : 'border-purple-200 bg-white text-gray-700 hover:border-purple-300'
                                    }`}
                                  >
                                    {r}%
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  aria-pressed={row.rate === 'custom'}
                                  data-testid={`withholding-${i + 1}-rate-custom`}
                                  onClick={() => updateWhtRow(row.key, { rate: 'custom' })}
                                  className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                                    row.rate === 'custom'
                                      ? 'border-purple-500 bg-purple-200 text-purple-700'
                                      : 'border-purple-200 bg-white text-gray-700 hover:border-purple-300'
                                  }`}
                                >
                                  Custom
                                </button>
                                {row.rate === 'custom' && (
                                  <span className="flex items-center gap-1">
                                    <input
                                      inputMode="decimal"
                                      aria-label={`Withholding ${i + 1} custom rate`}
                                      data-testid={`withholding-${i + 1}-custom-rate`}
                                      className="w-20 rounded-lg border border-purple-200 px-2 py-1 text-xs outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                                      placeholder="0.00"
                                      value={row.customRate}
                                      onChange={(e) =>
                                        updateWhtRow(row.key, { customRate: e.target.value })
                                      }
                                    />
                                    <span className="text-xs text-gray-700">%</span>
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-700">
                                  Tax base
                                </p>
                                <input
                                  inputMode="decimal"
                                  aria-label={`Withholding ${i + 1} tax base`}
                                  data-testid={`withholding-${i + 1}-tax-base`}
                                  className="w-full rounded-lg border border-purple-200 px-3 py-1.5 text-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                                  value={row.taxBase ?? whtDefaultBase.toFixed(2)}
                                  onChange={(e) =>
                                    updateWhtRow(row.key, { taxBase: e.target.value })
                                  }
                                />
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-700">
                                  Amount
                                </p>
                                <input
                                  readOnly
                                  tabIndex={-1}
                                  aria-label={`Withholding ${i + 1} amount`}
                                  data-testid={`withholding-${i + 1}-amount`}
                                  className="w-full rounded-lg border border-purple-100 bg-purple-50 px-3 py-1.5 text-sm text-gray-900"
                                  value={amount.toFixed(2)}
                                />
                              </div>
                            </div>
                          </div>
                        )
                      })}
                      {whtRows.length < MAX_WITHHOLDING_ROWS && (
                        <button
                          type="button"
                          data-testid="withholding-add"
                          onClick={() => {
                            whtKeyRef.current += 1
                            setWhtRows((rows) => [
                              ...rows,
                              newWithholdingRow(whtKeyRef.current, rows),
                            ])
                          }}
                          className="flex items-center gap-1 text-xs font-semibold text-purple-700 hover:text-purple-900"
                        >
                          <Plus size={12} /> Add another withholding
                        </button>
                      )}
                      {whtResolved.issues.length > 0 && (
                        <div
                          role="alert"
                          className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
                          data-testid="withholding-issues"
                        >
                          {whtResolved.issues.map((msg) => (
                            <p key={msg}>{msg}</p>
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-gray-700">
                        {inhouseInstallmentCartLines.length === 0
                          ? 'The tax base starts at the total net of VAT. The customer pays the total less what is withheld; the invoice stays the full amount.'
                          : whtPlacement.onDues > 0
                            ? `The tax base starts at the total net of VAT. The down payment is not more than the tax, so the tax comes off the first monthly due instead: ${fmt(whtPlacement.onDues)} less to pay on it.`
                            : 'The tax base starts at the total net of VAT. The tax comes off the down payment; the monthly dues stay the same.'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CheckoutCard>

          <CheckoutCard id="checkout-payment" step={4} title="Payment" done={paymentDone}>
            {/* Sale Mode — each cart line below picks its own Cash / Charge /
              Installment mode; Reserve stays a separate whole-cart mode. */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-700">
                Sale Mode
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => handleSaleModeChange('sale')}
                  className={`flex-1 rounded-xl border py-2.5 text-xs font-semibold transition-colors active:scale-[0.97] ${
                    saleMode === 'sale'
                      ? 'border-purple-500 bg-purple-200 text-purple-700'
                      : 'border-purple-200 bg-white text-gray-700 hover:border-purple-300'
                  }`}
                >
                  Sale
                  <span className="mt-0.5 block text-xs font-normal opacity-70">
                    Cash / charge / installment per item
                  </span>
                </button>
                <button
                  onClick={() => handleSaleModeChange('reserve')}
                  className={`flex-1 rounded-xl border py-2.5 text-xs font-semibold transition-colors active:scale-[0.97] ${
                    saleMode === 'reserve'
                      ? 'border-amber-500 bg-amber-50 text-amber-700'
                      : 'border-purple-200 bg-white text-gray-700 hover:border-purple-300'
                  }`}
                >
                  Reserve
                  <span className="mt-0.5 block text-xs font-normal opacity-70">
                    No serial yet, optional deposit
                  </span>
                </button>
              </div>
              {/* Oct 29 UAT POS-09 — Cash / Installment and Inhouse / TPF are picked
                first, above the cart, so they're settled before any line's
                Override price. The plan's term and down payment stay under
                Sale Mode. */}
              {saleMode === 'sale' && cart.length > 0 && (
                <div className="mt-4 space-y-2" data-testid="payment-mode-picker">
                  <p className="text-[13px] font-semibold uppercase tracking-wide text-gray-500">
                    Payment Mode
                  </p>
                  {/* Docket #92 — what the till switched or cleared because of a price use,
                    and why; and when the price uses on the cart leave no payment type. */}
                  {ruleNotice && (
                    <p
                      data-testid="price-use-rule-notice"
                      className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
                    >
                      <span className="flex-1">{ruleNotice}</span>
                      <button
                        type="button"
                        onClick={() => setRuleNotice(null)}
                        className="font-semibold underline"
                      >
                        Dismiss
                      </button>
                    </p>
                  )}
                  {drCashOnlyReason && (
                    <p
                      data-testid="dr-cash-only-note"
                      className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
                    >
                      {drCashOnlyReason} A sale invoicing a Delivery Receipt is cash only — pick
                      another price use for this item.
                    </p>
                  )}
                  {xDealUseReason && (
                    <p
                      data-testid="x-deal-use-note"
                      className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
                    >
                      {xDealUseReason} An X-Deal is in-house installment only — pick another price
                      use for this item.
                    </p>
                  )}
                  {noCommonPaymentType && (
                    <p
                      data-testid="no-payment-type-note"
                      className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
                    >
                      {noCommonPaymentTypeMessage(cartRulesList)}
                    </p>
                  )}
                  {/* Cash / Installment — one choice for
                    the whole cart, never per item. If any item needs a
                    different mode, it's a separate transaction. */}
                  <div className="relative">
                    <div className="flex gap-1.5 rounded-lg border border-purple-200 bg-white p-1">
                      {(['cash', 'installment'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          data-testid={`payment-mode-${mode}`}
                          // Scenario 67 — an X-Deal is installment-only. Docket #92 — and a
                          // price use on the cart may not sell for this payment mode.
                          disabled={
                            (xDealActive && mode !== 'installment') ||
                            (mode === 'cash' ? cashBlockedReason : installmentBlockedReason) != null
                          }
                          title={
                            xDealActive && mode !== 'installment'
                              ? 'An X-Deal is always an inhouse installment sale'
                              : ((mode === 'cash' ? cashBlockedReason : installmentBlockedReason) ??
                                undefined)
                          }
                          onClick={() => {
                            setPaymentMode(mode)
                            if (mode === 'installment' && cashSubMode === 'card')
                              setCashSubMode('cash_on_hand')
                            setLineInvoiceType(
                              cart.map((l) => l.lineId),
                              mode === 'installment' ? 'installment' : 'cash'
                            )
                          }}
                          className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                            paymentMode === mode
                              ? 'bg-prominent-purple-200 text-prominent-purple-800'
                              : 'bg-white text-gray-500 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white'
                          }`}
                        >
                          {mode === 'cash' ? 'Cash' : 'Installment'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Oct 29 UAT POS-08 — as large as the Cash / Installment toggle. */}
                  {installmentCartLines.length > 0 && (
                    <div
                      data-testid="installment-provider-toggle"
                      className="flex gap-1.5 rounded-lg border border-purple-200 bg-white p-1"
                    >
                      {(['inhouse', 'tpf'] as InstallmentProvider[]).map((provider) => (
                        <button
                          key={provider}
                          type="button"
                          onClick={() => setLineInstallmentProvider(planLineIds, provider)}
                          data-testid={`payment-provider-${provider}`}
                          // Scenario 67 — an X-Deal is inhouse-only. Docket #92 — and a price
                          // use on the cart may not sell for this provider.
                          disabled={
                            (xDealActive && provider === 'tpf') ||
                            (provider === 'inhouse' ? inhouseBlockedReason : tpfBlockedReason) !=
                              null
                          }
                          title={
                            (provider === 'inhouse' ? inhouseBlockedReason : tpfBlockedReason) ??
                            undefined
                          }
                          className={`flex-1 rounded-lg px-3 py-2 text-[13.5px] font-semibold transition-colors ${
                            planProvider === provider
                              ? 'bg-prominent-purple-200 text-prominent-purple-800'
                              : 'bg-white text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white'
                          }`}
                        >
                          {provider === 'inhouse' ? 'Inhouse Installment' : 'TPF Installment'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {saleMode === 'reserve' && (
                <div className="mt-2.5 space-y-2">
                  {!selectedCustomer && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                      A customer must be selected to reserve an item.
                    </p>
                  )}
                  <p className="rounded-lg bg-gray-200 px-3 py-2 text-xs text-gray-700">
                    Reserves one item by SKU — picking another item replaces it. Serials aren&apos;t
                    needed yet; one will be earmarked when stock arrives.
                  </p>
                </div>
              )}
              {saleMode === 'sale' && hasChargeOrInstallmentLine && !selectedCustomer && (
                <p className="mt-2.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  Select a customer for the installment item.
                </p>
              )}
              {saleMode === 'sale' && hasChargeOrInstallmentLine && (
                <div className="mt-2.5 space-y-2">
                  {inhouseInstallmentCartLines.length > 0 && (
                    <div className="rounded-xl border border-prominent-purple-100 bg-prominent-purple-50 px-4 py-3">
                      <p className="text-xs font-medium text-prominent-purple-700">
                        {inhouseInstallmentCartLines.length} item
                        {inhouseInstallmentCartLines.length !== 1 ? 's' : ''} on inhouse installment
                        <span className="font-normal text-prominent-purple-500">
                          {' '}
                          · Down payment {fmt(installmentDownPaymentsTotal)}
                        </span>
                      </p>
                      {isInstitutionalCustomer && !institutionUsesApplication && (
                        <p className="mt-2.5 text-[13px] text-prominent-purple-500">
                          Institution — no credit application required.
                        </p>
                      )}
                      {selectedCustomer && skipsCreditApplication && (
                        <p className="mt-2.5 text-[13px] text-prominent-purple-500">
                          {creditApplicationWaivedActive
                            ? 'Credit application waived — flagged for management review.'
                            : `${skipsCreditApplicationLabel} — no credit application required.`}
                        </p>
                      )}
                      {selectedCustomer &&
                        (!isInstitutionalCustomer || institutionUsesApplication) &&
                        !skipsCreditApplication &&
                        !creditApplicationOverriddenActive && (
                          <div className="mt-2.5">
                            <label className="mb-1 block text-[13px] text-prominent-purple-700">
                              Approved Credit Application
                            </label>
                            {/* The picker only exists once there is something to
                            pick. With none on file it was a control whose
                            every state said "nothing here" — and the one
                            action available was buried in its dropdown. The
                            button below replaces it outright until an
                            application exists. */}
                            {/* "Raise a new application" is an extraAction on the
                            picker, not a button hidden inside the empty state
                            — same shape as the co-maker Select's "Add a new
                            co-maker". It used to appear ONLY when the customer
                            had no approved application at all, which made a
                            second purchase impossible from the till: a
                            CreditApplication's posTransactionId is unique, so
                            one approved application backs exactly one sale and
                            every repeat installment customer needs a fresh
                            one. The same applies when the approved one covers
                            different items than the cart, or the customer
                            wants different terms. Previously the only way out
                            was to abandon the cart and start in Credit
                            Applications. */}
                            {(creditApplicationsLoading ||
                              approvedCreditApplications.length > 0) && (
                              <Select
                                value={creditApplicationId}
                                onChange={(v) => {
                                  setCreditApplicationId(v)
                                  if (v) {
                                    // Asking for this application's terms starts over.
                                    posEditedRef.current = { term: false, dp: false }
                                    applyCreditApplicationTerms(v, undefined, true)
                                  }
                                }}
                                options={creditApplicationOptions}
                                placeholder={
                                  creditApplicationsLoading
                                    ? 'Loading…'
                                    : 'Select an approved application…'
                                }
                                // Only genuinely dead while loading. With no
                                // applications the picker still opens, because the
                                // extraAction below is the way out of that state.
                                disabled={creditApplicationsLoading}
                                extraAction={
                                  creditApplicationsLoading
                                    ? undefined
                                    : {
                                        label: 'New application for this cart',
                                        onClick: goToRaiseCreditApplication,
                                      }
                                }
                                compact
                              />
                            )}
                            {/* When the first installment will fall due, by the
                            application. Only for a rate-card plan (a plan typed
                            here has its own date), and not once an FMI date has
                            been entered on the sale, which takes its place. */}
                            {creditApplicationId &&
                              fmiDateApplies &&
                              !fmiDateInput &&
                              (() => {
                                const note = applicationFmiNote(
                                  approvedCreditApplications.find(
                                    (a) => a.id === creditApplicationId
                                  )?.firstDueDate
                                )
                                return note ? (
                                  <p
                                    data-testid="application-fmi-note"
                                    className={`mt-1.5 text-xs ${
                                      note.warn ? 'text-amber-700' : 'text-prominent-purple-600'
                                    }`}
                                  >
                                    {note.text}
                                  </p>
                                ) : null
                              })()}
                            {/* Three states, because they need different things
                            from the cashier:

                            1. No applications at all — the picker has nothing
                               to offer, so raising one is the ONLY way
                               forward and gets a real button. It lived inside
                               the picker's extraAction for a while, which
                               meant the one action available was hidden
                               behind opening a dropdown that looked empty.
                            2. Applications exist but none fit this cart —
                               every row is labelled "does not match", so
                               picking one cannot work either. Same button,
                               plus a line saying why the list is no help.
                            3. At least one fits — the picker is the action.
                               Raising another stays available as a quiet
                               link, because a cashier can legitimately need a
                               second application (client, 2026-09-29) without
                               it competing with the obvious choice. */}
                            {!creditApplicationsLoading &&
                              approvedCreditApplications.length === 0 && (
                                <div className="mt-2">
                                  <button
                                    type="button"
                                    onClick={goToRaiseCreditApplication}
                                    className="w-full rounded-lg bg-prominent-purple-700 px-3 py-2 text-[13px] font-medium text-white hover:bg-prominent-purple-800"
                                  >
                                    New credit application
                                  </button>
                                  <p className="mt-2 text-[13px] text-amber-700">
                                    Every installment sale requires an approved credit application.
                                  </p>
                                </div>
                              )}

                            {!creditApplicationsLoading &&
                              approvedCreditApplications.length > 0 &&
                              matchingCreditApplicationCount === 0 && (
                                <div className="mt-2">
                                  <button
                                    type="button"
                                    onClick={goToRaiseCreditApplication}
                                    className="w-full rounded-lg bg-prominent-purple-700 px-3 py-2 text-[13px] font-medium text-white hover:bg-prominent-purple-800"
                                  >
                                    New application for this cart
                                  </button>
                                  <p className="mt-2 text-[12px] text-amber-600">
                                    {approvedCreditApplications.length === 1
                                      ? 'The approved application on file is for different items, so it cannot be used with this cart.'
                                      : `None of the ${approvedCreditApplications.length} approved applications on file match this cart's items.`}
                                  </p>
                                </div>
                              )}

                            {!creditApplicationsLoading && matchingCreditApplicationCount > 0 && (
                              <button
                                type="button"
                                onClick={goToRaiseCreditApplication}
                                className="mt-1.5 text-[12px] font-medium text-prominent-purple-700 hover:underline"
                              >
                                + New application for this cart
                              </button>
                            )}
                          </div>
                        )}

                      {/* The FMI date: when the first installment falls due. Its own
                        field — changing it used to mean typing the whole plan, an
                        override with a reason. Optional; it wins over the date on
                        the application, which wins over one month after the sale.
                        A plan typed here keeps its own first due date. */}
                      {fmiDateApplies && (
                        <div className="mt-2.5" data-testid="fmi-date-field">
                          <label
                            htmlFor="fmi-date-input"
                            className="mb-1 block text-[13px] text-prominent-purple-700"
                          >
                            FMI date
                          </label>
                          <input
                            id="fmi-date-input"
                            data-testid="fmi-date-input"
                            type="date"
                            min={dateInputFromToday({})}
                            max={dateInputFromToday({ days: 366 })}
                            value={fmiDateInput}
                            onChange={(e) => setFmiDateInput(e.target.value)}
                            className="w-full rounded-lg border border-prominent-purple-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-prominent-purple-400 focus:ring-2 focus:ring-prominent-purple-100"
                          />
                          {fmiDateError ? (
                            <p
                              data-testid="fmi-date-note"
                              className="mt-1.5 text-xs text-amber-700"
                            >
                              {fmiDateError}
                            </p>
                          ) : (
                            <p
                              data-testid="fmi-date-note"
                              className="mt-1.5 text-xs text-prominent-purple-600"
                            >
                              {fmiDateInput
                                ? `First installment due ${longDate(fmiDateInput)}, then monthly on the same day.`
                                : 'Optional. Leave empty to use the FMI date on the application, or one month after this sale.'}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Scenario 71 — the ways round the credit application sit right
                        here, beside the "New credit application" button, so a cashier
                        who finds the requirement does not have to scroll back up the
                        page for them. */}
                      {/* Scenario 71 — waive the credit application. Offered once there
                is an in-house installment line to waive it for; an X-Deal,
                an Employee Appliance Loan and an institution already
                need none. No approval here: it needs a reason and a note in
                the order summary and management reviews it at the end of the
                day. */}
                      {saleMode === 'sale' && canWaiveCreditApplication && (
                        <div
                          data-testid="credit-waiver-panel"
                          className="mt-2 rounded-lg border border-prominent-purple-200 bg-white p-2.5"
                        >
                          <label className="flex items-start gap-2 text-xs">
                            <input
                              type="checkbox"
                              data-testid="credit-waiver-checkbox"
                              checked={creditApplicationWaived}
                              disabled={isOffline}
                              onChange={(e) => toggleCreditApplicationWaiver(e.target.checked)}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium text-prominent-purple-900">
                                Waive the credit application
                              </span>
                              {isOffline && (
                                <span className="block text-gray-700">Unavailable offline</span>
                              )}
                            </span>
                          </label>
                        </div>
                      )}

                      {/* Scenario 71 — override the credit application: sell on one that does not
                cover this cart or is not approved yet. Like the waiver it needs no
                approval here — a reason and a note in the order summary, and
                management reviews it at the end of the day. */}
                      {SHOW_CREDIT_OVERRIDE && saleMode === 'sale' && canWaiveCreditApplication && (
                        <div
                          data-testid="credit-override-panel"
                          className="mt-2 rounded-lg border border-prominent-purple-200 bg-white p-2.5"
                        >
                          <label className="flex items-start gap-2 text-xs">
                            <input
                              type="checkbox"
                              data-testid="credit-override-checkbox"
                              checked={creditApplicationOverridden}
                              disabled={isOffline}
                              onChange={(e) => toggleCreditApplicationOverride(e.target.checked)}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium text-prominent-purple-900">
                                Override the credit application
                              </span>
                              {isOffline && (
                                <span className="block text-gray-700">Unavailable offline</span>
                              )}
                            </span>
                          </label>

                          {creditApplicationOverriddenActive && (
                            <div className="mt-2.5 space-y-2" data-testid="credit-override-body">
                              <p className="rounded-lg bg-amber-100 px-3 py-2 text-[13px] text-amber-800">
                                Credit application overridden. The sale posts against the
                                application you pick, even if it doesn&apos;t cover this cart or
                                isn&apos;t approved yet, and is flagged for review.
                              </p>
                              <Select
                                value={creditApplicationId}
                                onChange={(v) => {
                                  setCreditApplicationId(v)
                                  if (v) {
                                    posEditedRef.current = { term: false, dp: false }
                                    applyCreditApplicationTerms(v, overrideApplications, true)
                                  }
                                }}
                                options={overrideApplicationOptions}
                                placeholder={
                                  overrideApplicationsLoading
                                    ? 'Loading…'
                                    : overrideApplications.length === 0
                                      ? 'No application to override'
                                      : 'Select the application to override…'
                                }
                                disabled={
                                  overrideApplicationsLoading || overrideApplications.length === 0
                                }
                                compact
                              />
                              {!overrideApplicationsLoading &&
                                overrideApplications.length === 0 && (
                                  <p className="text-[12px] text-amber-700">
                                    This customer has no application that can be overridden. Waive
                                    the credit application instead, or raise one from Credit
                                    Applications.
                                  </p>
                                )}
                              {(() => {
                                const diff = creditOverrideSnapshot()
                                return diff ? (
                                  <div
                                    className="space-y-0.5 rounded-lg bg-prominent-purple-50 px-3 py-2 text-[12px] text-prominent-purple-800"
                                    data-testid="credit-override-diff"
                                  >
                                    {creditOverrideLines(diff).map((line) => (
                                      <p key={line}>{line}</p>
                                    ))}
                                  </div>
                                ) : null
                              })()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {saleMode === 'sale' && cart.length > 0 && (
                <div className="mt-3 space-y-2">
                  {displayGroups.map((group) => {
                    const line = group[0]
                    const groupQty = group.length
                    return (
                      <div key={line.lineId} className="rounded-lg border border-purple-100 p-2.5">
                        {/* Name only, as a label for the plan below — price lives
                          in Order Summary now, not duplicated here. */}
                        <p className="truncate text-xs font-medium text-gray-800">
                          {itemDisplayLabel({
                            name: line.itemName,
                            brandName: line.brandName,
                            categoryName: line.categoryName,
                            modelNumber: line.modelNumber,
                          })}
                          {groupQty > 1 && <span className="text-gray-400"> × {groupQty}</span>}
                        </p>
                      </div>
                    )
                  })}
                  {/* One plan for the whole cart: the term and the down payment
                    are asked for once, whatever the number of items — one
                    schedule, one ledger. Inhouse / TPF is picked above the cart
                    (Oct 29 UAT POS-09). */}
                  {installmentCartLines.length > 0 && (
                    <div
                      data-testid="installment-plan"
                      className="space-y-3 rounded-lg border border-prominent-purple-200 bg-prominent-purple-50/40 p-2.5"
                    >
                      {planProvider === 'inhouse' && planTyped && (
                        <TypedPlanPanel
                          line={{
                            manualTermInput: inhouseInstallmentCartLines[0]?.manualTermInput,
                            firstDueDateInput: inhouseInstallmentCartLines[0]?.firstDueDateInput,
                            manualRebateInput: inhouseInstallmentCartLines[0]?.manualRebateInput,
                            manualMonthlyInput:
                              planTypedDraft.manualMonthlyInput ?? planTypedMonthly.toFixed(2),
                            downPaymentInput:
                              planTypedDraft.downPaymentInput ?? planDownPayment.toFixed(2),
                          }}
                          lineIds={planLineIds}
                          capProblem={typedCapMessage}
                          autoRebate={automaticRebate(
                            planTypedMonthly,
                            Number(inhouseInstallmentCartLines[0]?.manualTermInput),
                            planSaleAmount - planDownPayment
                          )}
                          saleAmount={planSaleAmount}
                          downPayment={planDownPayment}
                          preview={planPreview}
                          previewLoading={planPreviewLoading}
                          onPatch={patchTypedPlanTotals}
                          onSixtyDay={applySixtyDayPlan}
                          onRateCard={applyRateCardPlan}
                        />
                      )}
                      {planProvider === 'inhouse' && !planTyped && (
                        <>
                          {noTermMessage ? (
                            <p
                              data-testid="no-term-note"
                              className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
                            >
                              {noTermMessage}
                            </p>
                          ) : (
                            <Select
                              value={planTermId}
                              onChange={(v) => {
                                posEditedRef.current.term = true
                                setLineFinancingTermId(planLineIds, v)
                                setCart((prev) =>
                                  prev.map((l) =>
                                    planLineIds.includes(l.lineId) ? { ...l, tillTerm: true } : l
                                  )
                                )
                                setRuleNotice(null)
                              }}
                              options={planTermOptions.map((t) => ({
                                value: t.id,
                                label: `${t.termMonths} months`,
                              }))}
                              placeholder="Select a term…"
                              compact
                            />
                          )}
                          {renderPlanDownPayment()}
                          {applicationRebate != null && (
                            <p
                              data-testid="application-rebate-note"
                              className="text-xs text-prominent-purple-600"
                            >
                              Rebate {fmt(applicationRebate)}/mo, from the credit application.
                            </p>
                          )}
                          {planOnCard && planUsesCardMonthly && !downPaymentFree && (
                            <p className="flex items-start gap-1 text-xs text-prominent-purple-500">
                              <span className="text-prominent-purple-400">●</span>
                              The monthly installment comes from the rate card for this term — it is
                              worked out from the rate card&apos;s down payment (
                              {fmt(planCardDownPayment ?? 0)}).
                            </p>
                          )}
                          {planCardOverridden && (
                            <p
                              data-testid="dp-changed-note"
                              className="flex items-start gap-1 text-xs text-amber-700"
                            >
                              <span>●</span>
                              Down payment changed from the rate card&apos;s{' '}
                              {fmt(planCardDownPayment ?? 0)}, so the monthly installment is
                              recalculated from the term&apos;s rate.
                            </p>
                          )}
                          {planTermId && (
                            <div className="rounded-lg bg-prominent-purple-50 px-2.5 py-1.5 text-[13px] text-prominent-purple-700">
                              {planPreviewLoading ? (
                                <span className="flex items-center gap-1.5">
                                  <Loader2 size={10} className="animate-spin" /> Calculating…
                                </span>
                              ) : planPreview ? (
                                <div className="flex items-center justify-between">
                                  <span>{fmt(planPreview.monthlyInstallment)}/mo</span>
                                  <span className="font-semibold">
                                    {fmt(planPreview.totalPayable)} total
                                  </span>
                                </div>
                              ) : (
                                <span className="opacity-70">
                                  {planPreviewError ?? 'Preview unavailable.'}
                                </span>
                              )}
                            </div>
                          )}
                          {/* Docket #92 follow-up (2026-12-07): never hidden by a
                              price use, whatever the type; only an X-Deal or an
                              employee appliance loan hides it (as before #92). */}
                          {!xDealActive && !employeeApplianceLoanActive && (
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <button
                                type="button"
                                data-testid="type-terms"
                                onClick={() => startTypedPlan(planLineIds)}
                                className="text-xs font-medium text-prominent-purple-500 underline decoration-dotted underline-offset-2 hover:text-prominent-purple-700"
                              >
                                Type the terms yourself
                              </button>
                              <button
                                type="button"
                                data-testid="sixty-day-plan"
                                onClick={() => applySixtyDayPlan(planLineIds)}
                                className="text-xs font-medium text-prominent-purple-500 underline decoration-dotted underline-offset-2 hover:text-prominent-purple-700"
                              >
                                50% down · balance in 60 days
                              </button>
                            </div>
                          )}
                        </>
                      )}
                      {planProvider === 'tpf' && renderPlanDownPayment()}
                    </div>
                  )}
                  {tpfInstallmentCartLines.length > 0 && (
                    <div className="rounded-xl border border-prominent-purple-100 bg-prominent-purple-50 px-4 py-3">
                      <p className="text-xs font-medium text-prominent-purple-700">
                        {tpfInstallmentCartLines.length} item
                        {tpfInstallmentCartLines.length !== 1 ? 's' : ''} on TPF installment
                      </p>
                      <div className="mt-2.5 space-y-2">
                        <div>
                          <label className="mb-1 block text-[13px] text-prominent-purple-700">
                            TPF Provider *
                          </label>
                          {/* The shared Select rather than a native <select> +
                            hand-placed chevron: the open list is styleable,
                            which the native popup never is, and it matches
                            the Selling Agent picker above. `compact` keeps
                            the dense sizing this panel already had. */}
                          <Select
                            value={tpfProviderId}
                            onChange={setTpfProviderId}
                            options={tpfProviders.map((p) => ({ value: p.id, label: p.name }))}
                            placeholder={
                              tpfProviders.length === 0
                                ? 'No TPF providers on file'
                                : 'Select a TPF provider…'
                            }
                            disabled={tpfProviders.length === 0}
                            compact
                          />
                          {tpfProviders.length === 0 && (
                            <p className="mt-1 text-[13px] text-amber-700">
                              Add a TPF provider under POS Settings first.
                            </p>
                          )}
                        </div>
                        <input
                          type="text"
                          placeholder="Financier's reference number *"
                          value={tpfReferenceNumber}
                          onChange={(e) => setTpfReferenceNumber(e.target.value)}
                          className="w-full rounded-lg border border-prominent-purple-200 bg-white px-3 py-2 text-sm font-semibold text-prominent-purple-900 outline-none placeholder:font-normal placeholder:text-gray-400 focus:border-prominent-purple-400 focus:ring-2 focus:ring-prominent-purple-100"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            {/* Scenario 70 — Delivery follows the Order Summary: Deliver
              to / address, then the fee with its OWN Paid with and CR, apart
              from the sale's payment. The Total follows, then the sale's
              payment fields under it, then Confirm. */}
            {saleMode === 'sale' && (
              <DeliverySection
                state={delivery}
                setState={setDelivery}
                customerName={selectedCustomer?.name ?? null}
                customerAddress={deliveryCustomerAddress}
                customerAddressLoading={deliveryAddressLoading}
                unavailableReason={deliveryUnavailableReason}
                configuredMethods={configuredMethods}
                fmt={fmt}
              />
            )}

            {/* Docket NIG #123 — after Delivery, before the money is taken. */}
            {vipEligible && selectedCustomer && (
              <VipCouponBox
                key={selectedCustomer.id}
                customerId={selectedCustomer.id}
                channel="checkout"
                applied={appliedCoupon}
                appliedTo={couponOnDownPayment > 0 ? 'the down payment' : 'the cash amount'}
                problem={couponProblem}
                onApply={(c) => {
                  setVipCoupon(c)
                  setError('')
                }}
                onRemove={() => {
                  setVipCoupon(null)
                  setError('')
                }}
              />
            )}

            {/* Scenario 70 — the Total comes first, then the payment fields under it
              (Amount received, CR Number, Change), then Confirm. With a
              delivery fee it reads Amount + Delivery fee = Total, so the
              cashier sees everything to collect at a glance. The fee is a
              collection on its own CR, never part of the sale. When it is paid
              in cash it is handed over with the sale's cash, so Amount received
              (and the Copy) is the Total; otherwise Amount received stays the
              sale's own figure and the fee is paid in the Delivery section. */}
            {saleMode === 'sale' &&
              cart.length > 0 &&
              (tenderTarget > 0 || deliveryFeeAmount > 0) && (
                <div className="rounded-xl bg-purple-50/60 p-4" data-testid="checkout-totals">
                  {/* Docket NIG #121 — what the customer withholds comes off the
                    total; the invoice itself stays the full amount. */}
                  {withheldToday > 0 && tenderTarget > 0 && (
                    <div
                      className="mb-2 space-y-0.5 border-b border-purple-200 pb-2"
                      data-testid="checkout-withholding"
                    >
                      {/* What the "Less:" lines come off: the sale, or on an
                          installment one what is due today. */}
                      <div
                        className="flex justify-between text-base text-gray-700"
                        data-testid="checkout-withholding-gross"
                      >
                        {inhouseInstallmentCartLines.length === 0 ? (
                          <>
                            <span>Total</span>
                            <span className="font-medium">{fmt(totalAmount)}</span>
                          </>
                        ) : (
                          <>
                            <span>{cashLinesTotal > 0 ? 'Due today' : 'Down payment'}</span>
                            <span className="font-medium">
                              {fmt(round2Wht(cashLinesTotal + installmentDownPaymentsTotal))}
                            </span>
                          </>
                        )}
                      </div>
                      {whtResolved.entries.map((e) => (
                        <div
                          key={e.type}
                          className="flex justify-between text-sm text-gray-700"
                          data-testid={`checkout-withholding-${e.type}`}
                        >
                          <span>{withholdingLineLabel(e)}</span>
                          <span>−{fmt(e.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {couponTotal > 0 && (
                    <div
                      className="mb-2 flex justify-between border-b border-purple-200 pb-2 text-sm text-green-800"
                      data-testid="checkout-vip-coupon"
                    >
                      <span>VIP Coupon {appliedCoupon?.serial}</span>
                      <span>−{fmt(couponTotal)}</span>
                    </div>
                  )}
                  {tenderTarget > 0 && deliveryFeeAmount > 0 && (
                    <>
                      <div
                        className="flex items-center justify-between text-base text-gray-700"
                        data-testid="checkout-sale-amount"
                      >
                        <span>
                          {withheldToday > 0
                            ? 'Amount to collect'
                            : Math.abs(tenderTarget - totalAmount) < 0.01
                              ? 'Amount'
                              : 'Amount due now'}
                        </span>
                        <span className="flex items-center gap-3">
                          {feeInPaymentBox <= 0 && (
                            <CopyAmountButton amount={tenderTarget} testId="checkout-total-copy" />
                          )}
                          <span className="font-medium">{fmt(tenderTarget)}</span>
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-base text-gray-700"
                        data-testid="checkout-fee-total"
                      >
                        <span>Delivery fee</span>
                        <span className="font-medium">{fmt(deliveryFeeAmount)}</span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-gray-700">
                          {Math.abs(tenderTarget - totalAmount) < 0.01 ? 'Total' : 'Total due now'}
                        </span>
                        <span className="flex items-center gap-3">
                          {feeInPaymentBox > 0 && (
                            <CopyAmountButton
                              amount={paymentBoxTarget}
                              testId="checkout-total-copy"
                            />
                          )}
                          <span
                            className="text-2xl font-bold text-gray-900"
                            data-testid="checkout-grand-total"
                          >
                            {fmt(tenderTargetWithDeliveryFee)}
                          </span>
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-purple-700">
                        {feeInPaymentBox > 0
                          ? 'The cash received includes the delivery fee — it goes on its own CR, and the invoice stays the sale amount.'
                          : 'The delivery fee is on its own CR — the invoice stays the sale amount.'}
                      </p>
                    </>
                  )}
                  {tenderTarget > 0 && deliveryFeeAmount <= 0 && (
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-gray-700">
                        {withheldToday > 0
                          ? 'Amount to collect'
                          : Math.abs(tenderTarget - totalAmount) < 0.01
                            ? 'Total'
                            : 'Total due now'}
                      </span>
                      <span className="flex items-center gap-3">
                        <CopyAmountButton amount={tenderTarget} testId="checkout-total-copy" />
                        <span
                          className="text-2xl font-bold text-gray-900"
                          data-testid="checkout-grand-total"
                        >
                          {fmt(tenderTarget)}
                        </span>
                      </span>
                    </div>
                  )}
                  {/* Nothing to collect for the items, so there is no Amount to add
                    the fee to: it stays a note, paid in the Delivery section. */}
                  {tenderTarget <= 0 && deliveryFeeAmount > 0 && (
                    <div
                      className="flex items-center justify-between gap-3 text-xs text-purple-700"
                      data-testid="checkout-fee-total"
                    >
                      <span>Delivery fee — collected on its own CR, not part of the sale</span>
                      <span className="shrink-0 text-sm font-semibold">
                        {fmt(deliveryFeeAmount)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            {/* Payment */}
            <div>
              {/* Oct 29 UAT POS-06 — how the down payment is paid (Cash or
                Debit/Credit Card) is asked here, last, after everything else
                the sale needs, instead of inside the installment plan. */}
              {saleMode === 'sale' && installmentCartLines.length > 0 && !dpCollectsNothing && (
                <div
                  data-testid="dp-payment-mode-toggle"
                  className="mb-3 rounded-lg border border-prominent-purple-200 bg-prominent-purple-50/40 p-2.5"
                >
                  <p className="mb-1.5 text-xs font-medium text-gray-800">
                    {xDealActive ? 'Cash Portion' : 'Down Payment'}
                    <span className="ml-1 font-normal text-gray-500">
                      ({fmt(allDownPaymentsTotal)})
                    </span>
                  </p>
                  <div className="flex gap-1.5">
                    {(['cash', 'credit_card'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setInstallmentPaymentMethod(mode)}
                        className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                          installmentPaymentMethod === mode
                            ? 'bg-prominent-purple-200 text-prominent-purple-800'
                            : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                        }`}
                      >
                        {mode === 'cash' ? 'Cash' : 'Debit/Credit Card'}
                      </button>
                    ))}
                  </div>
                  {!installmentPaymentMethod && payTarget > 0.009 && (
                    <p className="mt-1.5 text-[12px] text-amber-700">
                      Required before checkout can be completed.
                    </p>
                  )}
                </div>
              )}
              {saleMode === 'reserve' && (
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                    Deposit (optional)
                  </p>
                  <button
                    onClick={addPaymentRow}
                    className="flex items-center gap-1 rounded-lg bg-purple-200 px-2.5 py-1 text-xs font-medium text-purple-700 hover:bg-purple-300"
                  >
                    <Plus size={11} /> Add
                  </button>
                </div>
              )}

              {/* Docket NIG #104 — pay from the customer's deposit, up to what
                is due now. Applied, it leaves only the rest for Cash or Card. */}
              {depositEligible && depositAvailable > 0.009 && (
                <div
                  data-testid="customer-deposit-payment"
                  className="mb-3 rounded-lg border border-green-300 bg-green-50/60 p-2.5"
                >
                  <button
                    type="button"
                    data-testid="apply-customer-deposit"
                    aria-pressed={depositUsed > 0}
                    onClick={() => setDepositOn((on) => !on)}
                    className={`w-full rounded-lg border-2 px-3 py-2 text-[14px] font-semibold transition-colors ${
                      depositUsed > 0
                        ? 'border-green-600 bg-green-100 text-green-900'
                        : 'border-green-500 bg-white text-green-800 hover:bg-green-50'
                    }`}
                  >
                    {depositUsed > 0
                      ? `Customer deposit applied · ${fmt(depositUsed)}`
                      : `Apply Customer Deposit · ${fmt(depositCap)}`}
                  </button>
                  {depositUsed > 0 && (
                    <dl className="mt-2 space-y-1 text-[12px] text-gray-700">
                      <div className="flex justify-between">
                        <dt>
                          Limit:{' '}
                          {depositPaysDownPayment
                            ? 'down payment amount'
                            : 'amount due on this sale'}
                        </dt>
                        <dd>{fmt(tenderTarget)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>
                          {depositPaysDownPayment
                            ? 'Applied to down payment'
                            : 'Applied to this sale'}
                        </dt>
                        <dd data-testid="customer-deposit-applied">{fmt(depositUsed)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Deposit balance after sale</dt>
                        <dd data-testid="customer-deposit-balance-after">
                          {fmt(Math.round((depositAvailable - depositUsed) * 100) / 100)}
                        </dd>
                      </div>
                    </dl>
                  )}
                  {depositUsed > 0 && payTarget > 0.009 && (
                    <p className="mt-1.5 text-[12px] font-medium text-amber-700">
                      Collect the remaining {fmt(payTarget)} by Cash or Card below.
                    </p>
                  )}
                  {depositCoversAll && (
                    <p
                      className="mt-1.5 text-sm font-semibold text-green-700"
                      data-testid="deposit-still-to-collect"
                    >
                      Still to collect {fmt(0)}
                    </p>
                  )}
                </div>
              )}

              {saleMode === 'sale' && tenderTarget <= 0 ? (
                <p className="rounded-lg bg-gray-100 px-3 py-2 text-center text-xs text-gray-500">
                  Nothing to collect for the items at checkout for this cart.
                  {deliveryFeeAmount > 0 &&
                    ' The delivery fee is paid in the Delivery section below.'}
                </p>
              ) : saleMode === 'reserve' && payments.length === 0 ? (
                <button
                  onClick={addPaymentRow}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-purple-300 py-5 text-sm text-gray-700 transition-colors hover:border-purple-500 hover:bg-purple-50 hover:text-purple-600 active:scale-[0.98]"
                >
                  <Plus size={14} /> Add deposit (optional)
                </button>
              ) : payments.length === 0 ? null : saleMode === 'sale' ? (
                /* Every payment is one block — its method panel, then the Amount
                 received (and its own reference where its method asks for one)
                 right under it — whether there is one payment or several, so
                 nothing moves when another is added. */
                <div
                  className="space-y-5"
                  data-testid={mixedPaymentActive ? 'mixed-payments' : 'single-payment'}
                >
                  {payments.map((p, i) => (
                    <div
                      key={i}
                      data-testid={`payment-unit-${i}`}
                      className={`space-y-2 ${i > 0 ? 'border-t border-dashed border-purple-200 pt-5' : ''}`}
                    >
                      {!p.tender && (
                        <>
                          {(mixedPaymentAllowed || mixedPaymentActive) && (
                            <p className="text-[13px] font-semibold uppercase tracking-wide text-gray-500">
                              Payment 1
                            </p>
                          )}
                          {firstPaymentMethodPanels}
                        </>
                      )}
                      {p.tender && (
                        <TenderPanel
                          index={i}
                          row={p}
                          tenders={tenderChoices}
                          configuredMethods={configuredMethods}
                          invalid={invalidFieldsOfRow(i)}
                          onChange={(patch) => updatePayment(i, patch)}
                          onTenderChange={(tender) => changeRowTender(i, tender)}
                          onRemove={() => removePaymentRow(i)}
                        />
                      )}
                      <PaymentAmountFields
                        index={i}
                        row={p}
                        exactAmount={Math.max(
                          0,
                          Math.round(
                            (paymentBoxTarget -
                              payments.reduce(
                                (sum, other, j) => (j === i ? sum : sum + (other.amount || 0)),
                                0
                              )) *
                              100
                          ) / 100
                        )}
                        numbered={mixedPaymentActive}
                        reference={
                          rowShowsReference(p)
                            ? { label: referenceLabelFor(p, i), required: crIsRequired(p) }
                            : null
                        }
                        invalid={invalidFieldsOfRow(i)}
                        onChange={(patch) => updatePayment(i, patch)}
                      />
                    </div>
                  ))}
                  {/* A down payment: ONE CR Number for the whole transaction,
                    optional (Oct 29 UAT POS-14). */}
                  {saleHasDownPayment && (
                    <ReferenceField
                      label="CR Number"
                      required={false}
                      value={payments[0]?.referenceNumber ?? ''}
                      invalid={crInvalid}
                      onChange={(v) => updatePayment(0, { referenceNumber: v })}
                      testId="sale-cr-number"
                      ariaLabel="CR Number"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {payments.map((p, i) => {
                    return (
                      <div key={i} className="space-y-1">
                        <div className="flex items-center gap-2">
                          <div className="relative min-w-0 flex-1">
                            <select
                              aria-label="Payment method"
                              className="w-full appearance-none cursor-pointer rounded-lg border border-purple-200 bg-white py-2 pl-2 pr-6 text-xs text-gray-800 outline-none transition-colors focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                              value={p.configId ?? p.method}
                              onChange={(e) => {
                                const val = e.target.value
                                setPaymentMethodEditOpen((prev) => ({ ...prev, [i]: true }))
                                if (configuredMethods.length > 0) {
                                  const cfg = configuredMethods.find((m) => m.id === val)
                                  if (cfg) {
                                    updatePayment(i, {
                                      method:
                                        cfg.type === 'custom'
                                          ? 'custom'
                                          : ((cfg.key as PosPaymentMethod) ?? 'custom'),
                                      configId: cfg.id,
                                      refFieldLabel: cfg.referenceFieldLabel ?? undefined,
                                      refRequired: cfg.referenceIsRequired,
                                      refRegex: cfg.referenceFieldRegex ?? undefined,
                                      referenceNumber: '',
                                      paymentMethodOptionId: undefined,
                                    })
                                    return
                                  }
                                }
                                updatePayment(i, {
                                  method: val as PosPaymentMethod,
                                  configId: undefined,
                                  paymentMethodOptionId: undefined,
                                })
                              }}
                            >
                              {configuredMethods.length > 0
                                ? configuredMethods
                                    .filter((m) => {
                                      if (isOffline) return m.key === 'cash'
                                      if (
                                        m.key &&
                                        HIDDEN_PAYMENT_METHODS.includes(m.key as PosPaymentMethod)
                                      )
                                        return false
                                      return m.key === null
                                        ? enabledPaymentMethods.includes('custom')
                                        : enabledPaymentMethods.includes(m.key as PosPaymentMethod)
                                    })
                                    .map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.name}
                                      </option>
                                    ))
                                : Object.entries(PAYMENT_LABELS)
                                    .filter(([v]) => {
                                      if (isOffline) return v === 'cash'
                                      if (HIDDEN_PAYMENT_METHODS.includes(v as PosPaymentMethod))
                                        return false
                                      return enabledPaymentMethods.includes(v as PosPaymentMethod)
                                    })
                                    .map(([v, l]) => (
                                      <option key={v} value={v}>
                                        {l}
                                      </option>
                                    ))}
                            </select>
                            <ChevronDown
                              size={11}
                              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-700"
                            />
                          </div>
                          <div className="relative w-28">
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 left-2 flex items-center font-mono text-sm text-gray-500"
                            >
                              ₱
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              className="w-full rounded-lg border border-purple-200 py-2 pl-6 pr-2 text-right font-mono text-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                              placeholder="0.00"
                              value={p.amount === 0 ? '' : p.amount}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value)
                                updatePayment(i, { amount: isNaN(val) ? 0 : val })
                              }}
                            />
                          </div>
                          <button
                            aria-label="Remove payment method"
                            onClick={() => removePaymentRow(i)}
                            className="shrink-0 text-gray-500 hover:text-red-500"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}

                  {/* Reserve mode's deposit: a reference on REF_METHODS or where the
                    method's own config labels one. */}
                  {payments.some(
                    (p) => !noReference(p) && (REF_METHODS.includes(p.method) || p.refFieldLabel)
                  ) && (
                    <div className="mt-2 space-y-1.5">
                      {payments.map((p, i) => {
                        const needsRef =
                          !noReference(p) && (REF_METHODS.includes(p.method) || p.refFieldLabel)
                        const label =
                          p.refFieldLabel ??
                          (PAYMENT_LABELS[p.method]
                            ? `${PAYMENT_LABELS[p.method]} reference`
                            : 'Reference')
                        const isRequired = p.refRequired ?? REF_METHODS.includes(p.method)
                        return needsRef ? (
                          <div key={i}>
                            <label className="mb-1 block text-xs font-medium text-gray-800">
                              {label}
                              {isRequired && <span className="text-red-500"> *</span>}
                            </label>
                            <input
                              aria-label={label}
                              className="w-full rounded-lg border-2 border-purple-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-gray-800 shadow-sm outline-none transition-colors placeholder:font-normal placeholder:text-gray-400 hover:border-purple-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-200"
                              placeholder={label}
                              value={p.referenceNumber}
                              onChange={(e) =>
                                updatePayment(i, { referenceNumber: e.target.value })
                              }
                            />
                          </div>
                        ) : null
                      })}
                    </div>
                  )}

                  {/* Loyalty points balance indicator */}
                  {loyaltyPaymentRow && loyaltyPaymentRow.amount > 0 && loyaltyAccount && (
                    <div
                      className={`mt-2 rounded-lg px-3 py-1.5 text-xs ${loyaltyOverBalance ? 'bg-red-50 text-red-600' : 'bg-purple-200 text-purple-700'}`}
                    >
                      {loyaltyOverBalance
                        ? `Insufficient — need ${loyaltyPointsNeeded} pts, have ${loyaltyAccount.currentPoints} pts`
                        : `Redeeming ~${loyaltyPointsNeeded} pts · Balance: ${loyaltyAccount.currentPoints} pts`}
                    </div>
                  )}
                </div>
              )}

              {/* Mixed payment — one more method while something is still unpaid,
                then the running figures once there are several. */}
              <div className="mt-4 empty:hidden">
                {addAnotherPaymentButton('add-another-payment')}
              </div>
              {saleMode === 'sale' && !mixedPaymentActive && tenderTarget > 0 && (
                <p
                  data-testid="collection-status"
                  className={`mt-3 text-sm font-semibold ${
                    balance > 0.009 ? 'text-red-600' : 'text-green-700'
                  }`}
                >
                  {balance > 0.009 ? `Still to collect ${fmt(balance)}` : 'Fully collected'}
                </p>
              )}
              {mixedPaymentActive && (
                <div
                  className="mt-4 space-y-1.5 border-t border-purple-200 pt-4 text-sm"
                  data-testid="payment-summary"
                >
                  {totalChangedFrom !== null && (
                    <p className="text-xs text-amber-700" data-testid="payment-total-changed">
                      The total changed from {fmt(totalChangedFrom)} to {fmt(paymentBoxTarget)} —
                      check the amounts above.
                    </p>
                  )}
                  <div className="flex justify-between text-gray-700">
                    <span>Paid so far</span>
                    <span className="font-mono font-medium" data-testid="payment-paid-so-far">
                      {fmt(totalPaid)}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between rounded-lg px-3 py-2 font-bold ${
                      balance > 0.009 ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'
                    }`}
                  >
                    <span>Remaining</span>
                    <span className="font-mono" data-testid="payment-remaining">
                      {fmt(balance)}
                    </span>
                  </div>
                </div>
              )}

              {/* Totals */}
              {/* Scenario 70 — a sale shows only the Change (no "Total Tendered"
                row: the Amount received just above says it); a reservation
                keeps its Deposit Tendered and what remains. */}
              {(saleMode === 'reserve'
                ? payments.length > 0
                : tenderTarget > 0 && change > 0.009) &&
                payments.length > 0 && (
                  <div
                    className={`space-y-1.5 text-sm ${
                      saleMode === 'reserve' ? 'mt-4 border-t border-purple-200 pt-4' : 'mt-3'
                    }`}
                  >
                    {saleMode === 'reserve' && (
                      <div className="flex justify-between text-gray-700">
                        <span>Deposit Tendered</span>
                        <span className="font-mono font-medium text-gray-700">
                          {fmt(totalPaid)}
                        </span>
                      </div>
                    )}
                    {saleMode === 'reserve' ? (
                      reserveBalance > 0.009 && (
                        <div className="flex items-center justify-between rounded-lg bg-gray-200 px-3 py-2 text-gray-700">
                          <span>Remaining at fulfilment</span>
                          <span className="font-mono">{fmt(reserveBalance)}</span>
                        </div>
                      )
                    ) : (
                      <>
                        {change > 0.009 && (
                          <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2 font-bold text-green-700">
                            <span>Change</span>
                            <span className="font-mono">{fmt(change)}</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
            </div>
          </CheckoutCard>

          {/* Scenario 71 — the reason and note behind a price override. No one
              approves it here; management reviews it at the end of the day. */}
          {anyException && (
            <div
              ref={exceptionSectionRef}
              className="mx-5 mt-5"
              data-testid="price-override-exception"
            >
              {/* Required, so it has to read as required: an amber card with a tag
                  and starred fields while anything is missing, green once the
                  reason and note are both in. */}
              <div
                className={`rounded-xl border-2 p-4 shadow-sm transition-colors ${
                  exceptionReasonId && exceptionNote.trim()
                    ? 'border-green-300 bg-green-50'
                    : 'border-amber-400 bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {exceptionReasonId && exceptionNote.trim() ? (
                      <CheckCircle2 size={18} className="shrink-0 text-green-600" />
                    ) : (
                      <AlertTriangle size={18} className="shrink-0 text-amber-600" />
                    )}
                    <p className="text-sm font-bold text-prominent-purple-900">{exceptionTitle}</p>
                  </div>
                  {exceptionReasonId && exceptionNote.trim() ? (
                    <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-green-700">
                      Done
                    </span>
                  ) : (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700">
                      Required
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-gray-600">
                  No approval needed. Management reviews it at the end of the day.
                </p>
                {anyZeroPercent && (
                  <p
                    className="mt-1 text-xs font-medium text-amber-800"
                    data-testid="zero-percent-note"
                  >
                    A 0% installment on {zeroPercentUseNames.join(' and ')} needs a reason and a
                    note.
                  </p>
                )}

                {/* Nov UAT #28 — which unit(s) the override applies to. */}
                {cart
                  .filter((l) => l.priceOverridden)
                  .map((l) => (
                    <div key={l.lineId} className="mt-2" data-testid="override-unit">
                      <p className="mb-1 text-xs font-semibold text-gray-800">{l.itemName}</p>
                      <UnitDetails unit={overrideUnitFor(l)} compact />
                    </div>
                  ))}

                <label className="mb-1 mt-3 block text-xs font-semibold text-gray-800">
                  Reason <span className="text-red-600">*</span>
                </label>
                <div className={exceptionReasonId ? '' : 'rounded-lg ring-2 ring-amber-400'}>
                  <Select
                    value={exceptionReasonId}
                    onChange={setExceptionReasonId}
                    options={overrideReasons
                      .filter((r) => r.name !== TPF_WAIVER_REASON || creditApplicationWaivedActive)
                      .map((r) => ({ value: r.id, label: r.name }))}
                    placeholder="Pick a reason…"
                    compact
                  />
                </div>

                <label className="mb-1 mt-3 block text-xs font-semibold text-gray-800">
                  Note <span className="text-red-600">*</span>{' '}
                  <span className="font-normal text-gray-500">(required)</span>
                </label>
                <input
                  className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100 ${
                    exceptionNote.trim()
                      ? 'border-purple-200'
                      : 'border-amber-400 ring-2 ring-amber-400'
                  }`}
                  placeholder="Short note"
                  aria-label="Note for the price override or typed terms"
                  maxLength={500}
                  value={exceptionNote}
                  onChange={(e) => setExceptionNote(e.target.value)}
                />

                {!(exceptionReasonId && exceptionNote.trim()) && (
                  <p className="mt-2.5 text-xs font-semibold text-amber-800">
                    Pick a reason and write a note to continue.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Promo code — the entry box is hidden (developer, 2026-10-14); see
              SHOW_PROMO_ENTRY. An already-applied promo (a resumed parked sale) still
              shows its chip so it can be cleared, and the manager-override banner
              below still appears when a discount needs it. */}
          {(SHOW_PROMO_ENTRY || promoResult?.valid || needsManagerOverride) && (
            <div className="mx-5 mt-5">
              {(SHOW_PROMO_ENTRY || promoResult?.valid) && (
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-700">
                  Promo Code
                </p>
              )}
              {promoResult?.valid ? (
                <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2">
                  <div className="flex items-center gap-2 text-sm text-green-700">
                    <Tag size={12} />
                    <span className="font-mono font-semibold">{promoResult.promoCode?.code}</span>
                    <span className="text-green-500">−{fmt(promoResult.discountAmount ?? 0)}</span>
                  </div>
                  <button onClick={clearPromo} className="text-green-300 hover:text-green-600">
                    <X size={13} />
                  </button>
                </div>
              ) : SHOW_PROMO_ENTRY ? (
                <>
                  <div className="flex gap-2">
                    <input
                      className="flex-1 rounded-lg border border-purple-200 px-3 py-2 font-mono text-sm uppercase tracking-wider outline-none placeholder:normal-case placeholder:tracking-normal focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
                      placeholder="Enter promo code"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === 'Enter' && applyPromo()}
                    />
                    <button
                      onClick={applyPromo}
                      disabled={!promoInput.trim() || validatingPromo || cart.length === 0}
                      className="rounded-lg bg-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-300 active:scale-[0.97] disabled:opacity-40"
                    >
                      {validatingPromo ? '…' : 'Apply'}
                    </button>
                  </div>
                  {promoError && <p className="mt-1.5 text-xs text-red-500">{promoError}</p>}
                </>
              ) : null}

              {/* Manager override banner */}
              {needsManagerOverride && (
                <div className={SHOW_PROMO_ENTRY || promoResult?.valid ? 'mt-3' : ''}>
                  {managerOverrideApproved ? (
                    <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700">
                      <ShieldCheck size={13} />
                      <span>
                        Override approved by{' '}
                        <span className="font-semibold">{overrideManagerName}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                      <div className="flex items-center gap-2 text-xs text-amber-700">
                        <AlertTriangle size={13} />
                        <span>
                          Discount {discountPct.toFixed(0)}% exceeds {discountThreshold}% threshold
                          — manager override required
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          setOverrideError('')
                          setShowOverrideDialog(true)
                        }}
                        className="ml-2 shrink-0 flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-600"
                      >
                        <KeyRound size={11} /> Override
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Confirm */}
          {/* Pinned to the bottom of the panel, so the total and the button are
              always in view however far the cards above are scrolled. */}
          <div
            data-testid="checkout-footer"
            className="sticky bottom-0 z-10 mt-5 border-t border-purple-200 bg-white/95 p-5 backdrop-blur"
          >
            {shownPaymentIssues.length > 0 && (
              <div
                role="alert"
                data-testid="payment-issues"
                className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
              >
                <p className="font-semibold">You&apos;re missing:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {shownPaymentIssues.map((issue, i) => (
                    <li key={i}>{issue.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {error && (
              <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                <p>{error}</p>
              </div>
            )}
            {saleMode === 'sale' && cart.length > 0 && (
              <div
                className="mb-3 flex items-end justify-between gap-3"
                data-testid="confirm-total-due"
              >
                <div>
                  <p className="text-xs font-semibold text-gray-600">Total due now</p>
                  <p className="text-[11px] text-gray-500" data-testid="confirm-total-note">
                    {depositUsed > 0
                      ? `${
                          depositCoversAll
                            ? depositPaysDownPayment
                              ? 'Down payment covered by deposit'
                              : 'Sale covered by deposit'
                            : `Deposit ${fmt(depositUsed)} applied`
                        }${couponTotal > 0 ? ' − VIP coupon' : ''} · sale total ${fmt(totalAmount)}`
                      : installmentCartLines.length > 0
                        ? `Down payment${deliveryFeeAmount > 0 ? ' + delivery' : ''}${couponTotal > 0 ? ' − VIP coupon' : ''} · sale total ${fmt(totalAmount)}`
                        : `Full payment${deliveryFeeAmount > 0 ? ' incl. delivery' : ''}${couponTotal > 0 ? ` − VIP coupon · sale total ${fmt(totalAmount)}` : ''}`}
                  </p>
                </div>
                <p className="text-2xl font-bold text-prominent-purple-900">
                  {couponTotal > 0 && depositUsed <= 0 && (
                    <span className="mr-2 text-sm font-medium text-gray-400 line-through">
                      {fmt(tenderTargetWithDeliveryFee + couponTotal)}
                    </span>
                  )}
                  {fmt(
                    depositUsed > 0
                      ? Math.round((payTarget + deliveryFeeAmount) * 100) / 100
                      : tenderTargetWithDeliveryFee
                  )}
                </p>
              </div>
            )}
            {(() => {
              const anySerialMissing = cart.some(
                (l) =>
                  (l.isSerialTracked && !l.serialNumberId) ||
                  (l.requiresSecondarySerial && !l.secondarySerialNumberId)
              )
              // A plan the cashier typed has no Financing Term to be missing.
              const anyInstallmentMissingTerm = inhouseInstallmentCartLines.some(
                (l) => !l.manualPlan && !l.financingTermId
              )
              const installmentMissingCreditApplication =
                inhouseInstallmentCartLines.length > 0 &&
                !creditApplicationId &&
                !isInstitutionalCustomer &&
                !skipsCreditApplication
              const tpfMissingReference =
                tpfInstallmentCartLines.length > 0 && (!tpfProviderId || !tpfReferenceNumber.trim())
              const missingHrLoanNumber =
                employeeApplianceLoanActive && !hrApplianceLoanApplicationNumber.trim()
              const missingXDealReference = xDealActive && !xDealReference.trim()
              const allCharge = cart.length > 0 && chargeCartLines.length === cart.length
              const allInstallment = cart.length > 0 && installmentCartLines.length === cart.length

              // Only truly non-actionable states stay disabled — everything
              // else is clickable so the cashier gets a specific error
              // message (via handleConfirm's own pre-flight checks) instead
              // of a silently-inert button with nothing but a small label
              // hinting at what's wrong.
              const disabled = submitting || cart.length === 0 || !sessionId

              const label = submitting
                ? 'Processing…'
                : !sessionId
                  ? 'Pick a session to continue'
                  : cart.length === 0
                    ? 'Add items to continue'
                    : anySerialMissing
                      ? 'Select serial numbers to continue'
                      : saleMode === 'reserve' && !selectedCustomer
                        ? 'Select a customer to reserve'
                        : saleMode === 'reserve' && cart.length !== 1
                          ? 'Add one item to reserve'
                          : saleMode === 'sale' && hasChargeOrInstallmentLine && !selectedCustomer
                            ? 'Select a customer for this cart'
                            : saleMode === 'sale' && anyInstallmentMissingTerm
                              ? 'Select a financing term for every installment item'
                              : saleMode === 'sale' && installmentMissingCreditApplication
                                ? 'Select an approved credit application'
                                : saleMode === 'sale' &&
                                    installmentCartLines.length > 0 &&
                                    !installmentPaymentMethod &&
                                    !dpCollectsNothing &&
                                    payTarget > 0.009
                                  ? xDealActive
                                    ? 'Choose how the cash portion is paid'
                                    : 'Choose a down payment method'
                                  : saleMode === 'sale' && tpfMissingReference
                                    ? 'Select a TPF provider and enter a reference number'
                                    : saleMode === 'sale' && missingHrLoanNumber
                                      ? 'Enter the HR appliance loan application number'
                                      : saleMode === 'sale' && missingXDealReference
                                        ? 'Enter the X-Deal reference'
                                        : saleMode === 'sale' &&
                                            !hasChargeOrInstallmentLine &&
                                            !selectedCustomer
                                          ? 'Select a customer'
                                          : saleMode === 'sale' && balance > 0.009
                                            ? `Underpaid by ${fmt(balance)}`
                                            : saleMode === 'sale' && loyaltyOverBalance
                                              ? 'Insufficient loyalty points'
                                              : needsManagerOverride && !managerOverrideApproved
                                                ? 'Manager override required'
                                                : saleMode === 'sale' && depositCoversAll
                                                  ? 'Complete sale and issue invoice'
                                                  : cart.some((l) => l.isSerialTracked)
                                                    ? 'Checkout'
                                                    : saleMode === 'reserve'
                                                      ? `Reserve Item${totalPaid > 0 ? ` — Deposit ${fmt(totalPaid)}` : ''}`
                                                      : allCharge
                                                        ? 'Issue Charge Invoice'
                                                        : allInstallment
                                                          ? 'Create Installment Plan'
                                                          : 'Confirm Sale'

              const colorClass =
                saleMode === 'reserve'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : allInstallment
                    ? 'bg-prominent-purple-700 hover:bg-prominent-purple-800'
                    : allCharge
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-purple-700 hover:bg-purple-800'

              return (
                <button
                  onClick={handleConfirm}
                  disabled={disabled}
                  className={`w-full rounded-xl py-4 text-sm font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.99] ${colorClass}`}
                >
                  {label}
                </button>
              )
            })()}
            {thingsLeft.length > 0 && (
              <p
                className="mt-2 text-center text-xs text-gray-500"
                data-testid="things-left"
                title={`Still needed: ${thingsLeft.join(', ')}`}
              >
                {thingsLeft.length} {thingsLeft.length === 1 ? 'thing' : 'things'} left
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Another cashier's session chosen from the top-bar dropdown */}
      {pendingSessionSwitch && (
        <Overlay onClose={() => setPendingSessionSwitch(null)}>
          <OtherCashierSessionCheck
            cashierName={pendingSessionSwitch.cashier?.name || 'another cashier'}
            onBack={() => setPendingSessionSwitch(null)}
            onConfirm={() => pickSession(pendingSessionSwitch.id)}
          />
        </Overlay>
      )}

      {/* Park Sale Modal */}

      {showParkModal && (
        <Overlay onClose={() => setShowParkModal(false)}>
          <h2 className="mb-1 text-lg font-bold text-gray-900">Park Sale</h2>
          <p className="mb-4 text-sm text-gray-500">
            Save this cart to resume later on the same terminal.
          </p>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">Label</label>
            <input
              autoFocus
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
              placeholder="e.g. Customer waiting on size"
              value={parkLabel}
              onChange={(e) => setParkLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleParkSale()}
            />
          </div>
          <div className="mt-4 flex justify-end gap-3">
            <button
              onClick={() => setShowParkModal(false)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={handleParkSale}
              disabled={!parkLabel.trim() || parking}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
            >
              {parking ? 'Parking…' : 'Park Sale'}
            </button>
          </div>
        </Overlay>
      )}

      {/* Cancel Sale Modal */}
      {showCancelModal && (
        <Overlay
          onClose={() => {
            setShowCancelModal(false)
            setCancelError('')
          }}
        >
          <h2 className="mb-1 text-lg font-bold text-gray-900">Cancel Sale</h2>
          <p className="mb-4 text-sm text-gray-500">
            State your grounds for cancellation. A manager must approve before the cart is cleared.
          </p>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Grounds for Cancellation <span className="text-red-500">*</span>
            </label>
            <textarea
              autoFocus
              rows={3}
              className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"
              placeholder="e.g. Customer changed their mind before payment"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          {cancelError && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
              {cancelError}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-3">
            <button
              onClick={() => {
                setShowCancelModal(false)
                setCancelError('')
              }}
              disabled={cancelSubmitting}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            >
              Go Back
            </button>
            <button
              onClick={handleRequestCancellation}
              disabled={!cancelReason.trim() || cancelSubmitting}
              className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {cancelSubmitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Submitting…
                </>
              ) : (
                'Request Cancellation'
              )}
            </button>
          </div>
        </Overlay>
      )}

      {/* Manager Override Dialog */}
      {showOverrideDialog && (
        <Overlay
          onClose={() => {
            setShowOverrideDialog(false)
            setOverrideError('')
          }}
        >
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
              <KeyRound size={18} className="text-amber-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Manager Override</h2>
              <p className="text-xs text-gray-500">
                {needsManagerOverride &&
                  `Discount ${discountPct.toFixed(0)}% exceeds the ${discountThreshold}% threshold. `}
                {needsVatApproval && `This is a ${restrictedKind(outputVatCode)} sale.`}
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">Manager PIN</label>
              <input
                autoFocus
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="input font-mono tracking-widest"
                placeholder="••••"
                value={overridePin}
                onChange={(e) => setOverridePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onKeyDown={(e) => e.key === 'Enter' && handleManagerOverride()}
              />
            </div>
          </div>
          {overrideError && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {overrideError}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <button
              onClick={() => {
                setShowOverrideDialog(false)
                setOverrideError('')
              }}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={handleManagerOverride}
              disabled={overridePending || !overridePin.trim()}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
            >
              <ShieldCheck size={14} />
              {overridePending ? 'Verifying…' : 'Approve Override'}
            </button>
          </div>
        </Overlay>
      )}

      {priceOverrideTargetLineId &&
        (() => {
          const targetLine = cart.find((l) => l.lineId === priceOverrideTargetLineId)
          if (!targetLine) return null
          return (
            <PriceOverrideDialog
              itemName={targetLine.itemName}
              unit={overrideUnitFor(targetLine)}
              currentPrice={targetLine.priceResolved ? Number(targetLine.unitPrice) : null}
              listPrice={listPriceFor(targetLine)}
              onClose={() => setPriceOverrideTargetLineId(null)}
              onApply={(price) => applyPriceOverride(targetLine.lineId, price)}
            />
          )
        })()}

      {/* Serial Number Picker */}
      {serialPickerTarget &&
        (() => {
          const targetLine = cart.find((l) => l.lineId === serialPickerTarget.lineId)
          const isSecondaryStage = serialPickerStage === 'secondary'
          const selectedId = isSecondaryStage
            ? targetLine?.secondarySerialNumberId
            : targetLine?.serialNumberId
          // A serial already assigned to a SIBLING line of the same item
          // (multiple units of one item in this cart, see addUnitOfItem)
          // can't be picked again for this line — same physical unit,
          // can't be sold twice in the same sale.
          const siblingUsedSerialIds = new Set(
            cart
              .filter(
                (l) =>
                  l.itemId === serialPickerTarget.itemId && l.lineId !== serialPickerTarget.lineId
              )
              .flatMap(
                (l) => [l.serialNumberId, l.secondarySerialNumberId].filter(Boolean) as string[]
              )
          )
          // The primary serial can't also be picked as the secondary — hide it
          // from the secondary list (backend enforces distinctness regardless).
          const visibleSerials = serialNumbers
            .filter((sn) => !isSecondaryStage || sn.id !== targetLine?.serialNumberId)
            .filter((sn) => !siblingUsedSerialIds.has(sn.id))
            .filter((sn) =>
              serialSearchQuery.trim()
                ? sn.serialNumber.toLowerCase().includes(serialSearchQuery.trim().toLowerCase())
                : true
            )

          // "Also available elsewhere" — informational only, never selectable
          // here (only a Request click can act on it). Collapsed to a count
          // per branch by default so a single unit doesn't dominate the
          // view; expanding a branch reveals its individual serials, each
          // independently requestable, for when the specific unit matters.
          // The branch-row list itself still needs its own bounded scroll —
          // an item in stock at most of the company's branches previously
          // rendered every single one, unbounded, dwarfing the rest of the
          // picker (same max-h-56/overflow-y-auto treatment as "In this
          // branch" above). Excludes anything already shown in
          // visibleSerials above (a serial physically in this branch
          // appears in both fetches).
          // True while the server is still answering what was just typed.
          const serialSearchPending =
            serialSearching || serialSearchQuery.trim() !== serialSearchDebounced
          const ownIds = new Set(serialNumbers.map((sn) => sn.id))
          const elsewhereByBranch = elsewhereSerials
            .filter((sn) => !ownIds.has(sn.id))
            .filter((sn) => !siblingUsedSerialIds.has(sn.id))
            .filter((sn) =>
              serialSearchQuery.trim()
                ? sn.serialNumber.toLowerCase().includes(serialSearchQuery.trim().toLowerCase())
                : true
            )
            .reduce<Record<string, SerialNumberRecord[]>>((groups, sn) => {
              const home = sn.currentWarehouse?.branch
              const branchLabel = home?.isTemporary
                ? caravanPlaceLabel(home)
                : (sn.currentWarehouse?.name ?? 'Another branch')
              groups[branchLabel] = [...(groups[branchLabel] ?? []), sn]
              return groups
            }, {})

          function requestSerial(sn: SerialNumberRecord) {
            if (!sn.currentWarehouseId) return
            setPendingStockRequest(sn)
          }

          function toggleBranch(branchLabel: string) {
            setExpandedBranch((prev) => (prev === branchLabel ? null : branchLabel))
          }

          function pick(sn: SerialNumberRecord) {
            if (isSecondaryStage) {
              setCart((prev) =>
                prev.map((l) =>
                  l.lineId === serialPickerTarget!.lineId
                    ? {
                        ...l,
                        secondarySerialNumberId: sn.id,
                        secondarySerialNumberLabel: sn.serialNumber,
                      }
                    : l
                )
              )
              setSerialPickerTarget(null)
              setSerialPickerStage('primary')
              return
            }
            setCart((prev) =>
              prev.map((l) =>
                l.lineId === serialPickerTarget!.lineId
                  ? { ...l, serialNumberId: sn.id, serialNumberLabel: sn.serialNumber }
                  : l
              )
            )
            if (targetLine?.requiresSecondarySerial) {
              setSerialPickerStage('secondary')
            } else {
              setSerialPickerTarget(null)
            }
          }

          const hasElsewhere = Object.keys(elsewhereByBranch).length > 0
          const expandedSerials = expandedBranch ? (elsewhereByBranch[expandedBranch] ?? []) : []

          return (
            <Overlay
              dismissible={false}
              width={expandedBranch ? 'xl' : 'lg'}
              onClose={() => {
                setSerialPickerTarget(null)
                setSerialPickerStage('primary')
              }}
            >
              <div className="flex gap-5">
                <div className="min-w-0 flex-1">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-100">
                      <Tag size={18} className="text-purple-600" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">
                        {isSecondaryStage ? 'Select Outdoor Unit Serial' : 'Select Serial Number'}
                      </h2>
                      <p className="text-xs text-gray-500">
                        {serialPickerTarget.itemName}
                        {isSecondaryStage && ' — Outdoor Unit'}
                      </p>
                    </div>
                  </div>
                  <div className="relative mb-4">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      autoFocus
                      value={serialSearchQuery}
                      onChange={(e) => setSerialSearchQuery(e.target.value)}
                      placeholder="Search serial number…"
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-9 text-sm outline-none focus:border-purple-400 focus:bg-white focus:ring-2 focus:ring-purple-100"
                    />
                    {(serialSearching || serialSearchQuery.trim() !== serialSearchDebounced) && (
                      <Loader2
                        size={14}
                        className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-purple-400"
                      />
                    )}
                  </div>

                  {/* Docket #111 — with units on screen, the label becomes the
                      header of the age columns (inside the list below, so a
                      scrollbar narrows it with the rows); with none, it only
                      names the section above "Also available elsewhere". */}
                  {hasElsewhere &&
                    (serialLoading || !!serialError || visibleSerials.length === 0) && (
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                        In this branch
                      </p>
                    )}
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {serialLoading ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 size={20} className="animate-spin text-purple-400" />
                      </div>
                    ) : serialError ? (
                      <div className="rounded-lg bg-red-50 px-4 py-5 text-center text-sm text-red-700">
                        {serialError}
                      </div>
                    ) : visibleSerials.length === 0 && serialSearchPending ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 size={20} className="animate-spin text-purple-400" />
                      </div>
                    ) : visibleSerials.length === 0 ? (
                      <div className="rounded-lg bg-amber-50 px-4 py-5 text-center text-sm text-amber-700">
                        {serialSearchQuery
                          ? `No serial numbers match "${serialSearchQuery}".`
                          : 'No available serial numbers in stock for this item at this branch.'}
                      </div>
                    ) : (
                      <>
                        <SerialPickerHeader />
                        {visibleSerials.map((sn) => (
                          <SerialPickerRow
                            key={sn.id}
                            serial={sn}
                            selected={selectedId === sn.id}
                            onPick={() => pick(sn)}
                          />
                        ))}
                      </>
                    )}
                  </div>

                  {/* Only the first page (the oldest units, Docket #111) is loaded
                      until something is typed — say so, or the list reads as
                      everything this branch holds (Docket #94: a unit looked
                      missing). */}
                  {!serialLoading &&
                    !serialError &&
                    !serialSearchQuery.trim() &&
                    serialTotal != null &&
                    serialTotal > serialNumbers.length && (
                      <p className="mt-2 text-xs text-gray-500">
                        Showing the oldest {serialNumbers.length} of {serialTotal} units — type a
                        serial to find the rest.
                      </p>
                    )}

                  {/* Out of stock here AND at every other branch — there is no
                      unit to request, so no stock request (and no purchase
                      request) can come from this picker. Only once the
                      lookup really succeeded: a failed lookup looks identical. */}
                  {!serialLoading &&
                    !serialError &&
                    !serialSearchQuery &&
                    visibleSerials.length === 0 &&
                    elsewhereLoaded &&
                    !hasElsewhere && (
                      <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                        <p className="text-sm font-semibold text-gray-700">
                          Not in stock at any branch
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          No other branch has a unit to request. Ask your Branch Manager to raise a
                          purchase request with procurement.
                        </p>
                      </div>
                    )}

                  {hasElsewhere && (
                    <div className="mt-4 border-t border-gray-100 pt-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                        Also available elsewhere
                      </p>
                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {Object.entries(elsewhereByBranch).map(([branchLabel, serials]) => {
                          const isActive = expandedBranch === branchLabel
                          return (
                            <button
                              key={branchLabel}
                              onClick={() => toggleBranch(branchLabel)}
                              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                                isActive
                                  ? 'bg-purple-50 ring-1 ring-purple-300'
                                  : 'bg-gray-50 hover:bg-gray-100'
                              }`}
                            >
                              <Building2 size={14} className="shrink-0 text-gray-400" />
                              <span
                                title={branchLabel}
                                className="min-w-0 flex-1 truncate text-sm text-gray-600"
                              >
                                {branchLabel}
                              </span>
                              <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600">
                                {serials.length} in stock
                              </span>
                              <ChevronRight
                                size={14}
                                className={`shrink-0 text-gray-400 transition-transform ${isActive ? 'rotate-180' : ''}`}
                              />
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {expandedBranch && (
                  <div className="w-56 shrink-0 border-l border-gray-100 pl-5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p
                        title={expandedBranch}
                        className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-gray-400"
                      >
                        {expandedBranch}
                      </p>
                      <button
                        onClick={() => setExpandedBranch(null)}
                        className="shrink-0 text-gray-400 hover:text-gray-700"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="max-h-88 space-y-1.5 overflow-y-auto pr-1">
                      {expandedSerials.map((sn) => {
                        // Falls back to the server's view so a unit requested
                        // before the picker was reopened still shows as such.
                        const status =
                          serialRequestStatus[sn.id] ?? (sn.openTransfer ? 'requested' : undefined)
                        return (
                          <div
                            key={sn.id}
                            className="flex flex-col gap-1.5 rounded-lg bg-gray-50 px-2.5 py-2"
                          >
                            <span
                              title="Not sellable from this branch"
                              className="cursor-not-allowed font-mono text-xs text-gray-500"
                            >
                              {sn.serialNumber}
                            </span>
                            {status === 'requested' ? (
                              <div className="flex flex-col items-center rounded-lg border border-green-200 bg-green-50 px-2 py-1">
                                <span className="flex items-center gap-1 text-xs font-semibold text-green-700">
                                  <CheckCircle2 size={12} /> Requested
                                </span>
                                {/* Own line, never wrapped — beside the label
                                    in this narrow panel it broke mid-number. */}
                                {sn.openTransfer?.transferNumber && (
                                  <span className="whitespace-nowrap font-mono text-[10px] text-green-700/70">
                                    {sn.openTransfer.transferNumber}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <button
                                onClick={() => requestSerial(sn)}
                                disabled={status === 'loading'}
                                className="flex items-center justify-center gap-1 rounded-lg border border-purple-200 bg-white px-2 py-1 text-xs font-medium text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                              >
                                {status === 'loading' ? (
                                  <Loader2 size={11} className="animate-spin" />
                                ) : (
                                  <Send size={11} />
                                )}
                                {status === 'error' ? 'Retry' : 'Request'}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    {Object.values(serialRequestStatus).includes('error') && (
                      <p className="mt-1.5 text-xs text-red-600">Couldn't raise the request.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex justify-end border-t border-gray-100 pt-4">
                <button
                  onClick={() => {
                    // Closing on a unit that never got a serial (a fresh
                    // add-another-unit, or a brand-new item) discards that
                    // line entirely — otherwise it's left stranded in the
                    // cart needing a serial with no obvious way back in.
                    // A line that already HAD a serial (reopened to change
                    // it) is left untouched either way.
                    if (targetLine && !targetLine.serialNumberId) {
                      removeCartLine(targetLine.lineId)
                    }
                    setSerialPickerTarget(null)
                    setSerialPickerStage('primary')
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
                >
                  Close
                </button>
              </div>
            </Overlay>
          )
        })()}

      {pendingStockRequest && (
        <Overlay onClose={() => setPendingStockRequest(null)} dim="strong">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-purple-700">
              <Send size={19} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Request this unit?</h2>
              <p className="text-sm text-gray-600">
                Raises a stock transfer request to another branch
              </p>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <div className="bg-gray-50 px-4 py-3 text-sm text-gray-900">
              Serial{' '}
              <span className="font-mono font-semibold">{pendingStockRequest.serialNumber}</span>{' '}
              from{' '}
              <span className="font-semibold">
                {pendingStockRequest.currentWarehouse?.name ?? 'another branch'}
              </span>
            </div>
            <div className="flex gap-2.5 border-t border-gray-200 bg-white px-4 py-3">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
              <p className="text-sm text-gray-700">
                Make sure this is the unit you meant to pick — this notifies the source branch and
                can't be undone from here.
              </p>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button
              onClick={() => setPendingStockRequest(null)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                const sn = pendingStockRequest
                setPendingStockRequest(null)
                void confirmStockRequest(sn)
              }}
              className="flex items-center gap-2 rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800"
            >
              <Send size={14} /> Request Unit
            </button>
          </div>
        </Overlay>
      )}

      {/* Measured-item quantity picker */}
      {measuredItem &&
        (() => {
          const parsedQty = parseFloat(measuredQtyInput)
          const validQty = !isNaN(parsedQty) && parsedQty > 0
          const liveTotal = validQty
            ? parsedQty * measuredItem.price * (1 + (measuredItem.taxRate ?? 0) / 100)
            : 0
          const uom = measuredItem.uomCode?.toUpperCase() ?? ''
          // Rice is commonly sold in 5 kg packs, so KG items get a one-tap pack preset.
          const presets = uom === 'KG' ? [0.1, 0.25, 0.5, 1, 5] : [0.1, 0.25, 0.5, 1]
          const availableStock = measuredItem.stockQty
          const noStock = availableStock !== undefined && availableStock <= 0
          const exceedsStock =
            availableStock !== undefined && validQty && parsedQty > availableStock

          return (
            <Overlay
              onClose={() => {
                setMeasuredItem(null)
                setMeasuredQtyInput('')
              }}
            >
              {/* Item info */}
              <div className="mb-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-purple-500">
                      {uom || 'Measured Item'}
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-gray-900">{measuredItem.name}</h2>
                    <p className="text-sm text-gray-500">
                      {fmt(measuredItem.price * (1 + (measuredItem.taxRate ?? 0) / 100))} per{' '}
                      {uom || 'unit'}
                    </p>
                  </div>
                  {availableStock !== undefined && (
                    <div
                      className={`rounded-lg px-2.5 py-1 text-right text-xs font-semibold ${noStock ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'}`}
                    >
                      <p className="text-[10px] font-normal opacity-70">In stock</p>
                      <p>
                        {availableStock} {uom}
                      </p>
                    </div>
                  )}
                </div>
                {noStock && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                    <AlertTriangle size={12} />
                    No stock at this location. Ensure stock has been received at this branch in
                    Inventory.
                  </div>
                )}
              </div>

              {/* Quick presets */}
              <div
                className={`mb-3 grid gap-2 ${presets.length > 4 ? 'grid-cols-5' : 'grid-cols-4'}`}
              >
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setMeasuredQtyInput(String(p))}
                    className={`rounded-lg border py-2 text-sm font-semibold transition-colors ${
                      measuredQtyInput === String(p)
                        ? 'border-purple-500 bg-purple-50 text-purple-700'
                        : 'border-gray-200 text-gray-600 hover:border-purple-300 hover:bg-purple-50'
                    }`}
                  >
                    {p} {uom}
                  </button>
                ))}
              </div>

              {/* Manual input */}
              <div className="relative">
                <input
                  autoFocus
                  type="number"
                  min="0.001"
                  step="0.01"
                  className="w-full rounded-lg border border-gray-200 px-3 py-3 pr-16 text-center text-2xl font-bold text-gray-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  placeholder="0.00"
                  value={measuredQtyInput}
                  onChange={(e) => setMeasuredQtyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && validQty) {
                      addToCart(measuredItem, parsedQty)
                      setMeasuredItem(null)
                      setMeasuredQtyInput('')
                    }
                  }}
                />
                {uom && (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">
                    {uom}
                  </span>
                )}
              </div>

              {/* Live total */}
              <div
                className={`mt-3 rounded-lg px-4 py-3 text-center transition-colors ${validQty ? 'bg-purple-50' : 'bg-gray-50'}`}
              >
                <p className="text-xs text-gray-500">Total</p>
                <p
                  className={`text-2xl font-bold ${validQty ? 'text-purple-700' : 'text-gray-300'}`}
                >
                  {validQty ? fmt(liveTotal) : '—'}
                </p>
              </div>

              {exceedsStock && (
                <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  <AlertTriangle size={12} />
                  Requested {parsedQty} {uom} exceeds available stock ({availableStock} {uom}).
                </div>
              )}

              {/* Actions */}
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => {
                    setMeasuredItem(null)
                    setMeasuredQtyInput('')
                  }}
                  className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!validQty) return
                    addToCart(measuredItem, parsedQty)
                    setMeasuredItem(null)
                    setMeasuredQtyInput('')
                  }}
                  disabled={!validQty}
                  className="flex-1 rounded-lg bg-purple-700 py-2.5 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-40"
                >
                  Add to Cart
                </button>
              </div>
            </Overlay>
          )
        })()}
    </div>
  )
}

// ─── Success Screen ───────────────────────────────────────────────────────────

function SuccessScreen({
  success,
  totalAmount,
  selectedCustomer,
  onReset,
  fmt,
  customerDisplayName,
  cart,
  payments,
  crNumber,
  qrOptionName,
  promoDiscount,
  activeTaxRate,
  inclusivePricing,
  isTaxExempt,
  withholdings,
  vipCoupon,
}: {
  success: {
    transactionId: string
    transactionNumber: string
    change: number
    /** The part of what was tendered that was the delivery fee (handed over in
     * cash with the sale). It is on the fee's own CR, so it is not the sale's. */
    feeInPayments?: number
    /** Docket NIG #104 — paid from the customer's deposit; no money changed
     * hands at this register for it. */
    depositApplied?: number
    journalEntryId?: string | null
    arInvoiceId?: string | null
    salesInvoiceNumber?: string | null
    deliveryReceiptNumber?: string | null
    loyaltyEarned: boolean
    offlineBuffered?: boolean
    creditWarnings?: string[]
    lineOutcomes: {
      lineId: string
      itemName: string
      invoiceType: PosInvoiceType
      installmentProvider?: InstallmentProvider | null
      installmentPreview?: InstallmentPreview | null
      /** TPF lines only — what the customer paid here vs. what the
       * financier funds. Inhouse lines carry theirs in installmentPreview. */
      downPayment?: number | null
      financedBalance?: number | null
    }[]
    invoices?: PosTransactionInvoice[]
    delivery?: SuccessDelivery | null
    /** Scenario 67 */
    isXDeal?: boolean
    xDealReference?: string | null
    exception?: SaleException | null
  }
  totalAmount: number
  selectedCustomer: PosCustomer | null
  onReset: () => void
  fmt: (n: number) => string
  customerDisplayName: (c: PosCustomer) => string
  cart: CartLine[]
  payments: PaymentRow[]
  /** A down-payment sale's one CR Number ('' when the sale has none). */
  crNumber: string
  /** The GCash / Biller / gateway the cashier picked for a QR payment, so the
   * receipt names it rather than printing a bare "QR". */
  qrOptionName?: string
  promoDiscount: number
  activeTaxRate: { rate: number; name: string } | null
  inclusivePricing: boolean
  // The receipt has to price its lines the way the sale did, or a printed
  // exempt receipt shows VAT-inclusive lines against a net total.
  isTaxExempt: boolean
  /** Docket NIG #121 — tax the customer withheld from this sale. totalAmount is
   * the gross invoice; the customer paid totalAmount less these. */
  withholdings: ResolvedWithholding[]
  /** Docket NIG #123 — the VIP coupon taken off this sale, if one was. */
  vipCoupon: { serial: string; amount: number } | null
}) {
  const { branchName } = usePosBranchContext()
  const [branding, setBranding] = useState<{
    receiptLogoUrl: string | null
    receiptHeaderText: string | null
  } | null>(null)

  useEffect(() => {
    getReceiptBranding().then((res) => {
      if (res.success && res.data) setBranding(res.data)
    })
  }, [])

  const headerLines = (branding?.receiptHeaderText ?? '').split('\n').filter(Boolean)

  const receiptDate = new Date().toLocaleDateString('en-PH', {
    timeZone: MANILA_TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  const chargeOutcomes = success.lineOutcomes.filter((l) => l.invoiceType === 'charge')
  const installmentOutcomes = success.lineOutcomes.filter((l) => l.invoiceType === 'installment')
  const hasChargeOrInstallment = chargeOutcomes.length > 0 || installmentOutcomes.length > 0
  const allCharge =
    success.lineOutcomes.length > 0 && chargeOutcomes.length === success.lineOutcomes.length
  const allInstallment =
    success.lineOutcomes.length > 0 && installmentOutcomes.length === success.lineOutcomes.length

  // What this register actually took: everything tendered, less the change
  // handed back. On a financed or charged sale that is nowhere near the sale
  // total — a financier or the customer's own account carries the rest — so
  // the receipt has to lead with the collected figure rather than imply the
  // customer paid the lot.
  const totalTendered = Math.round(payments.reduce((s, p) => s + (p.amount || 0), 0) * 100) / 100
  // Scenario 70 — the delivery fee is paid with its own tender on its own
  // receipt, so the sale's payments (and the change on them) are the sale's
  // alone.
  const deliveryFeeCollected = success.delivery?.fee ?? 0
  // The fee handed over in cash with the sale is in the tendered figure but is
  // not the sale's, so it comes off before the sale's own Paid Now.
  const paidNow = Math.max(
    0,
    Math.round((totalTendered - success.change - (success.feeInPayments ?? 0)) * 100) / 100
  )
  // Docket NIG #121 — what the customer withheld was never going to be paid
  // here, and it is not a financed or billed balance either: it has its own
  // line below, and comes off the figure the register is expected to have taken.
  const withheldTotal = Math.round(withholdings.reduce((s, w) => s + w.amount, 0) * 100) / 100
  // Docket NIG #104 — the deposit paid part of the sale, but not at this
  // register: its own line, never inside Paid Now or the financed figure.
  const depositApplied = success.depositApplied ?? 0
  // Docket NIG #123 — nor was the VIP coupon: it has its own line too.
  const couponAmount = vipCoupon?.amount ?? 0
  const notCollectedHere = Math.max(
    0,
    Math.round((totalAmount - withheldTotal - depositApplied - couponAmount - paidNow) * 100) / 100
  )
  const tpfOutcomes = installmentOutcomes.filter((o) => o.installmentProvider === 'tpf')
  const allTpf = tpfOutcomes.length > 0 && tpfOutcomes.length === installmentOutcomes.length
  const allInhouse = installmentOutcomes.length > 0 && tpfOutcomes.length === 0
  const notCollectedLabel =
    chargeOutcomes.length > 0 && installmentOutcomes.length === 0
      ? 'Billed to account'
      : chargeOutcomes.length > 0
        ? 'Financed / billed to account'
        : allTpf
          ? 'Financed by third party'
          : allInhouse
            ? 'Financed on installment'
            : 'Financed / billed to account'
  // What the sale itself took at this register.
  const saleCollected =
    notCollectedHere > 0 || withheldTotal > 0 || depositApplied > 0 || couponAmount > 0
      ? paidNow
      : totalAmount
  // Everything taken at this register: the sale's part plus the fee.
  const headlineAmount = Math.round((saleCollected + deliveryFeeCollected) * 100) / 100
  // Worth spelling out only when the cash handed over for the sale isn't the
  // sale's collected figure — otherwise it just repeats the number above it.
  const showTendered = totalTendered > 0 && Math.abs(totalTendered - saleCollected) >= 0.01

  const borderColor = success.offlineBuffered
    ? 'border-amber-200'
    : allCharge
      ? 'border-blue-100'
      : allInstallment
        ? 'border-prominent-purple-100'
        : 'border-green-100'

  return (
    <div className="flex min-h-full items-start justify-center bg-zinc-50 p-6">
      <div className="w-full max-w-sm">
        <div className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${borderColor}`}>
          {/* Branding header */}
          <div className="flex flex-col items-center gap-2 border-b border-gray-100 px-6 py-5">
            {branding?.receiptLogoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.receiptLogoUrl}
                alt="logo"
                className="h-10 w-auto max-w-28 object-contain"
              />
            )}
            {headerLines.length > 0 && (
              <div className="flex flex-col items-center gap-0.5">
                {headerLines.map((line, i) => (
                  <p key={i} className="text-xs font-medium text-gray-700">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Title */}
          <div className="flex flex-col items-center gap-3 px-8 pb-4 pt-6">
            <div className="text-center">
              <p className="text-xl font-bold text-gray-900">
                {success.offlineBuffered
                  ? 'Sale Buffered (Offline)'
                  : allCharge
                    ? 'Charge Invoice Issued'
                    : allInstallment
                      ? 'Installment Plan Created'
                      : hasChargeOrInstallment
                        ? 'Sale Complete — Mixed'
                        : 'Sale Complete'}
              </p>
              {success.isXDeal && (
                <div className="mt-2 flex flex-col items-center gap-1">
                  <XDealBadge reference={success.xDealReference} />
                  <p className="text-xs text-gray-500" data-testid="success-x-deal-note">
                    Cleared by an X-Deal credit memo, issued with the sale.
                  </p>
                </div>
              )}
              {success.creditWarnings && success.creditWarnings.length > 0 && (
                <div
                  data-testid="success-credit-warnings"
                  className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-800"
                >
                  <p className="font-semibold">
                    Heads-up — the credit check had something to say, and nobody saw it before this
                    posted. It goes to management in the end-of-day review:
                  </p>
                  <ul className="mt-1 list-disc pl-4">
                    {success.creditWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              {success.offlineBuffered ? (
                <p className="mt-1 text-sm text-amber-600">Will sync automatically when online.</p>
              ) : hasChargeOrInstallment ? (
                <p className="mt-1 text-sm text-blue-500">
                  {chargeOutcomes.length > 0 &&
                    `${chargeOutcomes.length} item${chargeOutcomes.length !== 1 ? 's' : ''} billed to account`}
                  {chargeOutcomes.length > 0 && installmentOutcomes.length > 0 && ' · '}
                  {installmentOutcomes.length > 0 &&
                    `${installmentOutcomes.length} item${installmentOutcomes.length !== 1 ? 's' : ''} on installment`}
                </p>
              ) : null}
            </div>
          </div>

          {installmentOutcomes.length > 0 && (
            <div className="space-y-2 px-6 pb-4">
              {/* One card per way of financing — an installment sale is ONE plan
                  (one ledger, one collection), so its items are listed on it and
                  its figures are the plan's, not item by item. */}
              {(['inhouse', 'tpf'] as const).map((provider) => {
                const outcomes = installmentOutcomes.filter(
                  (o) => (o.installmentProvider === 'tpf' ? 'tpf' : 'inhouse') === provider
                )
                if (outcomes.length === 0) return null
                const plan =
                  provider === 'inhouse'
                    ? sumPreviews(outcomes.map((o) => o.installmentPreview))
                    : null
                return (
                  <div
                    key={provider}
                    data-testid="installment-outcome"
                    className="rounded-xl bg-prominent-purple-50 px-4 py-3 text-xs text-prominent-purple-700"
                  >
                    <p className="mb-1 font-semibold">
                      {outcomes.length === 1 ? outcomes[0].itemName : `${outcomes.length} items`}
                      <span className="ml-1.5 font-normal opacity-70">
                        · {provider === 'tpf' ? 'TPF' : 'Inhouse'}
                      </span>
                    </p>
                    {outcomes.length > 1 && (
                      <ul className="mb-1 list-disc pl-4 opacity-80">
                        {outcomes.map((o) => (
                          <li key={o.lineId}>{o.itemName}</li>
                        ))}
                      </ul>
                    )}
                    {provider === 'tpf' ? (
                      <>
                        <div className="flex justify-between">
                          <span>Down Payment</span>
                          <span className="font-mono font-semibold">
                            {fmt(outcomes.reduce((sum, o) => sum + (o.downPayment ?? 0), 0))}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Financed by Third Party</span>
                          <span className="font-mono font-semibold">
                            {fmt(outcomes.reduce((sum, o) => sum + (o.financedBalance ?? 0), 0))}
                          </span>
                        </div>
                      </>
                    ) : plan ? (
                      <>
                        <div className="flex justify-between">
                          <span>Monthly Installment</span>
                          <span className="font-mono font-semibold">
                            {fmt(plan.monthlyInstallment)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Total Payable</span>
                          <span className="font-mono font-semibold">{fmt(plan.totalPayable)}</span>
                        </div>
                      </>
                    ) : (
                      <span className="opacity-70">Preview unavailable.</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Sale details */}
          <div className="space-y-1 border-t border-dashed border-gray-200 px-6 py-3">
            {branchName && (
              <div className="flex justify-between text-[11px] text-gray-500">
                <span>Branch</span>
                <span className="text-right font-medium text-gray-700">{branchName}</span>
              </div>
            )}
            {selectedCustomer && (
              <div className="flex justify-between gap-2 text-[11px] text-gray-500">
                <span className="shrink-0">Customer</span>
                <span className="text-right font-medium text-gray-700">
                  {customerDisplayName(selectedCustomer)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-[11px] text-gray-500">
              <span>Date</span>
              <span>{receiptDate}</span>
            </div>
            {/* The sale's document number — the Sales Invoice No., or the
                Delivery Receipt No. when the sale was covered by a DR; it's
                what the customer and BIR actually go by. A DR sale stores its
                number as the invoice number too, so this is one row either
                way. The internal POS Transaction No. only shows when there is
                no SI/DR to show (a refund). */}
            {(success.deliveryReceiptNumber || success.salesInvoiceNumber) && (
              <div className="flex items-start justify-between gap-2 text-[11px] text-gray-500">
                <span className="shrink-0">
                  {success.deliveryReceiptNumber ? 'Delivery Receipt No.' : 'Sales Invoice No.'}
                </span>
                <span className="break-all text-right font-mono font-medium text-gray-700">
                  {success.deliveryReceiptNumber || success.salesInvoiceNumber}
                </span>
              </div>
            )}
            {!(success.deliveryReceiptNumber || success.salesInvoiceNumber) && (
              <div className="flex items-start justify-between gap-2 text-[11px] text-gray-400">
                <span className="shrink-0">Transaction No.</span>
                <span className="break-all text-right font-mono text-[10px]">
                  {success.transactionNumber}
                </span>
              </div>
            )}
            {/* Installment terms bill one invoice per due date, all created
                at sale time — only the first (the plan's reference number)
                belongs on the receipt, not every future month's. */}
            {(success.invoices ?? [])
              .filter((inv) => inv.lineNumber === null || inv.lineNumber === 1)
              .map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-start justify-between gap-2 text-[11px] text-gray-500"
                >
                  <span className="shrink-0">Invoice #</span>
                  <span className="break-all text-right font-mono text-[10px]">
                    {inv.invoiceNumber}
                  </span>
                </div>
              ))}
          </div>

          {/* Items */}
          <div className="space-y-2.5 border-t border-dashed border-gray-200 px-6 py-3">
            {cart.map((line) => {
              const displayUnitPrice = effectiveUnitPrice(
                line,
                activeTaxRate,
                inclusivePricing,
                isTaxExempt
              )
              const displayLineTotal = displayUnitPrice * line.quantity
              return (
                <div key={line.lineId} className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-gray-800">
                      {itemDisplayLabel({
                        name: line.itemName,
                        brandName: line.brandName,
                        categoryName: line.categoryName,
                        modelNumber: line.modelNumber,
                      })}
                    </p>
                    {line.serialNumberLabel && (
                      <p className="truncate text-[10px] text-gray-400">
                        SN: {line.serialNumberLabel}
                      </p>
                    )}
                    <p className="text-[10px] text-gray-400">
                      {line.quantity} × {fmt(displayUnitPrice)}
                    </p>
                  </div>
                  <p className="shrink-0 text-[11px] font-semibold text-gray-900">
                    {fmt(displayLineTotal)}
                  </p>
                </div>
              )
            })}
          </div>

          {/* Scenario 71 — the override behind this sale, with its reason and note.
              Internal: on screen for the cashier and manager, kept off the
              customer's printed copy. */}
          {success.exception && (
            <div
              className="border-t border-dashed border-gray-200 px-6 py-3 print:hidden"
              data-testid="success-exception"
            >
              <PosExceptionPanel
                exception={{
                  reason: success.exception.reason,
                  note: success.exception.note,
                  creditApplicationWaived: success.exception.creditApplicationWaived,
                  creditOverride: success.exception.creditOverride,
                  typedTerms: success.exception.typedTerms,
                  overriddenBy: null,
                  lines: cart
                    .filter((l) => l.lineId in success.exception!.lineLists)
                    .map((l) => {
                      const charged = effectiveUnitPrice(
                        l,
                        activeTaxRate,
                        inclusivePricing,
                        isTaxExempt
                      )
                      const listRaw = success.exception!.lineLists[l.lineId]
                      const list =
                        listRaw === null
                          ? null
                          : effectiveUnitPrice(
                              { ...l, unitPrice: listRaw },
                              activeTaxRate,
                              inclusivePricing,
                              isTaxExempt
                            )
                      return {
                        itemName: l.itemName,
                        quantity: l.quantity,
                        listUnitPrice: list,
                        unitPrice: charged,
                        difference:
                          list === null
                            ? null
                            : Math.round((list - charged) * l.quantity * 100) / 100,
                      }
                    }),
                }}
              />
              <p className="mt-1.5 text-[10px] text-gray-400">
                Not printed on the customer&apos;s copy.
              </p>
            </div>
          )}

          {/* Payments */}
          <div className="space-y-1.5 border-t border-dashed border-gray-200 px-6 py-3">
            {payments
              .filter((p) => p.amount > 0)
              .map((p, i) => (
                <div key={i} className="text-[11px] text-gray-500">
                  <div className="flex justify-between">
                    <span>
                      {p.tender
                        ? tenderLabel(p.tender, p.optionName)
                        : p.method === 'qr'
                          ? qrTenderLabel(qrOptionName)
                          : (PAYMENT_LABELS[p.method] ?? p.method)}
                    </span>
                    <span>{fmt(p.amount)}</span>
                  </div>
                  {p.referenceNumber && (
                    <div className="text-right text-[10px] text-gray-400">
                      Ref# {p.referenceNumber}
                    </div>
                  )}
                </div>
              ))}
            {crNumber && (
              <div className="flex justify-between text-[11px] text-gray-500">
                <span>CR#</span>
                <span>{crNumber}</span>
              </div>
            )}
            {promoDiscount > 0 && (
              <div className="flex justify-between text-[11px] text-green-600">
                <span>Discount</span>
                <span>−{fmt(promoDiscount)}</span>
              </div>
            )}
          </div>

          {/* What was collected here — with the sale total and the part
              nobody paid at this register spelled out above it whenever the
              two differ. */}
          <div className="border-t border-gray-100 bg-gray-50 px-6 py-4 text-center">
            {(notCollectedHere > 0 ||
              deliveryFeeCollected > 0 ||
              withheldTotal > 0 ||
              depositApplied > 0 ||
              couponAmount > 0) && (
              <div className="mb-3 space-y-1">
                {/* Scenario 70 — the sale and the delivery fee on their own lines:
                    two documents (the invoice and the fee's CR). The fee is part
                    of what was collected, not part of the sale total. */}
                <div
                  className="flex justify-between text-[11px] text-gray-500"
                  data-testid="success-sale-total-line"
                >
                  <span>Sale total</span>
                  <span className="font-medium text-gray-700">{fmt(totalAmount)}</span>
                </div>
                {withholdings.map((w) => (
                  <div
                    key={w.type}
                    className="flex justify-between text-[11px] text-gray-500"
                    data-testid={`success-withholding-${w.type}`}
                  >
                    <span>{withholdingLineLabel(w)}</span>
                    <span className="font-medium text-gray-700">−{fmt(w.amount)}</span>
                  </div>
                ))}
                {vipCoupon && (
                  <div
                    className="flex justify-between text-[11px] text-gray-500"
                    data-testid="success-vip-coupon-line"
                  >
                    <span>VIP Coupon {vipCoupon.serial}</span>
                    <span className="font-medium text-gray-700">−{fmt(vipCoupon.amount)}</span>
                  </div>
                )}
                {depositApplied > 0 && (
                  <div
                    className="flex justify-between text-[11px] text-gray-500"
                    data-testid="success-customer-deposit-line"
                  >
                    <span>Customer deposit</span>
                    <span className="font-medium text-gray-700">−{fmt(depositApplied)}</span>
                  </div>
                )}
                {notCollectedHere > 0 && (
                  <div className="flex justify-between text-[11px] text-gray-500">
                    <span>{notCollectedLabel}</span>
                    <span className="font-medium text-gray-700">−{fmt(notCollectedHere)}</span>
                  </div>
                )}
                {deliveryFeeCollected > 0 && (
                  <div
                    className="flex justify-between text-[11px] text-gray-500"
                    data-testid="success-delivery-fee-line"
                  >
                    <span>Delivery fee (own CR, not part of the sale)</span>
                    <span className="font-medium text-gray-700">+{fmt(deliveryFeeCollected)}</span>
                  </div>
                )}
              </div>
            )}
            <p className="text-sm text-gray-500">
              {notCollectedHere > 0 ||
              deliveryFeeCollected > 0 ||
              withheldTotal > 0 ||
              depositApplied > 0 ||
              couponAmount > 0
                ? 'Paid Now'
                : 'Total Charged'}
            </p>
            <p className="text-3xl font-bold text-gray-900">{fmt(headlineAmount)}</p>
            {(showTendered || success.change > 0) && (
              <p className="mt-2 text-sm">
                {showTendered && (
                  <span className="text-gray-500">Tendered {fmt(totalTendered)}</span>
                )}
                {showTendered && success.change > 0 && <span className="text-gray-300"> · </span>}
                {success.change > 0 && (
                  <span className="font-medium text-green-600">Change: {fmt(success.change)}</span>
                )}
              </p>
            )}
          </div>

          {/* Scenario 66 — the delivery, and its fee on its own receipt:
              apart from Paid Now / Sale total above, which never include it. */}
          {success.delivery && (
            <div
              className="space-y-1 border-t border-dashed border-gray-200 px-6 py-3"
              data-testid="success-delivery"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                Delivery
              </p>
              <div className="flex items-start justify-between gap-2 text-[11px] text-gray-500">
                <span className="shrink-0">Deliver to</span>
                <span className="text-right text-gray-700">{success.delivery.deliverTo}</span>
              </div>
              <div className="flex items-start justify-between gap-2 text-[11px] text-gray-500">
                <span className="shrink-0">Address</span>
                <span className="text-right text-gray-700">{success.delivery.address}</span>
              </div>
              {success.delivery.fee > 0 ? (
                <>
                  <div className="flex items-start justify-between gap-2 text-[11px] text-gray-500">
                    <span className="shrink-0">Delivery fee</span>
                    <span className="text-right font-medium text-gray-700">
                      {fmt(success.delivery.fee)}
                      {success.delivery.tenderLabel && ` · ${success.delivery.tenderLabel}`}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2 text-[11px] text-gray-500">
                    <span className="shrink-0">Delivery fee CR#</span>
                    <span className="break-all text-right font-mono text-[10px]">
                      {success.delivery.feeCr}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-400">
                    On its own collection receipt — not part of the sale total.
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-gray-500">Free delivery</p>
              )}
            </div>
          )}

          {success.journalEntryId && (
            <p className="px-6 pt-3 text-center font-mono text-[10px] text-gray-400">
              JE: {success.journalEntryId}
            </p>
          )}

          <p className="px-6 py-4 text-center text-[10px] text-gray-400">
            Thank you for your purchase!
          </p>
        </div>

        <button
          onClick={onReset}
          className="mt-4 w-full rounded-xl bg-purple-700 px-8 py-3 text-sm font-bold text-white hover:bg-purple-800"
        >
          Back to POS
        </button>
      </div>
    </div>
  )
}

// ─── Pending Approval Screen ───────────────────────────────────────────────────

/** Reuses the same window.open + window.print() pattern as
 * ReleaseApprovalsList.tsx::handlePrint — no server-side PDF generation,
 * just a styled, printable HTML document opened in a new tab. */
function handlePrintPromissoryNote(note: PromissoryNote, fmt: (n: number) => string) {
  const generatedDate = new Date(note.generatedAt).toLocaleString('en-PH', { timeZone: MANILA_TZ })
  const signedDate = note.signedAt
    ? new Date(note.signedAt).toLocaleString('en-PH', { timeZone: MANILA_TZ })
    : null

  const lineRows = note.scheduleLines
    .map(
      (l) =>
        `<tr><td>${l.lineNumber}</td><td>${new Date(l.dueDate).toLocaleDateString('en-PH', { timeZone: MANILA_TZ })}</td><td style="text-align:right">${fmt(l.amount)}</td></tr>`
    )
    .join('')

  const html = `<!DOCTYPE html><html><head><title>PROMISSORY NOTE — ${note.id}</title>
<style>
  body{font-family:monospace;font-size:12px;max-width:420px;margin:0 auto;padding:16px}
  .banner{background:#000;color:#fff;text-align:center;padding:6px 0;font-size:14px;font-weight:bold;letter-spacing:2px;margin-bottom:10px}
  .center{text-align:center;margin:3px 0;color:#555}
  hr{border:none;border-top:1px dashed #aaa;margin:8px 0}
  table{width:100%;border-collapse:collapse}
  th{text-align:left;font-size:11px;color:#888;padding:2px 4px}
  td{padding:3px 4px}
  .row{display:flex;justify-content:space-between;padding:2px 0}
  .sig{margin-top:24px}
  .sig-line{border-top:1px solid #333;margin-top:36px;padding-top:4px;font-size:10px;color:#666}
  .footer{text-align:center;font-size:10px;color:#aaa;margin-top:10px}
  @media print{.no-print{display:none}}
</style></head><body>
<div class="banner">PROMISSORY NOTE</div>
<p class="center" style="font-weight:bold">${note.id}</p>
<p class="center">Generated ${generatedDate}</p>
<hr>
<div class="row"><span>Financing term</span><span>${note.termMonths} months</span></div>
<div class="row"><span>Total amount</span><span>${fmt(note.totalAmount)}</span></div>
<div class="row"><span>Down payment</span><span>${fmt(note.downPayment)}</span></div>
<div class="row" style="font-weight:bold"><span>Amount financed</span><span>${fmt(note.amountFinanced)}</span></div>
<div class="row" style="font-weight:bold"><span>Total payable</span><span>${fmt(note.totalPayable)}</span></div>
<div class="row"><span>Monthly installment</span><span>${fmt(note.monthlyInstallment)}</span></div>
<hr>
<table><thead><tr><th>#</th><th>Due date</th><th style="text-align:right">Amount</th></tr></thead><tbody>${lineRows}</tbody></table>
<hr>
<div class="row"><span>Status</span><span>${note.signedAt ? 'Signed' : 'Not yet signed'}</span></div>
${signedDate ? `<div class="row"><span>Signed at</span><span>${signedDate}</span></div>` : ''}
<div class="sig">
  <div class="sig-line">Applicant signature</div>
  <div class="sig-line">Co-maker signature</div>
</div>
<p class="footer">PROMISSORY NOTE. This document represents a binding commitment to pay per the schedule above.</p>
<button class="no-print" onclick="window.print()" style="display:block;margin:12px auto;padding:6px 20px;cursor:pointer;font-size:12px">Print</button>
</body></html>`

  const blobUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  const w = window.open(blobUrl, '_blank', 'width=440,height=680,scrollbars=yes')
  if (w) {
    w.addEventListener('load', () => {
      w.focus()
      setTimeout(() => w.print(), 400)
    })
    // Release the object URL once the window has it; revoking too early aborts
    // the load, so wait for pagehide (the tab was closed) or a timeout.
    w.addEventListener('pagehide', () => URL.revokeObjectURL(blobUrl))
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
  }
}

function PendingApprovalScreen({
  releaseFormRequestId,
  totalAmount,
  serialLines,
  creditApplicationId,
  delivery,
  isXDeal,
  xDealReference,
  canSignPromissoryNote,
  onReset,
  fmt,
}: {
  releaseFormRequestId: string
  totalAmount: number
  serialLines: { itemName: string; serialNumberLabel?: string }[]
  creditApplicationId?: string
  delivery: { deliverTo: string; fee: number; feeCr: string | null } | null
  isXDeal?: boolean
  xDealReference?: string | null
  canSignPromissoryNote: boolean
  onReset: () => void
  fmt: (n: number) => string
}) {
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  // Scenario 17 Part 7 — the Promissory Note(s) generated alongside this
  // hold (installment sales only) — one per installment line, so a cart
  // that mixed several financing terms gets several notes here. Cashier
  // prints each for the applicant/co-maker to sign, then marks the whole
  // set signed at once — release stays blocked until every note is signed.
  const [promissoryNotes, setPromissoryNotes] = useState<PromissoryNote[]>([])
  const [pnLoading, setPnLoading] = useState(!!creditApplicationId)
  const [signing, setSigning] = useState(false)
  const [signError, setSignError] = useState('')

  useEffect(() => {
    // creditApplicationId is fixed for the lifetime of this screen (set once
    // from the checkout submit response), so the initial pnLoading state
    // above already covers it — no need to set it true again here.
    if (!creditApplicationId) return
    getPromissoryNote(creditApplicationId).then((res) => {
      setPnLoading(false)
      if (res.success && res.data) setPromissoryNotes(res.data)
    })
  }, [creditApplicationId])

  async function handleCancelRequest() {
    setCancelling(true)
    setCancelError('')
    const res = await cancelReleaseFormRequest(releaseFormRequestId)
    setCancelling(false)
    if (!res.success) {
      setCancelError(res.error ?? 'Failed to cancel request.')
      return
    }
    onReset()
  }

  async function handleSignPromissoryNote() {
    if (!creditApplicationId) return
    setSigning(true)
    setSignError('')
    const res = await signPromissoryNote(creditApplicationId)
    setSigning(false)
    if (!res.success || !res.data) {
      setSignError(res.error ?? 'Failed to sign promissory note.')
      return
    }
    setPromissoryNotes(res.data)
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-zinc-50 p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl border border-amber-100 bg-white p-8 text-center shadow-sm">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-100">
          <Clock size={28} className="text-amber-600" />
        </div>
        <div>
          <p className="text-xl font-bold text-gray-900">Pending Approval</p>
          <p className="mt-1 text-sm text-amber-600">
            Waiting for a Business Owner or Branch Manager to review.
          </p>
          {isXDeal && (
            <div className="mt-2 flex flex-col items-center gap-1">
              <XDealBadge reference={xDealReference} />
              <p className="text-xs text-gray-500" data-testid="pending-x-deal-note">
                When approved, the X-Deal credit memo is issued automatically.
              </p>
            </div>
          )}
        </div>

        <div className="w-full space-y-2 rounded-xl bg-gray-50 px-5 py-4 text-left">
          {serialLines.map((line, i) => (
            <div key={i} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium text-gray-800">{line.itemName}</span>
              <span className="shrink-0 font-mono text-xs text-gray-500">
                {line.serialNumberLabel ?? '—'}
              </span>
            </div>
          ))}
          <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-2">
            <span className="text-sm font-semibold text-gray-700">Total</span>
            <span className="text-lg font-bold text-gray-900">{fmt(totalAmount)}</span>
          </div>
          {/* Scenario 66 — nothing is recorded for the delivery until the
              sale is made (plan decision D5): approval creates it. */}
          {delivery && (
            <p className="pt-1 text-xs text-gray-500" data-testid="pending-delivery">
              {delivery.fee > 0
                ? `Delivery fee ${fmt(delivery.fee)} on CR# ${delivery.feeCr} is recorded when the sale is approved.`
                : `Free delivery to ${delivery.deliverTo}, recorded when the sale is approved.`}
            </p>
          )}
        </div>

        {creditApplicationId && (
          <div className="w-full space-y-2 rounded-xl border border-purple-100 bg-purple-50/50 px-5 py-4 text-left">
            <div className="flex items-center gap-2">
              <FileSignature size={15} className="text-purple-700" />
              <p className="text-sm font-semibold text-gray-800">
                Promissory Note{promissoryNotes.length > 1 ? 's' : ''}
              </p>
            </div>
            {pnLoading ? (
              <Skeleton className="h-8 w-full" />
            ) : promissoryNotes.length === 0 ? (
              <p className="text-xs text-gray-500">Not available yet.</p>
            ) : (
              <>
                {(() => {
                  const unsigned = promissoryNotes.filter((n) => !n.signedAt)
                  return (
                    <p className="text-xs text-gray-600">
                      {unsigned.length === 0 ? (
                        <span className="inline-flex items-center gap-1 font-medium text-green-700">
                          <CheckCircle2 size={12} /> Signed
                        </span>
                      ) : (
                        'Print for the applicant and co-maker to sign, then mark it signed below — release is blocked until then.'
                      )}
                    </p>
                  )
                })()}
                <div className="space-y-1.5">
                  {promissoryNotes.map((note, i) => (
                    <div key={note.id} className="flex items-center justify-between gap-2">
                      {promissoryNotes.length > 1 && (
                        <span className="shrink-0 text-[11px] text-gray-500">
                          Line {i + 1}
                          {note.signedAt && (
                            <CheckCircle2 size={11} className="ml-1 inline text-green-700" />
                          )}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePrintPromissoryNote(note, fmt)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
                      >
                        <Printer size={13} /> Print
                      </button>
                    </div>
                  ))}
                  {promissoryNotes.some((n) => !n.signedAt) && canSignPromissoryNote && (
                    <button
                      type="button"
                      onClick={handleSignPromissoryNote}
                      disabled={signing}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-purple-700 px-3 py-2 text-xs font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                    >
                      {signing ? 'Signing…' : 'Mark as Signed'}
                    </button>
                  )}
                </div>
                {signError && <p className="text-xs text-red-600">{signError}</p>}
              </>
            )}
          </div>
        )}

        <p className="break-all font-mono text-[10px] text-gray-400">Ref: {releaseFormRequestId}</p>

        {cancelError && (
          <p className="w-full rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
            {cancelError}
          </p>
        )}

        <button
          onClick={onReset}
          className="w-full rounded-xl bg-purple-700 py-3 text-sm font-bold text-white hover:bg-purple-800"
        >
          Start New Sale
        </button>
        <button
          onClick={handleCancelRequest}
          disabled={cancelling}
          className="text-xs font-medium text-gray-400 hover:text-red-500 disabled:opacity-50"
        >
          {cancelling ? 'Cancelling…' : 'Cancel this request'}
        </button>
      </div>
    </div>
  )
}

// Scenario 03, Part 3 — shown after a SkuReservation (+ optional
// CustomerAdvance deposit) is created. Deliberately simple — no receipt,
// no COGS/loyalty concepts, since nothing sold yet.
function ReserveSuccessScreen({
  reservationSuccess,
  onReset,
  fmt,
}: {
  reservationSuccess: {
    reservationId: string
    itemName: string
    quantity: number
    customerName: string
    depositAmount: number
  }
  onReset: () => void
  fmt: (n: number) => string
}) {
  return (
    <div className="flex min-h-full items-center justify-center bg-zinc-50 p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl border border-amber-100 bg-white p-8 text-center shadow-sm">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-100">
          <CheckCircle2 size={28} className="text-amber-600" />
        </div>
        <div>
          <p className="text-xl font-bold text-gray-900">Reservation Created</p>
          <p className="mt-1 text-sm text-gray-500">
            Held for {reservationSuccess.customerName} — no serial required yet.
          </p>
        </div>

        <div className="w-full space-y-2 rounded-xl bg-gray-50 px-5 py-4 text-left">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-gray-800">
              {reservationSuccess.itemName}
            </span>
            <span className="shrink-0 font-mono text-xs text-gray-500">
              Qty {reservationSuccess.quantity}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-2">
            <span className="text-sm font-semibold text-gray-700">Deposit Collected</span>
            <span className="text-lg font-bold text-gray-900">
              {reservationSuccess.depositAmount > 0 ? fmt(reservationSuccess.depositAmount) : '—'}
            </span>
          </div>
        </div>

        <p className="break-all font-mono text-[10px] text-gray-400">
          Ref: {reservationSuccess.reservationId}
        </p>

        <button
          onClick={onReset}
          className="w-full rounded-xl bg-purple-700 py-3 text-sm font-bold text-white hover:bg-purple-800"
        >
          Start New Sale
        </button>
      </div>
    </div>
  )
}

// ─── Catalog Card ─────────────────────────────────────────────────────────────

function CatalogCard({
  item,
  qty,
  onAdd,
  onAddMeasured,
  stockKnown,
}: {
  item: LookupItem
  qty: number
  onAdd: (item: LookupItem) => void
  onAddMeasured?: (item: LookupItem) => void
  /** False while stock hasn't been resolved to a specific branch yet (e.g.
   * multiple open sessions, none picked) — every item's stockQty defaults to
   * 0 in that window, so it must never be read as "genuinely out of stock"
   * until this is true. */
  stockKnown: boolean
}) {
  // Only serial-tracked items are flagged at zero — a bulk/quantity item may
  // still sell via allowNegativeStock or a backorder. A flagged item is not
  // blocked: adding it opens the serial picker, whose "Also available
  // elsewhere" section is where the cashier requests a unit from another
  // branch (the picker already handles zero local stock).
  const isOutOfStock = stockKnown && item.isSerialTracked && (item.stockQty ?? 0) === 0
  const isLowStock =
    stockKnown && item.stockQty !== undefined && item.stockQty > 0 && item.stockQty <= 5

  return (
    <button
      title={isOutOfStock ? 'Out of stock here — tap to request from another branch' : undefined}
      onMouseDown={() => (item.allowDecimal && onAddMeasured ? onAddMeasured(item) : onAdd(item))}
      className={`group relative flex flex-col rounded-xl border p-3 text-left shadow-sm transition-all ${
        isOutOfStock
          ? 'border-gray-200 bg-gray-50 opacity-75 hover:border-purple-300 hover:opacity-100'
          : 'border-gray-200 bg-white hover:border-purple-300 hover:shadow-md active:scale-[0.97]'
      }`}
    >
      {qty > 0 && (
        <span className="absolute right-2 top-2 flex h-5 min-w-5 px-1 items-center justify-center rounded-full bg-purple-600 text-[10px] font-bold text-white shadow">
          {Number.isInteger(qty) ? qty : qty.toFixed(1)}
        </span>
      )}
      <p className="line-clamp-2 text-sm font-semibold leading-tight text-gray-900 pr-5">
        {itemDisplayLabel({
          name: item.name,
          brandName: item.brandName,
          categoryName: item.category?.name,
          modelNumber: item.modelNumber,
        })}
      </p>
      {item.sku && <p className="mt-0.5 truncate text-[11px] text-gray-400">{item.sku}</p>}
      <div className="mt-auto pt-2">
        {item.price <= 0 && (
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-500">No price</p>
        )}
        <div className="flex items-center gap-1.5">
          {item.uomCode && (
            <span className="text-[10px] font-medium text-gray-400 uppercase">
              per {item.uomCode}
            </span>
          )}
          {isOutOfStock ? (
            <p className="text-[10px] font-bold uppercase tracking-wide text-red-500">
              Out of stock · find branch
            </p>
          ) : (
            isLowStock && (
              <p className="text-[10px] font-medium text-amber-500">Low stock: {item.stockQty}</p>
            )
          )}
        </div>
      </div>
    </button>
  )
}

// Same behavior/props as CatalogCard — a denser row layout for scanning many
// items by name/SKU at once, rather than scanning by visual tile.
function CatalogListRow({
  item,
  qty,
  onAdd,
  onAddMeasured,
  stockKnown,
}: {
  item: LookupItem
  qty: number
  onAdd: (item: LookupItem) => void
  onAddMeasured?: (item: LookupItem) => void
  stockKnown: boolean
}) {
  const isOutOfStock = stockKnown && item.isSerialTracked && (item.stockQty ?? 0) === 0
  const isLowStock =
    stockKnown && item.stockQty !== undefined && item.stockQty > 0 && item.stockQty <= 5

  return (
    <button
      title={isOutOfStock ? 'Out of stock here — tap to request from another branch' : undefined}
      onMouseDown={() => (item.allowDecimal && onAddMeasured ? onAddMeasured(item) : onAdd(item))}
      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-all ${
        isOutOfStock
          ? 'border-gray-200 bg-gray-50 opacity-75 hover:border-purple-300 hover:opacity-100'
          : 'border-gray-200 bg-white hover:border-purple-300 hover:shadow-sm active:scale-[0.99]'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-gray-900">
          {itemDisplayLabel({
            name: item.name,
            brandName: item.brandName,
            categoryName: item.category?.name,
            modelNumber: item.modelNumber,
          })}
        </p>
        <div className="flex items-center gap-1.5">
          {item.sku && <p className="truncate text-[11px] text-gray-400">{item.sku}</p>}
          {isOutOfStock ? (
            <p className="text-[10px] font-bold uppercase tracking-wide text-red-500">
              Out of stock · find branch
            </p>
          ) : (
            isLowStock && (
              <p className="text-[10px] font-medium text-amber-500">Low stock: {item.stockQty}</p>
            )
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {item.price <= 0 && (
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-500">No price</p>
        )}
        {item.uomCode && (
          <p className="text-[10px] font-medium text-gray-400 uppercase">per {item.uomCode}</p>
        )}
        {qty > 0 && (
          <span className="flex h-5 min-w-5 px-1 items-center justify-center rounded-full bg-purple-600 text-[10px] font-bold text-white shadow">
            {Number.isInteger(qty) ? qty : qty.toFixed(1)}
          </span>
        )}
      </div>
    </button>
  )
}

// ─── Overlay ──────────────────────────────────────────────────────────────────

function Overlay({
  children,
  onClose,
  dismissible = true,
  width = 'md',
  dim = 'default',
}: {
  children: React.ReactNode
  onClose: () => void
  /** When false, there's no backdrop-click or X close — the modal can only be
   * dismissed by whatever action inside it programmatically closes it. */
  dismissible?: boolean
  /** 'lg'/'xl'/'2xl' give content-heavy modals (e.g. the cross-branch serial
   * picker, which grows to 'xl' while its side panel is open) more room —
   * every other caller is unaffected by leaving this at 'md'. */
  width?: 'md' | 'lg' | 'xl' | '2xl'
  /** 'strong' darkens the backdrop a bit more — for a confirmation stacked on
   * top of another modal (e.g. the serial picker), so it reads as more
   * focused/on top rather than blending into the modal beneath it. */
  dim?: 'default' | 'strong'
}) {
  const maxWidthClass =
    width === '2xl'
      ? 'max-w-4xl'
      : width === 'xl'
        ? 'max-w-2xl'
        : width === 'lg'
          ? 'max-w-lg'
          : 'max-w-md'
  return (
    <>
      <div
        className={`fixed inset-0 z-40 ${dim === 'strong' ? 'bg-black/60' : 'bg-black/30'}`}
        onClick={dismissible ? onClose : undefined}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className={`relative w-full ${maxWidthClass} rounded-2xl bg-white p-6 shadow-xl transition-[max-width] duration-150`}
        >
          {dismissible && (
            <button
              onClick={onClose}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-700"
            >
              <X size={18} />
            </button>
          )}
          {children}
        </div>
      </div>
    </>
  )
}
