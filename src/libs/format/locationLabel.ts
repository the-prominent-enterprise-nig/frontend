/**
 * How a stock location reads on screen.
 *
 * Each branch owns exactly one warehouse, stored as "{branch} Warehouse"
 * with a WH-xx code. Neither of those is what staff call the place — they
 * say "Bago", and every location picker in the app lists it that way — so
 * a branch's location renders as the branch alone. Only the genuinely
 * standalone warehouses (Negros, Panay, which belong to no branch) keep
 * their own name, because that is what they are actually called.
 *
 * Accepts either shape the API returns: an embedded `branch` when the
 * query included it, or just `branchId` when it did not, in which case the
 * suffix is trimmed off the warehouse's own name.
 *
 * Warehouse-administration screens are the deliberate exception and do not
 * use this — there, the warehouse and its code ARE the subject.
 *
 * The em-dash fallback suits display. Somewhere expecting "no value" —
 * a combobox `initialLabel`, a search haystack — should guard on the
 * warehouse first or pass an empty `fallback`, or the dash becomes a
 * confirmed value and hides the placeholder behind it.
 */
type CaravanFields = {
  name: string
  isTemporary?: boolean
  eventName?: string | null
  addressLine1?: string | null
  hostBranch?: { name: string } | null
}

/**
 * Scenario 60 — a caravan is a temporary branch set up at a real host branch
 * for an event. Its label stays short enough to sit in a column or a picker:
 * the event, marked as a caravan unless its own name already says so —
 * "Caravan · Bago Town Fiesta", "Ajuy Caravan". Location and host are shown
 * where there is room for them (the Caravan tab's own columns), not here.
 */
export function caravanLabel(branch: CaravanFields): string {
  const event = (branch.eventName ?? branch.name).trim()
  return /caravan/i.test(event) ? event : `Caravan · ${event}`
}

/**
 * A caravan led by where it is set up, then its event —
 * "Sebaste Plaza — Caravan · Pista". Staff tell caravans apart by place
 * first. The backend's caravanLabelWithPlace() words it the same, so the
 * Daily Collection and the screens agree. Location is optional, so a
 * caravan without one falls back to its event label.
 */
export function caravanLabelWithPlace(branch: CaravanFields): string {
  const location = branch.addressLine1?.trim()
  const label = caravanLabel(branch)
  return location ? `${location} — ${label}` : label
}

/** The second line under a caravan shown by its host branch's name (the
 * transfer screens). */
export function caravanSubtitle(branch: CaravanFields): string {
  return caravanLabelWithPlace(branch)
}

/** A caravan in a branch picker, where staff look for the place. */
export function caravanPlaceLabel(branch: CaravanFields): string {
  return caravanLabelWithPlace(branch)
}

/** A branch's name in a branch picker — a caravan reads by its place. */
export function branchDisplayName(branch: CaravanFields): string {
  return branch.isTemporary ? caravanPlaceLabel(branch) : branch.name
}

type TerminalPlace = {
  branchId?: string | null
  branch?: { id?: string; name: string } | null
  caravanBranchId?: string | null
  caravanBranch?: Omit<CaravanFields, 'isTemporary'> | null
}

/**
 * Where a POS terminal physically is. A caravan's terminal is stored on its
 * host branch (so its cash is the host's) but sits at the caravan.
 */
export function terminalPlaceId(terminal?: TerminalPlace | null): string | undefined {
  return terminal?.caravanBranchId ?? terminal?.branchId ?? terminal?.branch?.id ?? undefined
}

/**
 * A sale's terminal, with the caravan it sold for. A caravan selling units
 * out of its own stock on the host's counter (Maasin Caravan on Mabini's
 * "Counter 1") only says so on its lines — so a line's caravan fills in when
 * the register has none, and the sale reads as the caravan's, not the host's.
 */
export function saleTerminal<T extends TerminalPlace>(sale: {
  session?: { terminal?: T | null } | null
  lines?: { caravanBranch?: TerminalPlace['caravanBranch'] }[] | null
}): T | undefined {
  const terminal = sale.session?.terminal ?? undefined
  if (!terminal || terminal.caravanBranch) return terminal
  const lineCaravan = (sale.lines ?? []).find((l) => l.caravanBranch)?.caravanBranch
  return lineCaravan ? { ...terminal, caravanBranch: lineCaravan } : terminal
}

/** That place's name — "Caravan · Lemery" for a caravan's terminal. */
export function terminalPlaceName(terminal?: TerminalPlace | null): string | undefined {
  if (terminal?.caravanBranch) {
    return caravanPlaceLabel({ ...terminal.caravanBranch, isTemporary: true })
  }
  return terminal?.branch?.name
}

/**
 * Where a sale was rung up, on one line — the caravan with its host
 * ("Tirador Covered Gym — Maasin Caravan (hosted at Mabini)"), otherwise the
 * branch. The host stays visible because the sale's cash is the host's.
 */
export function saleBranchLabel(terminal?: TerminalPlace | null): string | undefined {
  const place = terminalPlaceName(terminal)
  const host = terminal?.branch?.name
  return terminal?.caravanBranch && host ? `${place} (hosted at ${host})` : place
}

export function locationLabel(
  warehouse?: {
    name: string
    branchId?: string | null
    branch?: CaravanFields | null
  } | null,
  fallback = '—'
): string {
  if (!warehouse) return fallback
  if (warehouse.branch?.isTemporary) return caravanLabel(warehouse.branch)
  if (warehouse.branch?.name) return warehouse.branch.name
  if (warehouse.branchId) return warehouse.name.replace(/\s+Warehouse$/i, '')
  return warehouse.name
}
