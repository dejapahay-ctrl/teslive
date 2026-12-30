const { randomUUID } = require('node:crypto')
const { WebSocketServer, WebSocket } = require('ws')
const {
  getShopCatalog,
  getUserFromCookieHeader,
  COMMUNICATION_BUSINESS_CHANNELS,
  LIVE_ONLINE_SELLING_SHOPS,
} = require('./store')
const LIVE_COMMENT_QUESTIONS = require('../data/live-comment-questions.json')
const {
  COMMUNICATION_BUSINESS,
  ONLINE_SELLING,
  canAccessLive,
  canManageLive,
  canStartLive,
  isCommunicationBusinessChannel,
} = require('./domain-access')

const clients = new Map()
const lives = new Map()
const liveCatalogOverrides = new Map()
let shopSnapshot = {}
let communicationChannelSnapshot = [...COMMUNICATION_BUSINESS_CHANNELS]
const SIMULATED_VIEWERS_MIN = 180
const SIMULATED_VIEWERS_MAX = 220
const SIMULATED_VIEWERS_INTERVAL = 5000
const SIMULATED_NAMES = ['naya.daily', 'putri_aja', 'raraaa', 'dimas.kr', 'lalaa.store', 'bimo_27', 'siskaaa', 'mila.put', 'arifn_']
const FALLBACK_SIMULATED_COMMENTS = [
  'Baru mampir, suasana live-nya asyik 👋',
  'Boleh tampilkan produknya lebih dekat?',
  'Stok warna atau ukuran yang ditunjukkan masih tersedia semua, Kak?',
]

function simulatedCommentsFor(shopKey) {
  return LIVE_COMMENT_QUESTIONS[shopKey] || FALLBACK_SIMULATED_COMMENTS
}

function catalogOverrideKey(domain, shopKey) {
  return `${domain}:${shopKey}`
}

function catalogItems(domain, shopKey) {
  const override = liveCatalogOverrides.get(catalogOverrideKey(domain, shopKey))
  if (override) return override
  if (domain === COMMUNICATION_BUSINESS) {
    return communicationChannelSnapshot.find((channel) => channel.key === shopKey)?.items || []
  }
  return shopSnapshot[shopKey]?.items || []
}

function getLiveShopCatalog(catalog) {
  const shops = Object.fromEntries(
    LIVE_ONLINE_SELLING_SHOPS
      .filter((key) => Object.hasOwn(catalog.shops, key))
      .map((key) => [key, catalog.shops[key]])
  )
  const channels = catalog.channels.map((channel) => ({ ...channel }))
  for (const [key, items] of liveCatalogOverrides) {
    const separator = key.indexOf(':')
    const domain = key.slice(0, separator)
    const shopKey = key.slice(separator + 1)
    if (domain === COMMUNICATION_BUSINESS) {
      const channel = channels.find((entry) => entry.key === shopKey)
      if (channel) channel.items = items
    } else if (domain === ONLINE_SELLING && shops[shopKey]) {
      shops[shopKey] = { ...shops[shopKey], items }
    }
  }
  return { shops, channels }
}

function shuffled(items) {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    ;[result[index], result[randomIndex]] = [result[randomIndex], result[index]]
  }
  return result
}

function send(client, message) {
  if (client.socket.readyState === WebSocket.OPEN) client.socket.send(JSON.stringify(message))
}

function liveSummary(live) {
  const room = lives.get(live.id)
  const viewerIds = new Set()
  const shop = live.domain === ONLINE_SELLING ? shopSnapshot[live.shopKey] : null
  const channel = live.domain === COMMUNICATION_BUSINESS
    ? communicationChannelSnapshot.find((item) => item.key === live.shopKey)
    : null
  for (const clientId of room?.members || []) {
    const client = clients.get(clientId)
    if (client && client.user.id !== live.hostUserId) viewerIds.add(client.user.id)
  }
  const realViewers = viewerIds.size
  return {
    id: live.id,
    hostUserId: live.hostUserId,
    hostName: live.hostName,
    domain: live.domain,
    shopKey: live.shopKey,
    shopName: shop?.n || channel?.name || live.shopName,
    pinnedItem: catalogItems(live.domain, live.shopKey).find((item) => item.id === live.pinnedItemId) || null,
    startedAt: live.startedAt,
    viewers: realViewers + live.simulatedViewers,
    simulatedViewers: live.simulatedViewers,
    viewersSimulated: true,
  }
}

