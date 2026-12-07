import { locationLabel } from '@/src/libs/format/locationLabel'

type FilterWarehouse = {
  id: string
  name: string
  branchId?: string | null
  branch?: { name: string } | null
}

type Option = { value: string; label: string }

/**
 * The PO list's "All locations" options: every place a PO can be headed to,
 * labelled the way the PO form's location picker labels it. The standalone
 * warehouses (Negros, Panay) come first: most POs go to them, and they
 * belong to no branch, which is why a branch list could never offer them.
 */
export function locationFilterOptions(warehouses: FilterWarehouse[]): Option[] {
  const byLabel = (a: Option, b: Option): number => a.label.localeCompare(b.label)
  const toOption = (wh: FilterWarehouse): Option => ({ value: wh.id, label: locationLabel(wh) })
  const standalone = warehouses.filter((wh) => !wh.branchId).map(toOption)
  const branches = warehouses.filter((wh) => wh.branchId).map(toOption)
  return [...standalone.sort(byLabel), ...branches.sort(byLabel)]
}
