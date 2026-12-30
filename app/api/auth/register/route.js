export const runtime = 'nodejs'

export async function POST(request) {
  return Response.json({ error: 'Pembuatan akun hanya dapat dilakukan oleh Superadmin.' }, { status: 403 })
}
