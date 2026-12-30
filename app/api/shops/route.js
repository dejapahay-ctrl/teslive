const {
  createCatalogEntry,
  deleteCatalogEntry,
  getShopCatalog,
  getUserFromCookieHeader,
  LIVE_ONLINE_SELLING_SHOPS,
  saveCommunicationChannelItems,
  saveShops,
} = require('../../../lib/store')
const {
  broadcastShopUpdate,
  getLiveShopCatalog,
  hasActiveLive,
  updateActiveLiveCatalog,
} = require('../../../lib/realtime')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function signedInUser(request) {
  return getUserFromCookieHeader(request.headers.get('cookie') || '')
}

function filterLiveOnlineSellingShops(shops) {
  return Object.fromEntries(
    LIVE_ONLINE_SELLING_SHOPS
      .filter((key) => Object.hasOwn(shops, key))
      .map((key) => [key, shops[key]])
  )
}

export async function GET(request) {
  try {
    const user = await signedInUser(request)
    if (!user) return Response.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
    const catalog = getLiveShopCatalog(await getShopCatalog())
    const canViewAllCatalogs = ['view_online_selling', 'view_komunikasi_bisnis'].includes(user.role) &&
      user.shopKey === 'all'
    const liveShops = filterLiveOnlineSellingShops(catalog.shops)
    const shops = user.role === 'superadmin' ||
      (user.role === 'dosen_online_selling' && user.shopKey === 'all') ||
      canViewAllCatalogs
      ? liveShops
      : Object.hasOwn(liveShops, user.shopKey)
        ? { [user.shopKey]: liveShops[user.shopKey] }
        : {}
    const channels = user.role === 'superadmin' ||
      (user.role === 'dosen_komunikasi_bisnis' && user.shopKey === 'all') ||
      canViewAllCatalogs
      ? catalog.channels
      : catalog.channels.filter((channel) => channel.key === user.shopKey)
    return Response.json({ shops, channels })
  } catch (error) {
    console.error('Shop lookup failed:', error)
    return Response.json({ error: 'Etalase tidak dapat dimuat.' }, { status: 500 })
  }
}

