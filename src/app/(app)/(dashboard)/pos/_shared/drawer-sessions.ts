import type { PosSession } from '@/src/schema/pos'

/**
 * The sessions today's money can go into. A Late Entry session (past date
 * mode) is open too, but its drawer belongs to a past business date: only the
 * server files sales there, so no screen offers it for a sale, a refund or a
 * collection.
 */
export function drawerSessions(sessions: PosSession[] | null | undefined): PosSession[] {
  return (sessions ?? []).filter((s) => !s.lateEntryDate)
}
