'use client'
import { memo, useState, useEffect, useRef } from 'react'
import smartTechnologyProducts from '../data/smart-technology-products.json'

const rp = (n) => 'Rp' + Number(n).toLocaleString('id-ID')
const discountedPrice = (item) => Math.round(item.price * (100 - (item.discount || 0)) / 100)
const readAuthJson = async (response) => {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json') && !contentType.includes('+json')) {
    console.error('Auth endpoint returned a non-JSON response:', {
      status: response.status,
      contentType,
    })
    throw new Error('Server autentikasi salah merespons. Muat ulang halaman; jika masih terjadi, pastikan /api/auth/* diarahkan ke server aplikasi.')
  }
  try {
    return await response.json()
  } catch (error) {
    console.error('Auth endpoint returned invalid JSON:', error)
    throw new Error('Respons server autentikasi tidak valid. Muat ulang halaman.')
  }
}
const ONLINE_SELLING = 'online_selling'
const COMMUNICATION_BUSINESS = 'komunikasi_bisnis'
const ALL_SHOPS_KEY = 'all'
const roleForAccountSelection = (type, domain) => {
  if (type === 'superadmin') return 'superadmin'
  if (type === 'operator') return domain === COMMUNICATION_BUSINESS ? 'komunikasi_bisnis' : 'online_selling'
  if (type === 'dosen') return domain === COMMUNICATION_BUSINESS ? 'dosen_komunikasi_bisnis' : 'dosen_online_selling'
  if (type === 'view') return domain === COMMUNICATION_BUSINESS ? 'view_komunikasi_bisnis' : 'view_online_selling'
  return ''
}
const COMMUNICATION_BUSINESS_CHANNELS = Array.from({ length: 7 }, (_, index) => ({
  key: `${COMMUNICATION_BUSINESS}_${index + 1}`,
  name: `Komunikasi Bisnis - ${index + 1}`,
  items: [],
}))
const hasAdminPrivileges = (role) => ['superadmin', 'dosen_online_selling', 'dosen_komunikasi_bisnis'].includes(role)
const hasSellingPrivileges = (role) => ['online_selling', 'dosen_online_selling', 'superadmin'].includes(role)
const isViewOnlyRole = (role) => ['view_online_selling', 'view_komunikasi_bisnis'].includes(role)
const isCommunicationBusinessChannel = (key) => COMMUNICATION_BUSINESS_CHANNELS.some((channel) => channel.key === key)
const isRoleInDomain = (role, domain) => {
  if (role === 'superadmin') return true
  if (domain === ONLINE_SELLING) return ['online_selling', 'dosen_online_selling', 'view_online_selling'].includes(role)
  return ['komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'view_komunikasi_bisnis'].includes(role)
}
const canStartLiveInDomain = (role, domain) => role === 'superadmin' ||
  (domain === ONLINE_SELLING && ['online_selling', 'dosen_online_selling'].includes(role)) ||
  (domain === COMMUNICATION_BUSINESS && ['komunikasi_bisnis', 'dosen_komunikasi_bisnis'].includes(role))
const ROLE_LABELS = {
  online_selling: 'Online Selling',
  dosen_online_selling: 'Dosen - Online Selling',
  view_online_selling: 'View',
  komunikasi_bisnis: 'Komunikasi Bisnis',
  dosen_komunikasi_bisnis: 'Dosen - Komunikasi Bisnis',
  view_komunikasi_bisnis: 'View',
  superadmin: 'Superadmin',
}
const managedRolesFor = (role) => {
  if (role === 'superadmin') return ['online_selling', 'dosen_online_selling', 'view_online_selling', 'komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'view_komunikasi_bisnis', 'superadmin']
  if (role === 'dosen_online_selling') return ['online_selling', 'dosen_online_selling', 'view_online_selling']
  if (role === 'dosen_komunikasi_bisnis') return ['komunikasi_bisnis', 'dosen_komunikasi_bisnis', 'view_komunikasi_bisnis']
  return []
}
const assignmentsFor = (role, actor, shops, channels) => {
  if (!actor || role === 'superadmin') return role === 'superadmin' ? [{ key: ALL_SHOPS_KEY, name: 'Semua Area' }] : []
  if (isRoleInDomain(role, ONLINE_SELLING)) {
    const assignments = Object.entries(shops)
      .filter(([key]) => actor.role === 'superadmin' || actor.shopKey === ALL_SHOPS_KEY || actor.shopKey === key)
      .map(([key, shop]) => ({ key, name: shop.n }))
    const canAssignAll = ['dosen_online_selling', 'view_online_selling'].includes(role) &&
      (actor.role === 'superadmin' || (actor.role === 'dosen_online_selling' && actor.shopKey === ALL_SHOPS_KEY))
    return canAssignAll ? [{ key: ALL_SHOPS_KEY, name: 'Semua Toko Online Selling' }, ...assignments] : assignments
  }
  const assignments = channels
    .filter((channel) => actor.role === 'superadmin' || actor.shopKey === ALL_SHOPS_KEY || actor.shopKey === channel.key)
    .map(({ key, name }) => ({ key, name }))
  const canAssignAll = ['dosen_komunikasi_bisnis', 'view_komunikasi_bisnis'].includes(role) &&
    (actor.role === 'superadmin' || (actor.role === 'dosen_komunikasi_bisnis' && actor.shopKey === ALL_SHOPS_KEY))
  return canAssignAll ? [{ key: ALL_SHOPS_KEY, name: 'Semua Kanal Komunikasi Bisnis' }, ...assignments] : assignments
}
const viewAssignmentsFor = (actor, shops, channels) => {
  if (actor?.role === 'superadmin') {
    return [
      { key: ALL_SHOPS_KEY, name: 'Semua' },
      ...Object.entries(shops).map(([key, shop]) => ({ key, name: shop.n })),
      ...channels.map(({ key, name }) => ({ key, name })),
    ]
  }
  const viewRole = actor?.role === 'dosen_komunikasi_bisnis'
    ? 'view_komunikasi_bisnis'
    : 'view_online_selling'
  return assignmentsFor(viewRole, actor, shops, channels)
}
const assignmentNameFor = (role, shopKey, shops, channels) => {
  if (shopKey === ALL_SHOPS_KEY) {
    if (role === 'superadmin') return 'Semua Area'
    if (['view_online_selling', 'view_komunikasi_bisnis'].includes(role)) {
      return 'Semua Live (Online Selling & Komunikasi Bisnis)'
    }
    return role === 'dosen_komunikasi_bisnis' ? 'Semua Kanal Komunikasi Bisnis' : 'Semua Toko Online Selling'
  }
  return shops[shopKey]?.n ||
    channels.find((channel) => channel.key === shopKey)?.name ||
    'Toko/kanal belum ditentukan'
}
const compareAdminUsers = (left, right) => {
  const leftIsAdmin = left.role === 'superadmin'
  const rightIsAdmin = right.role === 'superadmin'
  if (leftIsAdmin !== rightIsAdmin) return leftIsAdmin ? -1 : 1
  const byUsername = (left.username || '').localeCompare(right.username || '', 'id', { numeric: true, sensitivity: 'base' })
  return byUsername || (left.name || '').localeCompare(right.name || '', 'id', { sensitivity: 'base' })
}
const MAX_PRODUCTS_PER_SHOP = 10
const MAX_ITEMS_PER_CHANNEL = 50
const PRODUCT_CROP_SIZE = 440
const adminUserDraftStorageKey = (actorId, userId) => `mpie-admin-user-draft:${actorId}:${userId}`
const savedAdminAssignment = (user) =>
  user.shopKey || (isViewOnlyRole(user.role) ? ALL_SHOPS_KEY : '')
const defaultAdminUserDraft = (user) => ({
  role: user.role,
  shopKey: savedAdminAssignment(user),
})
const shopEntryScreenFor = (user) => user.shopKey === ALL_SHOPS_KEY
  ? user.role === 'dosen_komunikasi_bisnis' ? 'kb' : 's1'
  : 's2'
const landingScreenFor = (user) => {
  if (isViewOnlyRole(user.role)) return 'dashboard'
  if (user.shopKey === ALL_SHOPS_KEY && hasAdminPrivileges(user.role)) return 'admin'
  if (user.role === 'dosen_komunikasi_bisnis') return 's2'
  return user.shopKey && user.shopKey !== ALL_SHOPS_KEY ? 's2' : 'auth'
}
const IC = {
  perabot: <><path d="M4 11h16v8H4z" /><path d="M7 11V7h10v4M6 19v2m12-2v2" /></>,
  mainan: <><circle cx="8" cy="12" r="3" /><circle cx="16" cy="12" r="3" /><path d="M11 12h2M6 7l2-3m10 3-2-3" /></>,
  jasa_desain_custom: <><path d="M4 19h16M5 16l9-9 5 5-9 9H5z" /><path d="M14 7l2-2 3 3-2 2" /></>,
  baju: <path d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 01-8 0z" />,
  sepatu: <path d="M3 17v-3c2 0 3-1 4-3l1-3 3 2c1 1 3 1 5 2 3 1 5 2 5 4v1z" />,
  makanan: <path d="M5 11a7 7 0 0114 0zM4 13h16v2H4zM5 17h14v1a2 2 0 01-2 2H7a2 2 0 01-2-2z" />,
  elektronik: <path d="M13 2 3 13h7l-1 9 12-13h-7z" />,
  laptop: <path d="M4 4h16v12H4zM2 18h20l-2 3H4z" />,
  kamera: <><path d="M4 7h4l2-2h4l2 2h4v13H4z" /><circle cx="12" cy="13.5" r="3.5" fill="white" /></>,
}
const GR = [['#f9a8c4', '#c03a6e'], ['#a8c7f9', '#3a62c0'], ['#f9d9a8', '#c0803a'], ['#b5f0c8', '#2f9a5c'], ['#d4b8f5', '#7a3ac0']]
const NAMES = ['rina_', 'dedi99', 'sasa.mm', 'bayu_', 'nadia', 'kikik', 'joko.s', 'tyas', 'alvin', 'mey']
const rnd = (a) => a[Math.floor(Math.random() * a.length)]

function initShops() {
  const d = {
    perabot: ['Perabot', []],
    mainan: ['Mainan', []],
    elektronik: ['Elektronik', []],
    jasa_desain_custom: ['Jasa Desain Custom', []],
  }
  let id = 0
  const out = {}
  for (const k in d) out[k] = { n: d[k][0], items: d[k][1].map((a, idx) => ({ id: ++id, name: a[0], price: a[1], stock: 4 + ((idx + 1) * 2), img: null, sold: false, cat: k })) }
  return out
}

const Thumb = memo(function Thumb({ i }) {
  if (i.img) return <div className={'th' + (i.cat?.startsWith('smart_technology_') ? ' smart-technology' : '')}><img src={i.img} alt="" loading="lazy" decoding="async" /></div>
  const g = GR[i.id % GR.length]
  return (
    <div className="th" style={{ background: `linear-gradient(145deg,${g[0]},${g[1]})` }}>
      <div className="ph"><svg width="46%" height="46%" viewBox="0 0 24 24" fill="#ffffffcc">{IC[i.cat]}</svg></div>
    </div>
  )
})

const Price = memo(function Price({ item }) {
  const discount = item.discount || 0
  const formatPrice = (price) => rp(Math.round(price * (100 - discount) / 100))
  const formatRange = () => {
    const minimum = formatPrice(item.price)
    if (Number.isSafeInteger(item.priceMax)) return `${minimum}–${formatPrice(item.priceMax)}`
    if (item.priceMax === null) return `${minimum}+`
    return minimum
  }
  return (
    <span className={'price' + (discount ? ' has-discount' : '')}>
      {discount > 0 && <del>{rp(item.price)}{Number.isSafeInteger(item.priceMax) ? `–${rp(item.priceMax)}` : item.priceMax === null ? '+' : ''}</del>}
      <strong>{formatRange()}{item.priceUnit ? ` / ${item.priceUnit}` : ''}</strong>
      {discount > 0 && <small>{discount}% OFF</small>}
    </span>
  )
})

const Back = ({ onClick, color = '#fff' }) => (
  <button className="back" onClick={onClick}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
)

function formatLiveDuration(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60
  return [hours, minutes, remainingSeconds].map((value) => String(value).padStart(2, '0')).join(':')
}

function ThemeToggle({ theme, onToggle }) {
  const isDark = theme === 'dark'
  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      title={isDark ? 'Mode terang' : 'Mode gelap'}
    >
      {isDark
        ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
        : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20.5 14.2A8.5 8.5 0 019.8 3.5 8.5 8.5 0 1020.5 14.2z" /></svg>}
      <span>{isDark ? 'Terang' : 'Gelap'}</span>
    </button>
  )
}

export default function Page() {
  const [shops, setShops] = useState(initShops)
  const [communicationChannels, setCommunicationChannels] = useState(COMMUNICATION_BUSINESS_CHANNELS)
  const [newShopName, setNewShopName] = useState('')
  const [newChannelName, setNewChannelName] = useState('')
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [cur, setCur] = useState(null)
  const [theme, setTheme] = useState('light')
  const [screen, setScreen] = useState('checking')
  const [authUser, setAuthUser] = useState(null)
  const [authUsername, setAuthUsername] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [socketReady, setSocketReady] = useState(false)
  const [socketIssue, setSocketIssue] = useState('')
  const [socketReconnectKey, setSocketReconnectKey] = useState(0)
  const [liveSessions, setLiveSessions] = useState([])
  const [liveListReady, setLiveListReady] = useState(false)
  const [pendingCatalogTarget, setPendingCatalogTarget] = useState(null)
  const [activeLiveId, setActiveLiveId] = useState(null)
  const [remoteStreams, setRemoteStreams] = useState({})
  const [audioEnabled, setAudioEnabled] = useState(false)
  const [startingLive, setStartingLive] = useState(false)
  const [liveConfirmOpen, setLiveConfirmOpen] = useState(false)
  const [cameraPreviewReady, setCameraPreviewReady] = useState(false)
  const [endLiveId, setEndLiveId] = useState(null)
  const [liveChat, setLiveChat] = useState([])
  const chatRef = useRef(null)
  const chatFollowBottomRef = useRef(true)
  const [liveTransition, setLiveTransition] = useState('')
  const [adminUsers, setAdminUsers] = useState([])
  const [adminUserDrafts, setAdminUserDrafts] = useState({})
  const [adminError, setAdminError] = useState('')
  const [adminUserBusy, setAdminUserBusy] = useState('')
  const adminUserMutationVersionRef = useRef(0)
  const [adminUsername, setAdminUsername] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminRole, setAdminRole] = useState('dosen_online_selling')
  const [adminAccountType, setAdminAccountType] = useState('dosen')
  const [adminDomain, setAdminDomain] = useState(ONLINE_SELLING)
  const [adminShopKey, setAdminShopKey] = useState('')
  const [adminCreateBusy, setAdminCreateBusy] = useState(false)
  const [adminDeleteBusy, setAdminDeleteBusy] = useState('')
  const [pinned, setPinned] = useState(null)
  const [chat, setChat] = useState([])
  const [viewers, setViewers] = useState(0)
  const [liveElapsedSeconds, setLiveElapsedSeconds] = useState(0)
  const [sheet, setSheet] = useState(false)
  const [sheetAddOpen, setSheetAddOpen] = useState(false)
  const [tab, setTab] = useState('L')
  const [toast, setToast] = useState('')
  const [cmt, setCmt] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraFacingMode, setCameraFacingMode] = useState('user')
  const [switchingCamera, setSwitchingCamera] = useState(false)
  const [fn, setFn] = useState('')
  const [fp, setFp] = useState('')
  const [fpmax, setFpmax] = useState('')
  const [discountInput, setDiscountInput] = useState('0')
  const [stockInput, setStockInput] = useState('1')
  const [editingProductId, setEditingProductId] = useState(null)
  const [editProduct, setEditProduct] = useState(null)
  const [fimg, setFimg] = useState(null)
  const [cropSource, setCropSource] = useState(null)
  const [cropZoom, setCropZoom] = useState(1)
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
  const uid = useRef(100)
  const cid = useRef(0)
  const tt = useRef(null)
  const videoRef = useRef(null)
  const cropCanvasRef = useRef(null)
  const cropDragRef = useRef(null)
  const commentInputRef = useRef(null)
  const cameraPreviewRef = useRef(null)
  const streamRef = useRef(null)
  const socketRef = useRef(null)
  const peerConnectionsRef = useRef(new Map())
  const pendingCandidatesRef = useRef(new Map())
  const joinedLivesRef = useRef(new Set())
  const liveRetryRef = useRef(new Map())
  const hostLiveIdRef = useRef(null)
  const startingLiveRef = useRef(false)
  const livePreparationRef = useRef(0)
  const activeLiveIdRef = useRef(activeLiveId)
  const liveTouchStartRef = useRef(null)
  const liveNavigationLockRef = useRef(0)
  const liveTransitionTimerRef = useRef(null)

  const selectedCatalog = cur
    ? isCommunicationBusinessChannel(cur)
      ? communicationChannels.find((channel) => channel.key === cur)
      : shops[cur]
    : null
  const shop = selectedCatalog
    ? { ...selectedCatalog, n: selectedCatalog.n || selectedCatalog.name, items: selectedCatalog.items || [] }
    : null
  const items = shop?.items || []
  const managedRoleOptions = managedRolesFor(authUser?.role)
  const adminDomainOptions = authUser?.role === 'superadmin'
    ? adminAccountType === 'view'
      ? [ONLINE_SELLING, COMMUNICATION_BUSINESS, ALL_SHOPS_KEY]
      : [ONLINE_SELLING, COMMUNICATION_BUSINESS]
    : authUser?.role === 'dosen_komunikasi_bisnis'
      ? [COMMUNICATION_BUSINESS]
      : [ONLINE_SELLING]
  const effectiveAdminDomain = adminDomainOptions.includes(adminDomain)
    ? adminDomain
    : adminDomainOptions[0] || ONLINE_SELLING
  const effectiveAdminRole = roleForAccountSelection(
    adminAccountType,
    adminAccountType === 'superadmin' ? ALL_SHOPS_KEY : effectiveAdminDomain,
  )
  const adminAccountTypeOptions = [
    { key: 'dosen', label: 'Dosen' },
    { key: 'view', label: 'View' },
    { key: 'operator', label: 'Live & Etalase' },
    ...(managedRoleOptions.includes('superadmin') ? [{ key: 'superadmin', label: 'Superadmin' }] : []),
  ].filter((option) => managedRoleOptions.includes(
    roleForAccountSelection(option.key, option.key === 'superadmin' ? ALL_SHOPS_KEY : effectiveAdminDomain),
  ) && (effectiveAdminDomain !== ALL_SHOPS_KEY || option.key === 'view'))
  const managedAssignmentOptions = effectiveAdminDomain === ALL_SHOPS_KEY && adminAccountType === 'view'
    ? [{ key: ALL_SHOPS_KEY, name: 'Semua Live (Online Selling & Komunikasi Bisnis)' }]
    : assignmentsFor(effectiveAdminRole, authUser, shops, communicationChannels)
  const sortedAdminUsers = [...adminUsers].sort(compareAdminUsers)
  const canManageOnlineCatalog = authUser?.role === 'superadmin' ||
    (authUser?.role === 'dosen_online_selling' && authUser?.shopKey === ALL_SHOPS_KEY)
  const canManageCommunicationCatalog = authUser?.role === 'superadmin' ||
    (authUser?.role === 'dosen_komunikasi_bisnis' && authUser?.shopKey === ALL_SHOPS_KEY)
  const isCommunicationCatalog = isCommunicationBusinessChannel(cur)
  const productLimit = isCommunicationCatalog ? MAX_ITEMS_PER_CHANNEL : MAX_PRODUCTS_PER_SHOP
  const canManageCurrentCatalog = isCommunicationCatalog
    ? canManageCommunicationCatalog || ['komunikasi_bisnis', 'dosen_komunikasi_bisnis'].includes(authUser?.role) && (authUser?.shopKey === cur || authUser?.role === 'dosen_komunikasi_bisnis' && authUser?.shopKey === ALL_SHOPS_KEY)
    : hasSellingPrivileges(authUser?.role)
  const avail = items.filter((i) => !i.sold)
  const activeLive = liveSessions.find((live) => live.id === activeLiveId)
  const ownLive = liveSessions.find((live) => live.hostUserId === authUser?.id)
  const catalogLive = liveSessions.find((live) =>
    live.shopKey === cur &&
    live.domain === (isCommunicationCatalog ? COMMUNICATION_BUSINESS : ONLINE_SELLING))
  const managedLive = activeLive || (ownLive?.shopKey === cur ? ownLive : catalogLive)
  const pin = activeLive
    ? activeLive.pinnedItem
    : managedLive
      ? managedLive.pinnedItem
      : avail.find((i) => i.id === pinned)
  const canManageCurrentLiveCatalog = Boolean(
    canManageCurrentCatalog &&
    activeLive?.shopKey === cur &&
    activeLive?.domain === (isCommunicationCatalog ? COMMUNICATION_BUSINESS : ONLINE_SELLING)
  )
  const canManageLive = Boolean(
    (activeLiveId && (hostLiveIdRef.current === activeLiveId || (
      hasAdminPrivileges(authUser?.role) &&
      (authUser?.shopKey === ALL_SHOPS_KEY || authUser?.shopKey === activeLive?.shopKey)
    ) || (
      isCommunicationCatalog &&
      activeLive?.domain === COMMUNICATION_BUSINESS &&
      activeLive.shopKey === cur &&
      canManageCurrentCatalog
    ))) ||
    (!activeLiveId && ownLive?.shopKey === cur && hasSellingPrivileges(authUser?.role))
  )
  const canPinProducts = isCommunicationCatalog
    ? canManageCurrentCatalog &&
      (!activeLiveId || activeLive?.domain === COMMUNICATION_BUSINESS && activeLive.shopKey === cur)
    : canManageCurrentCatalog &&
      (!activeLiveId || hostLiveIdRef.current === activeLiveId || canManageCurrentLiveCatalog)
  const liveCatalogItems = canManageCurrentLiveCatalog ? items : avail

  const say = (m) => { setToast(m); clearTimeout(tt.current); tt.current = setTimeout(() => setToast(''), 2400) }
  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      try {
        window.localStorage.setItem('mpie-theme', next)
      } catch (error) {
        console.warn('Could not save theme preference:', error)
      }
      return next
    })
  }
  const addChat = (name, txt, sys) => setChat((c) => [...c, { id: ++cid.current, name, txt, sys }].slice(-7))
  const saveShops = (nextShops) => {
    setShops(nextShops)
    const liveShopKey = activeLive?.domain === ONLINE_SELLING && activeLive.shopKey === cur
      ? cur
      : null
    fetch('/api/shops', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shops: nextShops, liveShopKey }),
    }).then(async (response) => {
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || 'Etalase gagal disimpan.')
      }
    }).catch((error) => {
      console.error('Shop save failed:', error)
      say(error.message)
    })
  }
  const upd = (fn2) => {
    if (isCommunicationBusinessChannel(cur)) {
      if (!canManageCurrentCatalog || !shop) return
      const channelKey = cur
      const nextItems = fn2(items)
      const nextChannels = communicationChannels.map((channel) =>
        channel.key === channelKey ? { ...channel, items: nextItems } : channel)
      setCommunicationChannels(nextChannels)
      fetch('/api/shops', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: COMMUNICATION_BUSINESS, channelKey, items: nextItems }),
      }).then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Etalase kanal gagal disimpan.')
        const savedChannel = result.channels.find((channel) => channel.key === channelKey)
        if (savedChannel) {
          setCommunicationChannels((current) => current.map((channel) =>
            channel.key === channelKey ? savedChannel : channel))
        }
      }).catch((error) => {
        console.error('Communication Business catalog save failed:', error)
        say(error.message)
      })
      return
    }
    const current = shops[cur]
    if (!current) return
    saveShops({ ...shops, [cur]: { ...current, items: fn2(current.items) } })
  }

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem('mpie-theme')
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme)
        document.documentElement.dataset.theme = savedTheme
      }
    } catch (error) {
      console.warn('Could not load theme preference:', error)
    }
  }, [])

  useEffect(() => {
    fetch('/api/auth/me')
      .then(async (response) => {
        if (response.status === 401) return null
        const result = await readAuthJson(response)
        if (!response.ok) throw new Error(result.error || 'Sesi akun tidak dapat diperiksa.')
        return result.user
      })
      .then((user) => {
        if (!user) {
          setScreen('auth')
          return
        }
        setAuthUser(user)
        if (!user.shopKey || (user.shopKey === ALL_SHOPS_KEY &&
          !hasAdminPrivileges(user.role) && !isViewOnlyRole(user.role))) {
          setAuthError('Akun belum ditetapkan ke toko. Hubungi Superadmin.')
          setScreen('auth')
          return
        }
        setCur(user.shopKey === ALL_SHOPS_KEY ? null : user.shopKey)
        setScreen(landingScreenFor(user))
      })
      .catch((error) => {
        console.error('Session lookup failed:', error)
        setAuthError(error.message)
        setScreen('auth')
      })
  }, [])

  const submitAuth = async (event) => {
    event.preventDefault()
    setAuthError('')
    const username = authUsername.trim()
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      setAuthError('Username harus 3–32 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau tanda hubung.')
      return
    }
    if (authPassword.length < 10) {
      setAuthError('Kata sandi harus berisi minimal 10 karakter.')
      return
    }

    setAuthBusy(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: authPassword }),
      })
      const result = await readAuthJson(response)
      if (!response.ok) {
        setAuthError(result.error || 'Tidak dapat masuk.')
        return
      }
      const user = result.user
      if (!user.shopKey || (user.shopKey === ALL_SHOPS_KEY &&
        !hasAdminPrivileges(user.role) && !isViewOnlyRole(user.role))) {
        setAuthError('Akun belum ditetapkan ke toko yang sesuai. Hubungi Superadmin.')
        return
      }
      setAuthUser(user)
      setCur(user.shopKey === ALL_SHOPS_KEY ? null : user.shopKey)
      setScreen(landingScreenFor(user))
      setAuthPassword('')
    } catch (error) {
      console.error(error)
      setAuthError(error.message || 'Server tidak dapat dihubungi. Coba lagi.')
    } finally {
      setAuthBusy(false)
    }
  }

  const signOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch (error) {
      console.error('Logout request failed:', error)
    }
    stopCamera()
    livePreparationRef.current += 1
    setLiveConfirmOpen(false)
    setCameraPreviewReady(false)
    setAuthUser(null)
    setCur(null)
    setLiveSessions([])
    setRemoteStreams({})
    setLiveChat([])
    setActiveLiveId(null)
    setStartingLive(false)
    startingLiveRef.current = false
    setCameraOn(false)
    hostLiveIdRef.current = null
    setScreen('auth')
  }

  useEffect(() => { activeLiveIdRef.current = activeLiveId }, [activeLiveId])

  useEffect(() => {
    const chat = chatRef.current
    if (!chat) return
    if (chatFollowBottomRef.current) {
      chat.scrollTop = chat.scrollHeight
    }
  }, [liveChat, sheet])

  useEffect(() => {
    if (screen !== 's3' || !activeLive?.startedAt) {
      setLiveElapsedSeconds(0)
      return undefined
    }

    const updateDuration = () => {
      const startTime = Date.parse(activeLive.startedAt)
      if (Number.isFinite(startTime)) {
        setLiveElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTime) / 1000)))
      }
    }

    updateDuration()
    const timer = setInterval(updateDuration, 1000)
    return () => clearInterval(timer)
  }, [activeLive?.startedAt, screen])

  useEffect(() => {
    if (!authUser) return undefined
    let closed = false
    let reconnectTimer
    let connectTimedOut = false
    setLiveListReady(false)
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
    socketRef.current = socket
    let connectionTimer = window.setTimeout(() => {
      if (closed || socket.readyState !== WebSocket.CONNECTING) return
      connectTimedOut = true
      socket.close()
    }, 10000)
    const sendSocket = (message) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
    }
    const closePeer = (liveKey, peerId) => {
      const key = `${liveKey}:${peerId}`
      const connection = peerConnectionsRef.current.get(key)
      if (connection) {
        connection.close()
        peerConnectionsRef.current.delete(key)
      }
      pendingCandidatesRef.current.delete(key)
      const hasAnotherConnection = [...peerConnectionsRef.current.keys()]
        .some((connectionKey) => connectionKey.startsWith(`${liveKey}:`))
      if (hasAnotherConnection) return
      setRemoteStreams((current) => {
        if (!current[liveKey]) return current
        const next = { ...current }
        delete next[liveKey]
        return next
      })
    }
    const makePeer = (liveKey, peerId) => {
      const key = `${liveKey}:${peerId}`
      const existing = peerConnectionsRef.current.get(key)
      if (existing) return existing
      const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      peerConnectionsRef.current.set(key, peer)
      peer.onicecandidate = (event) => {
        if (event.candidate) sendSocket({ type: 'signal', liveId: liveKey, peerId, signal: { candidate: event.candidate } })
      }
      peer.ontrack = (event) => {
        const remoteStream = event.streams?.[0] ||
          (event.track ? new MediaStream([event.track]) : null)
        if (remoteStream) {
          liveRetryRef.current.delete(liveKey)
          setRemoteStreams((current) => ({ ...current, [liveKey]: remoteStream }))
        }
      }
      peer.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(peer.connectionState)) closePeer(liveKey, peerId)
      }
      if (hostLiveIdRef.current === liveKey && streamRef.current) {
        streamRef.current.getTracks().forEach((track) => peer.addTrack(track, streamRef.current))
      }
      return peer
    }
    const sendOffer = async (liveKey, peerId) => {
      try {
        const peer = makePeer(liveKey, peerId)
        const videoSender = peer.getSenders().find((sender) => sender.track?.kind === 'video')
        if (videoSender) {
          try {
            const parameters = videoSender.getParameters()
            parameters.encodings = (parameters.encodings?.length ? parameters.encodings : [{}]).map((encoding) => ({
              ...encoding,
              maxBitrate: 1_200_000,
              maxFramerate: 24,
              scaleResolutionDownBy: 1,
            }))
            parameters.degradationPreference = 'balanced'
            await videoSender.setParameters(parameters)
          } catch (error) {
            console.warn('Could not apply high-quality video settings:', error)
          }
        }
        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        sendSocket({ type: 'signal', liveId: liveKey, peerId, signal: { description: peer.localDescription } })
      } catch (error) {
        console.error('Could not offer the live stream:', error)
        say('Koneksi ke penonton gagal dibuat.')
      }
    }
    socket.onopen = () => {
      if (closed) return
      window.clearTimeout(connectionTimer)
      setSocketReady(true)
      setSocketIssue('')
      sendSocket({ type: 'live:list' })
    }
    socket.onmessage = async (event) => {
      let message
      try {
        message = JSON.parse(event.data)
      } catch (error) {
        console.error('Invalid live server response:', error)
        return
      }
      if (message.type === 'connected') {
        if (message.user?.role !== authUser?.role || message.user?.shopKey !== authUser?.shopKey) {
          try {
            const response = await fetch('/api/auth/me')
            const result = await readAuthJson(response)
            if (!response.ok || !result.user) throw new Error(result.error || 'Sesi akun tidak dapat diperiksa.')
            setAuthUser(result.user)
            setCur(result.user.shopKey === ALL_SHOPS_KEY ? null : result.user.shopKey)
            setScreen(landingScreenFor(result.user))
          } catch (error) {
            console.error('Updated account access could not be loaded:', error)
            setAuthError(error.message)
            setAuthUser(null)
            setScreen('auth')
          }
        }
        return
      }
      if (message.type === 'live:list') {
        setLiveSessions(message.lives)
        setLiveListReady(true)
        const active = message.lives.find((live) => live.id === activeLiveIdRef.current)
        if (active) {
          setViewers(active.viewers)
        }
        return
      }
      if (message.type === 'shops:updated') {
        setShops(message.shops)
        setCommunicationChannels(message.channels || [])
        return
      }
      if (message.type === 'live:started') {
        setLiveSessions((current) => [
          ...current.filter((live) => live.id !== message.live.id),
          message.live,
        ])
        hostLiveIdRef.current = message.live.id
        setLiveConfirmOpen(false)
        setCameraPreviewReady(false)
        setActiveLiveId(message.live.id)
        activeLiveIdRef.current = message.live.id
        setPinned(message.live.pinnedItem?.id ?? null)
        setLiveChat([])
        setViewers(message.live.viewers)
        setStartingLive(false)
        startingLiveRef.current = false
        setScreen('s3')
        return
      }
      if (message.type === 'live:joined') {
        setLiveSessions((current) => [
          ...current.filter((live) => live.id !== message.live.id),
          message.live,
        ])
        if (message.live.id === activeLiveIdRef.current) {
          setPinned(message.live.pinnedItem?.id ?? null)
          setViewers(message.live.viewers)
          setLiveChat(message.recentChat || [])
        }
        if (message.hostPeerId) makePeer(message.live.id, message.hostPeerId)
        return
      }
      if (message.type === 'peer:join' && hostLiveIdRef.current === message.liveId) {
        await sendOffer(message.liveId, message.peerId)
        return
      }
      if (message.type === 'peer:leave') {
        closePeer(message.liveId, message.peerId)
        return
      }
      if (message.type === 'signal') {
        try {
          const peer = makePeer(message.liveId, message.peerId)
          if (message.signal?.description) {
            await peer.setRemoteDescription(message.signal.description)
            if (message.signal.description.type === 'offer') {
              const answer = await peer.createAnswer()
              await peer.setLocalDescription(answer)
              sendSocket({ type: 'signal', liveId: message.liveId, peerId: message.peerId, signal: { description: peer.localDescription } })
            }
            const pending = pendingCandidatesRef.current.get(`${message.liveId}:${message.peerId}`) || []
            for (const candidate of pending) await peer.addIceCandidate(candidate)
            pendingCandidatesRef.current.delete(`${message.liveId}:${message.peerId}`)
          } else if (message.signal?.candidate) {
            if (peer.remoteDescription) await peer.addIceCandidate(message.signal.candidate)
            else {
              const key = `${message.liveId}:${message.peerId}`
              const queued = pendingCandidatesRef.current.get(key) || []
              pendingCandidatesRef.current.set(key, [...queued, message.signal.candidate])
            }
          }
        } catch (error) {
          console.error('Live connection negotiation failed:', error)
          say('Koneksi live gagal. Coba masuk lagi.')
        }
        return
      }
      if (message.type === 'live:viewer-count') {
        setLiveSessions((current) => current.map((live) => live.id === message.liveId
          ? {
            ...live,
            viewers: message.viewers,
            simulatedViewers: message.simulatedViewers,
            viewersSimulated: message.viewersSimulated,
          }
          : live))
        if (message.liveId === activeLiveIdRef.current) {
          setViewers(message.viewers)
        }
        return
      }
      if (message.type === 'live:pinned') {
        setLiveSessions((current) => current.map((live) => live.id === message.liveId
          ? { ...live, pinnedItem: message.item }
          : live))
        if (message.liveId === activeLiveIdRef.current) setPinned(message.item?.id ?? null)
        return
      }
      if (message.type === 'error') {
        if (startingLiveRef.current) {
          setStartingLive(false)
          startingLiveRef.current = false
          setLiveConfirmOpen(false)
          setCameraPreviewReady(false)
          stopCamera()
          setCameraOn(false)
        }
        say(message.message)
        return
      }
      if (message.type === 'live:ended') {
        setLiveSessions((current) => current.filter((live) => live.id !== message.liveId))
        if (message.liveId === hostLiveIdRef.current) {
          hostLiveIdRef.current = null
          setPinned(null)
          stopCamera()
          setCameraOn(false)
        }
        setRemoteStreams((current) => {
          const next = { ...current }
          delete next[message.liveId]
          return next
        })
        for (const key of peerConnectionsRef.current.keys()) {
          if (key.startsWith(`${message.liveId}:`)) closePeer(message.liveId, key.slice(message.liveId.length + 1))
        }
        if (message.liveId === activeLiveIdRef.current) {
          setActiveLiveId(null)
          activeLiveIdRef.current = null
          setPinned(null)
          setAudioEnabled(false)
          setScreen(landingScreenFor(authUser))
          say(message.reason)
        }
        joinedLivesRef.current.delete(message.liveId)
        return
      }
      if (message.type === 'chat:message' && message.liveId === activeLiveIdRef.current) {
        setLiveChat((current) => [...current, message.message].slice(-40))
        return
      }
    }
    socket.onclose = () => {
      window.clearTimeout(connectionTimer)
      if (closed || socketRef.current !== socket) return
      setSocketReady(false)
      setLiveListReady(false)
      const issue = connectTimedOut
        ? 'Live harus terkoneksi'
        : 'Live harus terkoneksi'
      setSocketIssue(issue)
      if (!hostLiveIdRef.current) say(issue)
      startingLiveRef.current = false
      livePreparationRef.current += 1
      setStartingLive(false)
      setLiveConfirmOpen(false)
      setCameraPreviewReady(false)
      if (hostLiveIdRef.current) {
        stopCamera()
        setCameraOn(false)
        hostLiveIdRef.current = null
        setActiveLiveId(null)
        activeLiveIdRef.current = null
        setAudioEnabled(false)
        setRemoteStreams({})
        setScreen(landingScreenFor(authUser))
      }
      reconnectTimer = window.setTimeout(() => {
        if (!closed) setSocketReconnectKey((key) => key + 1)
      }, 1500)
      for (const peer of peerConnectionsRef.current.values()) peer.close()
      peerConnectionsRef.current.clear()
      joinedLivesRef.current.clear()
    }
    socket.onerror = (error) => {
      console.error('Live socket error:', error)
      if (!closed && socketRef.current === socket) socket.close()
    }
    const heartbeat = window.setInterval(() => {
      sendSocket({ type: 'session:ping' })
    }, 20000)
    return () => {
      closed = true
      window.clearTimeout(reconnectTimer)
      window.clearTimeout(connectionTimer)
      window.clearInterval(heartbeat)
      socket.close()
      if (socketRef.current === socket) socketRef.current = null
      setSocketReady(false)
      for (const peer of peerConnectionsRef.current.values()) peer.close()
      peerConnectionsRef.current.clear()
      joinedLivesRef.current.clear()
    }
  }, [authUser?.id, authUser?.role, authUser?.shopKey, socketReconnectKey])

  useEffect(() => {
    if (!authUser) return
    fetch('/api/shops').then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Etalase tidak dapat dimuat.')
      setShops(result.shops)
      setCommunicationChannels(result.channels || [])
    }).catch((error) => {
      console.error('Shop load failed:', error)
      say(error.message)
    })
  }, [authUser?.id, authUser?.role, authUser?.shopKey])

  useEffect(() => {
    if (!authUser) return undefined
    let cancelled = false
    const refreshLives = async () => {
      try {
        const response = await fetch('/api/live', { cache: 'no-store' })
        if (!response.ok) return
        const result = await response.json()
        if (cancelled || !Array.isArray(result.lives)) return
        setLiveSessions(result.lives)
        setLiveListReady(true)
        const active = result.lives.find((live) => live.id === activeLiveIdRef.current)
        if (active) setViewers(active.viewers)
      } catch (error) {
        console.warn('Live fallback polling failed:', error)
      }
    }
    refreshLives()
    const timer = window.setInterval(refreshLives, 3000)
    document.addEventListener('visibilitychange', refreshLives)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshLives)
    }
  }, [authUser?.id, authUser?.role, authUser?.shopKey])

  useEffect(() => {
    if (!authUser) return
    if (!['dashboard', 'admin'].includes(screen)) return
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    for (const live of liveSessions) {
      if (live.hostUserId === authUser.id || joinedLivesRef.current.has(live.id)) continue
      joinedLivesRef.current.add(live.id)
      socket.send(JSON.stringify({ type: 'live:join', liveId: live.id }))
    }
  }, [authUser, liveSessions, screen, socketReady])

  useEffect(() => {
    if (!authUser || !hasAdminPrivileges(authUser.role) || screen !== 'admin') return
    const mutationVersion = adminUserMutationVersionRef.current
    fetch('/api/admin').then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Daftar akun tidak dapat dimuat.')
      if (mutationVersion !== adminUserMutationVersionRef.current) return
      setAdminUsers(result.users)
      const restoredDrafts = {}
      for (const user of result.users) {
        const key = adminUserDraftStorageKey(authUser.id, user.id)
        try {
          const stored = window.sessionStorage.getItem(key)
          if (!stored) continue
          const draft = JSON.parse(stored)
          if (draft && typeof draft.role === 'string' && typeof draft.shopKey === 'string') {
            if (draft.role !== user.role || draft.shopKey !== savedAdminAssignment(user)) {
              restoredDrafts[user.id] = draft
            } else {
              window.sessionStorage.removeItem(key)
            }
          } else {
            window.sessionStorage.removeItem(key)
          }
        } catch (error) {
          console.warn('Could not restore a pending account assignment:', error)
        }
      }
      setAdminUserDrafts(restoredDrafts)
      setAdminError('')
    }).catch((error) => {
      console.error('Admin dashboard load failed:', error)
      setAdminError(error.message)
    })
  }, [authUser?.id, screen])

  useEffect(() => {
    if (!authUser || !hasAdminPrivileges(authUser.role)) return
    const roles = managedRolesFor(authUser.role)
    const domain = authUser.role === 'superadmin'
      ? adminDomain
      : authUser.role === 'dosen_komunikasi_bisnis' ? COMMUNICATION_BUSINESS : ONLINE_SELLING
    if (!adminDomainOptions.includes(domain)) setAdminDomain(domain)
    const accountType = ['dosen', 'view', 'operator', 'superadmin'].find((type) =>
      roles.includes(roleForAccountSelection(type, type === 'superadmin' ? 'all' : domain)))
    if (!accountType) return
    setAdminAccountType(accountType)
    const nextRole = roleForAccountSelection(accountType, domain)
    if (nextRole !== adminRole) {
      setAdminRole(nextRole)
      setAdminShopKey('')
    }
  }, [authUser?.role])

  useEffect(() => {
    if (screen !== 's3') return undefined

    let cancelled = false
    const attachLiveVideo = () => {
      if (cancelled || !videoRef.current) return
      const stream = hostLiveIdRef.current ? streamRef.current : remoteStreams[activeLiveId]
      if (!stream) return
      if (videoRef.current.srcObject !== stream) videoRef.current.srcObject = stream
      videoRef.current.muted = Boolean(hostLiveIdRef.current) || !audioEnabled
      videoRef.current.playsInline = true
      if (videoRef.current.paused) {
        videoRef.current.play().catch((error) => console.warn('Live playback needs user interaction:', error))
      }
    }

    attachLiveVideo()
    const frame = window.requestAnimationFrame(attachLiveVideo)
    const retry = window.setInterval(attachLiveVideo, 500)
    document.addEventListener('visibilitychange', attachLiveVideo)
    window.addEventListener('focus', attachLiveVideo)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', attachLiveVideo)
      window.removeEventListener('focus', attachLiveVideo)
    }
  }, [screen, activeLiveId, audioEnabled, remoteStreams, cameraOn])

  useEffect(() => {
    if (screen !== 's3' || !activeLiveId || hostLiveIdRef.current) return undefined
    const liveId = activeLiveId
    const retryTimer = window.setInterval(() => {
      const stream = remoteStreams[liveId]
      const hasLiveVideo = stream?.getVideoTracks().some((track) => track.readyState === 'live')
      if (hasLiveVideo) {
        liveRetryRef.current.delete(liveId)
        return
      }
      const retryCount = liveRetryRef.current.get(liveId) || 0
      if (retryCount >= 4) return
      liveRetryRef.current.set(liveId, retryCount + 1)
      const socket = socketRef.current
      if (socket?.readyState !== WebSocket.OPEN) return
      socket.send(JSON.stringify({ type: 'live:leave', liveId }))
      joinedLivesRef.current.delete(liveId)
      window.setTimeout(() => {
        if (activeLiveIdRef.current !== liveId || socket.readyState !== WebSocket.OPEN) return
        joinedLivesRef.current.add(liveId)
        socket.send(JSON.stringify({ type: 'live:join', liveId }))
      }, 250)
    }, 3000)
    return () => window.clearInterval(retryTimer)
  }, [screen, activeLiveId, remoteStreams])

  const startLive = async () => {
    if (!shop || startingLive || liveConfirmOpen) return
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      say('Server live belum tersambung. Coba muat ulang halaman.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      say('Kamera dan mikrofon memerlukan HTTPS atau localhost.')
      return
    }
    const socket = socketRef.current
    const preparationId = ++livePreparationRef.current
    setLiveConfirmOpen(true)
    setStartingLive(true)
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 24 },
        },
        audio: { echoCancellation: true, noiseSuppression: true },
      })
    } catch (error) {
      console.error('Could not start camera/microphone:', error)
      if (preparationId !== livePreparationRef.current) return
      setLiveConfirmOpen(false)
      setStartingLive(false)
      say('Izinkan akses kamera dan mikrofon untuk memulai live.')
      return
    }
    if (preparationId !== livePreparationRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    if (socketRef.current !== socket || socket.readyState !== WebSocket.OPEN) {
      stream.getTracks().forEach((track) => track.stop())
      setLiveConfirmOpen(false)
      setStartingLive(false)
      say('Koneksi live terputus. Coba mulai siaran lagi.')
      return
    }
    streamRef.current = stream
    setCameraFacingMode(stream.getVideoTracks()[0]?.getSettings().facingMode === 'environment' ? 'environment' : 'user')
    setCameraOn(true)
    setCameraPreviewReady(true)
    setStartingLive(false)
  }
  const cancelLiveConfirmation = () => {
    livePreparationRef.current += 1
    setLiveConfirmOpen(false)
    setCameraPreviewReady(false)
    setStartingLive(false)
    startingLiveRef.current = false
    stopCamera()
    setCameraOn(false)
  }
  const confirmStartLive = () => {
    if (startingLiveRef.current) return
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      say('Server live belum tersambung. Coba muat ulang halaman.')
      return
    }
    if (!streamRef.current?.getVideoTracks().some((track) => track.readyState === 'live') ||
      !streamRef.current.getAudioTracks().some((track) => track.readyState === 'live')) {
      say('Kamera dan mikrofon belum siap. Coba mulai lagi.')
      return
    }
    setStartingLive(true)
    startingLiveRef.current = true
    setSheet(false)
    try {
      socket.send(JSON.stringify({
        type: 'live:start',
        domain: isCommunicationBusinessChannel(cur) ? COMMUNICATION_BUSINESS : ONLINE_SELLING,
        shopKey: cur,
        pinnedProductId: canPinProducts ? pinned : null,
      }))
    } catch (error) {
      console.error('Could not request a live session:', error)
      setLiveConfirmOpen(false)
      setCameraPreviewReady(false)
      stopCamera()
      setCameraOn(false)
      setStartingLive(false)
      startingLiveRef.current = false
      say('Permintaan live gagal. Coba lagi.')
    }
  }
  const joinLive = (live) => {
    if (!live || live.hostUserId === authUser?.id) return
    setCur(live.shopKey)
    setPinned(live.pinnedItem?.id ?? null)
    setLiveChat([])
    setActiveLiveId(live.id)
    activeLiveIdRef.current = live.id
    setAudioEnabled(true)
    setViewers(live.viewers)
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) {
      if (joinedLivesRef.current.has(live.id)) {
        socket.send(JSON.stringify({ type: 'live:leave', liveId: live.id }))
        joinedLivesRef.current.delete(live.id)
        for (const key of peerConnectionsRef.current.keys()) {
          if (!key.startsWith(`${live.id}:`)) continue
          peerConnectionsRef.current.get(key)?.close()
          peerConnectionsRef.current.delete(key)
          pendingCandidatesRef.current.delete(key)
        }
        setRemoteStreams((current) => {
          if (!current[live.id]) return current
          const next = { ...current }
          delete next[live.id]
          return next
        })
        window.setTimeout(() => {
          if (activeLiveIdRef.current !== live.id || socket.readyState !== WebSocket.OPEN) return
          joinedLivesRef.current.add(live.id)
          socket.send(JSON.stringify({ type: 'live:join', liveId: live.id }))
        }, 180)
      } else {
      joinedLivesRef.current.add(live.id)
      socket.send(JSON.stringify({ type: 'live:join', liveId: live.id }))
      }
    }
    setScreen('s3')
    const stream = remoteStreams[live.id]
    if (stream && videoRef.current) {
      videoRef.current.srcObject = stream
      videoRef.current.muted = false
      videoRef.current.play().catch((error) => console.warn('Audio playback needs user interaction:', error))
    }
  }
  const openCatalogManager = () => {
    if (!liveListReady) {
      setPendingCatalogTarget({
        shopKey: cur,
        domain: isCommunicationCatalog ? COMMUNICATION_BUSINESS : ONLINE_SELLING,
      })
      if (socketReady) socketRef.current?.send(JSON.stringify({ type: 'live:list' }))
      say(socketReady ? 'Memeriksa siaran live aktif…' : 'Menghubungkan ke server live…')
      return
    }

    if (!catalogLive) {
      setScreen('s4')
      return
    }

    setSheet(true)
    if (catalogLive.hostUserId === authUser?.id) {
      setActiveLiveId(catalogLive.id)
      activeLiveIdRef.current = catalogLive.id
      setPinned(catalogLive.pinnedItem?.id ?? null)
      setScreen('s3')
      return
    }

    if (activeLiveId && activeLiveId !== catalogLive.id) leaveLive()
    joinLive(catalogLive)
  }
  useEffect(() => {
    if (!pendingCatalogTarget) return
    if (screen !== 's2' || cur !== pendingCatalogTarget.shopKey) {
      setPendingCatalogTarget(null)
      return
    }
    if (liveListReady) {
      setPendingCatalogTarget(null)
      openCatalogManager()
      return
    }
  }, [pendingCatalogTarget, liveListReady, socketReady, screen, cur, liveSessions])
  const navigateLive = (direction) => {
    if (sheet || hostLiveIdRef.current || Date.now() < liveNavigationLockRef.current) return
    const availableLives = liveSessions.filter((live) => live.hostUserId !== authUser?.id)
    if (availableLives.length < 2) return
    const currentIndex = availableLives.findIndex((live) => live.id === activeLiveIdRef.current)
    const nextLive = availableLives[currentIndex + direction]
    if (!nextLive) return
    liveNavigationLockRef.current = Date.now() + 650
    setLiveTransition(direction > 0 ? 'next' : 'previous')
    clearTimeout(liveTransitionTimerRef.current)
    liveTransitionTimerRef.current = setTimeout(() => setLiveTransition(''), 360)

    const previousLiveId = activeLiveIdRef.current
    if (previousLiveId) {
      socketRef.current?.send(JSON.stringify({ type: 'live:leave', liveId: previousLiveId }))
      joinedLivesRef.current.delete(previousLiveId)
      for (const key of peerConnectionsRef.current.keys()) {
        if (!key.startsWith(`${previousLiveId}:`)) continue
        peerConnectionsRef.current.get(key)?.close()
        peerConnectionsRef.current.delete(key)
        pendingCandidatesRef.current.delete(key)
      }
      setRemoteStreams((current) => {
        const next = { ...current }
        delete next[previousLiveId]
        return next
      })
    }
    joinLive(nextLive)
  }
  const leaveLive = () => {
    const ownLiveId = hostLiveIdRef.current
    if (ownLiveId) {
      socketRef.current?.send(JSON.stringify({ type: 'live:stop', liveId: ownLiveId }))
      stopCamera()
      setCameraOn(false)
      hostLiveIdRef.current = null
      setActiveLiveId(null)
      activeLiveIdRef.current = null
      setAudioEnabled(false)
      setScreen(landingScreenFor(authUser))
      return
    }
    if (activeLiveId) {
      socketRef.current?.send(JSON.stringify({ type: 'live:leave', liveId: activeLiveId }))
      joinedLivesRef.current.delete(activeLiveId)
      for (const key of peerConnectionsRef.current.keys()) {
        if (key.startsWith(`${activeLiveId}:`)) {
          peerConnectionsRef.current.get(key)?.close()
          peerConnectionsRef.current.delete(key)
          pendingCandidatesRef.current.delete(key)
        }
      }
      setRemoteStreams((current) => {
        const next = { ...current }
        delete next[activeLiveId]
        return next
      })
    }
    setActiveLiveId(null)
    activeLiveIdRef.current = null
    setAudioEnabled(false)
    setScreen(landingScreenFor(authUser))
  }
  const stopAnyLive = (id) => {
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      say('Koneksi live terputus. Siaran belum dapat dihentikan.')
      return false
    }
    try {
      socket.send(JSON.stringify({ type: 'admin:stop-live', liveId: id }))
      return true
    } catch (error) {
      console.error('Could not stop live stream:', error)
      say('Siaran gagal dihentikan. Coba lagi.')
      return false
    }
  }
  const requestEndLive = (id) => {
    setSheet(false)
    setEndLiveId(id)
  }
  const confirmEndLive = () => {
    if (!endLiveId) return
    if (hostLiveIdRef.current === endLiveId) {
      const socket = socketRef.current
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        say('Koneksi live terputus. Siaran belum dapat dihentikan.')
        return
      }
      setEndLiveId(null)
      leaveLive()
      return
    }
    if (stopAnyLive(endLiveId)) setEndLiveId(null)
  }
  const updateManagedUser = async (userId, changes) => {
    if (adminUserBusy) return false
    setAdminUserBusy(userId)
    setAdminError('')
    try {
      const response = await fetch('/api/admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...changes }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Perubahan akun gagal disimpan.')
      adminUserMutationVersionRef.current += 1
      setAdminUsers((users) => users.map((user) => user.id === userId ? result.user : user))
      if (authUser?.id === userId) setAuthUser(result.user)
      const currentDraft = adminUserDrafts[userId]
      const savedAssignment = changes.role !== undefined || changes.shopKey !== undefined
      if (savedAssignment || !currentDraft || currentDraft.role === result.user.role &&
        currentDraft.shopKey === savedAdminAssignment(result.user)) {
        setAdminUserDrafts((drafts) => {
          const next = { ...drafts }
          delete next[userId]
          return next
        })
        try {
          window.sessionStorage.removeItem(adminUserDraftStorageKey(authUser.id, userId))
        } catch (error) {
          console.warn('Could not clear the saved account draft:', error)
        }
      }
      setAdminError('')
      return true
    } catch (error) {
      console.error('Admin account update failed:', error)
      setAdminError(error.message)
      return false
    } finally {
      setAdminUserBusy('')
    }
  }
  const updateAdminUserDraft = (user, changes) => {
    const current = adminUserDrafts[user.id] || defaultAdminUserDraft(user)
    const next = { ...current, ...changes }
    const assignments = isViewOnlyRole(next.role)
      ? viewAssignmentsFor(authUser, shops, communicationChannels)
      : assignmentsFor(next.role, authUser, shops, communicationChannels)
    if (!assignments.some((assignment) => assignment.key === next.shopKey)) {
      next.shopKey = assignments[0]?.key || ''
    }
    setAdminUserDrafts((drafts) => ({ ...drafts, [user.id]: next }))
    try {
      window.sessionStorage.setItem(
        adminUserDraftStorageKey(authUser.id, user.id),
        JSON.stringify(next),
      )
    } catch (error) {
      console.warn('Could not preserve the pending account assignment:', error)
    }
  }
  const saveManagedUser = async (user) => {
    const draft = adminUserDrafts[user.id] || defaultAdminUserDraft(user)
    if (!draft.shopKey) {
      setAdminError('Pilih toko sebelum menyimpan perubahan akun.')
      return
    }
    await updateManagedUser(user.id, { role: draft.role, shopKey: draft.shopKey })
  }
  const selectAdminAccount = (type, domain = effectiveAdminDomain) => {
    const role = roleForAccountSelection(type, type === 'superadmin' ? 'all' : domain)
    setAdminAccountType(type)
    setAdminRole(role)
    const assignments = assignmentsFor(role, authUser, shops, communicationChannels)
    setAdminShopKey(
      type === 'view' && domain === ALL_SHOPS_KEY && authUser?.role === 'superadmin'
        ? ALL_SHOPS_KEY
        : assignments[0]?.key || '',
    )
  }
  const selectAdminDomain = (domain) => {
    setAdminDomain(domain)
    selectAdminAccount(adminAccountType, domain)
  }
  const createManagedUser = async (event) => {
    event.preventDefault()
    setAdminError('')
    setAdminCreateBusy(true)
    try {
      const response = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: adminUsername.trim(),
          password: adminPassword,
          role: effectiveAdminRole,
          shopKey: adminShopKey,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Akun gagal dibuat.')
      setAdminUsers((users) => [...users, result.user])
      setAdminUsername('')
      setAdminPassword('')
      setAdminShopKey('')
      say(`Akun ${result.user.username} berhasil dibuat.`)
    } catch (error) {
      console.error('Admin account creation failed:', error)
      setAdminError(error.message)
    } finally {
      setAdminCreateBusy(false)
    }
  }
  const createCatalogEntry = async (event, domain) => {
    event.preventDefault()
    const name = domain === ONLINE_SELLING ? newShopName.trim() : newChannelName.trim()
    setCatalogError('')
    setCatalogBusy(true)
    try {
      const response = await fetch('/api/shops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, name }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Toko/kanal gagal ditambahkan.')
      setShops(result.shops)
      setCommunicationChannels(result.channels || [])
      if (domain === ONLINE_SELLING) setNewShopName('')
      else setNewChannelName('')
      say(`${name} berhasil ditambahkan.`)
    } catch (error) {
      console.error('Shop or channel creation failed:', error)
      setCatalogError(error.message)
    } finally {
      setCatalogBusy(false)
    }
  }
  const removeCatalogEntry = async (domain, key, name) => {
    if (!window.confirm(`Hapus ${name}? Penghapusan ditolak jika masih ada akun atau live yang menggunakannya.`)) return
    setCatalogError('')
    setCatalogBusy(true)
    try {
      const response = await fetch('/api/shops', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, key }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Toko/kanal gagal dihapus.')
      setShops(result.shops)
      setCommunicationChannels(result.channels || [])
      if (cur === key) {
        setCur(null)
        setScreen(domain === COMMUNICATION_BUSINESS ? 'kb' : 's1')
      }
      say(`${name} berhasil dihapus.`)
    } catch (error) {
      console.error('Shop or channel deletion failed:', error)
      setCatalogError(error.message)
    } finally {
      setCatalogBusy(false)
    }
  }
  const deleteManagedUser = async (user) => {
    if (!window.confirm(`Yakin ingin menghapus akun @${user.username}? Akun ini tidak dapat dipulihkan.`)) return
    setAdminError('')
    setAdminDeleteBusy(user.id)
    try {
      const response = await fetch('/api/admin', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Akun gagal dihapus.')
      setAdminUsers((users) => users.filter((item) => item.id !== user.id))
      say(`Akun @${user.username} berhasil dihapus.`)
    } catch (error) {
      console.error('Admin account deletion failed:', error)
      setAdminError(error.message)
    } finally {
      setAdminDeleteBusy('')
    }
  }
  const sendCmt = () => {
    const text = cmt.trim()
    const targetLive = hostLiveIdRef.current || activeLiveId
    if (!text || !targetLive) return
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      say('Koneksi live terputus. Komentar tidak terkirim.')
      return
    }
    socket.send(JSON.stringify({ type: 'chat:send', liveId: targetLive, text }))
    setCmt('')
  }
  const replyToCommenter = (username) => {
    if (!username) return
    setCmt(`@${username} `)
    commentInputRef.current?.focus()
  }
  const on = (s) => 'scr scr-' + s + (screen === s ? ' on' : '')
  const roleName = (role) => ({
    online_selling: 'Online Selling',
    dosen_online_selling: 'Dosen - Online Selling',
    view_online_selling: 'View - Online Selling',
    komunikasi_bisnis: 'Komunikasi Bisnis',
    dosen_komunikasi_bisnis: 'Dosen - Komunikasi Bisnis',
    view_komunikasi_bisnis: 'View - Komunikasi Bisnis',
    superadmin: 'Superadmin',
  }[role] || role)
  const liveRole = Boolean(activeLiveId && hostLiveIdRef.current !== activeLiveId)
  const soldCount = items.filter((i) => i.sold || i.stock <= 0).length
  const cameraStatus = cameraOn ? 'Kamera aktif' : 'Kamera mati'
  const liveCatalogOverlay = screen === 's4' && Boolean(activeLiveId || hostLiveIdRef.current)

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    if (cameraPreviewRef.current) {
      cameraPreviewRef.current.srcObject = null
    }
  }

  const toggleCamera = () => {
    const videoTracks = streamRef.current?.getVideoTracks() || []
    if (!videoTracks.length) {
      say('Mulai siaran untuk mengaktifkan kamera.')
      return
    }
    const enabled = !videoTracks[0].enabled
    videoTracks.forEach((track) => { track.enabled = enabled })
    setCameraOn(enabled)
  }

  const switchCamera = async () => {
    const currentStream = streamRef.current
    const currentVideoTrack = currentStream?.getVideoTracks().find((track) => track.readyState === 'live')
    if (!currentVideoTrack || switchingCamera) {
      if (!currentVideoTrack) say('Kamera belum siap untuk diganti.')
      return
    }

    const nextFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user'
    const currentFacingMode = currentVideoTrack.getSettings().facingMode || cameraFacingMode
    const currentDeviceId = currentVideoTrack.getSettings().deviceId
    const senders = [...peerConnectionsRef.current.values()]
      .flatMap((peer) => peer.getSenders())
      .filter((sender) => sender.track === currentVideoTrack)
    setSwitchingCamera(true)
    currentVideoTrack.stop()

    const requestCamera = async (deviceId, facingMode) => {
      const video = {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 24, max: 24 },
      }
      if (deviceId) video.deviceId = { exact: deviceId }
      else video.facingMode = { ideal: facingMode }
      return navigator.mediaDevices.getUserMedia({ video, audio: false })
    }

    const attachCameraTrack = async (track) => {
      const replacedSenders = []
      for (const sender of senders) {
        await sender.replaceTrack(track)
        replacedSenders.push(sender)
      }
      return replacedSenders
    }

    let replacementStream = null
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 200))
      if (streamRef.current !== currentStream) {
        return
      }

      let cameras = []
      try {
        cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) =>
          device.kind === 'videoinput' && device.deviceId !== currentDeviceId)
      } catch (error) {
        console.warn('Could not enumerate cameras; trying the requested facing mode:', error)
      }

      let switchError
      for (const device of cameras) {
        try {
          replacementStream = await requestCamera(device.deviceId, nextFacingMode)
          break
        } catch (error) {
          switchError = error
        }
      }
      if (!replacementStream) {
        try {
          replacementStream = await requestCamera(null, nextFacingMode)
        } catch (error) {
          switchError = error
        }
      }

      let replacementTrack = replacementStream?.getVideoTracks()[0]
      if (!replacementTrack) throw switchError || new Error('Kamera pengganti tidak tersedia.')
      if (cameras.length && replacementTrack.getSettings().deviceId === currentDeviceId) {
        replacementStream.getTracks().forEach((track) => track.stop())
        replacementStream = null
        replacementTrack = null
        throw new Error('Browser membuka kamera yang sama, bukan kamera pengganti.')
      }
      if (streamRef.current !== currentStream) {
        replacementStream.getTracks().forEach((track) => track.stop())
        return
      }
      replacementTrack.enabled = currentVideoTrack.enabled
      await attachCameraTrack(replacementTrack)
      const nextStream = new MediaStream([...currentStream.getAudioTracks(), replacementTrack])
      streamRef.current = nextStream
      if (videoRef.current) {
        videoRef.current.srcObject = nextStream
        videoRef.current.play().catch((error) => console.warn('Live playback needs user interaction:', error))
      }
      if (cameraPreviewRef.current) {
        cameraPreviewRef.current.srcObject = nextStream
        cameraPreviewRef.current.play().catch((error) => console.warn('Camera preview needs user interaction:', error))
      }
      setCameraFacingMode(nextFacingMode)
      say(nextFacingMode === 'environment' ? 'Kamera belakang aktif.' : 'Kamera depan aktif.')
    } catch (error) {
      console.error('Could not switch camera:', error)
      replacementStream?.getTracks().forEach((track) => track.stop())

      if (streamRef.current === currentStream) {
        let restoredStream
        try {
          try {
            restoredStream = await requestCamera(currentDeviceId, currentFacingMode)
          } catch (restoreDeviceError) {
            console.warn('Could not restore the previous camera by device ID:', restoreDeviceError)
            restoredStream = await requestCamera(null, currentFacingMode)
          }
          const restoredTrack = restoredStream.getVideoTracks()[0]
          if (!restoredTrack) throw new Error('Kamera sebelumnya tidak dapat dipulihkan.')
          restoredTrack.enabled = currentVideoTrack.enabled
          await attachCameraTrack(restoredTrack)
          const nextStream = new MediaStream([...currentStream.getAudioTracks(), restoredTrack])
          streamRef.current = nextStream
          if (videoRef.current) {
            videoRef.current.srcObject = nextStream
            videoRef.current.play().catch((playError) => console.warn('Live playback needs user interaction:', playError))
          }
          if (cameraPreviewRef.current) {
            cameraPreviewRef.current.srcObject = nextStream
            cameraPreviewRef.current.play().catch((playError) => console.warn('Camera preview needs user interaction:', playError))
          }
        } catch (restoreError) {
          console.error('Could not restore the previous camera:', restoreError)
          setCameraOn(false)
          say('Kamera gagal diganti. Nyalakan kamera kembali untuk mencoba lagi.')
          return
        }
      }
      say(nextFacingMode === 'environment' ? 'Kamera belakang tidak tersedia.' : 'Kamera depan tidak tersedia.')
    } finally {
      setSwitchingCamera(false)
    }
  }

  useEffect(() => () => stopCamera(), [])

  useEffect(() => {
    const preview = cameraPreviewRef.current
    if (!preview) return
    preview.srcObject = liveConfirmOpen && cameraPreviewReady ? streamRef.current : null
    if (preview.srcObject) preview.play().catch((error) => console.warn('Camera preview needs user interaction:', error))
  }, [liveConfirmOpen, cameraPreviewReady])

  const doPin = (id) => {
    if (!canPinProducts) return
    const targetLiveId = activeLiveId || managedLive?.id || null
    if (!targetLiveId) {
      const next = pinned === id ? null : id
      setPinned(next)
      say(next ? 'Produk siap dipin saat live dimulai' : 'Pin dilepas')
      return
    }
    const next = pin?.id === id ? null : id
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      say('Koneksi live terputus. Perubahan pin tidak terkirim.')
      return
    }
    socket.send(JSON.stringify({ type: 'live:pin', liveId: targetLiveId, productId: next }))
    say(next ? 'Produk dipin ke live' : 'Pin dilepas')
    if (next) addChat('', 'Kamu menampilkan produk di live', true)
  }
  const buy = (id) => {
    if (isCommunicationBusinessChannel(cur)) return
    const i = items.find((x) => x.id === id)
    if (!i || i.stock <= 0) return
    const nextStock = Math.max(0, i.stock - 1)
    upd((l) => l.map((x) => (x.id === id ? { ...x, stock: nextStock, sold: nextStock <= 0 } : x)))
    if (pinned === id) setPinned(null)
    addChat('', rnd(NAMES) + ' membeli ' + i.name, true)
    say(nextStock <= 0 ? 'Stok habis: ' + i.name : 'Terjual: ' + i.name)
  }
  const del = (id) => {
    if (!canManageCurrentCatalog) return
    upd((l) => l.filter((x) => x.id !== id))
    if (pinned === id) setPinned(null)
    say('Produk dihapus dari etalase')
  }
  const add = () => {
    if (!canManageCurrentCatalog) return false
    if (items.length >= productLimit) {
      say(`Maksimal ${productLimit} produk untuk setiap etalase.`)
      return false
    }
    const price = parseInt(fp, 10)
    const priceMax = fpmax === '' ? undefined : Number(fpmax)
    const discount = Number(discountInput)
    const stock = parseInt(stockInput, 10)
    if (fn.trim().length < 2 || fn.trim().length > 120 || !Number.isSafeInteger(price) || price < 0 ||
      (priceMax !== undefined && (!Number.isSafeInteger(priceMax) || priceMax < price)) ||
      !Number.isSafeInteger(stock) || stock < 0) {
      say('Isi nama barang (2–120 karakter), harga, dan stok dengan benar.')
      return false
    }
    if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
      say('Diskon harus antara 0 dan 100%')
      return false
    }
    const highestProductId = Math.max(
      0,
      ...Object.values(shops).flatMap((entry) => (entry?.items || []).map((item) => item.id)),
      ...communicationChannels.flatMap((channel) => (channel.items || []).map((item) => item.id)),
    )
    uid.current = Math.max(uid.current + 1, highestProductId + 1, Date.now())
    upd((l) => [...l, { id: uid.current, name: fn.trim(), price, ...(priceMax === undefined ? {} : { priceMax }), discount, stock, img: fimg, sold: stock <= 0, cat: cur }])
    setFn(''); setFp(''); setFpmax(''); setDiscountInput('0'); setStockInput('1'); setFimg(null); say('Produk ditambahkan ke etalase')
    return true
  }
  const startEdit = (item) => {
    setEditingProductId(item.id)
    setEditProduct({
      name: item.name,
      price: String(item.price),
      priceMax: Number.isSafeInteger(item.priceMax) ? String(item.priceMax) : '',
      discount: String(item.discount || 0),
      stock: String(item.stock),
    })
  }
  const cancelEdit = () => {
    setEditingProductId(null)
    setEditProduct(null)
  }
  const saveProductEdit = (event, item) => {
    event.preventDefault()
    const name = editProduct?.name.trim() || ''
    const priceValue = editProduct?.price.trim() || ''
    const priceMaxValue = editProduct?.priceMax.trim() || ''
    const discountValue = editProduct?.discount.trim() || ''
    const stockValue = editProduct?.stock.trim() || ''
    const price = Number(editProduct?.price)
    const priceMax = priceMaxValue ? Number(priceMaxValue) : item.priceMax === null ? null : undefined
    const discount = Number(editProduct?.discount)
    const stock = Number(editProduct?.stock)
    if (name.length < 2 || name.length > 120 || !priceValue || !discountValue || !stockValue ||
      !Number.isSafeInteger(price) || price < 0 ||
      (priceMax !== undefined && priceMax !== null && (!Number.isSafeInteger(priceMax) || priceMax < price)) ||
      !Number.isFinite(discount) || discount < 0 || discount > 100 ||
      !Number.isSafeInteger(stock) || stock < 0) {
      say('Periksa nama, harga, diskon (0–100%), dan stok barang.')
      return
    }
    upd((currentItems) => currentItems.map((currentItem) => {
      if (currentItem.id !== item.id) return currentItem
      const updatedItem = { ...currentItem, name, price, discount, stock, sold: stock <= 0 }
      if (priceMax !== undefined) updatedItem.priceMax = priceMax
      else delete updatedItem.priceMax
      return updatedItem
    }))
    cancelEdit()
    say('Perubahan produk disimpan')
  }
  const pickImg = async (e) => {
    const f = e.target.files && e.target.files[0]
    if (!f) return
    if (!f.type.startsWith('image/')) {
      say('Pilih file gambar yang valid.')
      e.target.value = ''
      return
    }
    let imageUrl
    try {
      imageUrl = URL.createObjectURL(f)
      const image = new Image()
      await new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = () => reject(new Error('Foto tidak dapat dibuka. Coba pilih gambar lain.'))
        image.src = imageUrl
      })
      setCropSource({ src: imageUrl, width: image.naturalWidth, height: image.naturalHeight })
      setCropZoom(1)
      setCropOffset({ x: 0, y: 0 })
      imageUrl = null
    } catch (error) {
      console.error('Product image processing failed:', error)
      say(error.message || 'Foto gagal diproses. Coba gambar lain.')
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl)
      e.target.value = ''
    }
  }
  const cropImageScale = cropSource
    ? Math.max(PRODUCT_CROP_SIZE / cropSource.width, PRODUCT_CROP_SIZE / cropSource.height) * cropZoom
    : 1
  const cropOffsetLimit = cropSource
    ? {
      x: Math.max(0, (cropSource.width * cropImageScale - PRODUCT_CROP_SIZE) / 2),
      y: Math.max(0, (cropSource.height * cropImageScale - PRODUCT_CROP_SIZE) / 2),
    }
    : { x: 0, y: 0 }
  const clampCropOffset = (offset, limit = cropOffsetLimit) => ({
    x: Math.min(limit.x, Math.max(-limit.x, offset.x)),
    y: Math.min(limit.y, Math.max(-limit.y, offset.y)),
  })
  useEffect(() => {
    if (!cropSource || !cropCanvasRef.current) return undefined
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled || !cropCanvasRef.current) return
      const canvas = cropCanvasRef.current
      const context = canvas.getContext('2d')
      if (!context) {
        console.error('Browser could not create a canvas context for product image cropping.')
        setToast('Browser tidak dapat menampilkan area crop foto.')
        return
      }
      const scale = Math.max(PRODUCT_CROP_SIZE / image.naturalWidth, PRODUCT_CROP_SIZE / image.naturalHeight) * cropZoom
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      const left = (PRODUCT_CROP_SIZE - width) / 2 + cropOffset.x
      const top = (PRODUCT_CROP_SIZE - height) / 2 + cropOffset.y
      context.clearRect(0, 0, PRODUCT_CROP_SIZE, PRODUCT_CROP_SIZE)
      context.fillStyle = '#171519'
      context.fillRect(0, 0, PRODUCT_CROP_SIZE, PRODUCT_CROP_SIZE)
      context.drawImage(image, left, top, width, height)
    }
    image.onerror = () => {
      if (!cancelled) {
        console.error('Product image could not be loaded into the crop preview.')
        setToast('Foto tidak dapat diproses. Silakan pilih foto lain.')
      }
    }
    image.src = cropSource.src
    return () => { cancelled = true }
  }, [cropSource, cropZoom, cropOffset])
  useEffect(() => () => {
    if (cropSource?.src) URL.revokeObjectURL(cropSource.src)
  }, [cropSource])
  const closeCrop = () => {
    setCropSource(null)
    cropDragRef.current = null
  }
  const saveCrop = () => {
    const canvas = cropCanvasRef.current
    if (!canvas || !cropSource) return
    try {
      const webp = canvas.toDataURL('image/webp', 0.8)
      setFimg(webp.startsWith('data:image/webp,') ? webp : canvas.toDataURL('image/jpeg', 0.76))
      closeCrop()
    } catch (error) {
      console.error('Product image crop failed:', error)
      say('Foto gagal dipotong. Coba pilih gambar lain.')
    }
  }
  return (
    <div id="app" data-theme={theme}>
      <div className={'toast' + (toast ? ' on' : '') + (screen === 's3' ? ' toast-live' : '')}>{toast}</div>

      <div className={on('checking') + ' session-checking'} role="status" aria-live="polite">
        <div className="brand-mark">M</div>
        <span>Memeriksa sesi akun…</span>
      </div>

      <div className={on('auth') + ' auth-screen'}>
        <div className="auth-brand">
          <img className="auth-logo-image" src="/logo-mpie-horizontal.webp" alt="Manajemen Pemasaran Industri Elektronika" />
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
        <div className="auth-content">
          <div className="auth-intro">
            <span className="eyebrow">MPIE LIVE ETALASE</span>
            <h1>Selamat datang kembali.</h1>
            <p>Masuk untuk melanjutkan ke ruang live dan etalase produk MPIE.</p>
            <div className="auth-preview">
              <div className="preview-live"><span><i /> LIVE SEKARANG</span><b>Rekomendasi pilihan hari ini</b></div>
              <div className="preview-products">
                <div className="preview-product pink"><span>01</span><b>Skincare<br />favorit</b></div>
                <div className="preview-product cream"><span>02</span><b>Temukan<br />pilihanmu</b></div>
              </div>
              <div className="preview-note"><span className="preview-avatars">R · N · A</span> Bergabung dengan komunitas pembeli</div>
            </div>
            <small className="auth-intro-footer">MPIE · Live Etalase</small>
          </div>
          <div className="auth-card">
            <div className="auth-card-heading">
              <span className="auth-kicker">RUANG KERJA MPIE LIVE</span>
              <h2>Masuk ke akunmu</h2>
              <p>Masuk dengan username dan kata sandi yang diberikan admin.</p>
            </div>
            <form className="auth-form" onSubmit={submitAuth}>
              <label>Username
                <input type="text" autoComplete="username" placeholder="Masukkan username" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} />
              </label>
              <label>Kata sandi
                <input type="password" autoComplete="current-password" placeholder="Minimal 10 karakter" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} />
              </label>
              {authError && <p className="auth-error" role="alert">{authError}</p>}
              <button className="auth-submit" type="submit" disabled={authBusy}>
                <span>{authBusy ? 'Memproses…' : 'Masuk ke MPIE Live'}</span>
                {!authBusy && <span aria-hidden="true">→</span>}
              </button>
            </form>
            <p className="auth-switch">Akses akun dikelola oleh admin MPIE.</p>
            <p className="auth-footnote">Sesi login tersimpan dengan aman di browser.</p>
          </div>
        </div>
      </div>

      <div className={on('dashboard') + ' dashboard-page'}>
        <div className="account-strip">
          <div className="account-profile">
            <div className="brand-mark small">M</div>
            <div><b>{authUser?.name}</b><small>{roleName(authUser?.role)}</small></div>
          </div>
          <div className="account-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            {authUser?.role === 'view_komunikasi_bisnis' && (
              <button onClick={() => {
                setCur(authUser.shopKey)
                setScreen('s5')
              }}>Lihat etalase</button>
            )}
            {!isViewOnlyRole(authUser?.role) && (
              <button onClick={() => setScreen(hasAdminPrivileges(authUser?.role) ? 'admin' : shopEntryScreenFor(authUser))}>Kembali</button>
            )}
            <button onClick={signOut}>Keluar</button>
          </div>
        </div>
        <header className="big dashboard-heading">
          <span className="eyebrow">MPIE LIVE ETALASE</span>
          <h1>Siaran yang sedang berlangsung</h1>
          <p>
            {isViewOnlyRole(authUser?.role)
              ? 'Pilih siaran Online Selling atau Komunikasi Bisnis untuk bergabung. Preview tidak mengeluarkan suara.'
              : 'Pilih siaran untuk bergabung. Preview tidak mengeluarkan suara.'}
          </p>
        </header>
        <div className="live-grid">
          {liveSessions.filter((live) => live.hostUserId !== authUser?.id).map((live) => (
            <article className="live-card" key={live.id}>
              <button className="live-preview" onClick={() => joinLive(live)} aria-label={`Masuk ke live ${live.hostName}`}>
                {remoteStreams[live.id]
                  ? <video autoPlay muted playsInline preload="none" ref={(element) => {
                    if (element && element.srcObject !== remoteStreams[live.id]) {
                      element.srcObject = remoteStreams[live.id]
                      element.play().catch((error) => console.warn('Preview playback failed:', error))
                    }
                  }} />
                  : <div className="live-preview-placeholder"><span>MPIE LIVE</span><b>{live.hostName}</b></div>}
                <span className="live-badge"><i /> LIVE</span>
                <span className="live-viewers">≈ {live.viewers} penonton</span>
                <span className="preview-mute">Preview tanpa suara</span>
              </button>
              <div className="live-card-info">
                <div className="live-avatar">{live.hostName.slice(0, 1).toUpperCase()}</div>
                <div className="live-card-copy"><b>{live.hostName}</b><span>{live.shopName}</span></div>
                <button className="live-enter" onClick={() => joinLive(live)}>Tonton live</button>
              </div>
            </article>
          ))}
          {liveSessions.filter((live) => live.hostUserId !== authUser?.id).length === 0 && (
            <div className="dashboard-empty">
              <div className="empty-live-icon">◉</div>
              <h2>Belum ada siaran live</h2>
              <p>
                {isViewOnlyRole(authUser?.role)
                  ? 'Siaran dari semua toko Online Selling dan kanal Komunikasi Bisnis akan muncul di sini secara otomatis.'
                  : 'Siaran dari Online Selling dan Dosen - Online Selling akan muncul di halaman ini secara otomatis.'}
              </p>
              {!socketReady && <small>Live harus terkoneksi</small>}
            </div>
          )}
        </div>
      </div>

      <div className={on('admin') + ' dashboard-page admin-page'}>
        <div className="account-strip">
          <div className="account-profile">
            <div className="brand-mark small">M</div>
            <div><b>{authUser?.name}</b><small>{roleName(authUser?.role)} · Kendali sistem</small></div>
          </div>
          <div className="account-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button onClick={() => setScreen('dashboard')}>Live</button>
            <button onClick={signOut}>Keluar</button>
          </div>
        </div>
        <header className="big dashboard-heading">
          <span className="eyebrow">PUSAT KENDALI</span>
          <h1>Administrasi sistem</h1>
          <p>Pantau semua siaran, kelola akun dan role, atau hentikan live yang bermasalah.</p>
        </header>
        {adminError && <p className="admin-error" role="alert">{adminError}</p>}
        <section className="admin-panel">
          <div className="admin-section-heading"><div><h2>Siaran aktif</h2><p>{liveSessions.length} live berlangsung</p></div></div>
          {liveSessions.length === 0 && <div className="admin-empty">Belum ada live aktif.</div>}
          {liveSessions.map((live) => (
            <div className="admin-live-row" key={live.id}>
              <button
                type="button"
                className="admin-live-camera"
                onClick={() => joinLive(live)}
                disabled={live.hostUserId === authUser?.id}
                aria-label={`Tonton live ${live.hostName}`}
              >
                {(() => {
                  const stream = live.hostUserId === authUser?.id ? streamRef.current : remoteStreams[live.id]
                  return stream
                    ? <video autoPlay muted playsInline preload="none" ref={(element) => {
                      if (element && element.srcObject !== stream) {
                        element.srcObject = stream
                        element.play().catch((error) => console.warn('Admin live preview playback failed:', error))
                      }
                    }} />
                    : <div className="admin-live-camera-placeholder">
                      <span>MPIE LIVE</span>
                      <b>{live.hostName}</b>
                    </div>
                })()}
                <span className="admin-live-camera-badge"><i /> LIVE</span>
              </button>
              <div className="admin-row-copy"><b>{live.hostName}</b><span>{live.shopName} · ≈ {live.viewers} penonton</span></div>
              <button
                className="live-enter admin-live-watch"
                onClick={() => joinLive(live)}
                disabled={live.hostUserId === authUser?.id}
              >
                {live.hostUserId === authUser?.id ? 'Siaran kamu' : 'Tonton live'}
              </button>
              <button className="admin-stop" onClick={() => requestEndLive(live.id)}>Hentikan</button>
            </div>
          ))}
        </section>
        {(canManageOnlineCatalog || canManageCommunicationCatalog) && (
          <section className="admin-panel">
            <div className="admin-section-heading">
              <div><h2>Daftar toko & kanal</h2><p>Kelola toko Online Selling dan kanal Komunikasi Bisnis.</p></div>
            </div>
            {canManageOnlineCatalog && (
              <>
                <form className="catalog-create-form admin-catalog-form" onSubmit={(event) => createCatalogEntry(event, ONLINE_SELLING)}>
                  <label>Nama toko
                    <input
                      type="text"
                      minLength={2}
                      maxLength={80}
                      placeholder="Contoh: Toko Aksesoris"
                      value={newShopName}
                      onChange={(event) => setNewShopName(event.target.value)}
                      required
                    />
                  </label>
                  <button className="auth-submit" type="submit" disabled={catalogBusy}>
                    {catalogBusy ? 'Menyimpan…' : 'Tambah toko'}
                  </button>
                </form>
                <div className="catalog-admin-list">
                  {Object.entries(shops).map(([key, entry]) => (
                    <div className="catalog-admin-row" key={key}>
                      <span>{entry.n}</span>
                      <button
                        className="admin-delete"
                        disabled={catalogBusy}
                        onClick={() => removeCatalogEntry(ONLINE_SELLING, key, entry.n)}
                      >Hapus</button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {canManageCommunicationCatalog && (
              <>
                <form className="catalog-create-form admin-catalog-form" onSubmit={(event) => createCatalogEntry(event, COMMUNICATION_BUSINESS)}>
                  <label>Nama kanal Komunikasi Bisnis
                    <input
                      type="text"
                      minLength={2}
                      maxLength={80}
                      placeholder="Contoh: Kanal Komunikasi Bisnis"
                      value={newChannelName}
                      onChange={(event) => setNewChannelName(event.target.value)}
                      required
                    />
                  </label>
                  <button className="auth-submit" type="submit" disabled={catalogBusy || communicationChannels.length >= 7}>
                    {catalogBusy ? 'Menyimpan…' : 'Tambah kanal'}
                  </button>
                </form>
                <div className="catalog-admin-list">
                  {communicationChannels.map((channel) => (
                    <div className="catalog-admin-row" key={channel.key}>
                      <span>{channel.name}</span>
                      <button
                        className="admin-delete"
                        disabled={catalogBusy}
                        onClick={() => removeCatalogEntry(COMMUNICATION_BUSINESS, channel.key, channel.name)}
                      >Hapus</button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {catalogError && <p className="admin-error catalog-error" role="alert">{catalogError}</p>}
          </section>
        )}
        <section className="admin-panel">
          <div className="admin-section-heading"><div><h2>Akun dan role</h2><p>{adminUsers.length} akun terdaftar · tekan Simpan setelah mengubah role atau toko/kanal</p></div></div>
          <form className="admin-create-form" onSubmit={createManagedUser}>
            <label>Username
              <input
                type="text"
                autoComplete="off"
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z0-9._-]{3,32}"
                placeholder="Contoh: dosen01"
                value={adminUsername}
                onChange={(event) => setAdminUsername(event.target.value)}
                required
              />
            </label>
            <label>Kata sandi
              <input
                type="password"
                autoComplete="new-password"
                minLength={10}
                maxLength={200}
                placeholder="Minimal 10 karakter"
                value={adminPassword}
                onChange={(event) => setAdminPassword(event.target.value)}
                required
              />
            </label>
            <div className="admin-access-panel admin-access-role">
              <label>Role
                <select value={adminAccountType} onChange={(event) => selectAdminAccount(event.target.value)}>
                  {adminAccountTypeOptions.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="admin-access-panel admin-access-target">
              <label>Bagian
                <select
                  value={adminAccountType === 'superadmin' ? ALL_SHOPS_KEY : effectiveAdminDomain}
                  disabled={adminAccountType === 'superadmin' || adminDomainOptions.length === 1}
                  onChange={(event) => selectAdminDomain(event.target.value)}
                >
                  {adminAccountType === 'superadmin'
                    ? <option value="all">Semua Area</option>
                    : adminDomainOptions.map((domain) => (
                      <option key={domain} value={domain}>
                        {domain === COMMUNICATION_BUSINESS
                          ? 'Komunikasi Bisnis'
                          : domain === ALL_SHOPS_KEY ? 'Semua' : 'Online Selling'}
                      </option>
                    ))}
                </select>
              </label>
              <label>{effectiveAdminDomain === ALL_SHOPS_KEY
                ? 'Cakupan live'
                : effectiveAdminDomain === COMMUNICATION_BUSINESS ? 'Kanal' : 'Toko'}
                <select value={adminShopKey} onChange={(event) => setAdminShopKey(event.target.value)} required>
                  {!adminShopKey && <option value="" disabled>Pilih toko/kanal</option>}
                  {managedAssignmentOptions.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
                </select>
              </label>
            </div>
            <button className="auth-submit" type="submit" disabled={adminCreateBusy}>
              {adminCreateBusy ? 'Membuat akun…' : 'Buat akun'}
            </button>
          </form>
          {sortedAdminUsers.map((user) => (
            (() => {
              const draft = adminUserDrafts[user.id] || defaultAdminUserDraft(user)
              const hasChanges = draft.role !== user.role || draft.shopKey !== savedAdminAssignment(user)
              return (
                <div className="admin-user-row" key={user.id}>
                  <div className="live-avatar">{user.name.slice(0, 1).toUpperCase()}</div>
                  <div className="admin-row-copy">
                    <b>{user.name}</b>
                    <span>{adminUserBusy === user.id
                      ? 'Menyimpan perubahan…'
                      : `${hasChanges ? 'Perubahan belum disimpan · ' : ''}@${user.username} · ${assignmentNameFor(draft.role, draft.shopKey, shops, communicationChannels)}`}</span>
                  </div>
                  {(() => {
                    const viewRole = isViewOnlyRole(draft.role)
                      ? draft.role
                      : isCommunicationBusinessChannel(draft.shopKey)
                        ? 'view_komunikasi_bisnis'
                        : 'view_online_selling'
                    const editRoleOptions = managedRoleOptions
                      .filter((role) => !isViewOnlyRole(role))
                      .map((role) => ({ key: role, label: ROLE_LABELS[role] }))
                    if (managedRoleOptions.some(isViewOnlyRole)) {
                      editRoleOptions.push({ key: viewRole, label: 'View' })
                    }
                    return (
                      <select value={draft.role} disabled={Boolean(adminUserBusy)} onChange={(event) => updateAdminUserDraft(user, { role: event.target.value })}>
                        {editRoleOptions.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    )
                  })()}
                  <select
                    aria-label={`Toko/kanal untuk akun ${user.username}`}
                    value={draft.shopKey}
                    disabled={Boolean(adminUserBusy)}
                    onChange={(event) => updateAdminUserDraft(user, { shopKey: event.target.value })}
                  >
                    {!draft.shopKey && <option value="" disabled>Pilih toko/kanal</option>}
                    {(isViewOnlyRole(draft.role)
                      ? viewAssignmentsFor(authUser, shops, communicationChannels)
                      : assignmentsFor(draft.role, authUser, shops, communicationChannels)
                    ).map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
                  </select>
                  <button
                    className="admin-save"
                    type="button"
                    disabled={!hasChanges || !draft.shopKey || Boolean(adminUserBusy)}
                    onClick={() => saveManagedUser(user)}
                  >
                    {adminUserBusy === user.id ? 'Menyimpan…' : hasChanges ? 'Simpan' : 'Tersimpan'}
                  </button>
                  <button className={user.enabled ? 'admin-disable' : 'admin-enable'} disabled={user.id === authUser?.id || Boolean(adminUserBusy)} onClick={() => updateManagedUser(user.id, { enabled: !user.enabled })}>
                    {user.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    className="admin-delete"
                    type="button"
                    disabled={user.id === authUser?.id || adminDeleteBusy === user.id}
                    onClick={() => deleteManagedUser(user)}
                  >
                    {adminDeleteBusy === user.id ? 'Menghapus…' : 'Hapus'}
                  </button>
                </div>
              )
            })()
          ))}
        </section>
      </div>

      <div className={on('kb') + ' dashboard-page'}>
        <div className="account-strip">
          <div className="account-profile">
            <div className="brand-mark small">M</div>
            <div><b>{authUser?.name}</b><small>{roleName(authUser?.role)}</small></div>
          </div>
          <div className="account-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button onClick={() => setScreen('admin')}>Kembali</button>
            <button onClick={signOut}>Keluar</button>
          </div>
        </div>
        <header className="big dashboard-heading">
          <span className="eyebrow">KOMUNIKASI BISNIS</span>
          <h1>Pilih kanal</h1>
          <p>Pilih kanal yang ingin dikelola atau ditonton.</p>
        </header>
        <div className="live-grid">
          {communicationChannels.map((channel) => (
            <button className="item" key={channel.key} onClick={() => {
              setCur(channel.key)
              setScreen('s2')
            }}>
              <span><b>{channel.name}</b></span><span className="go">›</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1 pilih toko */}
      <div className={on('s1')}>
        <div className="account-strip">
          <div className="brand-mark small">M</div>
          <div><b>{authUser?.name}</b><small>{roleName(authUser?.role)}</small></div>
          <div className="account-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            {hasAdminPrivileges(authUser?.role) && <button onClick={() => setScreen('admin')}>Pusat kendali</button>}
            {authUser?.role !== 'online_selling' && <button onClick={() => setScreen('dashboard')}>Lihat siaran</button>}
            <button onClick={signOut}>Keluar</button>
          </div>
        </div>
        <div className="big" style={{ paddingTop: 28 }}><span className="eyebrow">MPIE LIVE ETALASE</span><h1>Pilih toko</h1><p>Pilih etalase yang ingin kamu jelajahi hari ini.</p>        </div>
        <div style={{ marginTop: 12 }}>
          {Object.entries(shops)
            .filter(([key]) => (hasAdminPrivileges(authUser?.role) && authUser?.shopKey === ALL_SHOPS_KEY) || key === authUser?.shopKey)
            .map(([k, s]) => (
            <button key={k} className="item" onClick={() => {
              setCur(k); setPinned(null); setScreen('s2')
            }}>
              <span className="ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="#fff">{IC[k]}</svg></span>
              <span><b>{s.n}</b></span><span className="go">›</span>
            </button>
          ))}
        </div>
      </div>

      {/* 2 pilih mode */}
      <div className={on('s2')}>
        <div className="hd">
          {isCommunicationBusinessChannel(cur) &&
            (authUser?.role === 'superadmin' ||
              authUser?.role === 'dosen_komunikasi_bisnis' && authUser?.shopKey === ALL_SHOPS_KEY)
            ? <Back color={theme === 'dark' ? '#f4edf0' : '#34282a'} onClick={() => setScreen('kb')} />
            : authUser?.shopKey === ALL_SHOPS_KEY
            ? <Back color={theme === 'dark' ? '#f4edf0' : '#34282a'} onClick={() => setScreen('s1')} />
            : hasAdminPrivileges(authUser?.role)
              ? <Back color={theme === 'dark' ? '#f4edf0' : '#34282a'} onClick={() => setScreen('admin')} />
              : <div className="brand-mark small">M</div>}
          <span>{shop?.n}</span>
          <div className="sp" />
          {authUser?.role !== 'online_selling' && authUser?.role !== 'komunikasi_bisnis' && <button className="s2-nav-button" onClick={() => setScreen('dashboard')}>Lihat siaran</button>}
          {['online_selling', 'komunikasi_bisnis'].includes(authUser?.role) && <button className="s2-nav-button" onClick={signOut}>Keluar</button>}
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
        <div className="big">
          <h1>{isCommunicationBusinessChannel(cur) ? shop?.n : 'Kelola tokomu'}</h1>
          <p>{isCommunicationBusinessChannel(cur)
            ? 'Mulai siaran langsung untuk kanal Komunikasi Bisnis ini.'
            : 'Mulai siaran langsung atau atur produk yang tampil di etalase.'}</p>
        </div>
        <div style={{ marginTop: 12 }}>
          {canStartLiveInDomain(authUser?.role, isCommunicationBusinessChannel(cur) ? COMMUNICATION_BUSINESS : ONLINE_SELLING) && (
            <button className="item" onClick={startLive} disabled={startingLive || liveConfirmOpen || !socketReady}>
              <span className="ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fe2c55" strokeWidth="2"><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3" /></svg></span>
              <span><b>{startingLive ? 'Menyiapkan siaran…' : 'Mulai siaran live'}</b><small>{socketReady ? 'Kamera dan mikrofon akan disiapkan sebelum siaran dimulai.' : socketIssue || 'Live harus terkoneksi'}</small></span><span className="go">›</span>
            </button>
          )}
          {isCommunicationBusinessChannel(cur) && (
            <button className="item" onClick={() => canManageCurrentCatalog ? openCatalogManager() : setScreen('s5')}>
              <span className="ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#d83255" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h10" /></svg></span>
              <span><b>{canManageCurrentCatalog ? 'Kelola etalase' : 'Lihat etalase'}</b><small>{items.length} produk di etalase kanal ini.</small></span><span className="go">›</span>
            </button>
          )}
          {!isCommunicationBusinessChannel(cur) && canManageCurrentCatalog && (
            <button className="item" onClick={openCatalogManager}>
              <span className="ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#d83255" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h10" /></svg></span>
              <span><b>Kelola etalase</b><small>Tonton live sambil melihat dan mengatur produk.</small></span><span className="go">›</span>
            </button>
          )}
        </div>
      </div>

      {/* 3 live */}
      <div
        className={on('s3') + (liveCatalogOverlay ? ' on' : '') + (liveTransition ? ` live-slide-${liveTransition}` : '')}
        onWheel={(event) => {
          if (event.target.closest('.sheet, input, button')) return
          if (Math.abs(event.deltaY) >= 25) navigateLive(event.deltaY > 0 ? 1 : -1)
        }}
        onTouchStart={(event) => {
          if (sheet || event.target.closest('.sheet, input, button')) {
            liveTouchStartRef.current = null
            return
          }
          liveTouchStartRef.current = event.touches[0].clientY
        }}
        onTouchEnd={(event) => {
          if (sheet || liveTouchStartRef.current === null) {
            liveTouchStartRef.current = null
            return
          }
          const distance = liveTouchStartRef.current - event.changedTouches[0].clientY
          liveTouchStartRef.current = null
          if (Math.abs(distance) >= 60) navigateLive(distance > 0 ? 1 : -1)
        }}
        onTouchCancel={() => { liveTouchStartRef.current = null }}
      >
        <div className={'stage' + ((cameraOn || remoteStreams[activeLiveId]) ? ' camera-live' : '')}>
          <div className={'camera-frame' + ((cameraOn || remoteStreams[activeLiveId]) ? ' on' : '')}>
            <video ref={videoRef} autoPlay playsInline muted={!audioEnabled} className="camera-video" />
            <div className="camera-eye" />
          </div>
          <svg className="host" width="220" height="260" viewBox="0 0 220 260" fill="#fff"><circle cx="110" cy="80" r="52" /><path d="M10 260c0-60 45-95 100-95s100 35 100 95z" /></svg>
        </div>
        <div className="ltop">
          <div className="pill">
            <div className="av logo">MPIE</div>
            <div className="nm"><span>{activeLive?.shopName || shop?.n}</span><small>{formatLiveDuration(liveElapsedSeconds)} · {liveRole ? activeLive?.hostName || 'Sedang live' : 'Siaran kamu'}</small></div>
            <span className="fol">Ikuti</span>
          </div>
          <div className="sp" />
          {hostLiveIdRef.current && <div className="camera-controls">
            <button className="camera-toggle" onClick={toggleCamera}>
              {cameraOn ? 'Matikan kamera' : 'Nyalakan kamera'}
            </button>
          </div>}
          <div className="vw">≈ {viewers} penonton</div>
          <button className="xb" aria-label={hostLiveIdRef.current ? 'Akhiri live' : 'Keluar dari live'} onClick={() => {
            if (hostLiveIdRef.current) requestEndLive(hostLiveIdRef.current)
            else leaveLive()
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5" fill="none"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>
        {hostLiveIdRef.current && <button
          className="camera-switch"
          onClick={switchCamera}
          disabled={switchingCamera}
          aria-label={`Ganti ke kamera ${cameraFacingMode === 'user' ? 'belakang' : 'depan'}`}
          title={switchingCamera ? 'Mengganti kamera…' : `Ganti ke kamera ${cameraFacingMode === 'user' ? 'belakang' : 'depan'}`}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9H3V9a1 1 0 0 1 1-1Z" />
            <circle cx="12" cy="13" r="3" />
            <path d="M7 3 4 6l3 3M17 21l3-3-3-3" />
          </svg>
        </button>}
        {hostLiveIdRef.current && <div className={'camera-status' + (cameraOn ? ' on' : '')}>
          <span className="camera-indicator" />
          {cameraStatus}
        </div>}
        {liveRole && <button className="audio-toggle" onClick={() => {
          setAudioEnabled((enabled) => {
            const next = !enabled
            if (videoRef.current) {
              videoRef.current.muted = !next
              if (next) videoRef.current.play().catch((error) => console.warn('Audio playback needs user interaction:', error))
            }
            return next
          })
        }}>{audioEnabled ? 'Matikan suara' : 'Aktifkan suara'}</button>}
        <div className="ov">
          {pin && (
            <div className="pin">
              <Thumb i={pin} />
              <div className="i"><em>Sedang dipromosikan</em><b>{pin.name}</b><Price item={pin} /></div>
              {!isCommunicationCatalog && <button onClick={() => buy(pin.id)}>Beli</button>}
            </div>
          )}
          <div
            ref={chatRef}
            className="chat"
            onWheel={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
            onScroll={(event) => {
              const chat = event.currentTarget
              chatFollowBottomRef.current =
                chat.scrollTop + chat.clientHeight >= chat.scrollHeight - 24
            }}
          >
            {liveChat.map((message) => (
              <div key={message.id}>
                <button className="u" type="button" onClick={() => replyToCommenter(message.username || message.name)}>
                  @{message.username || message.name}
                </button>
                {message.replyTo && <>
                  {' '}
                  <button className="u reply-target" type="button" onClick={() => replyToCommenter(message.replyTo)}>
                    @{message.replyTo}
                  </button>
                </>}
                {' '}
                {message.text}
              </div>
            ))}
          </div>
        </div>
        <div className="lbar">
          <input ref={commentInputRef} className="in" type="text" maxLength={300} placeholder="Tambah komentar..." autoComplete="off" value={cmt}
            onChange={(e) => setCmt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendCmt()} />
          <button className="snd" onClick={sendCmt}>Kirim</button>
          <button className="bag" onClick={() => setSheet(true)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2" /></svg>
            <b>{avail.length}</b>
          </button>
          <span className="share-live" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4" />
            </svg>
          </span>
        </div>
        <div className={'dim' + (sheet ? ' on' : '')} onClick={() => setSheet(false)} />
        <div className={'sheet' + (sheet ? ' on' : '') + (sheetAddOpen ? ' add-form-open' : '')}>
        <div className="sh">
          <div className="sheet-heading"><strong>Etalase produk</strong><small>{liveCatalogItems.length} {canManageCurrentLiveCatalog ? 'produk di etalase' : 'produk tersedia'}</small></div>
          {canManageCurrentCatalog && <button className="sheet-add-product" onClick={() => {
            setTab('L')
            setSheetAddOpen((open) => !open)
          }}>{sheetAddOpen ? 'Tutup tambah' : '+ Tambah produk'}</button>}
          <button className="sheet-close" onClick={() => setSheet(false)} aria-label="Tutup produk"><svg width="20" height="20" viewBox="0 0 24 24" stroke="#777" strokeWidth="2" fill="none"><path d="M5 5l14 14M19 5L5 19" /></svg></button>
        </div>
          {sheetAddOpen && canManageCurrentCatalog && <form className="sheet-add-form" onSubmit={(event) => {
            event.preventDefault()
            if (add()) setSheetAddOpen(false)
          }}>
            <label className="sheet-add-photo">
              <input type="file" accept="image/*" onChange={pickImg} />
              {fimg
                ? <img src={fimg} alt="Pratinjau foto produk" decoding="async" />
                : <><span className="sheet-add-photo-icon">+</span><span>Foto produk</span></>}
            </label>
            <div className="sheet-add-fields">
              <input type="text" placeholder="Nama barang" maxLength={120} value={fn} onChange={(event) => setFn(event.target.value)} />
              <input type="number" min="0" step="1" placeholder="Harga (Rp)" value={fp} onChange={(event) => setFp(event.target.value)} />
              <input type="number" min="0" step="1" placeholder="Harga maksimal (opsional)" value={fpmax} onChange={(event) => setFpmax(event.target.value)} />
              <input type="number" min="0" max="100" step="1" placeholder="Diskon (%)" value={discountInput} onChange={(event) => setDiscountInput(event.target.value)} />
              <input type="number" min="0" step="1" placeholder="Stok" value={stockInput} onChange={(event) => setStockInput(event.target.value)} />
            </div>
            <button type="submit" className="btn sheet-add-submit" disabled={items.length >= productLimit}>
              {items.length >= productLimit ? `Maksimum ${productLimit} produk` : 'Simpan produk'}
            </button>
          </form>}
          <div className="tabs">
            <button className={tab === 'L' ? 'a' : ''} onClick={() => setTab('L')}>Daftar</button>
            <button className={tab === 'S' ? 'a' : ''} onClick={() => setTab('S')}>Scroll</button>
          </div>
          {tab === 'L' ? (
            <div className="list">
              {liveCatalogItems.length === 0 && <div className="empty">{canManageCurrentLiveCatalog ? 'Belum ada produk.' : 'Etalase kosong. Minta asisten untuk menambah barang.'}</div>}
              {liveCatalogItems.map((i, n) => (
                <div className="row" key={i.id}>
                  <div className="n">{n + 1}</div><Thumb i={i} />
                  <div className="i"><b>{i.name}</b><Price item={i} /></div>
                  <div className="sheet-item-actions">
                    {canManageCurrentLiveCatalog && <button className="sheet-edit" onClick={() => editingProductId === i.id ? cancelEdit() : startEdit(i)}>{editingProductId === i.id ? 'Batal' : 'Edit'}</button>}
                    {canPinProducts && !i.sold && i.stock > 0 && <button className={'btn' + (i.id === pin?.id ? ' o' : '')} onClick={() => doPin(i.id)}>{i.id === pin?.id ? 'Lepas' : 'Pin'}</button>}
                    {canManageCurrentLiveCatalog && <button className="sheet-delete" onClick={() => del(i.id)} aria-label={`Hapus ${i.name}`}>Hapus</button>}
                  </div>
                  {editingProductId === i.id && editProduct && (
                    <form className="product-edit-form sheet-product-edit-form" onSubmit={(event) => saveProductEdit(event, i)}>
                      <label>Nama barang
                        <input type="text" maxLength={120} value={editProduct.name}
                          onChange={(event) => setEditProduct({ ...editProduct, name: event.target.value })} />
                      </label>
                      <label>Harga (Rp)
                        <input type="number" min="0" step="1" value={editProduct.price}
                          onChange={(event) => setEditProduct({ ...editProduct, price: event.target.value })} />
                      </label>
                      <label>Harga maksimal (opsional)
                        <input type="number" min="0" step="1" value={editProduct.priceMax}
                          onChange={(event) => setEditProduct({ ...editProduct, priceMax: event.target.value })} />
                      </label>
                      <label>Diskon (%)
                        <input type="number" min="0" max="100" step="1" value={editProduct.discount}
                          onChange={(event) => setEditProduct({ ...editProduct, discount: event.target.value })} />
                      </label>
                      <label>Stok
                        <input type="number" min="0" step="1" value={editProduct.stock}
                          onChange={(event) => setEditProduct({ ...editProduct, stock: event.target.value })} />
                      </label>
                      <div className="product-edit-actions">
                        <button type="button" className="sheet-edit" onClick={cancelEdit}>Batal</button>
                        <button type="submit" className="btn">Simpan</button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="snap">
              {liveCatalogItems.length === 0 && <div className="empty">Etalase kosong.</div>}
              {liveCatalogItems.map((i, n) => (
                <article className="card" key={i.id}>
                  <div className="card-image">
                    <Thumb i={i} />
                    {(i.discount || 0) > 0 && <span className="card-discount">{i.discount}%</span>}
                    {i.id === pin?.id && <span className="card-pinned">Dipin</span>}
                  </div>
                  <div className="card-info">
                    <span className="ct">{n + 1} / {liveCatalogItems.length}</span>
                    <h3 title={i.name}>{i.name}</h3>
                    <div className="p"><Price item={i} /></div>
                    <span className="card-stock">Stok {i.stock ?? 0}</span>
                    <div className="bt">
                      {canManageCurrentLiveCatalog && <button className="sheet-edit" onClick={() => { startEdit(i); setTab('L') }}>Edit</button>}
                      {canPinProducts && !i.sold && i.stock > 0 && <button className="btn o" onClick={() => doPin(i.id)}>{i.id === pin?.id ? 'Lepas pin' : 'Pin'}</button>}
                      {!isCommunicationCatalog && <button className="btn" onClick={() => buy(i.id)}>Beli</button>}
                      {canManageCurrentLiveCatalog && <button className="sheet-delete" onClick={() => del(i.id)} aria-label={`Hapus ${i.name}`}>Hapus</button>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4 asisten */}
      <div className={on('s4') + (liveCatalogOverlay ? ' live-catalog-overlay' : '')}>
        {liveCatalogOverlay && <button
          type="button"
          className="live-catalog-backdrop"
          aria-label="Kembali menonton live"
          onClick={() => { setScreen('s3'); setSheet(true) }}
        />}
        <div className="hd"><Back color={theme === 'dark' ? '#f4edf0' : '#111'} onClick={() => {
          if (liveCatalogOverlay) {
            setScreen('s3')
            setSheet(true)
          } else {
            setScreen('s2')
          }
        }} /><span>{shop?.n} • Kelola etalase</span><ThemeToggle theme={theme} onToggle={toggleTheme} /></div>
        <div className="body">
          {canManageCurrentCatalog && <div className="panel">
            <h4>Tambah barang</h4>
            {activeLiveId && <p className="shop-live-sync">Produk yang ditambahkan langsung diperbarui untuk semua penonton live.</p>}
            <div className="up">
              <label className="box">
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={pickImg} />
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="1.8"><path d="M12 5v14M5 12h14" /></svg>
                <span>Foto barang</span>
                {fimg && <img src={fimg} alt="" decoding="async" />}
              </label>
              <div className="fl">
                <input type="text" placeholder="Nama barang" value={fn} onChange={(e) => setFn(e.target.value)} />
                <input type="number" min="0" placeholder="Harga (Rp)" value={fp} onChange={(e) => setFp(e.target.value)} />
                <input type="number" min="0" placeholder="Harga maksimal (opsional)" value={fpmax} onChange={(e) => setFpmax(e.target.value)} />
                <input type="number" min="0" max="100" step="1" placeholder="Diskon (%)" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} />
                <input type="number" min="0" placeholder="Stok barang" value={stockInput} onChange={(e) => setStockInput(e.target.value)} />
              </div>
            </div>
            {fp !== '' && Number.isFinite(Number(fp)) && Number(discountInput) >= 0 && Number(discountInput) <= 100 && (
              <div className="discount-preview">
                <span>Potongan {Number(discountInput)}%: <b>-{rp(Math.round(Number(fp) * Number(discountInput) / 100))}</b></span>
                <strong>Harga setelah diskon: {rp(discountedPrice({ price: Number(fp), discount: Number(discountInput) }))}</strong>
              </div>
            )}
            <button className="btn" onClick={add} disabled={items.length >= productLimit}>
              {items.length >= productLimit ? `Maksimum ${productLimit} produk tercapai` : 'Tambah ke etalase'}
            </button>
          </div>}
          <div className="panel">
            <h4>Etalase ({items.length}/{productLimit} produk{soldCount ? ', ' + soldCount + ' terjual' : ''})</h4>
            {activeLiveId && <p className="shop-live-sync">Pin dan perubahan etalase tersinkron otomatis ke live.</p>}
            {items.length === 0 && <div className="empty">Belum ada produk.</div>}
            {items.map((i) => (
              <div className="product-entry" key={i.id}>
                <div className="arow">
                  <Thumb i={i} />
                  <div className="i">
                    <b>{i.name}{(i.sold || i.stock <= 0) && <span className="tg">Terjual</span>}{i.id === (managedLive ? pin?.id : pinned) && <span className="tg">Dipin</span>}</b>
                    <Price item={i} />
                    <small>Stok: {i.stock ?? 0}</small>
                  </div>
                  <div className="ab">
                    {canManageCurrentCatalog && <>
                      <button className="dl" onClick={() => editingProductId === i.id ? cancelEdit() : startEdit(i)}>
                        {editingProductId === i.id ? 'Batal edit' : 'Edit'}
                      </button>
                      {canPinProducts && !i.sold && i.stock > 0 && <button className="dl p" onClick={() => doPin(i.id)}>{i.id === pin?.id ? 'Lepas pin' : 'Pin'}</button>}
                    </>}
                    {canManageCurrentCatalog && <button className={'dl' + ((i.sold || i.stock <= 0) ? ' r' : '')} onClick={() => del(i.id)}>Hapus</button>}
                  </div>
                </div>
                {editingProductId === i.id && editProduct && (
                  <form className="product-edit-form" onSubmit={(event) => saveProductEdit(event, i)}>
                    <label>Nama barang
                      <input type="text" maxLength={120} value={editProduct.name}
                        onChange={(event) => setEditProduct({ ...editProduct, name: event.target.value })} />
                    </label>
                    <label>Harga (Rp)
                      <input type="number" min="0" step="1" value={editProduct.price}
                        onChange={(event) => setEditProduct({ ...editProduct, price: event.target.value })} />
                    </label>
                    <label>Harga maksimal (opsional)
                      <input type="number" min="0" step="1" value={editProduct.priceMax}
                        onChange={(event) => setEditProduct({ ...editProduct, priceMax: event.target.value })} />
                    </label>
                    <label>Diskon (%)
                      <input type="number" min="0" max="100" step="1" value={editProduct.discount}
                        onChange={(event) => setEditProduct({ ...editProduct, discount: event.target.value })} />
                    </label>
                    <label>Stok
                      <input type="number" min="0" step="1" value={editProduct.stock}
                        onChange={(event) => setEditProduct({ ...editProduct, stock: event.target.value })} />
                    </label>
                    <div className="product-edit-actions">
                      <button type="button" className="dl" onClick={cancelEdit}>Batal</button>
                      <button type="submit" className="dl p">Simpan perubahan</button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={on('s5') + ' channel-showcase-page'}>
        <div className="account-strip">
          <div className="account-profile">
            <div className="brand-mark small">M</div>
            <div><b>{authUser?.name}</b><small>{roleName(authUser?.role)}</small></div>
          </div>
          <div className="account-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button onClick={() => setScreen(isViewOnlyRole(authUser?.role) ? 'dashboard' : 's2')}>Kembali</button>
            <button onClick={signOut}>Keluar</button>
          </div>
        </div>
        <header className="big dashboard-heading">
          <span className="eyebrow">{shop?.n || 'KOMUNIKASI BISNIS'}</span>
          <h1>Etalase produk</h1>
          <p>Produk di kanal ini hanya untuk dilihat.</p>
        </header>
        <div className="channel-showcase-grid">
          {items.map((item) => (
            <article className="channel-product-card" key={item.id}>
              <Thumb i={item} />
              <div>
                <b>{item.name}</b>
                <Price item={item} />
                <small>{item.sold || item.stock <= 0 ? 'Terjual' : `Stok ${item.stock}`}</small>
              </div>
            </article>
          ))}
          {items.length === 0 && <div className="dashboard-empty">
            <div className="empty-live-icon">▤</div>
            <h2>Etalase masih kosong</h2>
            <p>Produk kanal ini akan tampil di sini setelah ditambahkan.</p>
          </div>}
        </div>
      </div>

      {liveConfirmOpen && (
        <div className="live-confirm-backdrop">
          <section className="live-confirm" role="dialog" aria-modal="true" aria-labelledby="live-confirm-title">
            <h2 id="live-confirm-title">Mulai live?</h2>
            <p>Pastikan tampilan kamera dan suara sudah siap. Siaran baru terlihat oleh penonton setelah kamu mengonfirmasi.</p>
            <div className="live-confirm-preview">
              <video
                ref={cameraPreviewRef}
                autoPlay
                playsInline
                muted
                className={cameraFacingMode === 'user' ? 'camera-front-preview' : ''}
              />
              {!cameraPreviewReady && <span>{startingLive ? 'Menyiapkan kamera dan mikrofon…' : 'Pratinjau kamera belum tersedia'}</span>}
            </div>
            <div className="live-confirm-status">
              <span className={cameraPreviewReady ? 'ready' : ''}>● Kamera {cameraPreviewReady ? 'aktif' : 'menunggu'}</span>
              <span className={cameraPreviewReady ? 'ready' : ''}>● Mikrofon {cameraPreviewReady ? 'aktif' : 'menunggu'}</span>
            </div>
            <p className="live-confirm-note">Kamera dan mikrofon aktif untuk pratinjau. Audio belum dikirim ke penonton.</p>
            <div className="live-confirm-actions">
              {cameraPreviewReady && <button
                type="button"
                className="live-confirm-switch"
                onClick={switchCamera}
                disabled={switchingCamera || startingLive}
                aria-label={`Ganti ke kamera ${cameraFacingMode === 'user' ? 'belakang' : 'depan'}`}
              >
                {switchingCamera ? 'Mengganti…' : `Kamera ${cameraFacingMode === 'user' ? 'belakang' : 'depan'}`}
              </button>}
              <button type="button" onClick={cancelLiveConfirmation} disabled={startingLive && startingLiveRef.current}>Batal</button>
              <button type="button" className="live-confirm-start" onClick={confirmStartLive} disabled={!cameraPreviewReady || startingLive}>
                {startingLive && startingLiveRef.current ? 'Memulai siaran…' : 'Ya, mulai live'}
              </button>
            </div>
          </section>
        </div>
      )}
      {endLiveId && (
        <div className="live-confirm-backdrop">
          <section className="live-confirm live-end-confirm" role="dialog" aria-modal="true" aria-labelledby="live-end-title">
            <h2 id="live-end-title">Yakin mau akhiri live?</h2>
            <p>Siaran akan dihentikan dan penonton tidak dapat melanjutkan menonton.</p>
            <div className="live-confirm-actions">
              <button type="button" onClick={() => setEndLiveId(null)}>Batal</button>
              <button type="button" className="live-confirm-start" onClick={confirmEndLive}>Ya, akhiri live</button>
            </div>
          </section>
        </div>
      )}
      {cropSource && (
        <div className="product-crop-backdrop">
          <section className="product-crop-dialog" role="dialog" aria-modal="true" aria-labelledby="product-crop-title">
            <h2 id="product-crop-title">Atur foto produk</h2>
            <p>Geser foto untuk memilih bagian yang ingin ditampilkan.</p>
            <canvas
              ref={cropCanvasRef}
              className="product-crop-canvas"
              width={PRODUCT_CROP_SIZE}
              height={PRODUCT_CROP_SIZE}
              aria-label="Area potong foto produk"
              onPointerDown={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect()
                const ratio = PRODUCT_CROP_SIZE / bounds.width
                event.currentTarget.setPointerCapture(event.pointerId)
                cropDragRef.current = {
                  pointerId: event.pointerId,
                  start: { x: event.clientX, y: event.clientY },
                  offset: { x: cropOffset.x, y: cropOffset.y },
                  ratio,
                }
              }}
              onPointerMove={(event) => {
                const drag = cropDragRef.current
                if (!drag || drag.pointerId !== event.pointerId) return
                setCropOffset(clampCropOffset({
                  x: drag.offset.x + (event.clientX - drag.start.x) * drag.ratio,
                  y: drag.offset.y + (event.clientY - drag.start.y) * drag.ratio,
                }))
              }}
              onPointerUp={() => { cropDragRef.current = null }}
              onPointerCancel={() => { cropDragRef.current = null }}
            />
            <label className="product-crop-zoom">
              <span>Zoom</span>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={cropZoom}
                onChange={(event) => {
                  const nextZoom = Number(event.target.value)
                  const nextScale = Math.max(
                    PRODUCT_CROP_SIZE / cropSource.width,
                    PRODUCT_CROP_SIZE / cropSource.height,
                  ) * nextZoom
                  const nextLimit = {
                    x: Math.max(0, (cropSource.width * nextScale - PRODUCT_CROP_SIZE) / 2),
                    y: Math.max(0, (cropSource.height * nextScale - PRODUCT_CROP_SIZE) / 2),
                  }
                  setCropZoom(nextZoom)
                  setCropOffset((current) => clampCropOffset(current, nextLimit))
                }}
              />
              <strong>{cropZoom.toFixed(1)}×</strong>
            </label>
            <div className="product-crop-actions">
              <button type="button" onClick={closeCrop}>Batal</button>
              <button type="button" className="product-crop-save" onClick={saveCrop}>Pakai foto</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
