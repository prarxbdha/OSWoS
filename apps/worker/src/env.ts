const redisUrl = process.env.REDIS_URL

if (!redisUrl) {
  throw new Error('REDIS_URL is required')
}

const parsedUrl = new URL(redisUrl)

if (!['redis:', 'rediss:'].includes(parsedUrl.protocol)) {
  throw new Error('REDIS_URL must use redis:// or rediss://')
}

export const env = {
  redisUrl,
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

export function loadWorkerEnv() {
  return {
    ...env,
    databaseUrl: requireEnv('DATABASE_URL'),
    betterAuthUrl: requireEnv('BETTER_AUTH_URL'),
    betterAuthSecret: requireEnv('BETTER_AUTH_SECRET'),
    githubClientId: requireEnv('GITHUB_CLIENT_ID'),
    githubClientSecret: requireEnv('GITHUB_CLIENT_SECRET'),
  }
}
