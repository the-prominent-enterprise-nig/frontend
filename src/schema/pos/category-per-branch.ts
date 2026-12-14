import { z } from 'zod'

/** Docket #125 — Category per Branch (/pos/reports/sales/category-per-branch)
 * and the past figures behind it (/pos/sales-category-figures). */

export const COMPARE_MODES = ['last_year', 'previous', 'custom', 'none'] as const
export type CompareMode = (typeof COMPARE_MODES)[number]

export type CategoryPerBranchParams = {
  startDate: string
  endDate: string
  regions?: string
  branchIds?: string
  compare: CompareMode
  compareStart?: string
  compareEnd?: string
}

/** The report's amount columns; the three totals are computed by the API. */
const AmountsSchema = z.object({
  appliance: z.number(),
  furniture3e: z.number(),
  furnitureNon3e: z.number(),
  furniture: z.number(),
  smallItems: z.number(),
  computer: z.number(),
  cellphone: z.number(),
  totalAtoD: z.number(),
  pacUnits: z.number(),
  pacPartsServices: z.number(),
  grandTotal: z.number(),
})
export type CategoryAmounts = z.infer<typeof AmountsSchema>
export type AmountKey = keyof CategoryAmounts

const SharesSchema = z.record(AmountsSchema.keyof(), z.number().nullable())

const PeriodSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string(),
  totalLabel: z.string(),
})

export const CategoryPerBranchSchema = z.object({
  period: PeriodSchema,
  comparison: PeriodSchema.extend({ mode: z.enum(COMPARE_MODES) }).nullable(),
  rows: z.array(
    z.object({
      branchId: z.string(),
      name: z.string(),
      amounts: AmountsSchema,
      share: z.number().nullable(),
      source: z.enum(['system', 'entered', 'mixed']),
    })
  ),
  total: AmountsSchema,
  contribution: SharesSchema,
  /** Null with no comparison, or one not every branch has figures for. */
  comparisonTotal: AmountsSchema.nullable(),
  comparisonContribution: SharesSchema.nullable(),
  difference: AmountsSchema.nullable(),
  growth: z.number().nullable(),
  topBranch: z.object({ name: z.string(), total: z.number(), share: z.number() }).nullable(),
  /** 'YYYY-MM' of the report period read from entered figures. */
  enteredMonths: z.array(z.string()),
  missing: z.array(
    z.object({
      scope: z.enum(['period', 'comparison']),
      branchId: z.string(),
      branch: z.string(),
      months: z.array(z.string()),
      reason: z.enum(['no_data', 'partial_month']),
    })
  ),
})
export type CategoryPerBranch = z.infer<typeof CategoryPerBranchSchema>
export type CategoryShares = z.infer<typeof SharesSchema>
export type MissingFigures = CategoryPerBranch['missing'][number]

export const FIGURE_CATEGORIES = [
  'appliance',
  'furniture_3e',
  'furniture_non_3e',
  'small_items',
  'it_computer',
  'it_cellphone',
  'pac_units',
  'pac_parts_services',
] as const
export type FigureCategory = (typeof FIGURE_CATEGORIES)[number]

export const CategoryFigureYearSchema = z.object({
  year: z.number(),
  branches: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      region: z.string().nullable(),
      /** False for a closed branch: it may still have sold in a past month. */
      isActive: z.boolean(),
    })
  ),
  figures: z.array(
    z.object({
      branchId: z.string(),
      month: z.number(),
      category: z.enum(FIGURE_CATEGORIES),
      amount: z.number(),
    })
  ),
  /** Branch-months the system has its own sales for. */
  systemMonths: z.array(z.object({ branchId: z.string(), month: z.number() })),
})
export type CategoryFigureYear = z.infer<typeof CategoryFigureYearSchema>
export type FigureBranch = CategoryFigureYear['branches'][number]

const MAX_AMOUNT = 9_999_999_999

export const SaveCategoryFiguresSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  entries: z
    .array(
      z.object({
        branchId: z.string().min(1),
        month: z.number().int().min(1).max(12),
        category: z.enum(FIGURE_CATEGORIES),
        amount: z
          .number()
          .min(-MAX_AMOUNT, 'An amount is too large')
          .max(MAX_AMOUNT, 'An amount is too large')
          .nullable(),
      })
    )
    .max(6000),
})
export type FigureEntry = z.infer<typeof SaveCategoryFiguresSchema>['entries'][number]

/** The grid's form: one cell per branch, month and category (see `cellKey`),
 * each the plain number typed ('' = nothing entered). */
export const FiguresFormSchema = z.object({
  cells: z.record(
    z.string(),
    z.string().refine((v) => v === '' || Number.isFinite(Number(v)), {
      message: 'Enter an amount, or leave it blank',
    })
  ),
})
export type FiguresForm = z.infer<typeof FiguresFormSchema>