export async function PUT(request) {
  try {
    const user = await signedInUser(request)
    if (!user) return Response.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
    const body = await request.json()
    if (body.domain === 'komunikasi_bisnis') {
      const liveActive = hasActiveLive('komunikasi_bisnis', body.channelKey)
      let result = await saveCommunicationChannelItems({
        channelKey: body.channelKey,
        items: body.items,
        actorRole: user.role,
        actorShopKey: user.shopKey,
        persist: !liveActive,
      })
      if (result.error) return Response.json({ error: result.error }, { status: 400 })
      if (liveActive) {
        const liveChannel = result.channels.find((channel) => channel.key === body.channelKey)
        if (!updateActiveLiveCatalog('komunikasi_bisnis', body.channelKey, liveChannel.items)) {
          result = await saveCommunicationChannelItems({
            channelKey: body.channelKey,
            items: body.items,
            actorRole: user.role,
            actorShopKey: user.shopKey,
          })
          if (result.error) return Response.json({ error: result.error }, { status: 400 })
          const catalog = await getShopCatalog()
          broadcastShopUpdate(catalog.shops, result.channels)
        }
      } else {
        const catalog = await getShopCatalog()
        broadcastShopUpdate(catalog.shops, result.channels)
      }
      const visibleChannels = user.role === 'superadmin' ||
        (user.role === 'dosen_komunikasi_bisnis' && user.shopKey === 'all')
        ? result.channels
        : result.channels.filter((channel) => channel.key === user.shopKey)
      return Response.json({ channels: visibleChannels })
    }
    if (!['online_selling', 'superadmin', 'dosen_online_selling'].includes(user.role)) {
      return Response.json({ error: 'Role ini tidak dapat mengelola etalase.' }, { status: 403 })
    }
    if (!user.shopKey || user.shopKey === 'all' && user.role !== 'dosen_online_selling' && user.role !== 'superadmin') {
      return Response.json({ error: 'Akun belum ditetapkan ke toko.' }, { status: 403 })
    }
    const allowedShopKey = user.shopKey === 'all' ? null : user.shopKey
    const liveShopKey = typeof body.liveShopKey === 'string' ? body.liveShopKey : null
    if (liveShopKey && hasActiveLive('online_selling', liveShopKey)) {
      if ((allowedShopKey && allowedShopKey !== liveShopKey) ||
        !body.shops || !Object.hasOwn(body.shops, liveShopKey)) {
        return Response.json({ error: 'Akun ini tidak dapat mengubah etalase live tersebut.' }, { status: 403 })
      }
      let result = await saveShops(
        { [liveShopKey]: body.shops[liveShopKey] },
        liveShopKey,
        { persist: false },
      )
      if (result.error) return Response.json({ error: result.error }, { status: 400 })
      const temporaryShop = result.shops[liveShopKey]
      if (!updateActiveLiveCatalog('online_selling', liveShopKey, temporaryShop.items)) {
        result = await saveShops({ [liveShopKey]: body.shops[liveShopKey] }, liveShopKey)
        if (result.error) return Response.json({ error: result.error }, { status: 400 })
        broadcastShopUpdate(result.shops)
      }
      const catalog = getLiveShopCatalog(await getShopCatalog())
      const visibleShops = user.role === 'superadmin' ||
        (user.role === 'dosen_online_selling' && user.shopKey === 'all')
        ? filterLiveOnlineSellingShops(catalog.shops)
        : Object.hasOwn(filterLiveOnlineSellingShops(catalog.shops), user.shopKey)
          ? { [user.shopKey]: filterLiveOnlineSellingShops(catalog.shops)[user.shopKey] }
          : {}
      return Response.json({ shops: visibleShops })
    }
    const result = await saveShops(body.shops, allowedShopKey)
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    broadcastShopUpdate(result.shops)
    const liveShops = filterLiveOnlineSellingShops(result.shops)
    const visibleShops = user.role === 'superadmin' ||
      (user.role === 'dosen_online_selling' && user.shopKey === 'all')
      ? liveShops
      : Object.hasOwn(liveShops, user.shopKey)
        ? { [user.shopKey]: liveShops[user.shopKey] }
        : {}
    return Response.json({ shops: visibleShops })
  } catch (error) {
    console.error('Shop update failed:', error)
    return Response.json({ error: 'Etalase tidak dapat disimpan.' }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const user = await signedInUser(request)
    if (!user) return Response.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
    const { domain, name } = await request.json()
    const canManageDomain = user.role === 'superadmin' ||
      (domain === 'online_selling' && user.role === 'dosen_online_selling' && user.shopKey === 'all') ||
      (domain === 'komunikasi_bisnis' && user.role === 'dosen_komunikasi_bisnis' && user.shopKey === 'all')
    if (!canManageDomain) {
      return Response.json({ error: 'Akun ini tidak dapat menambah toko/kanal di area tersebut.' }, { status: 403 })
    }
    const result = await createCatalogEntry({
      domain,
      name,
      actorRole: user.role,
      actorShopKey: user.shopKey,
    })
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    broadcastShopUpdate(result.shops, result.channels)
    return Response.json(result, { status: 201 })
  } catch (error) {
    console.error('Shop or channel creation failed:', error)
    return Response.json({ error: 'Toko/kanal gagal ditambahkan.' }, { status: 500 })
  }
}

export async function DELETE(request) {
  try {
    const user = await signedInUser(request)
    if (!user) return Response.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
    const { domain, key } = await request.json()
    const canManageDomain = user.role === 'superadmin' ||
      (domain === 'online_selling' && user.role === 'dosen_online_selling' && user.shopKey === 'all') ||
      (domain === 'komunikasi_bisnis' && user.role === 'dosen_komunikasi_bisnis' && user.shopKey === 'all')
    if (!canManageDomain) {
      return Response.json({ error: 'Akun ini tidak dapat menghapus toko/kanal di area tersebut.' }, { status: 403 })
    }
    const result = await deleteCatalogEntry({
      domain,
      key,
      actorRole: user.role,
      actorShopKey: user.shopKey,
      liveActive: hasActiveLive(domain, key),
    })
    if (result.error) return Response.json({ error: result.error }, { status: 400 })
    broadcastShopUpdate(result.shops, result.channels)
    return Response.json(result)
  } catch (error) {
    console.error('Shop or channel deletion failed:', error)
    return Response.json({ error: 'Toko/kanal gagal dihapus.' }, { status: 500 })
  }
}
