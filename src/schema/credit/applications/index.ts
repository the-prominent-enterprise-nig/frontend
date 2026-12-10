import { z } from 'zod'

export const CreditApplicationStatusSchema = z.enum([
  'draft',
  'submitted',
  'under_investigation',
  'pending_approval',
  'approved',
  'partially_approved',
  'declined',
  'cancelled',
])
export type CreditApplicationStatus = z.infer<typeof CreditApplicationStatusSchema>

export const CREDIT_APPLICATION_STATUS_LABELS: Record<CreditApplicationStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_investigation: 'Under Investigation',
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  partially_approved: 'Partially Approved',
  declined: 'Declined',
  cancelled: 'Cancelled',
}

export const CREDIT_APPLICATION_STATUS_COLORS: Record<CreditApplicationStatus, string> = {
  draft: 'bg-zinc-100 text-zinc-600',
  submitted: 'bg-blue-100 text-blue-700',
  under_investigation: 'bg-amber-100 text-amber-700',
  pending_approval: 'bg-amber-100 text-amber-700',
  approved: 'bg-green-100 text-green-700',
  partially_approved: 'bg-orange-100 text-orange-700',
  declined: 'bg-red-100 text-red-600',
  cancelled: 'bg-red-100 text-red-600',
}

/**
 * Scenario 64 Part 6 — an approved application with no applicant ID on file
 * is "approved but incomplete": still usable for a sale (the client's
 * explicit requirement — nothing here gates anything), but visibly not
 * finished. Derived, never stored, so it corrects itself the moment the ID
 * is attached.
 *
 * `hasApplicantId === false` is checked explicitly rather than falsy: only
 * findAll() sets the flag, so `undefined` means "this caller doesn't know"
 * (the detail endpoint, which loads documents separately) and must fall
 * through to the plain Approved badge rather than wrongly claiming the ID
 * is missing.
 */
export function creditApplicationBadge(app: {
  status: CreditApplicationStatus
  hasApplicantId?: boolean
}): { label: string; colorClassName: string } {
  if (app.status === 'approved' && app.hasApplicantId === false) {
    return { label: 'Approved — ID pending', colorClassName: 'bg-amber-100 text-amber-700' }
  }
  return {
    label: CREDIT_APPLICATION_STATUS_LABELS[app.status],
    colorClassName: CREDIT_APPLICATION_STATUS_COLORS[app.status],
  }
}

// Scenario 29 POS-02 — per-item status, independent of the application's
// own status above.
export const CreditApplicationItemStatusSchema = z.enum(['pending', 'approved', 'declined'])
export type CreditApplicationItemStatus = z.infer<typeof CreditApplicationItemStatusSchema>

export const CREDIT_APPLICATION_ITEM_STATUS_LABELS: Record<CreditApplicationItemStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
}

export const CREDIT_APPLICATION_ITEM_STATUS_COLORS: Record<CreditApplicationItemStatus, string> = {
  pending: 'bg-zinc-100 text-zinc-600',
  approved: 'bg-green-100 text-green-700',
  declined: 'bg-red-100 text-red-600',
}

export const CreditApplicationDocumentTypeSchema = z.enum([
  'applicant_id',
  'applicant_income_proof',
  'applicant_expense_proof',
  'co_maker_id',
  'co_maker_income_proof',
  'other',
])
export type CreditApplicationDocumentType = z.infer<typeof CreditApplicationDocumentTypeSchema>

export const CREDIT_APPLICATION_DOCUMENT_TYPE_LABELS: Record<
  CreditApplicationDocumentType,
  string
> = {
  applicant_id: 'Applicant ID',
  applicant_income_proof: 'Applicant Income Proof',
  applicant_expense_proof: 'Applicant Expense Proof',
  co_maker_id: 'Co-Maker ID',
  co_maker_income_proof: 'Co-Maker Income Proof',
  other: 'Other',
}

export const CreditInvestigationOutcomeSchema = z.enum(['recommend_approve', 'recommend_decline'])
export type CreditInvestigationOutcome = z.infer<typeof CreditInvestigationOutcomeSchema>

export const CREDIT_INVESTIGATION_OUTCOME_LABELS: Record<CreditInvestigationOutcome, string> = {
  recommend_approve: 'Recommend Approve',
  recommend_decline: 'Recommend Decline',
}

export const CREDIT_INVESTIGATION_OUTCOME_COLORS: Record<CreditInvestigationOutcome, string> = {
  recommend_approve: 'bg-green-100 text-green-700',
  recommend_decline: 'bg-red-100 text-red-600',
}

export const RecordCreditInvestigationFormSchema = z.object({
  affordabilityOutcome: CreditInvestigationOutcomeSchema,
  notes: z.string().max(4000).optional(),
})
export type RecordCreditInvestigationFormValues = z.infer<
  typeof RecordCreditInvestigationFormSchema
>

