'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { Search, X, Loader2 } from 'lucide-react'

/** Matches the old max-h-56; the dropdown now shrinks below this when the
 * chosen side has less room. */
const DROPDOWN_MAX_HEIGHT = 224
const MIN_DROPDOWN_HEIGHT = 120

export type SearchComboboxOption = {
  id: string
  primary: string
  secondary?: string
  /** Short right-aligned note beside `primary` — e.g. "4 in stock". */
  badge?: string
  /** Greys the badge out — for a count of zero, which green would misread. */
  badgeMuted?: boolean
  /** Options sharing a group sit under one small heading. Return them already
   * ordered by group — a heading is drawn wherever the group changes. */
  group?: string
  /** Opaque extra data a caller's own `search` mapper can attach to an
   * option and read back via `onSelect` — e.g. a flag that changes how the
   * parent form renders once a specific result is picked. Never read by
   * this component itself. */
  meta?: unknown
}

type Props = {
  value: string
  onChange: (id: string) => void
  /** Fires alongside onChange with the full picked option (including
   * `meta`), for callers that need more than just the id on selection. */
  onSelect?: (option: SearchComboboxOption) => void
  queryKey: string
  search: (query: string) => Promise<SearchComboboxOption[]>
  placeholder?: string
  emptyMessage?: string
  typeToSearchMessage?: string
  error?: string
  disabled?: boolean
  /**
   * Label to show for a `value` that arrives already populated (e.g. an
   * edit form prefilled from a fetched record) — this component only ever
   * learns a label by the user picking a search result, so without this the
   * field renders blank even though `value` is a real, valid id. Only read
   * once, as this component's initial state — later renders passing a
   * different `initialLabel` while the id hasn't changed have no effect
   * (matches the one-time-prefill use case; a real change under the user's
   * feet in the same field is not something this component needs to chase).
   */
  initialLabel?: string
  /** Tighter padding/font for dense layouts (e.g. a table row) — everything
   * else about the component stays the same. Off by default so existing
   * usages are unaffected. Matches CategorySelect's prop of the same name, so
   * the two line up when they sit in the same row. */
  compact?: boolean
  /** Shows the "×" that resets to no selection once a value is picked. On by
   * default; turn it off for a required field whose value can change but never
   * go back to nothing (the checkout's Selling Agent). */
  clearable?: boolean
  /** Never serve a remembered result list: every open and every keystroke
   * asks the server again. Off by default (results are reused for 30s and
   * kept for 5 minutes); turn it on where the row's own text — the name and
   * phone shown beside each result, and copied into the box once picked —
   * must be what the record says right now, because that record can be
   * edited on another screen between two openings of this picker. */
  alwaysFresh?: boolean
  /** A closing row under the results — "+ Add "<typed>" as new customer" —
   * shown whenever something is typed and no result already carries exactly
   * that text. Clicking it closes the list and hands the typed text to the
   * caller, which decides what "add" means (open an inline form, keep the text
   * as a free-text reference, ...). Off by default so existing usages are
   * untouched. */
  addOption?: {
    label: (typed: string) => string
    onAdd: (typed: string) => void
  }
}

type OptionSection = { key: string; group?: string; options: SearchComboboxOption[] }

/** Consecutive options sharing a `group` become one section under one heading. */
function groupOptions(options: SearchComboboxOption[]): OptionSection[] {
  const sections: OptionSection[] = []
  for (const option of options) {
    const last = sections[sections.length - 1]
    if (last && last.group === option.group) last.options.push(option)
    else
      sections.push({
        key: `${sections.length}-${option.group ?? option.id}`,
        group: option.group,
        options: [option],
      })
  }
  return sections
}

/**
 * Generic debounced async-search dropdown. `search` is called (debounced,
 * 300ms) with the current query whenever the dropdown is open, including
 * with an empty string on first open — callers decide what that returns
 * (e.g. a server search action, or a client-side filter over an
 * already-loaded list).
 */
