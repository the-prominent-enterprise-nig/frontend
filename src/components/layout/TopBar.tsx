'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { hasPermission } from '@/src/hooks/usePermission'
import { cn } from '@/src/libs/tailwind-merge/utils'
import { MODULES } from '@/src/libs/guards/modules'
import { hasAccountingPage } from '@/src/app/(app)/(dashboard)/accounting/_shared/first-page'
import { Key, Lock, LogOut, ShieldCheck, Users, UserCircle } from 'lucide-react'
import { logoutAndRedirect } from '@/src/libs/auth/actions'
import { stopRenewing } from '@/src/libs/auth/session-renewal'
import ChangePasswordModal from '@/src/components/workspace/ChangePasswordModal'
import { clearClientSession } from '@/src/libs/auth/clear-client-session'
import NotificationBell from '@/src/components/notifications/NotificationBell'

interface SessionUser {
  id: string
  email?: string
  firstName?: string
  lastName?: string
  fullName?: string
  roles: string[]
  permissions: string[]
  primaryRole?: string
  moduleAccess?: string[]
}

export default function TopBar({ session }: { session: SessionUser | null }) {
  const pathname = usePathname()

  const [profileOpen, setProfileOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const navItems = MODULES.filter((mod) =>
    Array.isArray(mod.requiredPermission)
      ? mod.requiredPermission.some((p) => hasPermission(session, p))
      : hasPermission(session, mod.requiredPermission)
  ).filter((mod) => mod.key !== 'accounting' || (!!session && hasAccountingPage(session)))

  // Each entry below is gated on what its own page actually checks, instead of
  // hiding all three behind admin:roles:manage. That is permission to
  // administer ROLES and has nothing to do with reaching the Users screen — so
  // a role granted user administration but not role administration got no
  // entry point at all, even though /settings/users would have let it in. That
  // combination never occurred while every admin-ish role carried both; it is
  // exactly what the Admin "Manage / Edit" preset now produces.
  //
  // Mirrors the pages: /settings/users takes isAdmin || admin:users:read,
  // while /settings/roles and /settings/permissions take isAdmin only.
  // isAdmin is roles:manage OR permissions:manage (hasPermission already
  // returns true for Business Owner, matching hasPrivilegedRole).
  const isAdminUser =
    hasPermission(session, 'admin:roles:manage') ||
    hasPermission(session, 'admin:permissions:manage')
  const canSeeUsers = isAdminUser || hasPermission(session, 'admin:users:read')

  // Business Owner still reaches all of this through the sidebar's My
  // Workspace block, so the dropdown stays out of their way — unchanged.
  const showAdminDropdown = canSeeUsers && session?.primaryRole !== 'Business Owner'
  const displayName = session?.firstName || session?.fullName || session?.email || 'User'
  // The primary role when there is one; otherwise every role they hold.
  const roleLabel = session?.primaryRole || session?.roles.join(', ')
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'U'

  return (
    <div className="relative">
      <header className="w-full border-b border-gray-100 bg-white">
        <div className="flex h-14 items-center justify-end px-4 lg:px-6">
          {/* Right: Actions */}
          <div className="flex items-center gap-3">
            {/* Notification Bell */}
            {session && <NotificationBell />}

            {/* Avatar — gradient with profile dropdown */}
            {session && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[12px] font-bold tracking-wide text-white shadow-sm transition-opacity hover:opacity-90 prominent-gradient"
                >
                  {initials}
                </button>
                {profileOpen && (
                  <>
                    <div className="fixed inset-0 z-[55]" onClick={() => setProfileOpen(false)} />
                    <div className="absolute right-0 top-full z-[60] mt-1 min-w-48 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl">
                      <div className="border-b border-zinc-100 px-3 py-2.5">
                        <p className="text-sm font-semibold text-zinc-900">{displayName}</p>
                        {roleLabel && (
                          <p className="text-xs font-medium text-[#5b21b6]">{roleLabel}</p>
                        )}
                        {session.email && <p className="text-xs text-zinc-400">{session.email}</p>}
                      </div>
                      <Link
                        href="/workspace/profile"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                      >
                        <UserCircle className="h-4 w-4 shrink-0" />
                        View Profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false)
                          setChangePasswordOpen(true)
                        }}
                        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 cursor-pointer"
                      >
                        <Lock className="h-4 w-4 shrink-0" />
                        Change Password
                      </button>
                      {showAdminDropdown && (
                        <>
                          <div className="border-t border-zinc-100" />
                          <p className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Admin Settings
                          </p>
                          <Link
                            href="/settings/users"
                            onClick={() => setProfileOpen(false)}
                            className={cn(
                              'flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium transition-colors',
                              pathname === '/settings/users'
                                ? 'bg-prominent-orange-50 text-prominent-orange-700'
                                : 'text-zinc-700 hover:bg-zinc-50'
                            )}
                          >
                            <Users className="h-4 w-4 shrink-0" />
                            Users
                          </Link>
                          {isAdminUser && (
                            <Link
                              href="/settings/roles"
                              onClick={() => setProfileOpen(false)}
                              className={cn(
                                'flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium transition-colors',
                                pathname === '/settings/roles'
                                  ? 'bg-prominent-orange-50 text-prominent-orange-700'
                                  : 'text-zinc-700 hover:bg-zinc-50'
                              )}
                            >
                              <ShieldCheck className="h-4 w-4 shrink-0" />
                              Roles
                            </Link>
                          )}
                          {isAdminUser && (
                            <Link
                              href="/settings/permissions"
                              onClick={() => setProfileOpen(false)}
                              className={cn(
                                'flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium transition-colors',
                                pathname === '/settings/permissions'
                                  ? 'bg-prominent-orange-50 text-prominent-orange-700'
                                  : 'text-zinc-700 hover:bg-zinc-50'
                              )}
                            >
                              <Key className="h-4 w-4 shrink-0" />
                              Permissions
                            </Link>
                          )}
                        </>
                      )}
                      <div className="border-t border-zinc-100" />
                      <button
                        onClick={async () => {
                          setProfileOpen(false)
                          // Query cache + localStorage-persisted stores aren't
                          // scoped per account — clear them so the next login
                          // on this browser doesn't see this account's data.
                          clearClientSession()
                          await stopRenewing()
                          await logoutAndRedirect()
                        }}
                        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 cursor-pointer"
                      >
                        <LogOut className="h-4 w-4 shrink-0" />
                        Logout
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Hamburger — mobile only, shown when 2+ modules accessible */}
            {navItems.length > 1 && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="ml-1 flex cursor-pointer items-center justify-center rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-800 md:hidden"
                aria-label="Toggle navigation menu"
              >
                {mobileMenuOpen ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4 6h16M4 12h16M4 18h16"
                    />
                  </svg>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Backdrop */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[-1] md:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      <ChangePasswordModal
        isOpen={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </div>
  )
}