export interface CreditInvestigation {
  id: string
  creditApplicationId: string
  affordabilityOutcome: CreditInvestigationOutcome
  notes?: string | null
  investigatedById: string
  investigatedAt: string
  createdAt: string
  updatedAt: string
}

/** @deprecated Sentinel from the deleted co-maker section. Nothing sets or
 *  reads it since the co-maker became a Related People row (2026-09-30);
 *  kept only so an older client posting it does not break. */
export const NEW_CO_MAKER_VALUE = '__new__'

const CreateCreditApplicationBaseSchema = z.object({
  // Audit-only — not shown as a form field. Sent when the actor is
  // branch-locked; otherwise omitted and the backend defaults it to the
  // enterprise's main branch (see CreditApplicationService.create()).
  branchId: z.string().optional(),
  applicantCustomerId: z.string().min(1, 'Applicant is required'),
  // Applicant contact — prefilled from the selected customer once picked,
  // and editable. These aren't part of the credit application payload:
  // NewCreditApplicationForm's submit handler diffs them against what
  // was loaded and, if changed, saves them to the customer's real record
  // via a separate PATCH /crm/customers/:id call before creating/updating
  // the application itself.
  applicantPhone: z.string().max(50).optional().or(z.literal('')),
  applicantEmail: z.string().email('Invalid email').max(255).optional().or(z.literal('')),
  // Scenario 64 item 27 — the rest of the mockup's CUSTOMER PROFILE block.
  // All form-only: they are seeded from the applicant's customer record and
  // PATCHed back to it on submit, never sent in the credit application
  // payload. Nothing is required — the mockup marks none of it so, and a
  // returning customer captured before these existed has none on file.
  applicantFirstName: z.string().max(150).optional().or(z.literal('')),
  applicantMiddleName: z.string().max(150).optional().or(z.literal('')),
  applicantLastName: z.string().max(150).optional().or(z.literal('')),
  applicantAltPhone: z.string().max(50).optional().or(z.literal('')),
  applicantBirthday: z.string().optional().or(z.literal('')),
  applicantCivilStatus: z
    .enum(['Single', 'Married', 'Widowed', 'Separated'])
    .optional()
    .or(z.literal('')),
  applicantGender: z.enum(['M', 'F']).optional().or(z.literal('')),
  applicantFacebookName: z.string().max(255).optional().or(z.literal('')),
  /** Employer, company name or own business name depending on the type
   *  below — all three are `Customer.companyName`. */
  applicantEmployer: z.string().max(255).optional().or(z.literal('')),
  applicantCustomerType: z
    .enum(['individual', 'self_employed', 'business', 'employee'])
    .optional()
    .or(z.literal('')),
  /** The CURRENT address — `Customer.address`/`barangayCode`. */
  applicantAddress: z.string().max(1000).optional().or(z.literal('')),
  applicantBarangayCode: z.string().max(20).optional().or(z.literal('')),
  // The home address is NOT captured here. It lives on the customer and is
  // offered as a one-tick fill for the current address above — see
  // ApplicantContactFields. Editing it is the customer form's job.
  // The co-maker this application is backed by, resolved from its Related
  // People row on submit — either a CoMaker already on the customer, or one
  // created from what the row holds. Not typed directly by anyone.
  coMakerId: z.string().optional(),
  // Editable details for whichever existing co-maker is selected above —
  // same "diff and PATCH separately" treatment as applicantPhone/Email,
  // via customersApi.updateCoMaker().
  //
  // Name and relationship were added 2026-09-18: previously only phone and
  // email were editable, so a co-maker saved with a misspelled name or the
  // wrong relationship could not be corrected anywhere in the credit
  // application UI.
  //
  // Split into first/last to match the CRM create-customer form (client
  // request, 2026-09-19). CoMaker stores a single `name` column, so these
  // are seeded by splitting the stored name on its first space and rejoined
  // with a single space on save — the same fallback CustomerForm already
  // uses for records predating its own firstName/lastName columns. Lossless
  // on round-trip apart from collapsing repeated whitespace.
  relatedPeople: z
    .array(
      z.object({
        role: z.enum(['spouse', 'father', 'mother', 'co_maker']).optional().or(z.literal('')),
        firstName: z.string().max(150).optional().or(z.literal('')),
        lastName: z.string().max(150).optional().or(z.literal('')),
        mobileNumber: z.string().max(50).optional().or(z.literal('')),
        /** Co-maker rows only — "Relationship" on the mockup's co-maker row,
         *  and a required column on the CoMaker record this row writes to.
         *  The other three roles ARE the relationship. */
        relationship: z.string().max(100).optional().or(z.literal('')),
        /** Co-maker rows only — set when the row was filled from a co-maker
         *  already on the customer. Two jobs: submit reuses that exact record
         *  instead of matching on name, and the picker hides anyone already
         *  taken so the same person cannot be attached twice. */
        coMakerId: z.string().optional().or(z.literal('')),
      })
    )
    .optional(),

  // Scenario 64 item 27 — PROPOSED PURCHASE AND INSTALLMENT. Transcribed
  // from paper, not derived: the mockup marks most of this block "read only
  // from POS draft", but until a draft/quote entity exists the honest shape
  // is a typed value.
  lcp: z.string().optional().or(z.literal('')),
  downPaymentCollection: z.enum(['online', 'branch', 'delivery']).optional().or(z.literal('')),
  firstDueDate: z.string().optional().or(z.literal('')),
  ppdRebate: z.string().optional().or(z.literal('')),

  // Scenario 64 item 27 — PAPER RECORD AND CREDIT DECISION. The decision
  // itself stays with decideItems(); these are the transcription facts.
  paperFormConfirmed: z.boolean().optional(),
  applicantIsUnitUser: z.enum(['yes', 'no']).optional().or(z.literal('')),

  references: z
    .array(
      z.object({
        name: z.string().max(255).optional().or(z.literal('')),
        relationship: z.string().max(100).optional().or(z.literal('')),
        mobileNumber: z.string().max(50).optional().or(z.literal('')),
      })
    )
    .optional(),
  // An application can cover a bundle of models (2026-08-15, second pass) —
  // checkout enforces an exact match against the sale's installment lines.
  // estimatedPrice is the flat catalog price the item combobox's search
  // result carries, kept in form state (not component state) so the
  // financing preview below can sum it reactively via watch('items') and
  // stay index-safe across add/remove. Also sent to the backend (mapped to
  // the DTO's unitPrice in create-application.ts/update-application.ts) —
  // the backend now trusts this client-supplied price over its own Price
  // List resolution, so the down payment matches the price actually shown
  // here instead of a possibly-divergent Price Use lookup.
  items: z
    .array(
      z.object({
        itemId: z.string().min(1, 'Item is required'),
        // Stays a strict number: every writer must Number() first, because
        // the API serializes Decimal as a STRING ("10590.27") and feeding
        // that in made this reject — invisibly, since the failure is nested
        // inside an array, which is what left the edit modal's Save button
        // looking dead. z.coerce would hide that but widens the schema's
        // input type to unknown, breaking useForm's generic.
        estimatedPrice: z.number().optional(),
        /** Scenario 64 item 28 — the unit picked at the till when this
         *  application was raised from a cart. Item 29 — or picked on the
         *  form itself, from this branch's in-stock units of a serial item.
         *  Optional either way: the till asks for one when it is missing. */
        serialNumberId: z.string().optional(),
        /** Nov UAT — this item's price was overridden at the till when the
         *  application was raised from a cart. Never typed on this form: it
         *  arrives with the cart and rides along on the row. One overridden
         *  item is the only thing that lets the down payment be 0. */
        priceOverridden: z.boolean().optional(),
        /** Docket NIG #105 — "Override price" ticked on this row, and the
         *  price typed. The price list is then not used for this item. */
        overridePrice: z.boolean().optional(),
        customPrice: z.string().optional().or(z.literal('')),
        // Also client-only. The combobox shows a label, not an id, and it
        // has no way to look one up from an id alone — so without this a
        // restored draft kept its itemId but rendered an empty picker, and
        // the item looked lost. Stripped server-side by the DTO whitelist.
        itemLabel: z.string().optional(),
        // Client-only, item 29, for the same reason as itemLabel: whether the
        // row offers a unit picker, and the label that picker shows, have to
        // survive a draft round trip. Never sent — the create action picks
        // the fields it sends.
        isSerialTracked: z.boolean().optional(),
        serialNumberLabel: z.string().optional(),
      })
    )
    .min(1, 'At least one item is required'),
  itemDescription: z.string().max(500).optional(),
  // 2026-09-18 client request — captured at intake so the applicant and the
  // branch both see the real DP/monthly/total-payable numbers before
  // submission, not just the raw item price. Both optional: an application
  // can still be raised with no term chosen yet.
  priceUseTypeId: z.string().optional().or(z.literal('')),
  financingTermId: z.string().optional().or(z.literal('')),
  // Plain string, like every other free-text field on this form (not a zod
  // transform to number) — keeping the field's TS type a string end-to-end
  // avoids a useForm generic split just for this one input. The backend DTO
  // has @Type(() => Number), which class-transformer applies before
  // validation runs, so a numeric string round-trips through the API layer
  // as a real number; NewCreditApplicationForm normalizes '' to
  // undefined before submit (an empty string would otherwise coerce to 0,
  // not "no down payment").
  downPayment: z.string().optional().or(z.literal('')),
  // Docket NIG #116 — why an item's price was overridden on this form (the
  // checkout's list of reasons) and the note with it. Asked only while an
  // item carries an overridePrice.
  overrideReasonId: z.string().optional().or(z.literal('')),
  overrideNote: z.string().max(1000).optional(),
  // Client-only, like estimatedPrice above, and stripped the same way. The
  // item total as actually RESOLVED under the chosen Price Use — not the
  // flat catalog price — mirrored out of CreditApplicationFinancingFields
  // so refineDownPayment below can check the floor against the very number
  // the form is showing. Summing items[].estimatedPrice instead would use
  // the flat price and compute a floor off a different total (a real item
  // in the catalog differs by PHP 4,009 between the two).
  resolvedItemTotal: z.number().optional(),
  // Also client-only. Set when the rate card prices every item for the chosen
  // term: the down payment is then the sum of the card's own down payments,
  // fixed (PR #199 review — the card's monthly is calculated from exactly
  // that amount). Checked instead of the usual any-amount-above-0 rule while set.
  downPaymentFixed: z.number().optional(),
  // Docket NIG #105 — the monthly installment typed on an application with an
  // override price.
  manualMonthlyInstallment: z.string().optional().or(z.literal('')),
  // Client-only, like resolvedItemTotal: whether the monthly box is offered
  // (a price is overridden, a term is chosen, the Price Use allows typed
  // terms) and the chosen term's months, for refineOverridePrice below.
  typedMonthlyOffered: z.boolean().optional(),
  termMonths: z.number().optional(),
})

