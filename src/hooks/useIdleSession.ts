'use client'

import { useEffect, useState } from 'react'
import { showToast } from '@/src/components/ui/toast'
import { clearClientSession } from '@/src/libs/auth/clear-client-session'
import { renewSession, resumeRenewing } from '@/src/libs/auth/session-renewal'
import {
  IDLE_KEYS,
  IDLE_LIMIT_MS,
  RENEW_EVERY_MS,
  RENEW_RETRY_MS,
  SESSION_END_NOTICE_MS,
  idlePhase,
  readTime,
  shouldRenew,
  writeTime,
} from '@/src/libs/auth/idle-session'

const TICK_MS = 1_000
const SIGN_OUT_RETRY_MS = 5_000
// Not `scroll` or `mousemove`: a list refreshing itself scrolls, and a nudged
// desk moves the mouse, with nobody there.
const ACTIVITY_EVENTS = ['pointerdown', 'click', 'keydown', 'wheel', 'touchmove'] as const

export interface IdleSession {
  /** Time left before the sign-out while the warning is up, else null. */
  msLeft: number | null
  signingOut: boolean
}

async function requestSignOut(): Promise<void> {
  const res = await fetch('/api/auth-session/sign-out', {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// Unsaved-changes prompts would hold the signed-out page on screen, waiting for
// an answer from someone who has left. Listeners run in the order they were
// added, so this one goes in as the module loads, ahead of any form's.
let leaving = false
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (leaving) e.stopImmediatePropagation()
  })
}

function leaveForLogin(): void {
  clearClientSession()
  leaving = true
  window.location.replace('/login?reason=idle')
}

function noticeSessionEnd(): void {
  showToast({
    title: 'Please sign in again soon',
    description:
      'You have been signed in for almost 7 days. Save your work, then log out and sign in again within 10 minutes.',
    status: 'warning',
  })
}

/** Runs the clock outside React; `onChange` gets what the screen should show. */
function startIdleSession(onChange: (state: IdleSession) => void): () => void {
  let stopped = false
  let signingOut = false
  let retrySignOutAt = 0
  let renewing = false
  let retryRenewAt = 0
  let sessionEndsAt = Infinity

  const signOut = async (now: number): Promise<void> => {
    if (now < retrySignOutAt) return
    signingOut = true
    retrySignOutAt = Infinity
    onChange({ msLeft: null, signingOut: true })
    try {
      await requestSignOut()
      writeTime(IDLE_KEYS.signedOut, Date.now())
      leaveForLogin()
    } catch {
      // Offline, say. The cookie is still there, so keep the page covered and
      // try again.
      retrySignOutAt = Date.now() + SIGN_OUT_RETRY_MS
    }
  }

  const renew = async (now: number): Promise<void> => {
    renewing = true
    const previous = readTime(IDLE_KEYS.renewed)
    // Claimed first, so the other tabs don't send the same request.
    writeTime(IDLE_KEYS.renewed, now)
    try {
      sessionEndsAt = (await renewSession()).getTime()
    } catch {
      // The login they have still works until it runs out.
      writeTime(IDLE_KEYS.renewed, Math.min(previous, now - RENEW_EVERY_MS))
      retryRenewAt = Date.now() + RENEW_RETRY_MS
    } finally {
      renewing = false
    }
  }

  const tick = (): void => {
    if (stopped) return
    const now = Date.now()
    const lastActivity = readTime(IDLE_KEYS.activity)
    const phase = idlePhase(lastActivity, now)
    if (signingOut || phase === 'expired') {
      void signOut(now)
      return
    }
    onChange({
      msLeft: phase === 'warning' ? lastActivity + IDLE_LIMIT_MS - now : null,
      signingOut: false,
    })
    if (
      !renewing &&
      now >= retryRenewAt &&
      shouldRenew(lastActivity, readTime(IDLE_KEYS.renewed), now)
    ) {
      void renew(now)
    }
    if (sessionEndsAt - now <= SESSION_END_NOTICE_MS) {
      sessionEndsAt = Infinity
      noticeSessionEnd()
    }
  }

  const onActivity = (event: Event): void => {
    const now = Date.now()
    if (signingOut || idlePhase(readTime(IDLE_KEYS.activity), now) === 'warning') {
      // Wait for the whole click: closing the warning on pointerdown would let
      // the tap land on whatever is underneath. And keys answer the warning
      // only; Escape must not also close the form behind it.
      if (event.type === 'pointerdown') return
      if (event.type === 'keydown') event.stopImmediatePropagation()
    }
    // A click that wakes a sleeping computer must not revive an expired login.
    if (!signingOut && idlePhase(readTime(IDLE_KEYS.activity), now) !== 'expired') {
      writeTime(IDLE_KEYS.activity, now)
    }
    tick()
  }

  const onStorage = (e: StorageEvent): void => {
    if (e.key === IDLE_KEYS.signedOut && e.newValue) leaveForLogin()
  }

  resumeRenewing()
  // Opening a page is activity, and it only opens with a login that works.
  writeTime(IDLE_KEYS.activity, Date.now())
  writeTime(IDLE_KEYS.renewed, 0)
  tick()

  const timer = setInterval(tick, TICK_MS)
  const options = { capture: true, passive: true }
  ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, onActivity, options))
  window.addEventListener('storage', onStorage)
  document.addEventListener('visibilitychange', tick)
  return () => {
    stopped = true
    clearInterval(timer)
    ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity, options))
    window.removeEventListener('storage', onStorage)
    document.removeEventListener('visibilitychange', tick)
  }
}

/** Renews the login while someone works; signs them out after 2 idle hours. */
export function useIdleSession(): IdleSession {
  const [state, setState] = useState<IdleSession>({ msLeft: null, signingOut: false })
  useEffect(
    () =>
      startIdleSession((next) =>
        // Same values keep the same object, so a normal second renders nothing.
        setState((prev) =>
          prev.msLeft === next.msLeft && prev.signingOut === next.signingOut ? prev : next
        )
      ),
    []
  )
  return state
}
