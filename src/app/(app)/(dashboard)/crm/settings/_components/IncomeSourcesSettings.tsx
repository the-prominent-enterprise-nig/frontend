'use client'

import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import type { ApiResponse } from '@/src/libs/api/client'
import { incomeSourcesApi } from '@/src/libs/api/crm'
import type { IncomeSource } from '@/src/schema/crm/types'

/** Docket #117 (NIG, 2026-12-10) — where the source of income tags are added.
 * One is never deleted: customers who have it keep it, so a tag no longer
 * wanted is switched off, which takes it off the customer form. */
export default function IncomeSourcesSettings() {
  const [sources, setSources] = useState<IncomeSource[]>([])
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [search, setSearch] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const res = await incomeSourcesApi.list()
    if (res.success && res.data) setSources(res.data)
    else setError(res.error ?? 'The tags could not be loaded.')
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  async function save(run: () => Promise<ApiResponse<IncomeSource>>): Promise<boolean> {
    setBusy(true)
    setError(null)
    const res = await run()
    if (!res.success) setError(res.error ?? 'The change was not saved. Please try again.')
    else await load()
    setBusy(false)
    return !!res.success
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    if (await save(() => incomeSourcesApi.create(name))) {
      setNewName('')
      // So the new tag is seen, whatever was being searched for.
      setSearch('')
    }
  }

  async function rename(source: IncomeSource) {
    const name = (drafts[source.id] ?? source.name).trim()
    if (!name || name === source.name) return
    if (await save(() => incomeSourcesApi.update(source.id, { name }))) {
      setDrafts(({ [source.id]: _saved, ...rest }) => rest)
    }
  }

  const typed = search.trim().toLowerCase()
  const shown = sources.filter((s) => s.name.toLowerCase().includes(typed))

  return (
    <section
      className="mt-6 max-w-xl rounded-xl border border-gray-200 bg-white p-5"
      data-testid="income-sources"
    >
      <h2 className="text-[14px] font-semibold text-gray-900">Source of income tags</h2>
      <p className="mt-1 text-[12.5px] text-gray-500">
        The tags staff can pick for an individual customer. Untick one to stop offering it.
        Customers who already have it keep it.
      </p>

      {loading ? (
        <p className="mt-4 text-[13px] text-gray-400">Loading…</p>
      ) : (
        <>
          <input
            type="search"
            aria-label="Search existing tags"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search existing tags"
            className="mt-4 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"
          />
          {shown.length === 0 && <p className="mt-3 text-[13px] text-gray-400">No tags match.</p>}
          <ul className="mt-2 divide-y divide-gray-100">
            {shown.map((s) => {
              const draft = drafts[s.id] ?? s.name
              return (
                <li
                  key={s.id}
                  className="flex items-center gap-3 py-2"
                  data-testid="income-source-row"
                >
                  <input
                    aria-label={`Name of ${s.name}`}
                    value={draft}
                    maxLength={100}
                    onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') rename(s)
                    }}
                    className={`min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-[13px] font-medium hover:border-gray-200 focus:border-prominent-orange-400 focus:outline-none ${
                      s.isActive ? 'text-gray-800' : 'text-gray-400'
                    }`}
                  />
                  {draft.trim() !== s.name && (
                    <button
                      type="button"
                      onClick={() => rename(s)}
                      disabled={busy || !draft.trim()}
                      className="text-[12.5px] font-semibold text-prominent-orange-700 hover:underline disabled:opacity-50"
                    >
                      Save name
                    </button>
                  )}
                  <label className="flex shrink-0 items-center gap-2 text-[12.5px] text-gray-600">
                    <input
                      type="checkbox"
                      aria-label={`Offer ${s.name}`}
                      checked={s.isActive}
                      disabled={busy}
                      onChange={() =>
                        save(() => incomeSourcesApi.update(s.id, { isActive: !s.isActive }))
                      }
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    Offered
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <form onSubmit={add} className="mt-4 flex gap-2">
        <input
          aria-label="New source of income tag"
          value={newName}
          maxLength={100}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New tag (e.g. OFW)"
          className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy || !newName.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-prominent-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-prominent-orange-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add tag
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-[12px] text-red-600">
          {error}
        </p>
      )}
    </section>
  )
}
