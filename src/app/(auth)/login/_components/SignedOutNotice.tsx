'use client'

import { useSearchParams } from 'next/navigation'

/** Says why they are back here after an automatic sign-out. */
export default function SignedOutNotice(): React.ReactElement | null {
  if (useSearchParams().get('reason') !== 'idle') return null
  return (
    <p
      role="status"
      className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
    >
      You were signed out because there was no activity for 2 hours. Please sign in again.
    </p>
  )
}
