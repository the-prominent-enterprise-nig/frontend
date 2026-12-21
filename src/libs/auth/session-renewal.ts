'use client'

let inFlight: Promise<Date> | null = null
let stopped = false

async function requestRenewal(): Promise<Date> {
  const res = await fetch('/api/auth-session/renew', {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = (await res.json()) as { sessionEndsAt: string }
  return new Date(body.sessionEndsAt)
}

/** Swaps the login cookie for a fresh one; resolves to when the week is up. */
export function renewSession(): Promise<Date> {
  if (stopped) return Promise.reject(new Error('Signing out'))
  inFlight ??= requestRenewal().finally(() => {
    inFlight = null
  })
  return inFlight
}

/**
 * Call before logging out. The click on Logout is itself activity and can start
 * a renewal; answered after the logout, it would put the login cookie back.
 */
export async function stopRenewing(): Promise<void> {
  stopped = true
  await inFlight?.catch(() => undefined)
}

export function resumeRenewing(): void {
  stopped = false
}