/**
 * Scenario 64 item 27 (client, 2026-09-30): PROPOSED PURCHASE AND INSTALLMENT
 * and PAPER RECORD AND CREDIT DECISION are **not optional**.
 *
 * Applied on create only. The edit schema stays a `.partial()` — the Edit
 * modal exposes items and terms alone, and demanding the paper record there
 * would make every existing draft uneditable.
 *
 * What is deliberately NOT required, because no one can type it at intake:
 *
 * - **Amount financed, monthly installment, total price** — derived by
 *   `resolveFinancing()` from the term, the price list and the down payment.
 * - **Item summary** — the items themselves, already required above.
 * - **Final decision, decision date, CIC/CICS name** — a decision is
 *   `decideItems()`, made later and by a Business Owner. `transcribedById`
 *   is stamped by the server.
 * - **Reason if disapproved** — only exists on a decline.
 * - **Linked invoice ID, installment account ID** — the mockup itself marks
 *   both "after posting".
 */
export function refinePurchaseAndPaperRecord(
  data: {
    priceUseTypeId?: string
    financingTermId?: string
    lcp?: string
    downPaymentCollection?: string
    firstDueDate?: string
    ppdRebate?: string
    paperFormConfirmed?: boolean
    applicantIsUnitUser?: string
  },
  ctx: z.RefinementCtx
) {
  const required: [keyof typeof data, string][] = [
    ['priceUseTypeId', 'Price Use is required'],
    ['financingTermId', 'Financing term is required'],
    ['lcp', 'LCP is required'],
    ['downPaymentCollection', 'Down payment collection is required'],
    // FMI — the first monthly installment. Pre-filled from the schedule, so
    // it is only ever empty when no term is picked yet.
    ['firstDueDate', 'FMI date is required'],
    // The PPD rebate is deliberately NOT required (client, 2026-10-15): the
    // paper form need not show one. Blank is stored as no rebate, which is
    // what the detail page shows as "—".
  ]
  for (const [field, message] of required) {
    if (!String(data[field] ?? '').trim()) {
      ctx.addIssue({ code: 'custom', path: [field], message })
    }
  }

  if (!data.paperFormConfirmed) {
    ctx.addIssue({
      code: 'custom',
      path: ['paperFormConfirmed'],
      message: 'Confirm the paper form is complete and signed',
    })
  }
  if (!data.applicantIsUnitUser) {
    ctx.addIssue({
      code: 'custom',
      path: ['applicantIsUnitUser'],
      message: 'Answer whether the applicant is the unit user',
    })
  }
}

