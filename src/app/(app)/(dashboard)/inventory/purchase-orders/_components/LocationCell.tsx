import { locationLabel } from '@/src/libs/format/locationLabel'

type Props = {
  warehouse?: { name: string; branchId?: string | null } | null
}

/** Where an order or request is headed, as a cell in the procurement grid.
 * Truncated to the column, with the full name on hover. */
export function LocationCell({ warehouse }: Props): React.ReactElement {
  const label = locationLabel(warehouse)
  return (
    <span role="cell" title={label} className="truncate text-[11.5px] text-ink-subtle">
      {label}
    </span>
  )
}
