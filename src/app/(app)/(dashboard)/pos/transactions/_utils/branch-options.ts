import type { Branch } from '../../_actions/pos-actions'
import type { SearchableSelectOption } from '@/src/components/ui/SearchableSelect'
import { isCaravanEnded } from '@/src/schema/inventory/warehouses'
import { caravanLabel } from '@/src/libs/format/locationLabel'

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
 * own — or, for someone assigned to a caravan itself, to that caravan.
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
  return [
    { value: '', label: 'All caravans' },
    ...caravans.map((b) => ({
      value: b.id,
      // By its event ("Maasin Caravan"), short enough for the filter box —
      // the list's Branch column keeps the full "Tirador Covered Gym — …".
      label: caravanLabel(b),
      ...(isCaravanEnded(b) && { description: 'Ended' }),
    })),
  ]
}