export function SearchCombobox({
  value,
  onChange,
  onSelect,
  queryKey,
  search,
  placeholder,
  emptyMessage = 'No results found',
  typeToSearchMessage = 'Type to search…',
  error,
  disabled,
  initialLabel,
  compact = false,
  clearable = true,
  alwaysFresh = false,
  addOption,
}: Props) {
  // confirmedLabel: what gets shown when the dropdown is closed (only changes on select/clear)
  const [confirmedLabel, setConfirmedLabel] = useState(initialLabel ?? '')
  // searchQuery: what the user is typing while the dropdown is open
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{
    top?: number
    bottom?: number
    left: number
    width: number
    maxHeight: number
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300)
    return () => clearTimeout(t)
  }, [searchQuery])

  // Clear confirmed label only on a real transition from a selected value to
  // blank (a genuine external reset) — never just because the current value
  // happens to be blank. A parent modal that stays mounted across opens
  // (gated by an early `if (!open) return null` rather than actually
  // unmounting) still has last close's blank RHF state on the render where
  // this component first mounts; the real value lands moments later via the
  // parent's own reset() effect. Tracking prevValue (rather than "have I run
  // before") also survives React StrictMode's dev-only double-invoke of
  // effects on mount, which would otherwise replay this effect a second time
  // while value is still blank and defeat a simple first-run guard.
  const prevValueRef = useRef(value)
  useEffect(() => {
    const prevValue = prevValueRef.current
    prevValueRef.current = value
    if (prevValue && !value) setConfirmedLabel('')
  }, [value])

  // A value set by the parent after mount — a row that already existed when
  // a preset filled it (Receive Stock opened for one item) — would otherwise
  // stay blank, since initialLabel is only read as initial state. Fills a
  // blank label only; never replaces one the user picked.
  useEffect(() => {
    if (value && !confirmedLabel && initialLabel) setConfirmedLabel(initialLabel)
  }, [value, initialLabel, confirmedLabel])

  const updatePosition = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    // Flip above the trigger when there isn't room below — a combobox near
    // the foot of the page (e.g. the catalog search at the bottom of the PO
    // line-items card) otherwise opens into the space off-screen, and the
    // results can't be seen at all. Also cap the height to whatever space
    // the chosen side actually has, so it never runs past the viewport.
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const flip = spaceBelow < DROPDOWN_MAX_HEIGHT && spaceAbove > spaceBelow
    setPosition({
      top: flip ? undefined : rect.bottom + 4,
      bottom: flip ? window.innerHeight - rect.top + 4 : undefined,
      left: rect.left,
      width: rect.width,
      maxHeight: Math.max(
        MIN_DROPDOWN_HEIGHT,
        Math.min(DROPDOWN_MAX_HEIGHT, flip ? spaceAbove : spaceBelow)
      ),
    })
  }, [])

  // Portal the dropdown to <body> and track the trigger's position — this is
  // what lets it float above ancestor containers (e.g. a scrollable table
  // inside a modal) instead of being clipped or trapped inside their bounds.
  useEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('resize', updatePosition)
    document.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      document.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, updatePosition])

  // Close on outside click — restore confirmed label without losing the form value
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node
      if (!containerRef.current?.contains(target) && !dropdownRef.current?.contains(target)) {
        setOpen(false)
        setSearchQuery('')
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: [queryKey, debouncedQuery],
    queryFn: () => search(debouncedQuery),
    enabled: open,
    staleTime: alwaysFresh ? 0 : 30_000,
    // gcTime 0 drops the list as soon as the dropdown closes, so the next
    // opening starts empty instead of flashing the previous (possibly
    // out-of-date) rows first.
    ...(alwaysFresh ? { gcTime: 0, refetchOnMount: 'always' as const } : {}),
  })

  const options = data ?? []

  function handleSelect(option: SearchComboboxOption) {
    onChange(option.id)
    onSelect?.(option)
    setConfirmedLabel(option.secondary ? `${option.primary} (${option.secondary})` : option.primary)
    setSearchQuery('')
    setOpen(false)
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation()
    onChange('')
    setConfirmedLabel('')
    setSearchQuery('')
    setOpen(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const borderClass = error
    ? 'border-red-400'
    : open
      ? 'border-prominent-purple-500 ring-1 ring-prominent-purple-500'
      : 'border-zinc-200'

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-center gap-2 rounded-lg border bg-white transition-colors ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        } ${borderClass} ${disabled ? 'opacity-60' : ''}`}
      >
        <Search className={`shrink-0 text-zinc-400 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'}`} />
        {open ? (
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            disabled={disabled}
            placeholder={confirmedLabel || placeholder || typeToSearchMessage}
            className={`min-w-0 flex-1 bg-transparent text-zinc-900 outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed ${
              compact ? 'text-[13px]' : 'text-sm'
            }`}
          />
        ) : (
          // Closed state is a button, not the search <input>, on purpose — a
          // real input scrolls a too-long value to keep the caret in view
          // (often landing on the tail end, e.g. "...N-ITEM-1102)" instead
          // of "Stand Fan (T..."), it can't ellipsize a value it didn't type
          // itself. A button + `truncate` gets the ellipsis at a fixed,
          // predictable spot no matter how long confirmedLabel is.
          <button
            type="button"
            onClick={() => !disabled && setOpen(true)}
            disabled={disabled}
            className={`min-w-0 flex-1 truncate bg-transparent text-left outline-none disabled:cursor-not-allowed ${
              compact ? 'text-[13px]' : 'text-sm'
            } ${confirmedLabel ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            {confirmedLabel || placeholder || typeToSearchMessage}
          </button>
        )}
        {clearable && value && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            className="shrink-0 rounded p-0.5 text-zinc-400 hover:text-zinc-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {open &&
        position &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
            className="fixed z-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-lg"
          >
            {isLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
              </div>
            ) : options.length === 0 ? (
              <p className="px-3 py-3 text-sm text-zinc-400">
                {debouncedQuery ? `${emptyMessage} for "${debouncedQuery}"` : typeToSearchMessage}
              </p>
            ) : (
              groupOptions(options).map((section) => (
                <div key={section.key}>
                  {/* Pinned while its group scrolls past, so the list always
                      says whose stock is on screen. */}
                  {section.group && (
                    <p className="sticky top-0 z-10 flex items-center justify-between border-y border-zinc-100 bg-zinc-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      <span className="truncate">{section.group}</span>
                      <span className="shrink-0 font-medium text-ink-faint">
                        {section.options.length}
                      </span>
                    </p>
                  )}
                  {section.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      data-testid="search-combobox-option"
                      onClick={() => handleSelect(option)}
                      className={`flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-50 ${
                        option.id === value
                          ? 'bg-prominent-purple-50 text-prominent-purple-700'
                          : 'text-zinc-800'
                      }`}
                    >
                      <span className="flex w-full items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {option.primary}
                        </span>
                        {option.badge && (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              option.badgeMuted
                                ? 'bg-zinc-100 text-ink-muted'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {option.badge}
                          </span>
                        )}
                      </span>
                      {option.secondary && (
                        <span className="w-full truncate font-mono text-xs text-zinc-400">
                          {option.secondary}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ))
            )}
            {addOption &&
              searchQuery.trim() &&
              !options.some(
                (o) => o.primary.trim().toLowerCase() === searchQuery.trim().toLowerCase()
              ) && (
                <button
                  type="button"
                  onClick={() => {
                    const typed = searchQuery.trim()
                    setSearchQuery('')
                    setOpen(false)
                    addOption.onAdd(typed)
                  }}
                  className="flex w-full items-center gap-2 border-t border-zinc-100 px-3 py-2 text-left text-sm font-medium text-prominent-purple-700 hover:bg-prominent-purple-50"
                >
                  {addOption.label(searchQuery.trim())}
                </button>
              )}
          </div>,
          document.body
        )}
    </div>
  )
}
