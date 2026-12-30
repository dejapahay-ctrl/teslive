const { getUserFromCookieHeader } = require('../../../lib/store')
const { getLiveSessionsForUser } = require('../../../lib/realtime')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    const user = await getUserFromCookieHeader(request.headers.get('cookie') || '')
    if (!user) return Response.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
    return Response.json({ lives: getLiveSessionsForUser(user) })
  } catch (error) {
    console.error('Live list lookup failed:', error)
    return Response.json({ error: 'Daftar live tidak dapat dimuat.' }, { status: 500 })
  }
}
