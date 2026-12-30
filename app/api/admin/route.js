const { createManagedUser, deleteUser, getUserFromCookieHeader, listUsers, updateUser } = require('../../../lib/store')
const { canManageAccount } = require('../../../lib/domain-access')

export const runtime = 'nodejs'

async function requireAdmin(request) {
  const user = await getUserFromCookieHeader(request.headers.get('cookie') || '')
  return user && ['superadmin', 'dosen_online_selling', 'dosen_komunikasi_bisnis'].includes(user.role) ? user : null
}

export async function GET(request) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return Response.json({ error: 'Akses khusus.' }, { status: 403 })
    const users = await listUsers()
    return Response.json({ users: users.filter((user) => canManageAccount(actor, user)) })
  } catch (error) {
    console.error('Admin user list failed:', error)
    return Response.json({ error: 'Daftar akun tidak dapat dimuat.' }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return Response.json({ error: 'Akses khusus.' }, { status: 403 })
    const result = await createManagedUser({
      ...(await request.json()),
      actorRole: actor.role,
      actorShopKey: actor.shopKey,
    })
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    return Response.json({ user: result.user }, { status: 201 })
  } catch (error) {
    console.error('Admin account creation failed:', error)
    return Response.json({ error: 'Akun gagal dibuat.' }, { status: 500 })
  }
}

export async function PATCH(request) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return Response.json({ error: 'Akses khusus.' }, { status: 403 })
    const { userId, role, enabled, shopKey } = await request.json()
    if (userId === actor.id && enabled === false) {
      return Response.json({ error: 'Admin tidak dapat menonaktifkan akunnya sendiri.' }, { status: 400 })
    }
    if (userId === actor.id && role !== undefined && role !== actor.role) {
      return Response.json({ error: 'Akun admin tidak dapat mengubah role-nya sendiri.' }, { status: 400 })
    }
    if (userId === actor.id && shopKey === '') {
      return Response.json({ error: 'Akun admin tidak dapat menghapus penetapan tokonya sendiri.' }, { status: 400 })
    }
    const result = await updateUser({
      userId,
      role,
      enabled,
      shopKey: shopKey === '' ? null : shopKey,
      actorRole: actor.role,
      actorShopKey: actor.shopKey,
    })
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    return Response.json({ user: result.user })
  } catch (error) {
    console.error('Admin account update failed:', error)
    return Response.json({ error: 'Perubahan akun gagal disimpan.' }, { status: 500 })
  }
}

export async function DELETE(request) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return Response.json({ error: 'Akses khusus.' }, { status: 403 })
    const { userId } = await request.json()
    if (userId === actor.id) {
      return Response.json({ error: 'Admin tidak dapat menghapus akunnya sendiri.' }, { status: 400 })
    }
    const result = await deleteUser(userId, actor.role, actor.shopKey)
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    return Response.json({ user: result.user })
  } catch (error) {
    console.error('Admin account deletion failed:', error)
    return Response.json({ error: 'Akun gagal dihapus.' }, { status: 500 })
  }
}