/** Mirrors CreditApplicationService.resolveFinancing()'s own rules so a bad
 * down payment is caught under the field, at the moment it is typed, rather
 * than coming back as a generic banner after submit.
 *
 * These only apply once a financing term is chosen, which is exactly when the
 * server starts enforcing them — an application can still be raised with no
 * term yet. There is no percentage floor (client, 2026-10-20: "can be below
 * the required but never 0"): any amount above 0, as at checkout. */
export function refineDownPayment(
  data: {
    financingTermId?: string
    downPayment?: string
    resolvedItemTotal?: number
    downPaymentFixed?: number
    items?: { priceOverridden?: boolean; overridePrice?: boolean }[]
    applicantCustomerType?: string
  },
  ctx: z.RefinementCtx
) {
  if (!data.financingTermId) return

  // Nov UAT — an item whose price was overridden at the till (one is enough,
  // of any number) lets the down payment be 0. The price was negotiated, so
  // the rate card's own figure no longer binds either: the amount is the
  // cashier's to set, up to the item total. Docket #48 — a business applicant
  // (private or government/institutional) gets the same without an override,
  // as at checkout. The server applies both.
  const zeroDownAllowed =
    data.items?.some((i) => i?.priceOverridden === true || i?.overridePrice === true) === true ||
    data.applicantCustomerType === 'business'

  const raw = data.downPayment?.trim()
  if (!raw) {
    ctx.addIssue({
      code: 'custom',
      path: ['downPayment'],
      message: 'Down payment is required once a term is selected',
    })
    return
  }

  const downPayment = Number(raw)
  if (Number.isNaN(downPayment)) {
    ctx.addIssue({ code: 'custom', path: ['downPayment'], message: 'Enter a valid amount' })
    return
  }

  // The rate card's own figure for this term — not a minimum, the amount.
  // (Not held to it once an item's price was overridden, or for a business
  // applicant — see above.)
  if (data.downPaymentFixed != null && !zeroDownAllowed) {
    if (Math.abs(downPayment - data.downPaymentFixed) > 0.005) {
      ctx.addIssue({
        code: 'custom',
        path: ['downPayment'],
        message: `The down payment is fixed by the price list at ${pesos(data.downPaymentFixed)} for this term`,
      })
    }
    return
  }

  // A down payment is always collected; how small it is, is the approver's
  // call. Never 0 — unless an item's price was overridden or the applicant is
  // a business (above).
  if (downPayment < 0 || (downPayment === 0 && !zeroDownAllowed)) {
    ctx.addIssue({
      code: 'custom',
      path: ['downPayment'],
      message: zeroDownAllowed
        ? 'Down payment cannot be negative'
        : 'Down payment must be more than 0 — it can only be 0 when an item has a price override, or the applicant is an institution',
    })
    return
  }

  // No resolved total yet (prices still loading) — the server still has the
  // final say, so don't invent a ceiling from a number we don't have.
  const total = data.resolvedItemTotal ?? 0
  if (total <= 0) return

  if (downPayment > total) {
    ctx.addIssue({
      code: 'custom',
      path: ['downPayment'],
      message: `Down payment cannot exceed the item total (${pesos(total)})`,
    })
  }
}

