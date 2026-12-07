'use client'

import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { type Permission } from '@/src/schema/settings/list'
import {
  countEffectivePermissions,
  formatModuleLabel,
  formatResourceLabel,
  isPresetExcluded,
} from './access-levels'
import {
  manageCovers,
  permissionCode,
  permissionNote,
  permissionSearchAdvice,
  searchPermissions,
} from './permission-search'

/** Some permissions have no label of their own: say what the code says. */
function permissionTitle(permission: Permission): string {
  if (permission.resource === '*' && permission.action === '*') {
    return `All ${formatModuleLabel(permission.module)} capabilities`
  }
  if (permission.description) return permission.description
  const action = permission.action === 'read' ? 'View' : formatResourceLabel(permission.action)
  return `${action} ${formatResourceLabel(permission.resource).toLowerCase()}`
}

/** One permission as a tick box: used by the search results and Advanced permissions. */
export function PermissionCheckbox({
  permission,
  checked,
  held,
  onToggle,
}: {
  permission: Permission
  checked: boolean
  /** Everything ticked for this role. */
  held: Permission[]
  onToggle: () => void
}) {
  const note = permissionNote(permission)
  // An unticked box for something the role can already do would mislead.
  const includedBy = checked
    ? undefined
    : held.find(
        (other) =>
          countEffectivePermissions([permission], [other]) > 0 || manageCovers(other, permission)
      )

  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
        checked
          ? 'border-prominent-purple-300 bg-prominent-purple-50'
          : 'border-zinc-200 hover:bg-zinc-50'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="mt-0.5 h-4 w-4 accent-prominent-purple-700"
      />
      <div>
        <p className="text-sm font-medium text-zinc-800">{permissionTitle(permission)}</p>
        <p className="mt-0.5 font-mono text-xs text-zinc-400">{permissionCode(permission)}</p>
        {note && <p className="mt-1 text-xs text-zinc-600">{note}</p>}
        {includedBy && (
          <p className="mt-1 text-xs font-medium text-emerald-700">
            Already included: this role has &ldquo;{permissionTitle(includedBy)}&rdquo;.
          </p>
        )}
        {isPresetExcluded(permission) && (
          <p className="mt-1 text-xs font-medium text-amber-700">
            Sensitive — never granted by the module buttons. Tick it here to grant it.
          </p>
        )}
      </div>
    </label>
  )
}

type PermissionSearchProps = {
  availablePermissions: Permission[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
}

/**
 * Find a permission by what it does ("delete user") and tick it right there,
 * without knowing which module or section it sits in. Shared by Manage Access
 * and Create Role; it ticks the same selection the rest of the page saves.
 */
export default function PermissionSearch({
  availablePermissions,
  selected,
  onChange,
}: PermissionSearchProps) {
  const [search, setSearch] = useState('')
  const query = search.trim()

  // Grouped by module, the module holding the closest match first.
  const resultGroups = useMemo(() => {
    const byModule = new Map<string, Permission[]>()
    for (const permission of searchPermissions(availablePermissions, query)) {
      const group = byModule.get(permission.module) ?? []
      group.push(permission)
      byModule.set(permission.module, group)
    }
    return Array.from(byModule, ([key, permissions]) => ({
      key,
      label: formatModuleLabel(key),
      permissions,
    }))
  }, [availablePermissions, query])
  const advice = permissionSearchAdvice(query)
  const held = availablePermissions.filter((permission) => selected.has(permission.id))

  function handleToggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange(next)
  }

  return (
    <section
      data-permission-search
      className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.03),0_2px_8px_-2px_rgba(0,0,0,0.06)]"
    >
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          aria-label="Search permissions"
          placeholder='Search permissions, e.g. "delete user"'
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded-lg border border-zinc-200 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-prominent-purple-400 focus:ring-2 focus:ring-prominent-purple-100"
        />
      </div>

      {advice && <p className="mt-4 text-sm text-zinc-700">{advice}</p>}

      {resultGroups.map((group) => (
        <div key={group.key} className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
            {group.label}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {group.permissions.map((permission) => (
              <PermissionCheckbox
                key={permission.id}
                permission={permission}
                checked={selected.has(permission.id)}
                held={held}
                onToggle={() => handleToggle(permission.id)}
              />
            ))}
          </div>
        </div>
      ))}

      {query && !advice && resultGroups.length === 0 && (
        <p className="py-6 text-center text-sm text-zinc-500">No permissions match your search.</p>
      )}
    </section>
  )
}
