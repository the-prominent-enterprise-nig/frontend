import type { AmountKey, FigureCategory } from '@/src/schema/pos/category-per-branch'

/** Docket #125 — the report's columns, in its own order: the table, the Excel
 * export and the grid past figures are entered in all follow it. */

export interface CategoryColumn {
  key: AmountKey
  header: string
  /** The heading it sits under, shared with the columns beside it. */
  group?: string
  /** What is stored for it; left out on a computed column. */
  category?: FigureCategory
}

const FURNITURE = 'Furniture (B)'
const IT_PRODUCTS = '(D) IT Products'
const PAC = 'PAC (split-type aircon)'

export const CATEGORY_COLUMNS: CategoryColumn[] = [
  { key: 'appliance', header: '(A) Appliance', category: 'appliance' },
  { key: 'furniture3e', header: '3E', group: FURNITURE, category: 'furniture_3e' },
  { key: 'furnitureNon3e', header: 'Non-3E', group: FURNITURE, category: 'furniture_non_3e' },
  { key: 'furniture', header: '3E / Non-3E', group: FURNITURE },
  { key: 'smallItems', header: '(C) Small Items', category: 'small_items' },
  { key: 'computer', header: 'Computer / Laptop', group: IT_PRODUCTS, category: 'it_computer' },
  { key: 'cellphone', header: 'Cellphone', group: IT_PRODUCTS, category: 'it_cellphone' },
  { key: 'totalAtoD', header: 'Total A+B+C+D' },
  { key: 'pacUnits', header: 'Units', group: PAC, category: 'pac_units' },
  {
    key: 'pacPartsServices',
    header: 'Parts & Services',
    group: PAC,
    category: 'pac_parts_services',
  },
  { key: 'grandTotal', header: 'Grand Total' },
]

export interface HeaderCell {
  label: string
  colSpan: number
  rowSpan: number
}

/** The header's first row: a group spans its columns, any other column runs
 * down through both rows. */
export function headerCells(): HeaderCell[] {
  return CATEGORY_COLUMNS.flatMap((column, i) => {
    if (!column.group) return [{ label: column.header, colSpan: 1, rowSpan: 2 }]
    if (CATEGORY_COLUMNS[i - 1]?.group === column.group) return []
    const colSpan = CATEGORY_COLUMNS.filter((c) => c.group === column.group).length
    return [{ label: column.group, colSpan, rowSpan: 1 }]
  })
}