/** Docket NIG #105 — the override price and the typed monthly. Mirrors
 * CreditApplicationService.resolveTypedFinancing(), which has the final say. */
export function refineOverridePrice(
  data: {
    items?: { overridePrice?: boolean; customPrice?: string }[]
    downPayment?: string
    manualMonthlyInstallment?: string
    typedMonthlyOffered?: boolean
    termMonths?: number
    resolvedItemTotal?: number
  },
  ctx: z.RefinementCtx
) {
  const money = /^\d+(\.\d{1,2})?$/
  ;(data.items ?? []).forEach((item, index) => {
    if (!item?.overridePrice) return
    const raw = (item.customPrice ?? '').trim()
    if (!money.test(raw)) {
      ctx.addIssue({
        code: 'custom',
        path: ['items', index, 'customPrice'],
        message: raw ? 'Enter a valid amount, to the centavo at most' : 'Enter the price',
      })
    }
  })

  if (!data.typedMonthlyOffered) return
  const raw = (data.manualMonthlyInstallment ?? '').trim()
  const monthlyIssue = (message: string) =>
    ctx.addIssue({ code: 'custom', path: ['manualMonthlyInstallment'], message })
  if (!money.test(raw) || Number(raw) <= 0) {
    monthlyIssue(raw ? 'Enter an amount above 0' : 'Enter the monthly installment')
    return
  }

  const total = data.resolvedItemTotal ?? 0
  const downPayment = Number((data.downPayment ?? '').trim() || 0)
  if (total <= 0 || !data.termMonths) return
  if (downPayment >= total) {
    ctx.addIssue({
      code: 'custom',
      path: ['downPayment'],
      message: `Down payment must be less than the total price (${pesos(total)})`,
    })
    return
  }
  const cents = (n: number) => Math.round(n * 100)
  const collected = cents(downPayment) + cents(Number(raw)) * data.termMonths
  if (collected < cents(total)) {
    monthlyIssue(
      `Down payment plus ${data.termMonths} months is ${pesos(collected / 100)}, less than the ${pesos(total)} price`
    )
  }
}

