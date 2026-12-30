const { authenticateUser, ensureSuperadmin } = require('../../../../lib/store')

export const runtime = 'nodejs'

function sessionCookie(token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `mpie_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secure}`
}

export async function POST(request) {
  try {
    await ensureSuperadmin()
    const result = await authenticateUser(await request.json())
    if (result.error) return Response.json({ error: result.error }, { status: 401 })
    return Response.json({ user: result.user }, { headers: { 'Set-Cookie': sessionCookie(result.token) } })
  } catch (error) {
    console.error('Login failed:', error)
    return Response.json({ error: 'Tidak dapat masuk. Silakan coba lagi.' }, { status: 500 })
  }
}
