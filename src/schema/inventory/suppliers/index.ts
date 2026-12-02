import { z } from 'zod'

export const SUPPLIER_ONBOARDING_STATUSES = ['pending', 'in_review', 'approved', 'blocked'] as const
export const SUPPLIER_STATUSES = ['active', 'inactive', 'blacklisted'] as const

// Major suppliers sell us stock and go through Purchase Order → Receiving →
// Supplier Invoice. Minor suppliers (rent, electricity, water, fuel…) are paid
// straight from Expenses with no invoice, so the Expense form drops Item, SI,
// Qty and Unit Price for them.
export const SUPPLIER_TIERS = ['MAJOR', 'MINOR'] as const

// Scenario 33 — merged in from the retired Vendor model. Lets a Supplier
// row stand in for any AP payee, not just an inventory supplier.
export const SUPPLIER_TYPES = [
  'SUPPLIER',
  'CONTRACTOR',
  'CONSULTANT',
  'OFFICER',
  'EMPLOYEE',
  'CONSTRUCTION',
  'FOUNDER',
  'OTHER',
] as const

// Whether this supplier charges VAT on what it sells us, and so whether
// receiving from it generates claimable Input VAT at the flat 12%. Not
// every supplier is VAT-registered — a non-VAT one quotes a flat price
// with no tax to back out, and the goods are carried at that full price.
export const SUPPLIER_INPUT_VAT_TYPES = ['pct_12', 'none'] as const

// Scenario 69 Part G — whether and how the supplier charges VAT. It sets the
// input VAT code its purchases start on, and the server keeps the older flag
// above in step with it (VAT = 12%, everything else = none).
export const SUPPLIER_VAT_STATUSES = ['VAT', 'NON_VAT', 'EXEMPT', 'GOVERNMENT', 'PEZA'] as const

// The old none / 1% flag. The server keeps it in step with the tax code below
// (EWT-NONE = none, anything else = pct_1) so older readers still work; the
// supplier form edits the code, not this.
export const SUPPLIER_WITHHOLDING_TYPES = ['pct_1', 'none'] as const

// ─── Create / Update Supplier ─────────────────────────────────────────────────

export const SupplierBankAccountFormSchema = z.object({
  bankName: z.string().min(1, 'Bank name is required').max(100),
  accountNumber: z.string().min(1, 'Account number is required').max(50),
  accountName: z.string().max(150).optional(),
  isPrimary: z.boolean().optional(),
})

export const CreateSupplierFormSchema = z.object({
  code: z.string().min(1, 'Supplier code is required').max(30),
  name: z.string().min(1, 'Name is required').max(255),
  legalName: z.string().max(255).optional(),
  taxId: z.string().max(50).optional(),
  contactPerson: z.string().max(255).optional(),
  email: z
    .string()
    .email('Please provide a valid email address')
    .max(150)
    .optional()
    .or(z.literal('')),
  phone: z.string().max(50).optional(),
  address: z.string().max(500).optional(),
  paymentTerms: z.string().max(50).optional(),
  discountTerms: z.string().max(50).optional(),
  currency: z.string().max(3).optional(),
  bankAccounts: z.array(SupplierBankAccountFormSchema).max(20).optional(),
  creditLimit: z.number().min(0).optional(),
  onboardingStatus: z.enum(SUPPLIER_ONBOARDING_STATUSES).optional(),
  status: z.enum(SUPPLIER_STATUSES).optional(),
  notes: z.string().max(1000).optional(),
  type: z.enum(SUPPLIER_TYPES).optional(),
  tier: z.enum(SUPPLIER_TIERS).optional(),
  isServiceCenter: z.boolean().optional(),
  businessType: z.string().max(100).optional(),
  alphanumericTaxCode: z.string().max(50).optional(),
  taxRate: z.string().max(20).optional(),
  defaultInputVat: z.enum(SUPPLIER_INPUT_VAT_TYPES).optional(),
  vatStatus: z.enum(SUPPLIER_VAT_STATUSES).optional(),
  defaultWithholding: z.enum(SUPPLIER_WITHHOLDING_TYPES).optional(),
  // Scenario 69 Part D — the EWT tax code held back from this supplier
  // (EWT-GOODS-1 by default, EWT-RENT-5 for a lessor, EWT-NONE for none). The
  // rate comes from the tax code master on the document's own date.
  defaultWithholdingTaxCode: z.string().max(40).optional(),
  defaultPayableAccountId: z.string().optional(),
  defaultExpenseAccountId: z.string().optional(),
})