function pesos(n: number): string {
  return `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export const CreateCreditApplicationFormSchema = CreateCreditApplicationBaseSchema.superRefine(
  (data, ctx) => {
    // A co-maker on a credit application is identified by first name, last
    // name and relationship, plus a contact number (client request,
    // 2026-09-24 — Scenario 64). The number is not a nicety: a co-maker
    // exists to be reachable when the account goes bad, and CoMaker
    // .contactNumber is NOT NULL in the schema, so leaving it blank was
    // writing an empty string into a required column rather than failing.
    // Email stays optional.
    // A co-maker's rules live with its Related People row now: that row
    // needs a first name, a contact number and a relationship.
    //
    // What stood here was a second set of rules keyed on the top-level
    // `coMakerId`, from when the co-maker had a section of its own. It
    // outlived that section by a few hours and broke every application
    // carrying a co-maker: handleFormSubmit resolves the row to a real
    // CoMaker id and puts it in `coMakerId`, the server action re-validates
    // the payload against this very schema, the "existing co-maker" branch
    // fired, and it demanded a `coMakerContactNumber` the form no longer
    // captures anywhere.
    //
    // The same failure Part 4 hit on 2026-09-28, for the same underlying
    // reason: a field that means one thing to the form and another to the
    // schema that re-checks the form's own output.

    // Scenario 64 item 27 — a character reference row is all-or-nothing.
    // Nothing forces a row to exist (the minimum is "subject to NIG policy",
    // unstated), but a half-filled one is worse than none: a name with no
    // number cannot be called, and the backend requires the number whenever
    // a row is sent at all, so a partial row would 400 on submit rather than
    // here.
    ;(data.references ?? []).forEach((ref, index) => {
      const name = (ref?.name ?? '').trim()
      const mobile = (ref?.mobileNumber ?? '').trim()
      const relationship = (ref?.relationship ?? '').trim()
      const anyFilled = !!name || !!mobile || !!relationship
      if (!anyFilled) return
      if (!name) {
        ctx.addIssue({
          code: 'custom',
          path: ['references', index, 'name'],
          message: 'Name is required',
        })
      }
      if (!mobile) {
        ctx.addIssue({
          code: 'custom',
          path: ['references', index, 'mobileNumber'],
          message: 'Mobile number is required',
        })
      }
    })

    // Scenario 64 item 27 — a related-person row needs a role and a first
    // name. The mobile deliberately does not: the paper form offers "Father
    // mobile / unavailable", so a name with no number is a complete answer
    // here, unlike a character reference.
    //
    // Duplicate roles are caught here as well as on the backend. The unique
    // (application, role) index means a second "father" cannot be stored,
    // and the API answers 400 — but pointing at the offending row is far
    // more use than a banner above the form.
    const seenRoles = new Set<string>()
    ;(data.relatedPeople ?? []).forEach((person, index) => {
      const role = person?.role ?? ''
      const firstName = (person?.firstName ?? '').trim()
      const lastName = (person?.lastName ?? '').trim()
      const mobile = (person?.mobileNumber ?? '').trim()
      // The role deliberately does not count towards "filled": the first row
      // arrives pre-set to Co-maker, and a row nobody typed into is still an
      // empty row that gets dropped on submit, not a co-maker with missing
      // details.
      const anyFilled =
        !!firstName || !!lastName || !!mobile || !!(person?.relationship ?? '').trim()
      if (!anyFilled) return
      if (!role) {
        ctx.addIssue({
          code: 'custom',
          path: ['relatedPeople', index, 'role'],
          message: 'Pick who this is',
        })
      } else if (seenRoles.has(role)) {
        ctx.addIssue({
          code: 'custom',
          path: ['relatedPeople', index, 'role'],
          message: `Only one ${role} can be recorded`,
        })
      } else {
        seenRoles.add(role)
      }
      if (!firstName) {
        ctx.addIssue({
          code: 'custom',
          path: ['relatedPeople', index, 'firstName'],
          message: 'First name is required',
        })
      }
      // Required on every row (client, 2026-09-30). This overrides the paper
      // form's own "Father mobile / unavailable" option, which the first
      // build honoured — a related person is recorded to be called, and one
      // nobody can reach is not worth the row.
      if (!mobile) {
        ctx.addIssue({
          code: 'custom',
          path: ['relatedPeople', index, 'mobileNumber'],
          message: 'Contact number is required',
        })
      }
      // A co-maker also needs a relationship; the other three roles already
      // are one.
      if (role === 'co_maker') {
        if (!(person?.relationship ?? '').trim()) {
          ctx.addIssue({
            code: 'custom',
            path: ['relatedPeople', index, 'relationship'],
            message: 'Relationship is required for a co-maker',
          })
        }
      }
    })

    refineDownPayment(data, ctx)
    refineOverridePrice(data, ctx)
    refinePurchaseAndPaperRecord(data, ctx)
    refineOverrideReason(data, ctx)
  }
)
export type CreateCreditApplicationFormValues = z.infer<typeof CreateCreditApplicationBaseSchema>

// Editing a draft only ever touches item/notes today (see
// CreditApplicationDetail's "Edit" action) — applicant/co-maker/branch
// aren't exposed for edit, but the backend's PATCH accepts any subset via
// PartialType(CreateCreditApplicationDto), so this stays a full .partial()
// off the base (pre-refinement) schema.
// .superRefine, not a bare .partial(): the Edit modal exposes the financing
// fields too, so a draft edited down to a 1% down payment would otherwise
// sail past the form and be rejected by the server instead.
export const UpdateCreditApplicationFormSchema =
  CreateCreditApplicationBaseSchema.partial().superRefine((data, ctx) => {
    refineDownPayment(data, ctx)
    refineOverridePrice(data, ctx)
    refineOverrideReason(data, ctx)
  })

/** Docket NIG #116 — a price typed on the application (Docket NIG #105's
 * override price) needs a reason and a note, as checkout's override does. The
 * server asks the same. */
export function refineOverrideReason(
  data: {
    items?: { overridePrice?: boolean; customPrice?: string }[]
    overrideReasonId?: string
    overrideNote?: string
  },
  ctx: z.RefinementCtx
) {
  if (!data.items?.some((i) => i?.overridePrice === true && !!i.customPrice)) return
  if (!data.overrideReasonId) {
    ctx.addIssue({
      code: 'custom',
      path: ['overrideReasonId'],
      message: 'Choose why the price was changed.',
    })
  }
  if (!data.overrideNote?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['overrideNote'],
      message: 'Write a short note about the price change.',
    })
  }
}
export type UpdateCreditApplicationFormValues = z.infer<typeof UpdateCreditApplicationFormSchema>

export const CancelCreditApplicationFormSchema = z.object({
  reason: z.string().min(1, 'Reason is required').max(500),
})
export type CancelCreditApplicationFormValues = z.infer<typeof CancelCreditApplicationFormSchema>

// Scenario 29 POS-02 — replaces the old whole-application decline. Every
// item on the application must appear in exactly one of the two lists.
export const DecideCreditApplicationItemsFormSchema = z.object({
  approveItemIds: z.array(z.string()),
  declineItemIds: z.array(z.string()),
  declineReason: z.string().max(500).optional(),
})
export type DecideCreditApplicationItemsFormValues = z.infer<
  typeof DecideCreditApplicationItemsFormSchema
>

export const AttachCreditApplicationDocumentFormSchema = z.object({
  fileId: z.string().min(1, 'File is required'),
  documentType: CreditApplicationDocumentTypeSchema,
})
export type AttachCreditApplicationDocumentFormValues = z.infer<
  typeof AttachCreditApplicationDocumentFormSchema
>

export interface CreditApplicationCustomerLite {
  id: string
  name: string
  customerCode: string
  phone?: string | null
  email?: string | null
  /** Scenario 64 item 27 — the mockup's CUSTOMER PROFILE block, returned so
   *  a reviewer can read the application without opening the customer
   *  elsewhere. All null for anyone captured before these fields existed. */
  altPhone?: string | null
  birthday?: string | null
  civilStatus?: string | null
  gender?: string | null
  facebookName?: string | null
  customerType?: 'individual' | 'self_employed' | 'business' | 'employee' | null
  companyName?: string | null
  address?: string | null
  barangayCode?: string | null
  homeAddress?: string | null
  homeBarangayCode?: string | null
}

export interface CreditApplicationCoMakerLite {
  id: string
  name: string
  relationship: string
  contactNumber: string
  email?: string | null
}

export interface CreditApplicationBranchLite {
  id: string
  name: string
  code?: string | null
}

export interface CreditApplicationItemLite {
  id: string
  name: string
  sku?: string | null
  modelNumber?: string | null
  sellingPrice?: number | null
  /** Scenario 64 item 29 — the edit form offers a unit only for a serial item. */
  isSerialTracked?: boolean
}

export interface CreditApplicationItemLine {
  id: string
  itemId: string
  /** Scenario 64 item 28 — the physical unit the cashier had picked at the
   *  till when this application was raised from a cart. A preference, not a
   *  hold: the till re-checks `status === 'in_stock'` before reusing it, and
   *  asks for a serial again when it is not. */
  serialNumberId?: string | null
  /** Nov UAT — the cart priced this item by override. One such item is what
   *  lets the application carry a ₱0 down payment. */
  priceOverridden?: boolean
  /** Docket NIG #105 — the price typed on the application; null when it was
   *  priced from the list. Prisma Decimal, so a string on the wire. */
  customPrice?: number | string | null
  /** Docket NIG #116 — who typed that price and when. */
  overrideById?: string | null
  overriddenAt?: string | null
  serialNumber?: {
    id: string
    serialNumber: string
    status: string
    currentWarehouseId?: string | null
  } | null
  item?: CreditApplicationItemLite | null
  requestedAmount: number
  status: CreditApplicationItemStatus
  decidedAt?: string | null
  decidedById?: string | null
}

export interface CreditApplication {
  id: string
  tenantId: string
  applicationNumber: string
  branchId: string
  branch: CreditApplicationBranchLite
  applicantCustomerId: string
  applicantCustomer: CreditApplicationCustomerLite
  coMakerId?: string | null
  coMaker?: CreditApplicationCoMakerLite | null
  items: CreditApplicationItemLine[]
  requestedAmount: number
  itemDescription?: string | null
  // 2026-09-18 — DP/terms captured at intake, all optional (an application
  // can still be raised with no term chosen). See
  // CreditApplicationService.resolveFinancing() for how these are computed.
  priceUseTypeId?: string | null
  priceUseType?: { id: string; name: string } | null
  /** Docket NIG #116 — why an item's price was overridden on the application. */
  overrideReason?: { id: string; name: string } | null
  overrideNote?: string | null
  financingTermId?: string | null
  financingTerm?: { id: string; termMonths: number; factorRate: number } | null
  downPayment?: number | null
  amountFinanced?: number | null
  monthlyInstallment?: number | null
  /** Docket NIG #105 — set when the monthly above was typed, not calculated. */
  manualMonthlyInstallment?: number | string | null
  totalPayable?: number | null
  status: CreditApplicationStatus
  /** Scenario 64 item 27 — character references transcribed from the paper
   * form, ordered by their row on it. Empty array when none were recorded. */
  references?: {
    id: string
    position: number
    name: string
    relationship: string
    mobileNumber: string
  }[]
  /** Scenario 64 item 27 — the mockup's RELATED PEOPLE block, one row per
   * person. At most one of each role. `mobileNumber` is nullable on purpose:
   * the paper form offers "Father mobile / unavailable", so a blank is a
   * recorded answer rather than missing data. */
  relatedPeople?: {
    id: string
    role: 'spouse' | 'father' | 'mother'
    firstName: string
    lastName?: string | null
    mobileNumber?: string | null
  }[]
  /** Scenario 64 item 27 — PROPOSED PURCHASE AND INSTALLMENT, transcribed
   * from the paper form. `lcp` is the List Cash Price (the client's AR aging
   * file: "AF = LCP − Down payment"). It is pre-filled from the resolved
   * price and stored as recorded; the derived figures above come from the
   * price list and the rate card, never from what was typed here. */
  lcp?: number | null
  downPaymentCollection?: 'online' | 'branch' | 'delivery' | null
  firstDueDate?: string | null
  ppdRebate?: number | null
  /** The applicant's current address as given on THIS application. It is not
   * written back to the customer. Null on applications raised before it was
   * kept — show the customer's own address for those. */
  applicantAddress?: string | null
  applicantBarangayCode?: string | null
  /** Scenario 64 item 27 — PAPER RECORD. The credit decision itself is not
   * here; it stays with decideItems(). `applicantIsUnitUser` is tri-state —
   * null means the question was never asked, which is not the same as "no". */
  paperFormConfirmed?: boolean | null
  applicantIsUnitUser?: boolean | null
  transcribedById?: string | null
  transcribedAt?: string | null
  /** Scenario 64 item 27 — set by checkout when the sale it backed produced
   *  exactly one installment account. Null for a multi-term sale, where no
   *  single account is "the" one; posTransactionId still links the sale. */
  installmentAccountId?: string | null
  installmentAccount?: { id: string; accountNumber: string } | null
  /** Scenario 64 Part 6 — list-only. Whether an `applicant_id` document is
   * on file, so the queue can mark an approval as "ID pending" without
   * fetching every row's attachments. Set by findAll() alone; the detail
   * endpoint omits it and derives the same thing from the documents it
   * loads separately, hence optional. */
  hasApplicantId?: boolean
  createdById: string
  submittedAt?: string | null
  submittedById?: string | null
  investigatingAt?: string | null
  investigatingById?: string | null
  investigation?: CreditInvestigation | null
  approvedAt?: string | null
  approvedById?: string | null
  declinedAt?: string | null
  declinedById?: string | null
  declineReason?: string | null
  cancelledAt?: string | null
  cancelledById?: string | null
  cancelReason?: string | null
  // Scenario 17 Part 6 — set once an approved application is consumed by a
  // POS installment checkout; null while it's still available for one.
  posTransactionId?: string | null
  posTransaction?: {
    id: string
    transactionNumber: string
    salesInvoiceNumber?: string | null
  } | null
  createdAt: string
  updatedAt: string
}

export interface CreditApplicationDocument {
  id: string
  creditApplicationId: string
  documentType: CreditApplicationDocumentType
  fileId: string
  uploadedById: string
  uploadedAt: string
  file: {
    id: string
    originalName: string
    mimeType: string
    size: number
    uploadedAt: string
  }
}

export interface CreditApplicationListResponse {
  data: CreditApplication[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface PromissoryNoteScheduleLine {
  lineNumber: number
  dueDate: string
  amount: number
}

export interface PromissoryNote {
  id: string
  creditApplicationId: string
  releaseFormRequestId: string
  /** Per-line installment financing (2026-08-06) — one note per cart line,
   * matching the line's own index in the originating sale's `lines[]`. */
  lineIndex: number
  financingTermId: string
  termMonths: number
  factorRate: number
  totalAmount: number
  downPayment: number
  amountFinanced: number
  totalPayable: number
  monthlyInstallment: number
  scheduleLines: PromissoryNoteScheduleLine[]
  generatedAt: string
  generatedById: string
  signedAt?: string | null
  signedById?: string | null
  createdAt: string
  updatedAt: string
}
