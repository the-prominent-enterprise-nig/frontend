'use client'

import { useCallback, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import UnsavedChangesModal from '@/src/components/settings/UnsavedChangesModal'
import { showToast } from '@/src/components/ui/toast'
import { useUnsavedChangesGuard } from '@/src/hooks/useUnsavedChangesGuard'
import { manilaToday } from '@/src/libs/format/manila-date'
import type { FigureEntry } from '@/src/schema/pos/category-per-branch'
import { getCategoryFigures, saveCategoryFigures } from '../_actions/category-figures'
import { MONTH_NAMES } from '../_lib/figures-grid'
import FiguresForm from './FiguresForm'

/**
 * Docket #125 — Past Sales Figures: what each branch sold in a month the
 * system has no sales for (all of 2025, most of 2026), by category, so
 * Category per Branch can compare with it. Typed, pasted from Excel or
 * imported from a file.
 */

/** The years offered, and the earliest the API takes: the report can be asked
 * to compare with a year before these, and then links here for it. */
const FIRST_YEAR = 2024
const OLDEST_YEAR = 2000
const BACK_TO = '/pos/reports?tab=category'

const REGION_OPTIONS = [
  { value: 'panay', label: 'Panay' },
  { value: 'negros', label: 'Negros' },
]

function toOptions(
  values: number[],
  label: (value: number) => string
): { value: string; label: string }[] {
  return values.map((v) => ({ value: String(v), label: label(v) }))
}

/** The year asked for in the link when it is one that can be entered. */
function initialYear(asked: string | null, thisYear: number): number {
  const year = Number(asked)
  return year >= OLDEST_YEAR && year <= thisYear ? year : thisYear - 1
}

export default function CategoryFiguresView(): React.JSX.Element {
  const searchParams = useSearchParams()
  const [thisYear, thisMonth] = manilaToday().split('-').map(Number)
  const [year, setYear] = useState(() => initialYear(searchParams.get('year'), thisYear))
  const [firstYear] = useState(Math.min(FIRST_YEAR, year))
  const [month, setMonth] = useState(1)
  const [region, setRegion] = useState('')
  const [dirty, setDirty] = useState(false)
  const guard = useUnsavedChangesGuard(dirty, BACK_TO)
  const queryClient = useQueryClient()
  const lastMonth = year === thisYear ? thisMonth : 12

  const query = useQuery({
    queryKey: ['pos-sales-category-figures', year],
    queryFn: async () => {
      const res = await getCategoryFigures(year)
      if (!res.success || !res.data) throw new Error(res.message ?? 'Could not load the figures')
      return res.data
    },
    // A background refetch would rebuild the form and drop what was typed. So
    // nothing is kept either: a year opened again would show its old copy
    // while the new one loads.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  })

  const save = useCallback(
    async (entries: FigureEntry[]): Promise<boolean> => {
      const res = await saveCategoryFigures({ year, entries })
      if (!res.success || !res.data) {
        showToast({ title: 'Figures not saved', description: res.message, status: 'error' })
        return false
      }
      showToast({ title: `${year} figures saved`, status: 'success' })
      await queryClient.invalidateQueries({ queryKey: ['pos-category-per-branch'] })
      await queryClient.invalidateQueries({ queryKey: ['pos-sales-category-figures', year] })
      return true
    },
    [queryClient, year]
  )

  function changeYear(value: string): void {
    if (!value) return
    setYear(Number(value))
    if (Number(value) === thisYear && month > thisMonth) setMonth(thisMonth)
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <button
            type="button"
            onClick={guard.handleLeave}
            className="mb-2 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Category per Branch
          </button>
          <h1 className="text-2xl font-semibold text-zinc-900">Past Sales Figures</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Each branch&apos;s gross sales, VAT included, for months not in the system. Category per
            Branch reads these instead of the system&apos;s own sales for that month. Enter 0 for a
            branch that sold nothing.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Picker label="Year" hint={dirty ? 'Save or discard your changes to switch' : undefined}>
            <SearchableSelect
              value={String(year)}
              onChange={changeYear}
              options={toOptions(
                Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i),
                String
              )}
              disabled={dirty}
              ariaLabel="Year"
              portal
            />
          </Picker>
          <Picker label="Month">
            <SearchableSelect
              value={String(month)}
              onChange={(v) => v && setMonth(Number(v))}
              options={toOptions(
                Array.from({ length: lastMonth }, (_, i) => i + 1),
                (m) => MONTH_NAMES[m - 1]
              )}
              ariaLabel="Month"
              portal
            />
          </Picker>
          <Picker label="Region">
            <SearchableSelect
              value={region}
              onChange={setRegion}
              options={REGION_OPTIONS}
              placeholder="All regions"
              ariaLabel="Region"
              clearable
              portal
            />
          </Picker>
        </div>
      </header>

      {query.isLoading && (
        <p className="rounded-xl border border-zinc-200 bg-white px-4 py-12 text-center text-sm text-zinc-500">
          Loading…
        </p>
      )}
      {query.isError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load the {year} figures. Try again.
        </p>
      )}
      {query.data && (
        <FiguresForm
          key={`${year}-${query.dataUpdatedAt}`}
          data={query.data}
          month={month}
          lastMonth={lastMonth}
          region={region}
          onMonth={setMonth}
          onDirty={setDirty}
          onSave={save}
        />
      )}
      {guard.showLeaveConfirm && (
        <UnsavedChangesModal
          message="You have figures that aren't saved. Leave without saving?"
          onKeepEditing={() => guard.setShowLeaveConfirm(false)}
          onLeave={guard.confirmLeave}
        />
      )}
    </div>
  )
}

function Picker({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <label className="flex w-36 flex-col gap-1 text-xs text-zinc-600" title={hint}>
      {label}
      {children}
    </label>
  )
}