const CreateSupplierServerSchema = CreateSupplierFormSchema.extend({
  creditLimit: z.coerce.number().min(0).optional(),
})

export const UpdateSupplierFormSchema = CreateSupplierFormSchema.partial()
const UpdateSupplierServerSchema = CreateSupplierServerSchema.partial()

export { CreateSupplierServerSchema, UpdateSupplierServerSchema }

// ─── Response shapes ───────────────────────────────────────────────────────────

export const SupplierBankAccountSchema = z.object({
  id: z.string(),
  bankName: z.string(),
  accountNumber: z.string(),
  accountName: z.string().optional().nullable(),
  isPrimary: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const SupplierListItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  contactPerson: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  paymentTerms: z.string(),
  currency: z.string(),
  onboardingStatus: z.enum(SUPPLIER_ONBOARDING_STATUSES),
  status: z.enum(SUPPLIER_STATUSES),
  type: z.enum(SUPPLIER_TYPES),
  tier: z.enum(SUPPLIER_TIERS).optional(),
  // Repairs units for us — offered in the repair-provider pickers.
  isServiceCenter: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const SupplierDetailSchema = SupplierListItemSchema.extend({
  legalName: z.string().optional().nullable(),
  taxId: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  discountTerms: z.string().optional().nullable(),
  bankAccounts: z.array(SupplierBankAccountSchema),
  creditLimit: z.coerce.number().optional().nullable(),
  notes: z.string().optional().nullable(),
  deletedAt: z.string().optional().nullable(),
  businessType: z.string().optional().nullable(),
  alphanumericTaxCode: z.string().optional().nullable(),
  taxRate: z.string().optional().nullable(),
  defaultInputVat: z.enum(SUPPLIER_INPUT_VAT_TYPES).optional().nullable(),
  vatStatus: z.enum(SUPPLIER_VAT_STATUSES).optional().nullable(),
  defaultWithholding: z.enum(SUPPLIER_WITHHOLDING_TYPES).optional().nullable(),
  defaultWithholdingTaxCode: z.string().optional().nullable(),
  defaultPayableAccountId: z.string().optional().nullable(),
  defaultExpenseAccountId: z.string().optional().nullable(),
})

/** The directory's filter-pill counts (asked for with withCounts=true). Each
 * set is counted within the other filter and the search. */
export const SupplierListCountsSchema = z.object({
  status: z.object({
    all: z.number(),
    active: z.number(),
    inactive: z.number(),
    blacklisted: z.number(),
  }),
  tier: z.object({
    all: z.number(),
    major: z.number(),
    minor: z.number(),
  }),
})
export type SupplierListCounts = z.infer<typeof SupplierListCountsSchema>

export const PaginatedSupplierSchema = z.object({
  data: z.array(SupplierListItemSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    lastPage: z.number(),
    counts: SupplierListCountsSchema.optional(),
  }),
})

export type SupplierBankAccountFormValues = z.infer<typeof SupplierBankAccountFormSchema>
export type CreateSupplierFormValues = z.infer<typeof CreateSupplierFormSchema>
export type UpdateSupplierFormValues = z.infer<typeof UpdateSupplierFormSchema>
export type SupplierBankAccount = z.infer<typeof SupplierBankAccountSchema>
export type SupplierListItem = z.infer<typeof SupplierListItemSchema>
export type SupplierDetail = z.infer<typeof SupplierDetailSchema>
export type PaginatedSupplier = z.infer<typeof PaginatedSupplierSchema>
