'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/src/components/ui/SearchCombobox'
import { getItems } from '@/src/app/(app)/(dashboard)/inventory/items/_actions/get-items'
import { getItem } from '@/src/app/(app)/(dashboard)/inventory/items/_actions/get-item'
import type { ItemSummary } from '@/src/schema/inventory/items'
import { getStockBalances } from '@/src/app/(app)/(dashboard)/inventory/stock/_actions/get-stock-balances'
import { getSupplierItems } from '@/src/app/(app)/(dashboard)/accounting/suppliers/_actions/get-supplier-items'
import { getSourceStock } from '@/src/app/(app)/(dashboard)/inventory/transfers/_actions/get-source-stock'

export type ItemSearchMeta = {
  costPrice: number | null
  isSerialTracked: boolean
  isBatchTracked: boolean
  /** Scenario 72 — the Delivery Receipt's Model / Brand columns. */
  modelNumber?: string | null
  brandName?: string | null
}

type Props = {
  value: string
  onChange: (id: string) => void
  onSelect?: (option: SearchComboboxOption) => void
  error?: string
  initialLabel?: string
  /** Dense row height, to match the other controls on a line-item row. */
  compact?: boolean
  /** Overrides the default, which is too long for a narrow grid column. */
  placeholder?: string
  /** Greys the box out — for a picker whose surrounding context (supplier,
   * invoice, warehouse) has to be settled before an item can mean anything. */
  disabled?: boolean
  /** Lists items with available stock at this warehouse first, each with
   * its count — for pickers that draw from one source (Stock Transfer). */
  stockWarehouseId?: string
  /** Reads `stockWarehouseId`'s stock through the transfer source-stock
   * endpoint instead of stock balances — for a Stock Request, whose source is
   * another branch that balances (locked to the caller's own branch) can't
   * see. */
  stockFromOtherBranch?: boolean
  /** With `stockWarehouseId`: list only the items stocked there, without the
   * rest of the catalog after them — for a source that can't send anything
   * it doesn't hold (a caravan). */
  stockOnly?: boolean
  /** Drops serial-tracked items from the results — for a picker whose flow
   * has no way to capture the arriving unit's actual serial (e.g. a
   * transfer's unlisted-item receipt line, which only records a bare
   * quantity). Without this, a serial-tracked pick either silently
   * fabricates stock with no addressable serial, or gets rejected by the
   * backend after the rest of the form is filled in. */
  excludeSerialTracked?: boolean
  /** Lists this supplier's approved items (ItemSupplier) first, with the rest
   * of the catalog below them. Just the catalog when the supplier has none. */
  supplierId?: string
  /** Also offers items that are discontinued or archived — for a FILTER, which
   * must be able to name an item that has history even if it is no longer
   * sold. Off by default: a new document is made against a live item. */
  includeInactive?: boolean
  /** Only serial-tracked items — Register Serials has nothing to register
   * against any other. */
  onlySerialTracked?: boolean
  /** Drops bundles — a bundle's component can't itself be a bundle. */
  excludeBundles?: boolean
  /** Items to leave out — already chosen elsewhere on the same screen. */
  excludeIds?: string[]
}

/** What the catalog search narrows by, besides the typed text. */
type CatalogFilter = {
  excludeSerialTracked?: boolean
  onlySerialTracked?: boolean
  includeInactive?: boolean
  excludeBundles?: boolean
  excludeIds?: ReadonlySet<string>
}

