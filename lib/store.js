const { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } = require('node:crypto')
const { promisify } = require('node:util')
const mysql = require('mysql2/promise')
const smartTechnologyProducts = require('../data/smart-technology-products.json')
const {
  ADMIN_ROLES,
  ALL_AREAS_KEY,
  COMMUNICATION_BUSINESS_CHANNELS,
  VALID_ROLES,
  canAssignAccount,
  canManageAccount,
  isCommunicationBusinessChannel,
  isOnlineSellingShop,
  isValidAssignment,
} = require('./domain-access')

const scryptAsync = promisify(scrypt)
const SESSION_AGE = 7 * 24 * 60 * 60 * 1000
const ALL_SHOPS_KEY = ALL_AREAS_KEY
let pool
let databaseReady

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number.parseInt(process.env.DB_PORT || '3306', 10),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'mpie',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    })
  }
  return pool
}

const LIVE_ONLINE_SELLING_SHOPS = ['perabot', 'mainan', 'elektronik', 'jasa_desain_custom']
const defaultShops = {
  perabot: { n: 'Perabot', items: [] },
  mainan: { n: 'Mainan', items: [] },
  elektronik: { n: 'Elektronik', items: [] },
  jasa_desain_custom: { n: 'Jasa Desain Custom', items: [] },
}

const MAX_PRODUCTS_PER_SHOP = 10
const MAX_ITEMS_PER_CHANNEL = 50
const SHOP_CATALOG_VERSION = 9

const legacyProductNames = new Map([
  [1, ['Kaos Oversize Cotton', 'UNIQLO AIRism Cotton Oversized T-Shirt']],
  [2, ['Dress Floral Midi', 'ZARA Floral Midi Dress']],
  [3, ['Jaket Denim Washed', "Levi's Trucker Denim Jacket"]],
  [4, ['Celana Kulot Linen', 'H&M Linen-Blend Wide-Leg Trousers']],
  [13, ['Kemeja Linen Casual', 'UNIQLO Premium Linen Shirt']],
  [14, ['Cardigan Rajut Soft', 'Cotton On Soft Knit Cardigan']],
  [5, ['Sneakers Putih Classic', "Nike Air Force 1 '07"]],
  [6, ['Heels Hitam 7cm', 'Adidas Runfalcon 3.0']],
  [7, ['Sandal Jepit Empuk', 'Skechers Go Walk Flex Sandal']],
  [8, ['Boots Kulit Pria', 'Timberland Premium 6-Inch Boot']],
  [19, ['Slip On Kanvas', 'Vans Classic Slip-On']],
  [20, ['Running Shoes Flex', 'Puma FlexFocus Lite']],
  [9, ['Burger Jumbo Beef', 'Burger King Whopper Jr.']],
  [10, ['Mie Pedas Level 5', 'Indomie Mi Goreng Original']],
  [11, ['Boba Brown Sugar', 'Chatime Brown Sugar Milk Tea']],
  [12, ['Cake Coklat Lumer', 'Holland Bakery Chocolate Cake']],
  [25, ['Kentang Goreng Crispy', 'McCain French Fries Crispy']],
  [26, ['Chicken Burger Crispy', 'KFC Zinger Burger']],
  [31, ['Headphone Bluetooth', 'Sony WH-CH520 Wireless Headphones']],
  [32, ['Speaker Bluetooth Mini', 'JBL Go 4 Portable Bluetooth Speaker']],
  [33, ['Smartwatch', 'Xiaomi Redmi Watch 5 Active']],
  [34, ['Power Bank 20000mAh', 'Anker PowerCore 20000mAh']],
  [35, ['Keyboard Wireless', 'Logitech Pebble Keys 2 K380s']],
  [36, ['Mouse Wireless', 'Logitech M331 Silent Plus']],
  [37, ['Laptop 14 inci Core i5', 'ASUS Vivobook 14 Core i5']],
  [38, ['Laptop 15 inci Ryzen 5', 'Lenovo IdeaPad Slim 3 Ryzen 5']],
  [39, ['Laptop Ultrabook 13 inci', 'Acer Swift Go 14 OLED']],
  [40, ['Laptop Gaming RTX', 'ASUS TUF Gaming A15 RTX']],
  [41, ['Laptop 14 inci Core i3', 'Acer Aspire Lite 14 Core i3']],
  [42, ['Laptop 15 inci Ryzen 7', 'HP Pavilion 15 Ryzen 7']],
  [43, ['Kamera Mirrorless', 'Canon EOS R50 Mirrorless Camera']],
  [44, ['Kamera DSLR', 'Nikon D7500 DSLR Camera']],
  [45, ['Kamera Aksi 4K', 'GoPro HERO12 Black']],
  [46, ['Lensa 50mm', 'Canon EF 50mm f/1.8 STM Lens']],
  [47, ['Tripod Kamera', 'Joby GorillaPod 3K Kit']],
  [48, ['Kartu Memori 128GB', 'SanDisk Extreme PRO SDXC 128GB']],
])

