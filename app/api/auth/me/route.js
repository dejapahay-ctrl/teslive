const { ensureSuperadmin, getUserFromCookieHeader } = require('../../../../lib/store')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    await ensureSuperadmin()
    const user = await getUserFromCookieHeader(request.headers.get('cookie') || '')
    if (!user) {
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
      return Response.json({ user: null }, {
        status: 401,
        headers: { 'Set-Cookie': `mpie_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}` },
      })
    }
    return Response.json({ user })
  } catch (error) {
    console.error('Session lookup failed:', error)
    return Response.json({ error: 'Tidak dapat memeriksa sesi akun.' }, { status: 500 })
  }
}
