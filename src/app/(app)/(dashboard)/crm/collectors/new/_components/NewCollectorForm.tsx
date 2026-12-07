'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { collectorsApi } from '@/src/libs/api/crm'
import { getBranches } from '../../_actions/get-branches'
import { createCollectorSchema, type CreateCollectorInput } from '@/src/schema/crm/collector'
import CollectorAreaPicker from '@/src/components/crm/CollectorAreaPicker'
import CollectorTownPicker from '@/src/components/crm/CollectorTownPicker'
import SearchableSelect from '@/src/components/ui/SearchableSelect'

const initial: CreateCollectorInput = {
  stubNumber: '',
  name: '',
  branchId: '',
  status: 'active',
  area: '',
  areaCode: '',
  supervisorName: '',
  areaBarangayCodes: [],
  areaTowns: [],
}

export default function NewCollectorForm() {
  const router = useRouter()
  const [form, setForm] = useState<CreateCollectorInput>(initial)
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  useEffect(() => {
    getBranches().then((res) => {
      if (res.success && res.data) setBranches(res.data.data)
    })
  }, [])

  const setField = <K extends keyof CreateCollectorInput>(key: K, value: CreateCollectorInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setServerError(null)
    const parsed = createCollectorSchema.safeParse(form)
    if (!parsed.success) {
      const errs: Record<string, string> = {}
      parsed.error.issues.forEach((i) => {
        errs[i.path[0] as string] = i.message
      })
      setErrors(errs)
      return
    }
    setErrors({})
    setSubmitting(true)
    const res = await collectorsApi.create(parsed.data)
    setSubmitting(false)
    if (res.success && res.data) {
      router.push(`/crm/collectors/${res.data.id}`)
    } else {
      setServerError(res.error ?? 'Failed to create collector')
    }
  }

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <Link
        href="/crm/collectors"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to collectors
      </Link>

      <h1 className="text-2xl font-semibold text-gray-900">New Collector</h1>
      <p className="mt-1 text-sm text-gray-500">
        Register a field collector and assign them to a branch.
      </p>

      <form
        onSubmit={onSubmit}
        className="mt-6 max-w-2xl space-y-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Collector code *"
            error={errors.stubNumber}
            value={form.stubNumber}
            onChange={(v) => setField('stubNumber', v)}
            placeholder="Antique_North"
          />
          <Field
            label="Name *"
            error={errors.name}
            value={form.name}
            onChange={(v) => setField('name', v)}
            placeholder="Juan Dela Cruz"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Area"
            error={errors.area}
            value={form.area ?? ''}
            onChange={(v) => setField('area', v)}
            placeholder="Antique_North"
          />
          <Field
            label="Area code"
            error={errors.areaCode}
            value={form.areaCode ?? ''}
            onChange={(v) => setField('areaCode', v)}
            placeholder="ANTIQUE N"
          />
          <Field
            label="Supervisor"
            error={errors.supervisorName}
            value={form.supervisorName ?? ''}
            onChange={(v) => setField('supervisorName', v)}
            placeholder="Rivera Roderick"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-[13px] font-medium text-gray-700">Branch</label>
            <SearchableSelect
              value={form.branchId ?? ''}
              onChange={(v) => setField('branchId', v)}
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
              placeholder="Unassigned"
              clearable
              className="mt-1 w-full"
            />
          </div>

          <div>
            <label className="block text-[13px] font-medium text-gray-700">Status</label>
            <SearchableSelect
              value={form.status ?? 'active'}
              onChange={(v) => setField('status', v as CreateCollectorInput['status'])}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
              ]}
              className="mt-1 w-full"
            />
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-gray-700">Towns covered</label>
          <p className="mt-0.5 mb-2 text-[12px] text-gray-500">
            Towns this collector covers — a new installment account is assigned to the collector who
            covers the customer&apos;s town, and its Area is filled in from it. Where several
            collectors cover one town, the one with the fewest active accounts gets it. Business
            customers go to the OFFICE collector instead.
          </p>
          <CollectorTownPicker
            value={form.areaTowns ?? []}
            onChange={(next) => setField('areaTowns', next)}
          />
        </div>

        <div>
          <label className="block text-[13px] font-medium text-gray-700">Coverage areas</label>
          <p className="mt-0.5 mb-2 text-[12px] text-gray-500">
            Barangays this collector covers — optional and more specific than a town: a collector
            covering the customer&apos;s barangay is preferred over one who only covers the town.
          </p>
          <CollectorAreaPicker
            value={form.areaBarangayCodes ?? []}
            onChange={(next) => setField('areaBarangayCodes', next)}
          />
        </div>

        {serverError && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</p>
        )}

        <div className="flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/crm/collectors"
            className="w-full rounded-lg px-4 py-2 text-center text-sm font-medium text-gray-600 hover:bg-gray-100 sm:w-auto"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-prominent-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-prominent-orange-700 disabled:opacity-50 sm:w-auto"
          >
            {submitting ? 'Creating…' : 'Create collector'}
          </button>
        </div>
      </form>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  error,
  placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  placeholder?: string
}) {
  // Derived, stable id — also lets tests target fields via getByLabel()
  // instead of brittle selectors, since label/input weren't otherwise linked.
  const id = `field-${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')}`
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-medium text-gray-700">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-prominent-orange-400 focus:outline-none"
      />
      {error && <p className="mt-1 text-[12px] text-red-600">{error}</p>}
    </div>
  )
}
