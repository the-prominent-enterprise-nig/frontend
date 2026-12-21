const MINUTE = 60_000

/** No clicks, typing or scrolling for this long signs the person out. */
export const IDLE_LIMIT_MS = 120 * MINUTE
/** The "you'll be signed out" warning shows for this last stretch. */
export const IDLE_WARNING_MS = 2 * MINUTE
/**
 * While someone works, their login is renewed at most this often. The backend
 * token (session-policy.ts) lasts the idle limit plus 15 minutes, so keep this
 * under 15.
 */
export const RENEW_EVERY_MS = 10 * MINUTE
/** After a failed renewal, wait this long before trying again. */
export const RENEW_RETRY_MS = MINUTE
/** How far ahead to say that the weekly sign-in is due. */
export const SESSION_END_NOTICE_MS = 10 * MINUTE

export type IdlePhase = 'active' | 'warning' | 'expired'

export function idlePhase(lastActivity: number, now: number): IdlePhase {
  const left = lastActivity + IDLE_LIMIT_MS - now
  if (left <= 0) return 'expired'
  return left <= IDLE_WARNING_MS ? 'warning' : 'active'
}

/** Only activity since the last renewal earns another one. */
export function shouldRenew(lastActivity: number, lastRenewed: number, now: number): boolean {
  return lastActivity > lastRenewed && now - lastRenewed >= RENEW_EVERY_MS
}

/** m:ss for the countdown. */
export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Shared by every tab of this browser, so working in one keeps the others
 * signed in. Falls back to this tab alone when storage is blocked.
 */
const memory = new Map<string, number>()

export const IDLE_KEYS = {
  activity: 'nig:last-activity',
  renewed: 'nig:last-renewed',
  signedOut: 'nig:idle-signed-out',
} as const

export function readTime(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || memory.get(key) || 0
  } catch {
    return memory.get(key) ?? 0
  }
}

export function writeTime(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    memory.set(key, value)
  }
}
