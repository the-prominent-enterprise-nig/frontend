import { z } from 'zod'
import type { InstallmentAccountCategory, InstallmentLedger } from './types'

export type MemoKind = 'CM' | 'DM'

export type ArStatus =
  | 'repo'
  | 'remedial'
  | 'skip_trace'
  | 'restructure'
  | 'repair'
  | 'small_claims'

/** The labels an account carries beside its own status. */
export const AR_STATUS_LABELS: Record<ArStatus, string> = {
  repo: 'Repo',
  remedial: 'Remedial',
  skip_trace: 'Skip Trace',
  restructure: 'Restructured',
  repair: 'Repair',
  small_claims: 'Small Claims',
}

export type EditStatus = ArStatus | 'active' | 'closed' | 'write_off' | 'early_closed'

export interface MemoReason {
  code: string
  label: string
}

export interface AccountMemoRecord {
  id: string
  kind: MemoKind
  memoNumber: string
  memoDate: string
  reason: string | null
  amount: number
  lines: { particulars: string; amount: number }[]
}

export interface AccountAdjustmentContext {
  ledger: InstallmentLedger
  outstanding: number
  account: {
    status: 'active' | 'closed' | 'early_closed' | 'written_off'
    arStatus: ArStatus | null
    remarks: string | null
    collectorId: string | null
    category: InstallmentAccountCategory | null
    monthlyInstallment: number
    nextDueDate: string | null
  }
  nextMemoNumbers: Record<MemoKind, string>
  reasons: Record<MemoKind, MemoReason[]>
  memos: AccountMemoRecord[]
}

export interface SaveAccountAdjustmentInput {
  status: EditStatus
  collectorId?: string
  category?: InstallmentAccountCategory
  remarks?: string
  memo?: {
    kind: MemoKind
    memoDate: string
    reasonCode: string
    lines: { particulars: string; amount: number }[]
  }
  restructure?: { monthlyInstallment: number; firstDueDate: string; termMonths: number }
}

export const accountAdjustmentSchema = z
  .object({
    adjustment: z.enum(['none', 'CM', 'DM']),
    memoDate: z.string(),
    reasonCode: z.string(),
    lines: z.array(z.object({ particulars: z.string().max(200), amount: z.string() })),
    collectorId: z.string(),
    status: z.string(),
    category: z.string(),
    remarks: z.string().max(1000, 'Keep remarks under 1,000 characters'),
    monthlyInstallment: z.string(),
    firstDueDate: z.string(),
    termMonths: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.adjustment === 'none') return
    const issue = (path: string, message: string): void =>
      ctx.addIssue({ code: 'custom', path: [path], message })
    if (!v.memoDate) issue('memoDate', 'Memo date is required')
    if (!v.reasonCode) issue('reasonCode', 'Pick a reason')
    if (!v.lines.some((l) => Number(l.amount) > 0)) issue('lines', 'Enter at least one amount')
    if (v.lines.some((l) => Number(l.amount) < 0)) issue('lines', 'Amounts cannot be negative')
  })

export type AccountAdjustmentForm = z.infer<typeof accountAdjustmentSchema>

/** The memo's total, from the lines that carry an amount. */
export function memoTotal(lines: AccountAdjustmentForm['lines']): number {
  const total = lines.reduce((sum, l) => sum + Math.max(Number(l.amount) || 0, 0), 0)
  return Math.round(total * 100) / 100
}
