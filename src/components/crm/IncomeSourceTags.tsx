'use client'

import { useState } from 'react'
import { Search, X } from 'lucide-react'
import SearchableSelect from '@/src/components/ui/SearchableSelect'
import { useIncomeSources } from '@/src/hooks/useIncomeSources'

/** Docket #117 — an individual's source of income tags. Only the customer's
 * own show; the rest are searched, so the form stays short as the list grows.
 * A tag added here joins the business's list (CRM Settings). */
export default function IncomeSourceTags({
  value,
  onChange,
  labelClass,
}: {
  /** The keys of the tags the customer has. */
  value: string[]
  onChange: (keys: string[]) => void
  labelClass: string
}) {
  const { sources, loading, addSource } = useIncomeSources()
  const [error, setError] = useState<string | null>(null)

  const picked = sources.filter((s) => value.includes(s.key))
  const options = sources
    .filter((s) => s.isActive && !value.includes(s.key))
    .map((s) => ({ value: s.key, label: s.name }))

  const pick = (key: string) => {
    setError(null)
    if (key && !value.includes(key)) onChange([...value, key])
  }

  async function add(typed: string) {
    setError(null)
    // Already on this customer: nothing to add.
    if (picked.some((s) => s.name.toLowerCase() === typed.toLowerCase())) return
    const { source, error: refused } = await addSource(typed)
    if (source) pick(source.key)
    else setError(refused ?? null)
  }

  return (
    <div role="group" aria-labelledby="income-sources-label">
      <span id="income-sources-label" className={labelClass}>
        Source of income <span className="font-normal text-gray-400">(optional)</span>
      </span>
      <SearchableSelect
        className="mt-1"
        ariaLabel="Search existing tags"
        placeholder="Search existing tags"
        icon={<Search className="h-4 w-4" />}
        loading={loading}
        options={options}
        value=""
        onChange={pick}
        emptyAction={{
          label: (typed) => `Add "${typed}" as a new tag`,
          onSelect: add,
          unlessExact: true,
        }}
      />
      {error && (
        <p role="alert" className="mt-1 text-[12px] text-red-600">
          {error}
        </p>
      )}
      {picked.length > 0 && (
        <ul aria-label="Tags picked" className="mt-2 flex flex-wrap gap-2">
          {picked.map((s) => (
            <li
              key={s.key}
              className="inline-flex items-center gap-1 rounded-lg border border-prominent-purple-700 bg-prominent-purple-50 py-1 pl-3 pr-1.5 text-sm font-medium text-prominent-purple-800"
            >
              {s.name}
              <button
                type="button"
                aria-label={`Remove ${s.name}`}
                onClick={() => onChange(value.filter((k) => k !== s.key))}
                className="rounded p-0.5 hover:bg-prominent-purple-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
