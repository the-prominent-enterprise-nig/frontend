import { z } from 'zod'

/** Head Office's Turn ON Past date form. The server re-checks every rule
 * (past date only, locked period, one open per branch). */
export const turnOnPastDateSchema = z.object({
  branchId: z.string().min(1, 'Choose the branch'),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the business date'),
  remarks: z.string().trim().min(3, 'Enter the reason for the past date'),
})

export type TurnOnPastDateForm = z.infer<typeof turnOnPastDateSchema>