async function searchSupplierFirst(
  query: string,
  supplierId: string,
  filter: CatalogFilter
): Promise<SearchComboboxOption[]> {
  // A caller without inventory:suppliers:read gets an error here — that
  // degrades to the full catalog rather than an empty picker.
  const res = await getSupplierItems(supplierId)
  const mapped = res.success ? (res.data ?? []) : []
  if (mapped.length === 0) return searchCatalog(query, filter)

  const q = query.trim().toLowerCase()
  const matches = mapped
    .filter(
      (m) =>
        !q ||
        m.item.name.toLowerCase().includes(q) ||
        m.item.sku.toLowerCase().includes(q) ||
        !!m.supplierSku?.toLowerCase().includes(q)
    )
    .map((m) => ({ id: m.item.id, primary: m.item.name, secondary: m.item.sku }))

  // The supplier's own items lead; the rest of the catalog follows untagged —
  // the links are partly auto-derived, so off-list doesn't mean wrong.
  const listed = new Set(matches.map((o) => o.id))
  const catalog = await searchCatalog(query, filter)
  return [...matches, ...catalog.filter((o) => !listed.has(o.id))]
}

function toMeta(item: ItemSummary): ItemSearchMeta {
  return {
    // getItem is not schema-parsed, so a decimal can still be a string here.
    costPrice: item.costPrice != null ? Number(item.costPrice) : null,
    isSerialTracked: Boolean(item.isSerialTracked),
    isBatchTracked: item.isBatchTracked ?? false,
    modelNumber: item.modelNumber ?? null,
    brandName: item.brand?.name ?? null,
  }
}

/** A stocked row outside the catalog's top 20 arrives with no meta; read the
 * item itself so a serialized unit is never treated as a plain one. */
async function withMeta(option: SearchComboboxOption): Promise<SearchComboboxOption> {
  if (option.meta) return option
  const res = await getItem(option.id)
  return res.success && res.data ? { ...option, meta: toMeta(res.data) } : option
}

const CATALOG_PAGE = 20

async function searchCatalog(
  query: string,
  filter: CatalogFilter = {}
): Promise<SearchComboboxOption[]> {
  const { excludeSerialTracked, onlySerialTracked, includeInactive, excludeBundles, excludeIds } =
    filter
  // The server can't narrow by serial/bundle/ids, so those are applied here
  // after the fetch — which can leave fewer than a page. Ask for more then, so
  // a filter doesn't starve the list.
  const narrowed = excludeSerialTracked || onlySerialTracked || excludeBundles || !!excludeIds?.size
  const res = await getItems({
    search: query || undefined,
    limit: narrowed ? CATALOG_PAGE * 3 : CATALOG_PAGE,
    ...(includeInactive ? {} : { lifecycle: 'active' as const }),
  })
  return (res.data?.data ?? [])
    .filter((item) => !excludeSerialTracked || !item.isSerialTracked)
    .filter((item) => !onlySerialTracked || item.isSerialTracked)
    .filter((item) => !excludeBundles || !item.isBundle)
    .filter((item) => !excludeIds?.has(item.id))
    .slice(0, CATALOG_PAGE)
    .map((item) => ({
      id: item.id,
      primary: item.name,
      secondary: item.sku,
      meta: toMeta(item),
    }))
}

/** Items with available stock at the warehouse, most units first. Serial-
 * tracked filtering happens later in searchStockedFirst against the catalog,
 * since the stock balance row's item shape doesn't carry isSerialTracked. */
async function searchStocked(
  query: string,
  warehouseId: string,
  fromOtherBranch?: boolean
): Promise<SearchComboboxOption[]> {
  if (fromOtherBranch) return searchSourceStock(query, warehouseId)
  const res = await getStockBalances({ warehouseId, search: query || undefined, limit: 50 })
  const stocked = new Map<string, SearchComboboxOption & { qty: number }>()
  for (const row of res.data?.data ?? []) {
    if (!row.item || row.availableQty <= 0 || stocked.has(row.item.id)) continue
    stocked.set(row.item.id, {
      id: row.item.id,
      primary: row.item.name,
      secondary: row.item.sku,
      badge: `${row.availableQty} in stock`,
      qty: row.availableQty,
    })
  }
  return [...stocked.values()].sort((a, b) => b.qty - a.qty).map(({ qty: _qty, ...o }) => o)
}

