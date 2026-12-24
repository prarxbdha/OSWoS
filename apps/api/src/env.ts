export interface Env {
  port: number
  databaseUrl: string
}

export function loadEnv(): Env {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required')
  }

  const rawPort = process.env.PORT ?? '3000'
  const port = Number.parseInt(rawPort, 10)
  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT environment variable: ${rawPort}`)
  }

  return { port, databaseUrl }
}
