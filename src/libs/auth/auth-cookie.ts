import 'server-only'
import { cookies } from 'next/headers'

function tokenExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    return typeof payload.exp === 'number' ? payload.exp : null
  } catch {
    return null
  }
}

/**
 * Stores the login. The cookie lasts exactly as long as the token inside it:
 * a cookie that outlives its token makes proxy.ts send /login back to the app,
 * and the app send it back to /login.
 */
export async function setAuthCookie(token: string): Promise<void> {
  const exp = tokenExpiry(token)
  const cookieStore = await cookies()
  cookieStore.set('authToken', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(exp ? { maxAge: Math.max(0, exp - Math.floor(Date.now() / 1000)) } : {}),
  })
}
