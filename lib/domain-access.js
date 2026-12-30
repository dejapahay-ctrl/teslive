const ONLINE_SELLING = 'online_selling'
const COMMUNICATION_BUSINESS = 'komunikasi_bisnis'
const ALL_AREAS_KEY = 'all'
const ONLINE_SELLING_SHOPS = ['perabot', 'mainan', 'elektronik', 'jasa_desain_custom']
const COMMUNICATION_BUSINESS_CHANNELS = Array.from({ length: 7 }, (_, index) => ({
  key: `${COMMUNICATION_BUSINESS}_${index + 1}`,
  name: `Komunikasi Bisnis - ${index + 1}`,
}))
const ROLE_DOMAIN = {
  online_selling: ONLINE_SELLING,
  dosen_online_selling: ONLINE_SELLING,
  view_online_selling: ONLINE_SELLING,
  komunikasi_bisnis: COMMUNICATION_BUSINESS,
  dosen_komunikasi_bisnis: COMMUNICATION_BUSINESS,
  view_komunikasi_bisnis: COMMUNICATION_BUSINESS,
}

const ADMIN_ROLES = ['superadmin', 'dosen_online_selling', 'dosen_komunikasi_bisnis']
const VALID_ROLES = ['superadmin', ...Object.keys(ROLE_DOMAIN)]

function isOnlineSellingShop(key) {
  return ONLINE_SELLING_SHOPS.includes(key) || /^toko_[a-f0-9]{16}$/.test(key)
}

function domainForRole(role) {
  return role === 'superadmin' ? 'all' : ROLE_DOMAIN[role] || null
}

function isCommunicationBusinessChannel(key) {
  return /^komunikasi_bisnis_[1-7]$/.test(key)
}

function isValidAssignment(role, key) {
  if (role === 'superadmin') return key === ALL_AREAS_KEY
  if (['view_online_selling', 'view_komunikasi_bisnis'].includes(role) && key === ALL_AREAS_KEY) return true
  const domain = domainForRole(role)
  if (domain === ONLINE_SELLING) {
    return (role === 'dosen_online_selling' && key === ALL_AREAS_KEY) || isOnlineSellingShop(key)
  }
  if (domain === COMMUNICATION_BUSINESS) {
    return (role === 'dosen_komunikasi_bisnis' && key === ALL_AREAS_KEY) || isCommunicationBusinessChannel(key)
  }
  return false
}

function canManageRole(actorRole, targetRole) {
  if (actorRole === 'superadmin') return VALID_ROLES.includes(targetRole)
  if (!['dosen_online_selling', 'dosen_komunikasi_bisnis'].includes(actorRole)) return false
  return domainForRole(actorRole) === domainForRole(targetRole) && targetRole !== 'superadmin'
}

function canManageAccount(actor, target) {
  if (actor.role === 'superadmin') return true
  if (!canManageRole(actor.role, target.role)) return false
  if (actor.shopKey === ALL_AREAS_KEY) return domainForRole(actor.role) === domainForRole(target.role)
  return actor.shopKey === target.shopKey
}

function canAssignAccount(actor, role, shopKey) {
  if (!isValidAssignment(role, shopKey)) return false
  if (
    ['view_online_selling', 'view_komunikasi_bisnis'].includes(role) &&
    shopKey === ALL_AREAS_KEY
  ) {
    return actor.role === 'superadmin' || (
      actor.shopKey === ALL_AREAS_KEY &&
      canManageRole(actor.role, role) &&
      domainForRole(actor.role) === domainForRole(role)
    )
  }
  if (actor.role === 'superadmin') return true
  if (!canManageRole(actor.role, role)) return false
  if (actor.shopKey === ALL_AREAS_KEY) return domainForRole(actor.role) === domainForRole(role)
  return actor.shopKey === shopKey
}

function canStartLive(user, domain, channelKey) {
  if (user.role === 'superadmin') return domain === ONLINE_SELLING
    ? isOnlineSellingShop(channelKey)
    : domain === COMMUNICATION_BUSINESS && isCommunicationBusinessChannel(channelKey)

  if (domainForRole(user.role) !== domain) return false
  if (domain === ONLINE_SELLING) {
    return ['online_selling', 'dosen_online_selling'].includes(user.role) &&
      (user.shopKey === channelKey || user.role === 'dosen_online_selling' && user.shopKey === ALL_AREAS_KEY) &&
      isOnlineSellingShop(channelKey)
  }
  return ['komunikasi_bisnis', 'dosen_komunikasi_bisnis'].includes(user.role) &&
    (user.shopKey === channelKey || user.role === 'dosen_komunikasi_bisnis' && user.shopKey === ALL_AREAS_KEY) &&
    isCommunicationBusinessChannel(channelKey)
}

function canAccessLive(user, live) {
  if (user.role === 'superadmin') return true
  if (['view_online_selling', 'view_komunikasi_bisnis'].includes(user.role)) return true
  if (domainForRole(user.role) !== live.domain) return false
  return user.shopKey === live.shopKey ||
    (user.shopKey === ALL_AREAS_KEY && (
      user.role === 'dosen_online_selling' && live.domain === ONLINE_SELLING ||
      user.role === 'dosen_komunikasi_bisnis' && live.domain === COMMUNICATION_BUSINESS
    ))
}

function canManageLive(user, live) {
  if (user.role === 'superadmin') return true
  return ['dosen_online_selling', 'dosen_komunikasi_bisnis'].includes(user.role) &&
    canAccessLive(user, live)
}

module.exports = {
  ADMIN_ROLES,
  ALL_AREAS_KEY,
  COMMUNICATION_BUSINESS,
  COMMUNICATION_BUSINESS_CHANNELS,
  ONLINE_SELLING,
  ONLINE_SELLING_SHOPS,
  VALID_ROLES,
  canAccessLive,
  canAssignAccount,
  canManageAccount,
  canManageLive,
  canManageRole,
  canStartLive,
  domainForRole,
  isCommunicationBusinessChannel,
  isOnlineSellingShop,
  isValidAssignment,
}
