import type { Account } from '@/src/libs/data/AccountingData'
import type { SearchableSelectOption } from '@/src/components/ui/SearchableSelect'

type ChartAccount = Account & { parentAccountId?: string | null; visibility?: boolean }

export interface CreditAccounts {
  /** What Credit entry lists: the chart's accounts, without its section headings. */
  accounts: SearchableSelectOption[]
  /** Each account's sub-accounts, by account id. None for an account that has
   * none — it is posted to directly. */
  subAccounts: Map<string, SearchableSelectOption[]>
  /** The account a postable account is listed under (itself, when it has no
   * sub-accounts), by its own id. */
  accountOf: Map<string, string>
}

/** The options call names a parent `parentAccountId`; older shapes say `parentId`. */
export function parentOf(account: Account): string | null {
  return (account as ChartAccount).parentAccountId ?? account.parentId ?? null
}

export function accountOptionLabel(account: Account): string {
  return account.number ? `${account.number} — ${account.name}` : account.name
}

/** Sub-headers the accountants want skipped in Credit entry, so the accounts
 * under them are listed on their own. 1-01-100 Accounts Receivable cannot be
 * posted to: a customer's aging account sits under 1-01-110 or 1-01-130. */
const SUB_HEADINGS = new Set(['1-01-100'])

/** A section of the chart (2-01-000 CURRENT LIABILITIES) or a sub-header in
 * SUB_HEADINGS, not an account in it. */
const isSection = (account: Account): boolean =>
  !!account.number && (account.number.endsWith('-000') || SUB_HEADINGS.has(account.number))

/** Splits the chart into accounts and the sub-accounts under each, the way the
 * Credit entry and Sub-account fields list them. Only an account with nothing
 * under it can be posted to, so a sub-account is always one of those. */
export function buildCreditAccounts(chart: Account[], excludeId?: string): CreditAccounts {
  const byId = new Map(chart.map((a) => [a.id, a]))
  const parents = new Set(chart.map(parentOf))
  const accounts = new Map<string, SearchableSelectOption>()
  const subAccounts = new Map<string, SearchableSelectOption[]>()
  const accountOf = new Map<string, string>()

  for (const leaf of chart) {
    if (parents.has(leaf.id) || leaf.id === excludeId) continue
    if ((leaf as ChartAccount).visibility === false) continue
    let top = leaf
    for (;;) {
      const parent = byId.get(parentOf(top) ?? '')
      if (!parent || isSection(parent)) break
      top = parent
    }
    accountOf.set(leaf.id, top.id)
    accounts.set(top.id, { value: top.id, label: accountOptionLabel(top) })
    if (top.id === leaf.id) continue
    const subs = subAccounts.get(top.id) ?? []
    subs.push({ value: leaf.id, label: accountOptionLabel(leaf) })
    subAccounts.set(top.id, subs)
  }
  const sorted = [...accounts.values()].sort((a, b) => a.label.localeCompare(b.label))
  return { accounts: sorted, subAccounts, accountOf }
}
