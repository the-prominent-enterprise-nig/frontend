import type { Branch } from '../../_actions/pos-actions'
import type { SearchableSelectOption } from '@/src/components/ui/SearchableSelect'
import { isCaravanEnded } from '@/src/schema/inventory/warehouses'
import { caravanLabel } from '@/src/libs/format/locationLabel'

/**
 * NIG (Dec 2026) — "Caravan sales should be separated from branch." Besides a
 * caravan's id, the Caravan filter takes one of these. A branch's own sales
 * are the default, so Branch = Mabini no longer brings in Maasin Caravan.
 */
export const CARAVAN_BRANCH_ONLY = ''
export const CARAVAN_ALL = 'all'
export const CARAVAN_ANY = 'caravans'

const SCOPE_OPTIONS: SearchableSelectOption[] = [
  { value: CARAVAN_BRANCH_ONLY, label: 'Branch only' },
  { value: CARAVAN_ALL, label: 'All', description: 'Branch + caravans' },
  { value: CARAVAN_ANY, label: 'All caravans' },
]

/** What the Caravan filter's pick asks the backend for. */
export function caravanQuery(pick: string): Record<string, string> {
  if (pick === CARAVAN_ALL) return {}
  if (pick === CARAVAN_BRANCH_ONLY) return { caravanScope: 'branch_only' }
  if (pick === CARAVAN_ANY) return { caravanScope: 'caravans' }
  return { caravanId: pick }
}

/** The Branch filter: the real branches only. Caravans have their own filter
 * beside it, since they pile up over time. */
export function transactionBranchOptions(branches: Branch[]): SearchableSelectOption[] {
  return [
    { value: '', label: 'All branches' },
    ...branches.filter((b) => !b.isTemporary).map((b) => ({ value: b.id, label: b.name })),
  ]
}

/**
 * The Caravan filter. Every caravan stays pickable after its end date and
 * after head office closes it — its paper invoices often reach the office
 * late, and a clerk still has to pull up just that caravan's sales — and an
 * ended one says so. Running ones on top, then the ended ones newest first,
 * so recent events stay in reach as the list grows; type to find an older one.
 *
 * `scopeBranchId` limits it the way the Branch filter limits the list: to the
 * caravans one branch hosted — the branch picked, or a branch-assigned user's
 * own — or, for someone assigned to a caravan itself, to that caravan alone
 * (no Branch only / All choices: there is no branch side to see).
 *
 * Shown to every role, not just a Sales Admin: a branch's own staff see the
 * caravans their branch hosted.
 */
export function transactionCaravanOptions(
  branches: Branch[],
  scopeBranchId: string | null
): SearchableSelectOption[] {
  const inScope = (b: Branch) =>
    !scopeBranchId || b.hostBranchId === scopeBranchId || b.id === scopeBranchId
  // Running caravans first, then the ended ones — each newest first.
  const caravans = branches
    .filter((b) => b.isTemporary && inScope(b))
    .sort(
      (a, b) =>
        Number(isCaravanEnded(a)) - Number(isCaravanEnded(b)) ||
        (b.startDate ?? '').localeCompare(a.startDate ?? '')
    )
  const scopeIsCaravan = branches.some((b) => b.id === scopeBranchId && b.isTemporary)
  return [
    ...(scopeIsCaravan ? [] : SCOPE_OPTIONS),
    ...caravans.map((b) => ({
      value: b.id,
      // By its event ("Maasin Caravan"), short enough for the filter box —
      // the list's Branch column keeps the full "Tirador Covered Gym — …".
      label: caravanLabel(b),
      ...(isCaravanEnded(b) && { description: 'Ended' }),
    })),
  ]
}
