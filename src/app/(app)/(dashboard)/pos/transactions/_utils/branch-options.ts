import type { Branch } from '../../_actions/pos-actions'
import type { SearchableSelectOption } from '@/src/components/ui/SearchableSelect'
import { isCaravanEnded } from '@/src/schema/inventory/warehouses'
import { caravanLabel } from '@/src/libs/format/locationLabel'

/**
 * The Transactions list's one Branch filter: real branches and caravans in a
 * single searchable list, nothing picked meaning every sale in scope.
 * NIG (Dec 2026): "Caravan sales should be separated from branch." So a
 * branch means its own sales only, and Mabini no longer brings in Maasin
 * Caravan, which is its own option.
 */

/** What the Branch filter's pick asks the backend for. */
export function locationQuery(pick: string, branches: Branch[]): Record<string, string> {
  if (!pick) return {}
  const isCaravan = branches.some((b) => b.id === pick && b.isTemporary)
  return isCaravan ? { caravanId: pick } : { branchId: pick, caravanScope: 'branch_only' }
}

/**
 * Caravans as Branch options. Every caravan stays pickable after its end date
 * and after head office closes it: its paper invoices often reach the office
 * late, and a clerk still has to pull up just that caravan's sales. Running
 * ones on top, then the ended ones, each newest first, so recent events stay
 * in reach as the list grows; type to find an older one.
 */
function caravanOptions(caravans: Branch[]): SearchableSelectOption[] {
  return [...caravans]
    .sort(
      (a, b) =>
        Number(isCaravanEnded(a)) - Number(isCaravanEnded(b)) ||
        (b.startDate ?? '').localeCompare(a.startDate ?? '')
    )
    .map((b) => ({
      value: b.id,
      // By its event ("Maasin Caravan"), short enough for the filter box.
      // The list's Branch column keeps the full "Tirador Covered Gym — …".
      label: caravanLabel(b),
      // Ended ones under their own heading rather than a tag beside the
      // name, so a long event name has the whole row.
      group: isCaravanEnded(b) ? 'Ended caravans' : 'Caravans',
    }))
}

const branchOption = (b: Branch): SearchableSelectOption => ({
  value: b.id,
  label: b.name,
  group: 'Branches',
})

/**
 * The Branch filter's options. `ownBranchId` is a branch-assigned user's own
 * branch: they get it and the caravans it hosted. Someone assigned to a
 * caravan itself gets that caravan alone. Everyone else gets every branch,
 * then every caravan.
 */
export function transactionLocationOptions(
  branches: Branch[],
  ownBranchId: string | null
): SearchableSelectOption[] {
  const own = ownBranchId ? branches.find((b) => b.id === ownBranchId) : undefined
  if (own?.isTemporary) return caravanOptions([own])
  if (own) {
    const hosted = branches.filter((b) => b.isTemporary && b.hostBranchId === own.id)
    return [branchOption(own), ...caravanOptions(hosted)]
  }
  return [
    ...branches.filter((b) => !b.isTemporary).map(branchOption),
    ...caravanOptions(branches.filter((b) => b.isTemporary)),
  ]
}
