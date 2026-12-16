'use client'

import { useRef, useState } from 'react'
import { Modal } from '@/src/components/ui/Modal'
import { showToast } from '@/src/components/ui/toast'
import type { FigureBranch } from '@/src/schema/pos/category-per-branch'
import { pesos } from '../../_components/category/category-format'
import { MONTH_NAMES } from '../_lib/figures-grid'
import {
  MAX_IMPORT_BYTES,
  readWorkbook,
  type ImportedMonth,
  type ImportResult,
} from '../_lib/figures-workbook'
import { sheetProblems } from './PasteNotice'

interface Props {
  target: { year: number; month: number; lastMonth: number }
  branches: FigureBranch[]
  className: string
  onAccept: (result: ImportResult) => void
}

function failed(description: string): void {
  showToast({ title: 'File not imported', description, status: 'error' })
}

/**
 * Docket #125 — Import from Excel: reads the file in the browser and shows
 * what it found. Accepting fills the grid with unsaved changes; only Save
 * figures writes them.
 */
export default function FiguresImport(props: Props): React.JSX.Element {
  const { target, branches, className, onAccept } = props
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)

  async function read(file: File | undefined): Promise<void> {
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      failed('The file is over 5 MB. Keep only the sheets with the figures.')
      return
    }
    try {
      setPreview(readWorkbook(await file.arrayBuffer(), target, branches))
    } catch {
      failed('This is not an Excel file that can be read. Try the template.')
    }
  }

  return (
    <>
      <button type="button" onClick={() => input.current?.click()} className={className}>
        Import from Excel
      </button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xls"
        aria-label="Excel file"
        className="hidden"
        onChange={(e) => {
          void read(e.target.files?.[0])
          // So choosing the same file again, once corrected, is a change.
          e.target.value = ''
        }}
      />
      {preview && (
        <PreviewModal
          preview={preview}
          year={target.year}
          onClose={() => setPreview(null)}
          onAccept={() => {
            onAccept(preview)
            setPreview(null)
          }}
        />
      )}
    </>
  )
}

function PreviewModal({
  preview,
  year,
  onClose,
  onAccept,
}: {
  preview: ImportResult
  year: number
  onClose: () => void
  onAccept: () => void
}): React.JSX.Element {
  const found = preview.months.some((m) => m.figures.length)
  return (
    <Modal
      open
      title={`Import ${year} figures`}
      description="Check the totals against your file. Nothing is saved until you press Save figures."
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!found}
            onClick={onAccept}
            className="rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-prominent-purple-800 disabled:opacity-50"
          >
            Fill the grid
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-sm text-zinc-700">
        {preview.assumedMonth && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
            The sheet doesn&apos;t say which month it is, so it will go to{' '}
            {MONTH_NAMES[preview.months[0].month - 1]} {year}. If it covers several months (a
            January to September report, say), cancel: each month is entered on its own.
          </p>
        )}
        {found ? (
          <MonthTotals months={preview.months} />
        ) : (
          <p>No figures were found in this file.</p>
        )}
        <Problems preview={preview} />
      </div>
    </Modal>
  )
}

function totalOf(month: ImportedMonth): number {
  return month.figures.reduce((sum, f) => sum + Number(f.value), 0)
}

function MonthTotals({ months }: { months: ImportedMonth[] }): React.JSX.Element {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-zinc-500">
        <tr>
          <th scope="col" className="py-1">
            Month
          </th>
          <th scope="col" className="py-1 text-right">
            Branches
          </th>
          <th scope="col" className="py-1 text-right">
            Grand Total
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {months
          .filter((m) => m.figures.length)
          .map((m) => (
            <tr key={m.sheet}>
              <td className="py-1.5">{MONTH_NAMES[m.month - 1]}</td>
              <td className="py-1.5 text-right tabular-nums">
                {new Set(m.figures.map((f) => f.branchId)).size}
              </td>
              <td className="py-1.5 text-right font-medium tabular-nums">{pesos(totalOf(m))}</td>
            </tr>
          ))}
      </tbody>
    </table>
  )
}

function Problems({ preview }: { preview: ImportResult }): React.JSX.Element | null {
  const problems = [
    ...preview.skipped.map((s) => `Sheet left out. ${s}.`),
    ...preview.overlaps.map((o) => `${o}.`),
    ...preview.months.flatMap((m) =>
      sheetProblems(m).map((p) => (preview.months.length > 1 ? `${m.sheet}: ${p}` : p))
    ),
  ]
  if (!problems.length) return null
  return (
    <ul className="flex flex-col gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      {problems.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  )
}
