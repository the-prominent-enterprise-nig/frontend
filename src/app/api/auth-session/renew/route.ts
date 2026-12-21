import { NextResponse } from 'next/server'
import { api } from '@/src/libs/api/client'
import { setAuthCookie } from '@/src/libs/auth/auth-cookie'

interface RenewedSession {
  access_token: string
  sessionEndsAt: string
}

/**
 * Swaps the login cookie for a fresh one while someone is working. A route
 * handler, not a server action: an action that sets a cookie re-renders the
 * page behind the user's form, and actions queue behind each other.
 */
export async function POST(): Promise<NextResponse> {
  const result = await api.post<RenewedSession>('/auth/session/renew')
  if (!result.success || !result.data?.access_token) {
    return NextResponse.json({ error: result.error ?? 'Could not renew' }, { status: 502 })
  }
  await setAuthCookie(result.data.access_token)
  return NextResponse.json({ sessionEndsAt: result.data.sessionEndsAt })
}
