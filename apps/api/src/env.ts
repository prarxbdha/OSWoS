export interface Env {
  port: number
  nodeEnv: string
  databaseUrl: string
  betterAuthSecret: string
  betterAuthUrl: string
  githubClientId: string
  githubClientSecret: string
  webOrigin: string
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} environment variable is required`)
  }
  return value
}

export function loadEnv(): Env {
  const rawPort = process.env.PORT ?? '3000'
  const port = Number.parseInt(rawPort, 10)
  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT environment variable: ${rawPort}`)
  }

  return {
    port,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    databaseUrl: requireEnv('DATABASE_URL'),
    betterAuthSecret: requireEnv('BETTER_AUTH_SECRET'),
    betterAuthUrl: requireEnv('BETTER_AUTH_URL'),
    githubClientId: requireEnv('GITHUB_CLIENT_ID'),
    githubClientSecret: requireEnv('GITHUB_CLIENT_SECRET'),
    webOrigin: requireEnv('WEB_ORIGIN'),
  }
}

export function loadDatabaseEnv(): { databaseUrl: string } {
  return {
    databaseUrl: requireEnv('DATABASE_URL'),
  }
}
