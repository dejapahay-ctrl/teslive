const { deleteSession, parseCookies } = require('../../../../lib/store')

export const runtime = 'nodejs'

export async function POST(request) {
  try {
    await deleteSession(parseCookies(request.headers.get('cookie') || '').mpie_session)
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
    return Response.json({ ok: true }, {
      headers: { 'Set-Cookie': `mpie_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}` },
    })
  } catch (error) {
    console.error('Logout failed:', error)
    return Response.json({ error: 'Tidak dapat keluar dengan aman.' }, { status: 500 })
  }
}
