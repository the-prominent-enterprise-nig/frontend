import { z } from 'zod'
import {
  CustomerAccountTypeEnum,
  CustomerSourceChannelEnum,
  CustomerStatusEnum,
  CustomerTypeEnum,
} from './types'

/** Selectable payment-terms options. COD and "Net N" values are parsed by
 * the backend's credit-eligibility check (assertCreditEligibility /
 * computeCreditWarnings) — the billing-cadence values (Monthly, Bi-Monthly,
 * etc.) have no automatic enforcement rule and are stored as-is. */
export const PAYMENT_TERMS_OPTIONS = [
  'COD',
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
  'Net 90',
  'Monthly',
  'Bi-Monthly',
  'Quarterly',
  'Semi-Annual',
  'Annual',
] as const

/** Selectable ID types for the ID & Consent capture — common Philippine
 * government-issued IDs. No fixed NIG-accepted-ID list was specified
 * anywhere in the scenario docs, so this is a reasonable default set; the
 * backend field itself just stores whatever string is sent (VARCHAR(50)),
 * so widening this list later is a frontend-only change. */
/** Docket #117 — where an individual's income comes from. Same values as the
 * backend's INCOME_SOURCES. */
export const INCOME_SOURCE_OPTIONS = [
  { value: 'business_owner', label: 'Business owner' },
  { value: 'employed', label: 'Employed' },
  { value: 'va', label: 'VA' },
] as const

/** Scenario 64 item 27 — "Civil status: Select" on the credit application
 *  mockup. These are the backend's MaritalStatus enum members exactly,
 *  capitalised as Prisma stores them, because the API rejects any other
 *  casing. The enum is shared with Employee rather than duplicated. */
export const CIVIL_STATUS_OPTIONS = ['Single', 'Married', 'Widowed', 'Separated'] as const
const CIVIL_STATUS_OPTIONS_ENUM = z.enum(CIVIL_STATUS_OPTIONS)

export const ID_TYPE_OPTIONS = [
  "Driver's License",
  'Passport',
  'UMID',
  'SSS ID',
  'PhilHealth ID',
  "Voter's ID",
  'Postal ID',
  'PRC ID',
  'TIN ID',
  'National ID (PhilSys)',
  'Company ID',
  'PWD ID',
] as const

export const CustomerBankAccountFormSchema = z.object({
  bankName: z.string().min(1, 'Bank name is required').max(100),
  accountNumber: z.string().min(1, 'Account number is required').max(50),
  accountName: z.string().max(150).optional().or(z.literal('')),
  isPrimary: z.boolean().optional(),
})
export type CustomerBankAccountFormValues = z.infer<typeof CustomerBankAccountFormSchema>

export const CoMakerFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  relationship: z.string().min(1, 'Relationship is required').max(100),
  contactNumber: z.string().min(1, 'Contact number is required').max(50),
  email: z.string().email('Invalid email').max(255).optional().or(z.literal('')),
})
export type CoMakerFormValues = z.infer<typeof CoMakerFormSchema>

export const createCustomerSchema = z.object({
  tenantId: z.string().optional(),
  customerCode: z.string().max(20).optional(),
  name: z.string().min(1, 'Name is required').max(255),
  // Real stored name parts (developer-requested 2026-08-27), sent
  // alongside the still-required `name` above — see CreateCustomerDto's
  // doc comment on the backend for why `name` stays the field every
  // existing reader displays.
  firstName: z.string().max(150).optional(),
  middleName: z.string().max(150).optional(),
  lastName: z.string().max(150).optional(),
  customerType: CustomerTypeEnum.optional(),
  companyName: z.string().max(255).optional().or(z.literal('')),
  businessCategory: z.enum(['private', 'government']).optional().or(z.literal('')),
  incomeSources: z.array(z.string()).optional(),
  employeeNumber: z.string().max(50).optional().or(z.literal('')),
  birthday: z.date().optional(),
  // Scenario 64 item 27 — the credit application mockup's CUSTOMER PROFILE
  // block, captured here rather than on the application itself so a
  // returning customer's application prefills from their profile.
  altPhone: z.string().max(50).optional().or(z.literal('')),
  civilStatus: CIVIL_STATUS_OPTIONS_ENUM.optional().or(z.literal('')),
  gender: z.enum(['M', 'F']).optional().or(z.literal('')),
  facebookName: z.string().max(255).optional().or(z.literal('')),
  taxId: z.string().max(50).optional().or(z.literal('')),
  isTaxExempt: z.boolean().optional(),
  taxExemptionRef: z.string().max(100).optional().or(z.literal('')),
  email: z.string().email('Invalid email').max(255).optional().or(z.literal('')),
  // Oct 29 UAT POS-04 — optional when creating a customer.
  phone: z.string().max(50).optional().or(z.literal('')),
  // The CURRENT address — see the Customer type for why it kept these
  // column names rather than being renamed.
  address: z.string().max(1000).optional().or(z.literal('')),
  barangayCode: z.string().max(20).optional().or(z.literal('')),
  town: z.string().max(100).optional().or(z.literal('')),
  province: z.string().max(100).optional().or(z.literal('')),
  homeAddress: z.string().max(1000).optional().or(z.literal('')),
  homeBarangayCode: z.string().max(20).optional().or(z.literal('')),
  paymentTerms: z.string().max(50).optional().or(z.literal('')),
  creditLimit: z.coerce.number().min(0).optional(),
  groupId: z.string().max(50).optional().or(z.literal('')),
  branchId: z.string().optional().or(z.literal('')),
  accountType: CustomerAccountTypeEnum.optional(),
  sourceChannel: CustomerSourceChannelEnum.optional(),
  status: CustomerStatusEnum.optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
  bankAccounts: z.array(CustomerBankAccountFormSchema).max(20).optional(),
  coMakers: z.array(CoMakerFormSchema).max(5).optional(),
  idType: z.string().max(50).optional().or(z.literal('')),
  idNumber: z.string().max(100).optional().or(z.literal('')),
  idDocumentFileId: z.string().optional().or(z.literal('')),
  consentGiven: z.boolean().optional(),
  consentGivenAt: z.date().optional(),
})
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>

export const updateCustomerSchema = createCustomerSchema.partial()
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>
