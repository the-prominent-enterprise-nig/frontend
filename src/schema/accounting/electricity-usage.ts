import { z } from 'zod'

// GET /expenses/electricity/usage — one row per electric account over a period,
// read off the recorded expenses. The figures are null where no bill was recorded.
export const ElectricityUsageRowSchema = z.object({
  accountId: z.string(),
  accountNumber: z.string(),
  branchId: z.string(),
  branchName: z.string(),
  kwh: z.number().nullable(),
  total: z.number().nullable(),
  ratePerKwh: z.number().nullable(),
  changePercent: z.number().nullable(),
})
export type ElectricityUsageRow = z.infer<typeof ElectricityUsageRowSchema>

export const ElectricityUsageResponseSchema = z.object({
  data: z.array(ElectricityUsageRowSchema),
})
export type ElectricityUsageResponse = z.infer<typeof ElectricityUsageResponseSchema>
