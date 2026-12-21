'use client'

import { useIdleSession } from '@/src/hooks/useIdleSession'
import { formatCountdown } from '@/src/libs/auth/idle-session'

/**
 * Keeps an active person signed in, and warns an idle one before signing them
 * out. Any click or key counts as "still here", so the button needs no handler
 * of its own. Sits above every other modal (they use z-50).
 */
export default function IdleSessionGuard(): React.ReactElement | null {
  const { msLeft, signingOut } = useIdleSession()
  if (msLeft === null && !signingOut) return null

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${
        signingOut ? 'bg-zinc-50' : 'bg-black/40'
      }`}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-session-title"
        aria-describedby="idle-session-text"
        className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl"
      >
        <h2 id="idle-session-title" className="text-lg font-semibold text-prominent-purple-900">
          {signingOut ? 'Signing you out…' : 'Are you still there?'}
        </h2>
        <p id="idle-session-text" className="mt-2 text-sm text-ink-muted">
          {signingOut
            ? 'There was no activity for 2 hours.'
            : "You'll be signed out soon because there has been no activity. Anything not saved will be lost."}
        </p>
        {msLeft !== null && (
          <div className="mt-5 flex items-center justify-between">
            <span className="text-2xl font-semibold tabular-nums text-prominent-purple-900">
              {formatCountdown(msLeft)}
            </span>
            <button
              type="button"
              autoFocus
              className="rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-prominent-purple-800"
            >
              Stay signed in
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
