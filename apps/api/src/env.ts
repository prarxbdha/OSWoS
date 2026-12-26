export interface Env {
  port: number
  nodeEnv: string
  databaseUrl: string
  betterAuthSecret: string
  betterAuthUrl: string
  githubClientId: string
  githubClientSecret: string
  webOrigin: string
  redisUrl: string
  scanDailyLimit: number
  scanIpHourlyLimit: number
  trustProxy: boolean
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

  const redisUrl = requireEnv('REDIS_URL')
  if (!URL.canParse(redisUrl) || !['redis:', 'rediss:'].includes(new URL(redisUrl).protocol)) {
    throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL')
  }

  const rawScanDailyLimit = process.env.SCAN_DAILY_LIMIT ?? '3'
  const scanDailyLimit = Number(rawScanDailyLimit)
  if (!/^\d+$/.test(rawScanDailyLimit) || !Number.isSafeInteger(scanDailyLimit) || scanDailyLimit < 1) {
    throw new Error('SCAN_DAILY_LIMIT must be a positive integer')
  }

  const rawScanIpHourlyLimit = process.env.SCAN_IP_HOURLY_LIMIT ?? '10'
  const scanIpHourlyLimit = Number(rawScanIpHourlyLimit)
  if (
    !/^\d+$/.test(rawScanIpHourlyLimit) ||
    !Number.isSafeInteger(scanIpHourlyLimit) ||
    scanIpHourlyLimit < 1
  ) {
    throw new Error('SCAN_IP_HOURLY_LIMIT must be a positive integer')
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
    redisUrl,
    scanDailyLimit,
    scanIpHourlyLimit,
    trustProxy: process.env.TRUST_PROXY === 'true',
  }
}

export function loadDatabaseEnv(): { databaseUrl: string } {
  return {
    databaseUrl: requireEnv('DATABASE_URL'),
  }
}
