import pg from 'pg'

const { Pool } = pg

export function createPool(databaseUrl: string): pg.Pool {
  return new Pool({ connectionString: databaseUrl })
}

export async function checkDatabase(pool: pg.Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1')
    return true
  } catch {
    return false
  }
}