/** Same rows from another branch's warehouse (already sorted), counting only
 * what a request can still ask for: units accepted requests hold are named
 * as reserved instead. */
async function searchSourceStock(
  query: string,
  warehouseId: string
): Promise<SearchComboboxOption[]> {
  const res = await getSourceStock(warehouseId, query)
  return (res.data ?? []).map((row) => ({
    id: row.itemId,
    primary: row.name,
    secondary: row.sku,
    badge: row.reservedQty
      ? `${row.availableQty} available · ${row.reservedQty} reserved`
      : `${row.availableQty} in stock`,
    badgeMuted: row.availableQty <= 0,
  }))
}

async function searchStockedFirst(
  query: string,
  warehouseId: string,
  filter: CatalogFilter,
  fromOtherBranch?: boolean,
  stockOnly?: boolean
): Promise<SearchComboboxOption[]> {
  const { excludeSerialTracked } = filter
  if (stockOnly && !excludeSerialTracked) return searchStocked(query, warehouseId, fromOtherBranch)
  const [stocked, catalog] = await Promise.all([
    searchStocked(query, warehouseId, fromOtherBranch),
    searchCatalog(query, filter),
  ])
  const catalogById = new Map(catalog.map((o) => [o.id, o]))
  // Catalog is already filtered when excludeSerialTracked is on, so gate
  // stocked rows on catalog membership to inherit the same filter.
  const stockedFiltered = excludeSerialTracked
    ? stocked.filter((o) => catalogById.has(o.id))
    : stocked
  const stockedIds = new Set(stockedFiltered.map((o) => o.id))
  const stockedWithMeta = stockedFiltered.map((o) => ({ ...o, meta: catalogById.get(o.id)?.meta }))
  if (stockOnly) return stockedWithMeta
  return [...stockedWithMeta, ...catalog.filter((o) => !stockedIds.has(o.id))]
}

export function ItemSearchCombobox({
  value,
  onChange,
  onSelect,
  error,
  initialLabel,
  compact,
  placeholder = 'Search item by name or SKU…',
  disabled,
  stockWarehouseId,
  stockFromOtherBranch,
  stockOnly,
  excludeSerialTracked,
  supplierId,
  includeInactive,
  onlySerialTracked,
  excludeBundles,
  excludeIds,
}: Props) {
  const excluded = excludeIds?.length ? new Set(excludeIds) : undefined
  const filter: CatalogFilter = {
    excludeSerialTracked,
    onlySerialTracked,
    includeInactive,
    excludeBundles,
    excludeIds: excluded,
  }
  // What the filters are is part of the cache key, or a picker that excludes
  // one set of items would serve a cached list built for another.
  const filterKey = [
    includeInactive && 'all',
    onlySerialTracked && 'serial',
    excludeBundles && 'nobundle',
    excludeIds?.length && `ex${[...excludeIds].sort().join(',')}`,
  ]
    .filter(Boolean)
    .join('-')
  return (
    <SearchCombobox
      value={value}
      onChange={onChange}
      onSelect={onSelect && ((o) => void withMeta(o).then(onSelect))}
      error={error}
      initialLabel={initialLabel}
      compact={compact}
      disabled={disabled}
      queryKey={`${
        supplierId
          ? `items-search-supplier-${supplierId}`
          : stockWarehouseId
            ? `items-search-stock-${stockFromOtherBranch ? 'source-' : ''}${stockOnly ? 'only-' : ''}${stockWarehouseId}`
            : 'items-search'
      }${filterKey ? `|${filterKey}` : ''}`}
      placeholder={placeholder}
      typeToSearchMessage="Type to search items…"
      emptyMessage="No items found"
      search={(query) =>
        supplierId
          ? searchSupplierFirst(query, supplierId, filter)
          : stockWarehouseId
            ? searchStockedFirst(query, stockWarehouseId, filter, stockFromOtherBranch, stockOnly)
            : searchCatalog(query, filter)
      }
    />
  )
}
