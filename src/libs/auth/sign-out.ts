'use client'

import { clearClientSession } from '@/src/libs/auth/clear-client-session'
import { resumeRenewing, stopRenewing } from '@/src/libs/auth/session-renewal'

// Unsaved-changes prompts would hold the signed-out page on screen. Listeners
// run in the order they were added, so this one goes in as the module loads,
// ahead of any form's.
let leaving = false
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (leaving) e.stopImmediatePropagation()
  })
}

/** Deletes the login cookie. Throws when the request doesn't get through. */
export async function requestSignOut(): Promise<void> {
  const res = await fetch('/api/auth-session/sign-out', {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

/**
 * A full page load, on purpose. Redirecting from the logout server action could
 * crash Next's router (React error #310) while the page was still updating,
 * which left the signed-out screen up.
 */
export function leaveForLogin(reason?: 'idle'): void {
  clearClientSession()
  leaving = true
  window.location.replace(reason ? `/login?reason=${reason}` : '/login')
}

/** The Logout button. Throws, still signed in, when the request fails. */
export async function signOut(): Promise<void> {
  await stopRenewing()
  try {
    await requestSignOut()
  } catch (error) {
    resumeRenewing()
    throw error
  }
  leaveForLogin()
}
