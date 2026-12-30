const fs = require('node:fs')
const path = require('node:path')
const { createDatabasePool } = require('../lib/database')

function loadLocalEnv() {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(process.cwd(), name)
    if (!fs.existsSync(file)) continue
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line)
      if (!match || process.env[match[1]] !== undefined) continue
      let value = match[2].trim()
      if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      process.env[match[1]] = value
    }
  }
}

async function createSchema(connection) {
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
}

async function main() {
  loadLocalEnv()
  const targetUrl = process.env.TARGET_DATABASE_URL || process.env.DATABASE_URL
  if (!targetUrl) {
    throw new Error('Atur TARGET_DATABASE_URL atau DATABASE_URL Railway sebelum menjalankan migrasi.')
  }

  const sourceUrl = process.env.SOURCE_DATABASE_URL || null
  const sourcePool = createDatabasePool(sourceUrl)
  const targetPool = createDatabasePool(targetUrl)

  try {
    const [[stateRow]] = await sourcePool.execute('SELECT data FROM mpie_state WHERE id = 1')
    if (!stateRow) throw new Error('Database sumber tidak memiliki mpie_state id 1.')
    const [sourceUsers] = await sourcePool.execute(`
      SELECT id, name, username, role, shop_key, enabled,
             password_salt, password_hash, created_at
      FROM mpie_users
    `)

    const targetConnection = await targetPool.getConnection()
    try {
      await createSchema(targetConnection)
      await targetConnection.beginTransaction()
      await targetConnection.execute('DELETE FROM mpie_users')
      await targetConnection.execute('DELETE FROM mpie_state')
      await targetConnection.execute(
        'INSERT INTO mpie_state (id, data) VALUES (1, ?)',
        [typeof stateRow.data === 'string' ? stateRow.data : JSON.stringify(stateRow.data)],
      )
      for (const user of sourceUsers) {
        await targetConnection.execute(`
          INSERT INTO mpie_users
            (id, name, username, role, shop_key, enabled, password_salt, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          user.id,
          user.name,
          user.username,
          user.role,
          user.shop_key,
          user.enabled,
          user.password_salt,
          user.password_hash,
          user.created_at,
        ])
      }
      await targetConnection.commit()
      console.log(`Migrasi selesai: ${sourceUsers.length} akun dan 1 state dipindahkan ke Railway.`)
    } catch (error) {
      await targetConnection.rollback()
      throw error
    } finally {
      targetConnection.release()
    }
  } finally {
    await sourcePool.end()
    await targetPool.end()
  }
}

main().catch((error) => {
  console.error('Migrasi database gagal:', error.message)
  process.exitCode = 1
})