async function initializeDatabase() {
  const connection = await getPool().getConnection()
  let transactionStarted = false
  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS mpie_state (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
        data JSON NOT NULL
      ) ENGINE=InnoDB
    `)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS mpie_users (
        id CHAR(36) NOT NULL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        username VARCHAR(32) NOT NULL UNIQUE,
        role VARCHAR(32) NOT NULL,
        shop_key VARCHAR(32) NULL,
        enabled TINYINT(1) NOT NULL,
        password_salt CHAR(32) NOT NULL,
        password_hash CHAR(128) NOT NULL,
        created_at VARCHAR(40) NULL
      ) ENGINE=InnoDB
    `)
    await connection.beginTransaction()
    transactionStarted = true
    const [rows] = await connection.execute('SELECT data FROM mpie_state WHERE id = 1 FOR UPDATE')
    if (rows.length === 0) {
      const fs = require('node:fs')
      const path = require('node:path')
      const legacyFile = path.join(process.cwd(), 'data', 'mpie.json')
      const initial = fs.existsSync(legacyFile)
        ? JSON.parse(fs.readFileSync(legacyFile, 'utf8'))
        : { users: [], sessions: [], shops: defaultShops, shopCatalogVersion: SHOP_CATALOG_VERSION }
      await connection.execute('INSERT INTO mpie_state (id, data) VALUES (1, ?)', [JSON.stringify(initial)])
    }
    const [stateRows] = await connection.execute('SELECT data FROM mpie_state WHERE id = 1 FOR UPDATE')
    const state = typeof stateRows[0].data === 'string' ? JSON.parse(stateRows[0].data) : stateRows[0].data
    const [userRows] = await connection.execute('SELECT COUNT(*) AS count FROM mpie_users')
    if (Number(userRows[0].count) === 0 && Array.isArray(state.users) && state.users.length > 0) {
      const users = state.users
      normalizeUsers(users)
      for (const user of users) await insertUser(connection, user)
    }
    if (Object.hasOwn(state, 'users')) {
      delete state.users
      await connection.execute('UPDATE mpie_state SET data = ? WHERE id = 1', [JSON.stringify(state)])
    }
    await connection.commit()
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function readDb() {
  if (!databaseReady) databaseReady = initializeDatabase()
  await databaseReady
  const [[rows], [userRows]] = await Promise.all([
    getPool().execute('SELECT data FROM mpie_state WHERE id = 1'),
    getPool().execute('SELECT id, name, username, role, shop_key, enabled, password_salt, password_hash, created_at FROM mpie_users'),
  ])
  const parsed = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data
  const db = {
    users: userRows.map((user) => ({
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      shopKey: user.shop_key,
      enabled: Boolean(user.enabled),
      passwordSalt: user.password_salt,
      passwordHash: user.password_hash,
      createdAt: user.created_at,
    })),
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    shops: parsed.shops && typeof parsed.shops === 'object' ? parsed.shops : defaultShops,
    channels: Array.isArray(parsed.channels) ? parsed.channels : [...COMMUNICATION_BUSINESS_CHANNELS],
    removedShopKeys: Array.isArray(parsed.removedShopKeys) ? parsed.removedShopKeys : [],
    shopCatalogVersion: Number.isInteger(parsed.shopCatalogVersion) ? parsed.shopCatalogVersion : 0,
    smartTechnologyCatalogVersion: Number.isInteger(parsed.smartTechnologyCatalogVersion)
      ? parsed.smartTechnologyCatalogVersion
      : 0,
  }
  const normalizedUsers = normalizeUsers(db.users)
  if (normalizedUsers.length) await persistNormalizedUsers(normalizedUsers)
  if (db.shopCatalogVersion !== SHOP_CATALOG_VERSION) {
    const migratedShops = {}
    for (const [key, defaultShop] of Object.entries(defaultShops)) {
      if (db.removedShopKeys.includes(key)) continue
      const existingShop = db.shops[key]
      const items = existingShop && Array.isArray(existingShop.items)
        ? existingShop.items.slice(0, MAX_PRODUCTS_PER_SHOP)
        : [...defaultShop.items]
      for (const item of items) {
        const legacyName = legacyProductNames.get(item.id)
        if (legacyName && item.name === legacyName[0]) item.name = legacyName[1]
      }
      const existingIds = new Set(items.map((item) => item.id))
      for (const item of defaultShop.items) {
        if (items.length >= MAX_PRODUCTS_PER_SHOP) break
        if (!existingIds.has(item.id)) {
          items.push(item)
          existingIds.add(item.id)
        }
      }
      migratedShops[key] = {
        n: defaultShop.n,
        items,
      }
    }
    for (const [key, existingShop] of Object.entries(db.shops)) {
      if (Object.hasOwn(defaultShops, key)) continue
      migratedShops[key] = existingShop
    }
    db.shops = migratedShops
    db.channels = db.channels.map((channel) => {
      const match = /^Smart Technology ([1-7])$/.exec(channel.name)
      if (!match || channel.items?.length) return channel
      const shopKey = `smart_technology_${match[1]}`
      const shopItems = db.shops[shopKey]?.items
      const shopNumber = Number(match[1])
      const items = shopItems?.length
        ? shopItems
        : smartTechnologyProducts.map((product, index) => ({
          id: 10000 + (shopNumber - 1) * smartTechnologyProducts.length + index,
          name: product.name,
          price: product.price,
          priceMax: product.priceMax,
          ...(product.priceUnit ? { priceUnit: product.priceUnit } : {}),
          stock: 10,
          img: `/products/smart-technology/${product.code}.webp`,
          sold: false,
          cat: channel.key,
        }))
      channel.items = items.map((item) => ({ ...item, cat: channel.key }))
      if (shopItems?.length && !db.users.some((user) => user.shopKey === shopKey)) {
        delete db.shops[shopKey]
      }
      return channel
    })
    db.shopCatalogVersion = SHOP_CATALOG_VERSION
    await writeDb(db, false)
  }
  if (db.smartTechnologyCatalogVersion < 1) {
    const productIds = new Set([
      ...Object.values(db.shops).flatMap((shop) => (shop.items || []).map((item) => item.id)),
      ...db.channels.flatMap((channel) => (channel.items || []).map((item) => item.id)),
    ])
    let highestProductId = Math.max(0, ...productIds)
    db.channels = db.channels.map((channel) => {
      const match = /^Smart Technology ([1-7])$/.exec(channel.name)
      if (!match) return channel

      const shopNumber = Number(match[1])
      const shopItems = db.shops[`smart_technology_${shopNumber}`]?.items
      const items = channel.items?.length
        ? [...channel.items]
        : shopItems?.length
          ? shopItems.map((item) => ({ ...item, cat: channel.key }))
          : smartTechnologyProducts.map((product, index) => ({
            id: 10000 + (shopNumber - 1) * smartTechnologyProducts.length + index,
            name: product.name,
            price: product.price,
            priceMax: product.priceMax,
            ...(product.priceUnit ? { priceUnit: product.priceUnit } : {}),
            stock: 10,
            img: `/products/smart-technology/${product.code}.webp`,
            sold: false,
            cat: channel.key,
          }))
      const existingNames = new Set(items.map((item) => item.name.trim().toLowerCase()))
      const existingImages = new Set(items.map((item) => item.img))
      for (const [index, product] of smartTechnologyProducts.entries()) {
        const imagePath = `/products/smart-technology/${product.code}.webp`
        if (existingNames.has(product.name.toLowerCase()) || existingImages.has(imagePath) ||
          items.length >= MAX_ITEMS_PER_CHANNEL) continue
        let id = 10000 + (shopNumber - 1) * smartTechnologyProducts.length + index
        if (productIds.has(id)) id = ++highestProductId
        highestProductId = Math.max(highestProductId, id)
        productIds.add(id)
        items.push({
          id,
          name: product.name,
          price: product.price,
          priceMax: product.priceMax,
          ...(product.priceUnit ? { priceUnit: product.priceUnit } : {}),
          stock: 10,
          img: imagePath,
          sold: false,
          cat: channel.key,
        })
        existingNames.add(product.name.toLowerCase())
        existingImages.add(imagePath)
      }
      return { ...channel, items: items.map((item) => ({ ...item, cat: channel.key })) }
    })
    db.smartTechnologyCatalogVersion = 1
    await writeDb(db, false)
  }
  return db
}