function visibleLives(user) {
  return [...lives.values()]
    .filter((live) => canAccessLive(user, live))
    .map(liveSummary)
}

function sendLiveList() {
  try {
    globalThis.__mpieLiveSessions = [...lives.values()].map((live) => liveSummary(live))
  } catch (error) {
    console.error('Could not synchronize live snapshot:', error)
  }
  for (const client of clients.values()) send(client, { type: 'live:list', lives: visibleLives(client.user) })
}

function applyShopUpdate(update) {
  const shops = update.shops || update
  shopSnapshot = shops
  if (Array.isArray(update.channels)) communicationChannelSnapshot = update.channels
  for (const live of lives.values()) {
    const pinnedItem = catalogItems(live.domain, live.shopKey)
      .find((item) => item.id === live.pinnedItemId && !item.sold && item.stock > 0)
    if (!live.pinnedItemId || pinnedItem) continue
    live.pinnedItemId = null
    broadcastRoom(live.id, { type: 'live:pinned', liveId: live.id, item: null })
  }
  broadcastCatalogSnapshot(getLiveShopCatalog({ shops, channels: communicationChannelSnapshot }))
  sendLiveList()
}

function broadcastCatalogSnapshot(catalog) {
  const { shops, channels } = catalog
  for (const client of clients.values()) {
    const canViewAllCatalogs = ['view_online_selling', 'view_komunikasi_bisnis'].includes(client.user.role) &&
      client.user.shopKey === 'all'
    const visibleShops = client.user.role === 'superadmin' ||
      (client.user.role === 'dosen_online_selling' && client.user.shopKey === 'all') ||
      canViewAllCatalogs
      ? shops
      : ['dosen_online_selling', 'online_selling', 'view_online_selling'].includes(client.user.role)
        ? { [client.user.shopKey]: shops[client.user.shopKey] }
        : {}
    const visibleChannels = client.user.role === 'superadmin' ||
      (client.user.role === 'dosen_komunikasi_bisnis' && client.user.shopKey === 'all') ||
      canViewAllCatalogs
      ? channels
      : ['komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'view_komunikasi_bisnis'].includes(client.user.role)
        ? channels.filter((channel) => channel.key === client.user.shopKey)
        : []
    send(client, { type: 'shops:updated', shops: visibleShops, channels: visibleChannels })
  }
}

function broadcastShopUpdate(shops, channels) {
  process.emit('mpie:shops-updated', { shops, channels })
}

function hasActiveLive(domain, shopKey) {
  return [...lives.values()].some((live) => live.domain === domain && live.shopKey === shopKey)
}

function updateActiveLiveCatalog(domain, shopKey, items) {
  if (!hasActiveLive(domain, shopKey)) return false
  liveCatalogOverrides.set(catalogOverrideKey(domain, shopKey), items)
  for (const live of lives.values()) {
    if (live.domain !== domain || live.shopKey !== shopKey || !live.pinnedItemId) continue
    const pinnedItem = items.find((item) => item.id === live.pinnedItemId && !item.sold && item.stock > 0)
    if (pinnedItem) continue
    live.pinnedItemId = null
    broadcastRoom(live.id, { type: 'live:pinned', liveId: live.id, item: null })
  }
  broadcastCatalogSnapshot(getLiveShopCatalog({ shops: shopSnapshot, channels: communicationChannelSnapshot }))
  sendLiveList()
  return true
}

function roomClients(liveId) {
  const room = lives.get(liveId)
  return [...(room?.members || [])].map((id) => clients.get(id)).filter(Boolean)
}

function updateViewerCount(liveId) {
  const live = lives.get(liveId)
  if (!live) return
  broadcastViewerCount(live)
  sendLiveList()
}

function broadcastViewerCount(live) {
  const summary = liveSummary(live)
  const message = {
    type: 'live:viewer-count',
    liveId: live.id,
    viewers: summary.viewers,
    simulatedViewers: summary.simulatedViewers,
    viewersSimulated: summary.viewersSimulated,
  }
  const recipients = new Set(roomClients(live.id).map((client) => client.id))
  for (const client of clients.values()) {
    if (client.user.id === live.hostUserId) recipients.add(client.id)
  }
  for (const clientId of recipients) {
    const client = clients.get(clientId)
    if (client) send(client, message)
  }
}

function changeSimulatedViewers(live) {
  const direction = Math.random() < 0.5 ? -1 : 1
  const change = Math.floor(Math.random() * 4) + 1
  live.simulatedViewers = Math.max(
    SIMULATED_VIEWERS_MIN,
    Math.min(SIMULATED_VIEWERS_MAX, live.simulatedViewers + direction * change),
  )
  updateViewerCount(live.id)
}

function sendSharedComment(live) {
  if (lives.get(live.id) !== live) return
  if (!live.commentDeck.length) live.commentDeck = shuffled(simulatedCommentsFor(live.shopKey))
  const message = {
    id: randomUUID(),
    username: SIMULATED_NAMES[Math.floor(Math.random() * SIMULATED_NAMES.length)],
    text: live.commentDeck.pop(),
    sentAt: new Date().toISOString(),
  }
  live.chatHistory.push(message)
  live.chatHistory = live.chatHistory.slice(-40)
  broadcastRoom(live.id, { type: 'chat:message', liveId: live.id, message })
}

function endLive(liveId, reason = 'Siaran telah berakhir.') {
  const live = lives.get(liveId)
  const room = lives.get(liveId)
  if (!live || !room) return false
  const participants = roomClients(liveId)
  for (const participant of participants) {
    send(participant, { type: 'live:ended', liveId, reason })
    participant.liveIds.delete(liveId)
    if (participant.hostLiveId === liveId) participant.hostLiveId = null
  }
  clearInterval(live.commentTimer)
  clearInterval(live.viewerTimer)
  lives.delete(liveId)
  if (!hasActiveLive(live.domain, live.shopKey)) {
    const key = catalogOverrideKey(live.domain, live.shopKey)
    if (liveCatalogOverrides.delete(key)) {
      broadcastCatalogSnapshot(getLiveShopCatalog({
        shops: shopSnapshot,
        channels: communicationChannelSnapshot,
      }))
    }
  }
  sendLiveList()
  return true
}

function removeFromRoom(client, liveId) {
  if (!liveId || !client.liveIds.has(liveId)) return
  const live = lives.get(liveId)
  if (live?.hostUserId === client.user.id) {
    endLive(liveId, 'Siaran telah berakhir.')
    return
  }
  const room = lives.get(liveId)
  room?.members.delete(client.id)
  for (const participant of roomClients(liveId)) {
    send(participant, { type: 'peer:leave', liveId, peerId: client.id })
  }
  client.liveIds.delete(liveId)
  updateViewerCount(liveId)
}

function broadcastRoom(liveId, message) {
  for (const client of roomClients(liveId)) send(client, message)
}

function broadcastLivePin(live, item) {
  const notifiedClients = new Set()
  const message = { type: 'live:pinned', liveId: live.id, item }
  for (const client of roomClients(live.id)) {
    notifiedClients.add(client.id)
    send(client, message)
  }
  for (const client of clients.values()) {
    if (client.user.id === live.hostUserId && !notifiedClients.has(client.id)) send(client, message)
  }
}

function handleMessage(client, message) {
  if (!message || typeof message.type !== 'string') return
  switch (message.type) {
    case 'session:ping':
      break
    case 'live:list':
      send(client, { type: 'live:list', lives: visibleLives(client.user) })
      break
    case 'live:start': {
      const domain = message.domain
      const channelKey = message.shopKey
      if (!canStartLive(client.user, domain, channelKey)) {
        send(client, { type: 'error', message: 'Akun ini tidak dapat memulai live di area atau kanal tersebut.' })
        break
      }
      const existing = [...lives.values()].find((live) => live.hostUserId === client.user.id)
      if (existing) {
        send(client, { type: 'error', message: 'Akun ini sudah memiliki live aktif.' })
        break
      }
      const isCommunicationBusiness = domain === COMMUNICATION_BUSINESS
      const shop = isCommunicationBusiness ? null : shopSnapshot[channelKey]
      const communicationChannel = isCommunicationBusiness
        ? communicationChannelSnapshot.find((channel) => channel.key === channelKey)
        : null
      if ((isCommunicationBusiness && !isCommunicationBusinessChannel(channelKey)) || (!isCommunicationBusiness && !shop)) {
        send(client, { type: 'error', message: 'Toko atau kanal yang dipilih tidak ditemukan.' })
        break
      }
      const canPinInDomain = isCommunicationBusiness
        ? ['komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'superadmin'].includes(client.user.role)
        : ['online_selling', 'dosen_online_selling'].includes(client.user.role)
      if (message.pinnedProductId != null && !canPinInDomain) {
        send(client, { type: 'error', message: 'Akun ini tidak dapat mem-pin produk untuk domain tersebut.' })
        break
      }
      const pinnedItem = message.pinnedProductId === undefined || message.pinnedProductId === null
        ? null
        : (isCommunicationBusiness ? communicationChannel?.items : shop?.items)
          ?.find((item) => item.id === message.pinnedProductId && !item.sold && item.stock > 0)
      if (message.pinnedProductId != null && !pinnedItem) {
        send(client, { type: 'error', message: 'Produk pin sudah tidak tersedia.' })
        break
      }
      const id = randomUUID()
      const live = {
        id,
        hostUserId: client.user.id,
        hostName: client.user.name,
        domain,
        shopKey: channelKey,
        shopName: shop?.n || communicationChannel.name,
        pinnedItemId: pinnedItem?.id ?? null,
        startedAt: new Date().toISOString(),
        simulatedViewers: SIMULATED_VIEWERS_MIN + Math.floor(Math.random() * (SIMULATED_VIEWERS_MAX - SIMULATED_VIEWERS_MIN + 1)),
        commentDeck: isCommunicationBusiness ? [] : shuffled(simulatedCommentsFor(channelKey)),
        chatHistory: [],
      }
      lives.set(id, { ...live, members: new Set([client.id]) })
      if (!isCommunicationBusiness) {
        lives.get(id).commentTimer = setInterval(() => sendSharedComment(lives.get(id)), 10000)
      }
      lives.get(id).viewerTimer = setInterval(
        () => changeSimulatedViewers(lives.get(id)),
        SIMULATED_VIEWERS_INTERVAL,
      )
      client.liveIds.add(id)
      client.hostLiveId = id
      send(client, { type: 'live:started', live: liveSummary(live) })
      sendLiveList()
      break
    }
    case 'live:join': {
      const live = lives.get(message.liveId)
      if (!live) {
        send(client, { type: 'error', message: 'Live sudah berakhir atau tidak ditemukan.' })
        break
      }
      if (!canAccessLive(client.user, live)) {
        send(client, { type: 'error', message: 'Akun ini tidak memiliki akses ke area atau kanal tersebut.' })
        break
      }
      const room = lives.get(message.liveId)
      if (room.hostUserId === client.user.id) {
        send(client, { type: 'error', message: 'Host tidak dapat menonton siaran sendiri.' })
        break
      }
      if (client.liveIds.has(message.liveId)) break
      room.members.add(client.id)
      client.liveIds.add(message.liveId)
      const host = roomClients(message.liveId).find((participant) => participant.user.id === live.hostUserId)
      send(client, { type: 'live:joined', live: liveSummary(live), hostPeerId: host?.id || null, recentChat: live.chatHistory })
      for (const participant of roomClients(message.liveId)) {
        if (participant.user.id === live.hostUserId) {
          send(participant, { type: 'peer:join', liveId: message.liveId, peerId: client.id })
        }
      }
      updateViewerCount(message.liveId)
      break
    }
    case 'live:stop': {
      const live = lives.get(message.liveId)
      if (!live) {
        send(client, { type: 'error', message: 'Live sudah tidak aktif.' })
        break
      }
      const canManageOtherLive = canManageLive(client.user, live)
      if (live.hostUserId !== client.user.id && !canManageOtherLive) {
        send(client, { type: 'error', message: 'Kamu tidak memiliki akses untuk menghentikan live ini.' })
        break
      }
      endLive(message.liveId, 'Siaran telah berakhir.')
      break
    }
    case 'live:leave':
      removeFromRoom(client, message.liveId)
      break
    case 'live:pin': {
      const live = lives.get(message.liveId)
      const canPinAsHost = live?.hostUserId === client.user.id && (
        live.domain === ONLINE_SELLING
          ? ['online_selling', 'dosen_online_selling'].includes(client.user.role)
          : ['komunikasi_bisnis', 'dosen_komunikasi_bisnis'].includes(client.user.role)
      )
      const canManageCommunicationPin = live?.domain === COMMUNICATION_BUSINESS &&
        ['komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'superadmin'].includes(client.user.role) &&
        canAccessLive(client.user, live)
      const canManageAssignedCatalogPin = live &&
        ['online_selling', 'komunikasi_bisnis'].includes(client.user.role) &&
        canAccessLive(client.user, live)
      const canManageAdministrativePin = live && canManageLive(client.user, live)
      if (!live || (!canPinAsHost && !canManageCommunicationPin &&
        !canManageAssignedCatalogPin && !canManageAdministrativePin)) {
        send(client, { type: 'error', message: 'Akun ini tidak dapat mengatur pin produk di live tersebut.' })
        break
      }
      if (message.productId !== null && !Number.isSafeInteger(message.productId)) {
        send(client, { type: 'error', message: 'Produk yang dipilih tidak valid.' })
        break
      }
      const product = message.productId === null
        ? null
        : catalogItems(live.domain, live.shopKey)
          .find((item) => item.id === message.productId && !item.sold && item.stock > 0)
      if (message.productId !== null && !product) {
        send(client, { type: 'error', message: 'Produk sudah tidak tersedia untuk dipin.' })
        break
      }
      live.pinnedItemId = product?.id ?? null
      broadcastLivePin(live, product)
      sendLiveList()
      break
    }
    case 'signal': {
      const room = lives.get(message.liveId)
      if (!room || !canAccessLive(client.user, room) ||
        !client.liveIds.has(message.liveId) || typeof message.peerId !== 'string') break
      if (!room.members.has(client.id) || !room.members.has(message.peerId)) break
      const destination = clients.get(message.peerId)
      if (destination && canAccessLive(destination.user, room)) send(destination, {
        type: 'signal',
        liveId: message.liveId,
        peerId: client.id,
        signal: message.signal,
      })
      break
    }
    case 'chat:send': {
      const rawText = typeof message.text === 'string' ? message.text.trim().slice(0, 300) : ''
      const reply = rawText.match(/^@([a-zA-Z0-9._-]{3,32})\s+([\s\S]+)$/)
      const text = reply ? reply[2].trim() : rawText
      const liveId = message.liveId
      const live = lives.get(liveId)
      if (!text || !liveId || !live || !canAccessLive(client.user, live) ||
        !client.liveIds.has(liveId) || !live.members.has(client.id)) break
      const chatMessage = {
        id: randomUUID(),
        username: client.user.username,
        ...(reply ? { replyTo: reply[1] } : {}),
        role: client.user.role,
        text,
        sentAt: new Date().toISOString(),
      }
      live.chatHistory.push(chatMessage)
      live.chatHistory = live.chatHistory.slice(-40)
      broadcastRoom(liveId, { type: 'chat:message', liveId, message: chatMessage })
      break
    }
    case 'admin:stop-live': {
      const live = lives.get(message.liveId)
      if (!live || !canManageLive(client.user, live)) {
        send(client, { type: 'error', message: 'Akun ini tidak dapat menghentikan live di area atau kanal tersebut.' })
        break
      }
      endLive(message.liveId, 'Live dihentikan oleh Superadmin.')
      break
    }
    default:
      send(client, { type: 'error', message: 'Perintah live tidak dikenal.' })
  }
}

async function attachRealtime(server, nextUpgradeHandler) {
  const catalog = await getShopCatalog()
  shopSnapshot = catalog.shops
  communicationChannelSnapshot = catalog.channels
  process.on('mpie:shops-updated', applyShopUpdate)
  process.on('mpie:user-access-updated', (userId) => {
    for (const client of clients.values()) {
      if (client.user.id === userId) client.socket.close(1008, 'Akses akun berubah')
    }
  })
  const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })
  server.on('upgrade', async (request, socket, head) => {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
    if (url.pathname !== '/ws') {
      if (nextUpgradeHandler) {
        nextUpgradeHandler(request, socket, head).catch((error) => {
          console.error('Next.js WebSocket upgrade failed:', error)
          socket.destroy()
        })
      } else {
        socket.destroy()
      }
      return
    }
    let user
    try {
      user = await getUserFromCookieHeader(request.headers.cookie || '')
    } catch (error) {
      console.error('Live session lookup failed:', error)
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n')
      socket.destroy()
      return
    }
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
      socket.destroy()
      return
    }
    websocketServer.handleUpgrade(request, socket, head, (websocket) => {
      websocketServer.emit('connection', websocket, request, user)
    })
  })

  websocketServer.on('connection', (socket, _request, user) => {
    const client = { id: randomUUID(), socket, user, liveIds: new Set(), hostLiveId: null }
    clients.set(client.id, client)
    send(client, { type: 'connected', user: { id: user.id, role: user.role, shopKey: user.shopKey } })
    send(client, { type: 'live:list', lives: visibleLives(client.user) })
    let messageQueue = Promise.resolve()
    socket.on('message', (raw) => {
      messageQueue = messageQueue.then(async () => {
        try {
          const currentUser = await getUserFromCookieHeader(_request.headers.cookie || '')
          if (!currentUser || currentUser.role !== client.user.role || currentUser.shopKey !== client.user.shopKey) {
            socket.close(1008, currentUser ? 'Akses akun berubah' : 'Sesi login berakhir')
            return
          }
          client.user = currentUser
          handleMessage(client, JSON.parse(raw.toString()))
        } catch (error) {
          console.error('Invalid live message:', error)
          send(client, { type: 'error', message: 'Pesan live tidak dapat diproses.' })
        }
      })
    })
    socket.on('close', () => {
      for (const liveId of [...client.liveIds]) {
        if (client.hostLiveId === liveId) endLive(liveId, 'Siaran telah berakhir.')
        else removeFromRoom(client, liveId)
      }
      clients.delete(client.id)
    })
    socket.on('error', (error) => console.error('Live socket failed:', error))
  })
}

module.exports = {
  attachRealtime,
  broadcastShopUpdate,
  getLiveShopCatalog,
  hasActiveLive,
  updateActiveLiveCatalog,
  getLiveSessionsForUser: (user) => {
    const liveSessions = Array.isArray(globalThis.__mpieLiveSessions)
      ? globalThis.__mpieLiveSessions
      : []
    return liveSessions.filter((live) => canAccessLive(user, live))
  },
}
