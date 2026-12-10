import { locationLabel } from '@/src/libs/format/locationLabel'

type Props = {
  warehouse?: { name: string; branchId?: string | null } | null
}

/** Where an order or request is headed, as a cell in the procurement grid.
 * Wraps within the column rather than clipping the name. */
export function LocationCell({ warehouse }: Props): React.ReactElement {
  const label = locationLabel(warehouse)
  return (
    <span role="cell" className="break-words text-[11.5px] text-ink-subtle">
      {label}
    </span>
  )
}