async function writeDb(db, persistUsers = true) {
  if (!databaseReady) databaseReady = initializeDatabase()
  await databaseReady
  const connection = await getPool().getConnection()
  try {
    await connection.beginTransaction()
    const state = {
      sessions: db.sessions,
      shops: db.shops,
      channels: db.channels,
      removedShopKeys: db.removedShopKeys,
      shopCatalogVersion: db.shopCatalogVersion,
      smartTechnologyCatalogVersion: db.smartTechnologyCatalogVersion,
    }
    await connection.execute('UPDATE mpie_state SET data = ? WHERE id = 1', [JSON.stringify(state)])
    if (persistUsers) {
      await connection.execute('DELETE FROM mpie_users')
      for (const user of db.users) await insertUser(connection, user)
    }
    await connection.commit()
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function persistNormalizedUsers(users) {
  const connection = await getPool().getConnection()
  try {
    await connection.beginTransaction()
    for (const { id, username, role, shopKey, previous } of users) {
      await connection.execute(
        `UPDATE mpie_users
         SET username = ?, role = ?, shop_key = ?
         WHERE id = ? AND username = ? AND role = ? AND shop_key <=> ?`,
        [username, role, shopKey, id, previous.username, previous.role, previous.shopKey],
      )
    }
    await connection.commit()
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

function normalizeUsers(users) {
  const changedUsers = []
  const usernames = new Set()
  for (const user of users) {
    const previous = { username: user.username, role: user.role, shopKey: user.shopKey }
    if (user.role === 'seller_admin') {
      user.role = 'online_selling'
    } else if (user.role === 'dosen') {
      user.role = 'dosen_online_selling'
    }
    const base = normalizeUsername(user.username || user.email?.split('@')[0] || user.name || 'user') || 'user'
    let username = base.slice(0, 32)
    let suffix = 2
    while (usernames.has(username)) {
      const ending = String(suffix++)
      username = `${base.slice(0, 32 - ending.length)}${ending}`
    }
    usernames.add(username)
    user.username = username
    if (Object.hasOwn(user, 'email')) delete user.email
    if (!isValidAssignment(user.role, user.shopKey)) {
      user.shopKey = user.role === 'superadmin' ||
        ['dosen_online_selling', 'dosen_komunikasi_bisnis', 'view_online_selling', 'view_komunikasi_bisnis'].includes(user.role)
        ? ALL_SHOPS_KEY
        : null
    }
    if (user.username !== previous.username || user.role !== previous.role || user.shopKey !== previous.shopKey) {
      changedUsers.push({ id: user.id, username: user.username, role: user.role, shopKey: user.shopKey, previous })
    }
  }
  return changedUsers
}

function insertUser(connection, user) {
  return connection.execute(
    `INSERT INTO mpie_users
      (id, name, username, role, shop_key, enabled, password_salt, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      user.id,
      user.name,
      user.username,
      user.role,
      user.shopKey || null,
      user.enabled === false ? 0 : 1,
      user.passwordSalt,
      user.passwordHash,
      user.createdAt || null,
    ],
  )
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    username: user.username || normalizeUsername(user.email?.split('@')[0] || user.name),
    role: user.role,
    shopKey: user.shopKey || null,
    enabled: user.enabled !== false,
  }
}

function assignmentTargetExists(catalog, role, shopKey) {
  if (role === 'superadmin') return shopKey === ALL_SHOPS_KEY
  if ([
    'dosen_online_selling',
    'dosen_komunikasi_bisnis',
    'view_online_selling',
    'view_komunikasi_bisnis',
  ].includes(role) && shopKey === ALL_SHOPS_KEY) return true
  if (isOnlineSellingShop(shopKey)) return Boolean(catalog.shops?.[shopKey])
  if (isCommunicationBusinessChannel(shopKey)) {
    return catalog.channels.some((channel) => channel.key === shopKey)
  }
  return false
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => {
    const separator = part.indexOf('=')
    return separator < 0 ? ['', ''] : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()]
  }).filter(([key]) => key))
}

function sessionTokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = await scryptAsync(password, salt, 64)
  return { salt, hash: derived.toString('hex') }
}

function normalizeUsername(value) {
  return typeof value === 'string'
    ? value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32)
    : ''
}

function validUsername(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9._-]{3,32}$/.test(value)
}

async function ensureSuperadmin() {
  const legacyEmail = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase()
  const username = normalizeUsername(process.env.SUPERADMIN_USERNAME || legacyEmail.split('@')[0])
  const password = process.env.SUPERADMIN_PASSWORD || ''
  if (!validUsername(username) || password.length < 12) return
  const db = await readDb()
  const existing = db.users.find((user) => user.username === username)
  if (existing) {
    if (existing.role === 'superadmin' && existing.shopKey !== ALL_SHOPS_KEY) {
      const result = await updateUser({ userId: existing.id, shopKey: ALL_SHOPS_KEY })
      if (result.error) throw new Error(result.error)
    }
    return
  }
  const credentials = await hashPassword(password)
  const user = {
    id: randomUUID(),
    name: 'Superadmin',
    username,
    role: 'superadmin',
    shopKey: ALL_SHOPS_KEY,
    enabled: true,
    passwordSalt: credentials.salt,
    passwordHash: credentials.hash,
    createdAt: new Date().toISOString(),
  }
  const connection = await getPool().getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    await connection.execute('SELECT id FROM mpie_state WHERE id = 1 FOR UPDATE')
    const [existingRows] = await connection.execute('SELECT id FROM mpie_users WHERE username = ?', [username])
    if (existingRows.length > 0) {
      await connection.rollback()
      transactionStarted = false
      return
    }
    await insertUser(connection, user)
    await connection.commit()
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function createManagedUser({ username, password, role, shopKey, actorRole, actorShopKey }) {
  if (!validUsername(username)) {
    return { error: 'Username harus 3–32 karakter, hanya huruf, angka, titik, garis bawah, atau tanda hubung.' }
  }
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) {
    return { error: 'Kata sandi harus berisi minimal 10 karakter.' }
  }
  if (!VALID_ROLES.includes(role)) {
    return { error: 'Role akun tidak valid.' }
  }
  if (!canAssignAccount({ role: actorRole, shopKey: actorShopKey }, role, shopKey)) {
    return { error: 'Role atau toko/kanal akun berada di luar cakupan akses Anda.' }
  }
  const catalog = await readDb()
  if (!assignmentTargetExists(catalog, role, shopKey)) {
    return { error: 'Toko/kanal yang dipilih tidak tersedia.' }
  }
  const normalizedUsername = normalizeUsername(username)
  const credentials = await hashPassword(password)
  const user = {
    id: randomUUID(),
    name: username.trim(),
    username: normalizedUsername,
    role,
    shopKey,
    enabled: true,
    passwordSalt: credentials.salt,
    passwordHash: credentials.hash,
    createdAt: new Date().toISOString(),
  }
  if (!databaseReady) databaseReady = initializeDatabase()
  await databaseReady
  const connection = await getPool().getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    await connection.execute('SELECT id FROM mpie_state WHERE id = 1 FOR UPDATE')
    const [existingRows] = await connection.execute(
      'SELECT id FROM mpie_users WHERE username = ?',
      [normalizedUsername],
    )
    if (existingRows.length > 0) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Username ini sudah digunakan.' }
    }
    await insertUser(connection, user)
    await connection.commit()
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
  return { user: publicUser(user) }
}

async function authenticateUser({ username, password }) {
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) return { error: 'Username atau kata sandi tidak cocok.' }
  const db = await readDb()
  const user = db.users.find((candidate) => candidate.username === normalizeUsername(username))
  if (!user || user.enabled === false) return { error: 'Username atau kata sandi tidak cocok.' }
  const derived = await scryptAsync(password, user.passwordSalt, 64)
  const expected = Buffer.from(user.passwordHash, 'hex')
  if (expected.length !== derived.length || !timingSafeEqual(expected, derived)) {
    return { error: 'Username atau kata sandi tidak cocok.' }
  }
  if (!user.shopKey) return { error: 'Akun belum ditetapkan ke toko. Hubungi Superadmin.' }
  return { user: publicUser(user), token: await createSession(db, user.id) }
}

async function createSession(db, userId) {
  const now = Date.now()
  db.sessions = db.sessions.filter((session) => session.expiresAt > now)
  const token = randomBytes(32).toString('base64url')
  db.sessions.push({ tokenHash: sessionTokenHash(token), userId, expiresAt: now + SESSION_AGE })
  await writeDb(db, false)
  return token
}

async function getUserFromToken(token) {
  if (!token) return null
  const db = await readDb()
  const hash = sessionTokenHash(token)
  const session = db.sessions.find((item) => item.tokenHash === hash && item.expiresAt > Date.now())
  const user = session && db.users.find((item) => item.id === session.userId && item.enabled !== false)
  if (user && !user.shopKey) return null
  return user ? publicUser(user) : null
}

async function getUserFromCookieHeader(header) {
  return getUserFromToken(parseCookies(header).mpie_session)
}

async function deleteSession(token) {
  if (!token) return
  const db = await readDb()
  const hash = sessionTokenHash(token)
  db.sessions = db.sessions.filter((session) => session.tokenHash !== hash)
  await writeDb(db, false)
}

async function listUsers() {
  return (await readDb()).users.map(publicUser)
}

async function updateUser({ userId, role, enabled, shopKey, actorRole, actorShopKey }) {
  if (!databaseReady) databaseReady = initializeDatabase()
  await databaseReady
  const connection = await getPool().getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    const [stateRows] = await connection.execute('SELECT data FROM mpie_state WHERE id = 1 FOR UPDATE')
    const state = typeof stateRows[0].data === 'string' ? JSON.parse(stateRows[0].data) : stateRows[0].data
    const [userRows] = await connection.execute(
      'SELECT id, name, username, role, shop_key, enabled FROM mpie_users WHERE id = ? FOR UPDATE',
      [userId],
    )
    const row = userRows[0]
    if (!row) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Akun tidak ditemukan.' }
    }
    if (role !== undefined && !VALID_ROLES.includes(role)) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Role tidak valid.' }
    }
    if (enabled !== undefined && typeof enabled !== 'boolean') {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Status akun tidak valid.' }
    }
    const user = {
      id: row.id,
      name: row.name,
      username: row.username,
      role: row.role,
      shopKey: row.shop_key,
      enabled: Boolean(row.enabled),
    }
    if (actorRole && !canManageAccount({ role: actorRole, shopKey: actorShopKey }, user)) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Akun ini berada di luar cakupan akses Anda.' }
    }
    const nextRole = role ?? user.role
    const nextShopKey = shopKey === undefined ? user.shopKey : shopKey
    const catalog = {
      shops: state.shops,
      channels: Array.isArray(state.channels) ? state.channels : COMMUNICATION_BUSINESS_CHANNELS,
    }
    if (actorRole && !canAssignAccount(
      { role: actorRole, shopKey: actorShopKey },
      nextRole,
      nextShopKey,
    )) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Role atau toko/kanal akun berada di luar cakupan akses Anda.' }
    }
    if (!isValidAssignment(nextRole, nextShopKey)) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Toko/kanal akun tidak valid untuk role ini.' }
    }
    if (!assignmentTargetExists(catalog, nextRole, nextShopKey)) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Toko/kanal yang dipilih tidak tersedia.' }
    }
    if (!ADMIN_ROLES.includes(nextRole) &&
      !['view_online_selling', 'view_komunikasi_bisnis'].includes(nextRole) &&
      nextShopKey === ALL_SHOPS_KEY) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Role ini harus memiliki satu toko tertentu.' }
    }
    const nextEnabled = enabled ?? user.enabled
    if (ADMIN_ROLES.includes(user.role) && user.enabled &&
      (!ADMIN_ROLES.includes(nextRole) || !nextEnabled)) {
      const [adminRows] = await connection.execute(
        `SELECT COUNT(*) AS count FROM mpie_users WHERE role IN (${ADMIN_ROLES.map(() => '?').join(', ')}) AND enabled = 1 AND id <> ?`,
        [...ADMIN_ROLES, user.id],
      )
      if (Number(adminRows[0].count) === 0) {
        await connection.rollback()
        transactionStarted = false
        return { error: 'Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan role-nya.' }
      }
    }
    await connection.execute(
      'UPDATE mpie_users SET role = ?, shop_key = ?, enabled = ? WHERE id = ?',
      [nextRole, nextShopKey, nextEnabled ? 1 : 0, user.id],
    )
    const [savedRows] = await connection.execute(
      'SELECT role, shop_key, enabled FROM mpie_users WHERE id = ?',
      [user.id],
    )
    const savedUser = savedRows[0]
    if (!savedUser || savedUser.role !== nextRole || savedUser.shop_key !== nextShopKey ||
      Boolean(savedUser.enabled) !== nextEnabled) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Perubahan akun tidak berhasil tersimpan. Coba simpan lagi.' }
    }
    if (!nextEnabled) {
      state.sessions = (Array.isArray(state.sessions) ? state.sessions : [])
        .filter((session) => session.userId !== user.id)
      await connection.execute('UPDATE mpie_state SET data = ? WHERE id = 1', [JSON.stringify(state)])
    }
    await connection.commit()
    transactionStarted = false
    if (user.role !== nextRole || user.shopKey !== nextShopKey || user.enabled !== nextEnabled) {
      process.emit('mpie:user-access-updated', user.id)
    }
    return {
      user: publicUser({
        ...user,
        role: savedUser.role,
        shopKey: savedUser.shop_key,
        enabled: Boolean(savedUser.enabled),
      }),
    }
  } catch (error) {
    if (transactionStarted) await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function deleteUser(userId, actorRole, actorShopKey) {
  if (!databaseReady) databaseReady = initializeDatabase()
  await databaseReady
  const connection = await getPool().getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    const [stateRows] = await connection.execute('SELECT data FROM mpie_state WHERE id = 1 FOR UPDATE')
    const state = typeof stateRows[0].data === 'string' ? JSON.parse(stateRows[0].data) : stateRows[0].data
    const [userRows] = await connection.execute(
      'SELECT id, name, username, role, shop_key, enabled FROM mpie_users WHERE id = ? FOR UPDATE',
      [userId],
    )
    const row = userRows[0]
    if (!row) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Akun tidak ditemukan.' }
    }
    const user = {
      id: row.id,
      name: row.name,
      username: row.username,
      role: row.role,
      shopKey: row.shop_key,
      enabled: Boolean(row.enabled),
    }
    if (actorRole && !canManageAccount({ role: actorRole, shopKey: actorShopKey }, user)) {
      await connection.rollback()
      transactionStarted = false
      return { error: 'Akun ini berada di luar cakupan akses Anda.' }
    }
    if (ADMIN_ROLES.includes(user.role) && user.enabled) {
      const [adminRows] = await connection.execute(
        `SELECT COUNT(*) AS count FROM mpie_users WHERE role IN (${ADMIN_ROLES.map(() => '?').join(', ')}) AND enabled = 1 AND id <> ?`,
        [...ADMIN_ROLES, user.id],
      )
      if (Number(adminRows[0].count) === 0) {
        await connection.rollback()
        transactionStarted = false
        return { error: 'Admin aktif terakhir tidak dapat dihapus.' }
      }
    }
    await connection.execute('DELETE FROM mpie_users WHERE id = ?', [user.id])
    state.sessions = (Array.isArray(state.sessions) ? state.sessions : [])
      .filter((session) => session.userId !== user.id)
    await connection.execute('UPDATE mpie_state SET data = ? WHERE id = 1', [JSON.stringify(state)])
    await connection.commit()
    transactionStarted = false
    process.emit('mpie:user-access-updated', user.id)
    return { user: publicUser(user) }
  } catch (error) {
    if (transactionStarted) await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function getShops() {
  return (await readDb()).shops
}

async function getShopCatalog() {
  const db = await readDb()
  return { shops: db.shops, channels: db.channels }
}

async function saveShops(shops, allowedShopKey = null, { persist = true } = {}) {
  if (!shops || typeof shops !== 'object' || Array.isArray(shops)) return { error: 'Data etalase tidak valid.' }
  const db = await readDb()
  const shopKeys = Object.keys(db.shops)
  const requestedKeys = Object.keys(shops)
  const productIds = new Set()
  let imageSize = 0
  const normalizedShops = allowedShopKey ? { ...db.shops } : {}
  if (!requestedKeys.length || requestedKeys.some((key) => !shopKeys.includes(key)) ||
    (allowedShopKey && requestedKeys.some((key) => key !== allowedShopKey)) ||
    (!allowedShopKey && shopKeys.some((key) => !Object.hasOwn(shops, key)))) {
    return { error: 'Daftar toko tidak valid.' }
  }
  for (const key of shopKeys) {
    if (requestedKeys.includes(key)) continue
    for (const item of db.shops[key].items) {
      productIds.add(item.id)
      if (typeof item.img === 'string') imageSize += item.img.length
    }
  }
  if (imageSize > 7_000_000) return { error: 'Ukuran total gambar etalase terlalu besar.' }
  for (const key of requestedKeys) {
    const shop = shops[key]
    if (!shop || typeof shop !== 'object' || Array.isArray(shop) ||
      typeof shop.n !== 'string' || shop.n.trim().length < 2 || shop.n.length > 80 ||
      !Array.isArray(shop.items) || shop.items.length > MAX_PRODUCTS_PER_SHOP) {
      return { error: 'Informasi toko atau jumlah produk tidak valid.' }
    }
    const normalizedItems = []
    for (const item of shop.items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'Data produk tidak valid.' }
      const validImage = item.img === null || (
        typeof item.img === 'string' &&
        (
          item.img.length <= 1_000_000 &&
          /^data:image\/(?:jpeg|png|webp);base64,/.test(item.img) ||
          /^\/products\/smart-technology\/[A-E]\d{2}\.webp$/.test(item.img)
        )
      )
      if (!Number.isSafeInteger(item.id) || typeof item.name !== 'string' || item.name.trim().length < 2 ||
        item.name.length > 120 || !Number.isSafeInteger(item.price) || item.price < 0 ||
        (item.priceMax !== undefined && item.priceMax !== null &&
          (!Number.isSafeInteger(item.priceMax) || item.priceMax < item.price)) ||
        (item.priceUnit !== undefined && (typeof item.priceUnit !== 'string' || item.priceUnit.length > 20)) ||
        !Number.isSafeInteger(item.stock) || item.stock < 0 || typeof item.sold !== 'boolean' ||
        item.cat !== key || !validImage ||
        (item.discount !== undefined && (!Number.isFinite(item.discount) || item.discount < 0 || item.discount > 100))) {
        return { error: 'Data produk tidak valid.' }
      }
      if (productIds.has(item.id)) return { error: 'ID produk harus unik.' }
      productIds.add(item.id)
      if (typeof item.img === 'string') imageSize += item.img.length
      if (imageSize > 7_000_000) return { error: 'Ukuran total gambar etalase terlalu besar.' }
      normalizedItems.push({
        id: item.id,
        name: item.name.trim(),
        price: item.price,
        ...(item.priceMax === undefined ? {} : { priceMax: item.priceMax }),
        ...(item.priceUnit === undefined ? {} : { priceUnit: item.priceUnit }),
        stock: item.stock,
        img: item.img,
        sold: item.sold,
        cat: key,
        ...(item.discount === undefined ? {} : { discount: item.discount }),
      })
    }
    normalizedShops[key] = { n: shop.n.trim(), items: normalizedItems }
  }
  const savedShops = allowedShopKey ? { ...db.shops, ...normalizedShops } : normalizedShops
  if (persist) {
    db.shops = savedShops
    await writeDb(db, false)
  }
  return { shops: savedShops }
}

async function saveCommunicationChannelItems({ channelKey, items, actorRole, actorShopKey, persist = true }) {
  const canManageChannel = actorRole === 'superadmin' ||
    (['komunikasi_bisnis', 'dosen_komunikasi_bisnis'].includes(actorRole) &&
      (actorShopKey === channelKey || actorRole === 'dosen_komunikasi_bisnis' && actorShopKey === ALL_SHOPS_KEY))
  if (!canManageChannel) return { error: 'Akun ini tidak dapat mengelola etalase kanal tersebut.' }
  if (!isCommunicationBusinessChannel(channelKey) || !Array.isArray(items) || items.length > MAX_ITEMS_PER_CHANNEL) {
    return { error: 'Kanal atau jumlah produk tidak valid.' }
  }
  const db = await readDb()
  const channel = db.channels.find((entry) => entry.key === channelKey)
  if (!channel) return { error: 'Kanal Komunikasi Bisnis tidak ditemukan.' }
  const productIds = new Set()
  for (const shop of Object.values(db.shops)) {
    for (const item of shop.items) productIds.add(item.id)
  }
  for (const existingChannel of db.channels) {
    if (existingChannel.key === channelKey) continue
    for (const item of existingChannel.items || []) productIds.add(item.id)
  }
  let imageSize = 0
  const normalizedItems = []
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'Data produk tidak valid.' }
    const validImage = item.img === null || (
      typeof item.img === 'string' &&
      item.img.length <= 1_000_000 &&
      /^data:image\/(?:jpeg|png|webp);base64,/.test(item.img) ||
      typeof item.img === 'string' &&
      /^\/products\/smart-technology\/[A-E]\d{2}\.webp$/.test(item.img)
    )
    if (!Number.isSafeInteger(item.id) || productIds.has(item.id) ||
      typeof item.name !== 'string' || item.name.trim().length < 2 || item.name.length > 120 ||
      !Number.isSafeInteger(item.price) || item.price < 0 ||
      (item.priceMax !== undefined && item.priceMax !== null &&
        (!Number.isSafeInteger(item.priceMax) || item.priceMax < item.price)) ||
      (item.priceUnit !== undefined && (typeof item.priceUnit !== 'string' || item.priceUnit.length > 20)) ||
      !Number.isSafeInteger(item.stock) || item.stock < 0 || typeof item.sold !== 'boolean' ||
      item.cat !== channelKey || !validImage ||
      (item.discount !== undefined && (!Number.isFinite(item.discount) || item.discount < 0 || item.discount > 100))) {
      return { error: 'Data produk tidak valid.' }
    }
    productIds.add(item.id)
    if (typeof item.img === 'string') imageSize += item.img.length
    if (imageSize > 7_000_000) return { error: 'Ukuran total gambar etalase terlalu besar.' }
    normalizedItems.push({
      id: item.id,
      name: item.name.trim(),
      price: item.price,
      ...(item.priceMax === undefined ? {} : { priceMax: item.priceMax }),
      ...(item.priceUnit === undefined ? {} : { priceUnit: item.priceUnit }),
      stock: item.stock,
      img: item.img,
      sold: item.sold,
      cat: channelKey,
      ...(item.discount === undefined ? {} : { discount: item.discount }),
    })
  }
  const channels = db.channels.map((entry) =>
    entry.key === channelKey ? { ...entry, items: normalizedItems } : entry)
  if (persist) {
    channel.items = normalizedItems
    await writeDb(db, false)
  }
  return { channels }
}

async function createCatalogEntry({ domain, name, actorRole, actorShopKey }) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return { error: 'Nama toko/kanal harus terdiri dari 2–80 karakter.' }
  }
  const canManageOnlineSelling = actorRole === 'superadmin' ||
    (actorRole === 'dosen_online_selling' && actorShopKey === ALL_SHOPS_KEY)
  const canManageCommunicationBusiness = actorRole === 'superadmin' ||
    (actorRole === 'dosen_komunikasi_bisnis' && actorShopKey === ALL_SHOPS_KEY)
  if (domain === 'online_selling' && !canManageOnlineSelling) {
    return { error: 'Dosen hanya dapat menambah toko dengan cakupan Semua Toko.' }
  }
  if (domain === 'komunikasi_bisnis' && !canManageCommunicationBusiness) {
    return { error: 'Hanya Superadmin atau Dosen Komunikasi Bisnis dengan cakupan Semua Kanal yang dapat menambah kanal.' }
  }
  if (!['online_selling', 'komunikasi_bisnis'].includes(domain)) {
    return { error: 'Area toko/kanal tidak valid.' }
  }

  const db = await readDb()
  let key
  if (domain === 'online_selling') {
    do {
      key = `toko_${randomUUID().replaceAll('-', '').slice(0, 16)}`
    } while (db.shops[key])
    db.shops[key] = { n: name.trim(), items: [] }
  } else {
    const channelNumber = Array.from({ length: 7 }, (_, index) => index + 1)
      .find((number) => !db.channels.some((channel) => channel.key === `komunikasi_bisnis_${number}`))
    if (!channelNumber) return { error: 'Semua 7 kanal Komunikasi Bisnis sudah tersedia.' }
    key = `komunikasi_bisnis_${channelNumber}`
    db.channels.push({ key, name: name.trim() })
    db.channels.sort((left, right) => left.key.localeCompare(right.key, 'en', { numeric: true }))
  }
  await writeDb(db, false)
  return { key, shops: db.shops, channels: db.channels }
}

async function deleteCatalogEntry({
  domain,
  key,
  actorRole,
  actorShopKey,
  liveActive,
}) {
  const canManageOnlineSelling = actorRole === 'superadmin' ||
    (actorRole === 'dosen_online_selling' && actorShopKey === ALL_SHOPS_KEY)
  const canManageCommunicationBusiness = actorRole === 'superadmin' ||
    (actorRole === 'dosen_komunikasi_bisnis' && actorShopKey === ALL_SHOPS_KEY)
  if (domain === 'online_selling' && !canManageOnlineSelling) {
    return { error: 'Dosen hanya dapat menghapus toko dengan cakupan Semua Toko.' }
  }
  if (domain === 'komunikasi_bisnis' && !canManageCommunicationBusiness) {
    return { error: 'Hanya Superadmin atau Dosen Komunikasi Bisnis dengan cakupan Semua Kanal yang dapat menghapus kanal.' }
  }
  if (!['online_selling', 'komunikasi_bisnis'].includes(domain)) {
    return { error: 'Area toko/kanal tidak valid.' }
  }
  const db = await readDb()
  if (domain === 'online_selling') {
    if (!db.shops[key]) return { error: 'Toko tidak ditemukan.' }
    if (db.users.some((user) => user.shopKey === key)) {
      return { error: 'Toko masih ditetapkan ke satu atau beberapa akun.' }
    }
    if (liveActive) return { error: 'Toko masih memiliki live aktif.' }
    delete db.shops[key]
    if (Object.hasOwn(defaultShops, key) && !db.removedShopKeys.includes(key)) {
      db.removedShopKeys.push(key)
    }
  } else {
    if (!isCommunicationBusinessChannel(key) || !db.channels.some((channel) => channel.key === key)) {
      return { error: 'Kanal tidak ditemukan.' }
    }
    if (db.users.some((user) => user.shopKey === key)) {
      return { error: 'Kanal masih ditetapkan ke satu atau beberapa akun.' }
    }
    if (liveActive) return { error: 'Kanal masih memiliki live aktif.' }
    db.channels = db.channels.filter((channel) => channel.key !== key)
  }
  await writeDb(db, false)
  return { key, shops: db.shops, channels: db.channels }
}

function serializeUser(user) {
  return JSON.stringify(publicUser(user))
}

module.exports = {
  SESSION_AGE,
  ALL_SHOPS_KEY,
  COMMUNICATION_BUSINESS_CHANNELS,
  LIVE_ONLINE_SELLING_SHOPS,
  authenticateUser,
  createManagedUser,
  createCatalogEntry,
  deleteUser,
  deleteCatalogEntry,
  deleteSession,
  ensureSuperadmin,
  getShops,
  getShopCatalog,
  getUserFromCookieHeader,
  getUserFromToken,
  listUsers,
  parseCookies,
  publicUser,
  readDb,
  saveShops,
  saveCommunicationChannelItems,
  serializeUser,
  shopKeys: Object.keys(defaultShops),
  updateUser,
}
