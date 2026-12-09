'use client'

import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { type Permission } from '@/src/schema/settings/list'
import { getAllPermissionGroups } from './access-levels'
import { PermissionCheckbox } from './PermissionSearch'

type AdvancedPermissionsSectionProps = {
  availablePermissions: Permission[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
}

/**
 * The collapsible "fine tune individual capabilities" card, shared by
 * Manage Access and Create Role — same reasoning as ModuleAccessList's own
 * extraction: this used to be a near-identical copy in each, so a change
 * (the Sensitive badge, the amber vs orange fix, ring-consistent styling)
 * had to land twice or drift apart.
 *
 * All permissions, not just the 4 real modules ACCESS_MODULES covers (#171
 * review) — admin/files/etc. have no quick-preset button but stay
 * individually grantable here.
 */
export default function AdvancedPermissionsSection({
  availablePermissions,
  selected,
  onChange,
}: AdvancedPermissionsSectionProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set())

  const advancedGroups = useMemo(
    () =>
      getAllPermissionGroups(availablePermissions).map((moduleConfig) => ({
        moduleConfig,
        permissions: availablePermissions.filter(
          (permission) => permission.module === moduleConfig.key
        ),
      })),
    [availablePermissions]
  )

  const held = useMemo(
    () => availablePermissions.filter((permission) => selected.has(permission.id)),
    [availablePermissions, selected]
  )

  function handleToggleAdvancedPermission(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange(next)
  }

  function toggleModuleExpanded(moduleKey: string) {
    setExpandedModules((prev) => {
      const next = new Set(prev)
      if (next.has(moduleKey)) next.delete(moduleKey)
      else next.add(moduleKey)
      return next
    })
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_1px_2px_0_rgba(0,0,0,0.03),0_2px_8px_-2px_rgba(0,0,0,0.06)]">
      <button
        type="button"
        onClick={() => setAdvancedOpen((value) => !value)}
        className="flex w-full items-center justify-between px-6 py-4 text-left transition-colors hover:bg-zinc-50/60"
      >
        <span>
          <span className="block text-sm font-semibold text-zinc-900">Advanced permissions</span>
          <span className="text-xs text-zinc-500">
            Fine tune individual capabilities only when needed.
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-prominent-purple-700">
          {advancedOpen ? 'Hide' : 'Show'}
          {advancedOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {advancedOpen && (
        <div className="border-t border-zinc-200 p-4">
          <p className="mb-3 text-right text-xs text-zinc-500">
            {held.length} granular {held.length === 1 ? 'permission' : 'permissions'} selected
          </p>

          <div className="space-y-2">
            {advancedGroups.map(({ moduleConfig, permissions }) => {
              const isExpanded = expandedModules.has(moduleConfig.key)
              const selectedInGroup = permissions.filter((permission) =>
                selected.has(permission.id)
              ).length

              return (
                <div
                  key={moduleConfig.key}
                  className="overflow-hidden rounded-xl border border-zinc-200"
                >
                  <button
                    type="button"
                    onClick={() => toggleModuleExpanded(moduleConfig.key)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-zinc-50"
                  >
                    <span className="flex items-center gap-2">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-zinc-400" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-zinc-400" />
                      )}
                      <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                        {moduleConfig.label}
                      </span>
                    </span>
                    <span className="text-xs text-zinc-400">
                      {selectedInGroup} of {permissions.length} selected
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="grid gap-2 border-t border-zinc-100 p-3 md:grid-cols-2">
                      {permissions.map((permission) => (
                        <PermissionCheckbox
                          key={permission.id}
                          permission={permission}
                          checked={selected.has(permission.id)}
                          held={held}
                          onToggle={() => handleToggleAdvancedPermission(permission.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
