import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPool } from './db.js'
import { loadDatabaseEnv } from './env.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '../migrations')

async function runMigrations() {
  const { databaseUrl } = loadDatabaseEnv()
  const pool = createPool(databaseUrl)

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)

    const entries = await readdir(migrationsDir)
    const files = entries.filter((f) => f.endsWith('.sql')).sort()

    const { rows } = await pool.query<{ id: string }>('SELECT id FROM schema_migrations')
    const applied = new Set(rows.map((r) => r.id))

    for (const file of files) {
      if (applied.has(file)) {
        continue
      }

      const sql = await readFile(path.join(migrationsDir, file), 'utf8')
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file])
        await client.query('COMMIT')
        console.log(`Applied migration: ${file}`)
      } catch (err) {
        await client.query('ROLLBACK')
        throw err
      } finally {
        client.release()
      }
    }

    console.log('Migrations up to date.')
  } finally {
    await pool.end()
  }
}

runMigrations().catch((err: unknown) => {
  console.error('Migration failed:', err)
  process.exit(1)
})
