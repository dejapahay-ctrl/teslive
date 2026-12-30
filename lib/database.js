const mysql = require('mysql2/promise')

function databaseUrl() {
  return process.env.DATABASE_URL ||
    process.env.MYSQL_URL ||
    process.env.MYSQL_PUBLIC_URL ||
    process.env.MYSQLDATABASE_URL ||
    null
}

function sslFromUrl(url) {
  const sslMode = url.searchParams.get('sslmode') ||
    url.searchParams.get('ssl-mode') ||
    url.searchParams.get('ssl')
  if (!sslMode) return undefined
  const normalized = sslMode.toLowerCase()
  if (normalized === 'disable' || normalized === 'false' || normalized === '0') return undefined
  return { rejectUnauthorized: normalized !== 'require' && normalized !== 'required' }
}

function databaseConfig(urlValue = databaseUrl()) {
  if (urlValue) {
    let parsed
    try {
      parsed = new URL(urlValue)
    } catch (error) {
      throw new Error('DATABASE_URL tidak valid. Gunakan format mysql://user:password@host:port/database.')
    }
    if (!['mysql:', 'mariadb:'].includes(parsed.protocol)) {
      throw new Error('DATABASE_URL harus menggunakan protocol mysql:// atau mariadb://.')
    }
    const ssl = sslFromUrl(parsed)
    return {
      host: parsed.hostname,
      port: Number.parseInt(parsed.port || '3306', 10),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      ...(ssl ? { ssl } : {}),
      waitForConnections: true,
      connectionLimit: Number.parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),
      queueLimit: 0,
      enableKeepAlive: true,
    }
  }

  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number.parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'mpie',
    waitForConnections: true,
    connectionLimit: Number.parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),
    queueLimit: 0,
    enableKeepAlive: true,
  }
}

function createDatabasePool(urlValue = databaseUrl()) {
  return mysql.createPool(databaseConfig(urlValue))
}

module.exports = { createDatabasePool, databaseConfig, databaseUrl }
