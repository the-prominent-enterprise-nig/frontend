'use client'

import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ConfirmDialog } from '@/src/components/ui/Modal'
import { showToast } from '@/src/components/ui/toast'
import {
  FiguresFormSchema,
  type CategoryFigureYear,
  type FigureEntry,
  type FiguresForm as FormValues,
} from '@/src/schema/pos/category-per-branch'
import { cellKey, changedEntries, MONTH_NAMES, replacedMonths, toCells } from '../_lib/figures-grid'
import {
  needsReading,
  readNamedRows,
  readPositionedBlock,
  splitBlock,
  type SheetFigure,
  type SheetResult,
} from '../_lib/figures-sheet'
import { downloadTemplate, type ImportResult } from '../_lib/figures-workbook'
import FiguresGrid from './FiguresGrid'
import FiguresImport from './FiguresImport'
import PasteNotice from './PasteNotice'

interface Props {
  data: CategoryFigureYear
  month: number
  lastMonth: number
  region: string
  onMonth: (month: number) => void
  onDirty: (dirty: boolean) => void
  onSave: (entries: FigureEntry[]) => Promise<boolean>
}

const SECONDARY =
  'rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50'

/**
 * Docket #125 — one year's figures, a month at a time. The form holds every
 * month, so moving between them keeps what was typed and Save writes them
 * together; only changed cells are sent.
 */
export default function FiguresForm(props: Props): React.JSX.Element {
  const { data, month, lastMonth, region, onMonth, onDirty, onSave } = props
  const loaded = useMemo(() => toCells(data), [data])
  const form = useForm<FormValues>({
    resolver: zodResolver(FiguresFormSchema),
    defaultValues: { cells: loaded },
  })
  const cells = useWatch({ control: form.control, name: 'cells' })
  const changes = useMemo(() => changedEntries(loaded, cells), [loaded, cells])
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [pasted, setPasted] = useState<{ result: SheetResult; filled: string } | null>(null)
  const replaced = replacedMonths(data, changes)
  const branches = data.branches.filter((b) => !region || b.region === region)
  const dirty = changes.length > 0

  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])

  function fill(figures: (SheetFigure & { month: number })[]): void {
    const next = { ...form.getValues('cells') }
    for (const f of figures) next[cellKey(f.branchId, f.month, f.category)] = f.value
    form.setValue('cells', next, { shouldDirty: true })
  }

  /** A block with branch names is placed by name, wherever it was pasted (the
   * clerk's report lists branches in its own order); numbers alone are laid
   * down from the cell. A single number with no sign is left to the input. */
  function paste(row: number, column: number, text: string): boolean {
    const block = splitBlock(text)
    const single = block.length === 1 && block[0].length === 1
    if (single && !needsReading(text)) return false
    const named = single ? null : readNamedRows(block, data.branches)
    const placed = named ? null : readPositionedBlock(block, { row, column }, branches)
    const result = named ?? placed!
    fill(result.figures.map((f) => ({ ...f, month })))
    // One cell that was read needs no notice; one that wasn't does.
    setPasted(
      single && result.figures.length
        ? null
        : { result, filled: describeFill(result, placed?.rows) }
    )
    return true
  }

  function acceptImport(result: ImportResult): void {
    fill(result.months.flatMap((m) => m.figures.map((f) => ({ ...f, month: m.month }))))
    setPasted(null)
    // A filled-in template still carries its empty months.
    const filled = result.months.find((m) => m.figures.length)
    if (filled) onMonth(filled.month)
  }

  async function write(): Promise<void> {
    setConfirming(false)
    setSaving(true)
    // On success the view loads the year again, which rebuilds this form.
    await onSave(changes)
    setSaving(false)
  }

  const submit = form.handleSubmit(
    () => (replaced.length ? setConfirming(true) : write()),
    () =>
      showToast({
        title: 'Figures not saved',
        description: 'One of the amounts is not a number.',
        status: 'error',
      })
  )

  return (
    <form onSubmit={submit} className="rounded-xl border border-zinc-200 bg-white p-4">
      {/* Locked while saving: the form is rebuilt from what was saved, so
          anything typed meanwhile would be lost. */}
      <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-zinc-600">
            {dirty
              ? `${changes.length} unsaved change${changes.length === 1 ? '' : 's'}`
              : `${MONTH_NAMES[month - 1]} ${data.year} — no unsaved changes`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadTemplate(data.year, lastMonth, data.branches, cells)}
              className={SECONDARY}
            >
              Download template
            </button>
            <FiguresImport
              target={{ year: data.year, month, lastMonth }}
              branches={data.branches}
              className={SECONDARY}
              onAccept={acceptImport}
            />
            <button
              type="button"
              disabled={!dirty}
              onClick={() => {
                form.reset({ cells: loaded })
                setPasted(null)
              }}
              className={SECONDARY}
            >
              Discard changes
            </button>
            <button
              type="submit"
              disabled={!dirty}
              className="rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save figures'}
            </button>
          </div>
        </div>

        {pasted && <PasteNotice {...pasted} onClose={() => setPasted(null)} />}
        <FiguresGrid
          control={form.control}
          cells={cells}
          branches={branches}
          month={month}
          systemMonths={data.systemMonths}
          onPaste={paste}
        />
        <p className="text-xs text-zinc-500">
          Paste a block straight from Excel into any cell. Copy the branch names with it and each
          row goes to its own branch, whatever the order. Type a minus sign for a negative amount.
        </p>
      </fieldset>

      <ConfirmDialog
        open={confirming}
        title="Replace sales in this report?"
        message={<ReplacedMessage replaced={replaced} year={data.year} />}
        confirmLabel="Save figures"
        onConfirm={() => void write()}
        onCancel={() => setConfirming(false)}
      />
    </form>
  )
}

/** `rows` is set for a block laid down by position, in the grid's order. */
function describeFill(result: SheetResult, rows: string[] | undefined): string {
  if (!result.figures.length) return 'Nothing was filled.'
  if (!rows) {
    const count = new Set(result.figures.map((f) => f.branchId)).size
    return `Filled ${count} ${count === 1 ? 'branch' : 'branches'}, matched by name.`
  }
  if (rows.length <= 1) return rows[0] ? `Filled ${rows[0]}.` : 'Nothing was filled.'
  return `Filled ${rows[0]} to ${rows.at(-1)} in the order shown here. Check that it is the order you copied.`
}

function ReplacedMessage({
  replaced,
  year,
}: {
  replaced: { branch: string; month: number }[]
  year: number
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <p>
        The system already has sales for these months. Category per Branch will show the entered
        figures instead. The sales themselves and every other report stay as they are.
      </p>
      <ul className="max-h-48 list-disc overflow-y-auto pl-5">
        {replaced.map((r) => (
          <li key={`${r.branch}-${r.month}`}>
            {r.branch}, {MONTH_NAMES[r.month - 1]} {year}
          </li>
        ))}
      </ul>
    </div>
  )
}
