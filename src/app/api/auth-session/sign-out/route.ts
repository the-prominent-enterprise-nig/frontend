import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

/** Ends the login on this browser. Used by the automatic sign-out. */
export async function POST(): Promise<NextResponse> {
  const cookieStore = await cookies()
  cookieStore.delete('authToken')
  return NextResponse.json({ ok: true })
}
