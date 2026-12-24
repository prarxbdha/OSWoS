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
