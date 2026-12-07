import { formatManilaDate } from '@/src/libs/format/manila-date'

/**
 * A stock request gets its ST number only when it is dispatched. Until then
 * it is named "Request · Dec 7 · #EBDF" and linked by its id.
 */
type TransferRefSource = {
  id: string
  transferNumber?: string | null
  transferDate?: string | null
}

/** The ST number, or "Request · Dec 7 · #EBDF" for a request not yet
 * dispatched (the date dropped when it isn't known). */
export function transferRef(t: TransferRefSource): string {
  if (t.transferNumber) return t.transferNumber
  const date = t.transferDate
    ? formatManilaDate(t.transferDate, { month: 'short', day: 'numeric' }, 'en-US')
    : null
  return ['Request', date, `#${t.id.slice(0, 4).toUpperCase()}`].filter(Boolean).join(' · ')
}

/** The `?transfer=` deep-link key: the ST number, or the id before dispatch. */
export function transferLinkKey(t: TransferRefSource): string {
  return t.transferNumber ?? t.id
}

/** Whether a `?transfer=` key names this transfer, by ST number or by id. */
export function matchesTransferLink(t: TransferRefSource, key: string): boolean {
  return t.transferNumber === key || t.id === key
}

/** Link to a transfer in the Stock Transaction > Transfers tab. */
export function transferHref(t: TransferRefSource): string {
  return `/inventory/stock-transaction?tab=transfers&transfer=${encodeURIComponent(transferLinkKey(t))}`
}

export const NO_ST_NUMBER_YET = 'No ST # yet — given on dispatch'
