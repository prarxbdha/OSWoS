import { betterAuth } from 'better-auth'
import type pg from 'pg'

interface GitHubTokenConfig {
  betterAuthUrl: string
  betterAuthSecret: string
  githubClientId: string
  githubClientSecret: string
}

export function createGitHubTokenLoader(pool: pg.Pool, config: GitHubTokenConfig) {
  const auth = betterAuth({
    database: pool,
    baseURL: config.betterAuthUrl,
    secret: config.betterAuthSecret,
    account: { encryptOAuthTokens: true },
    logger: { disabled: true },
    socialProviders: {
      github: { clientId: config.githubClientId, clientSecret: config.githubClientSecret },
    },
  })

  return async (userId: string): Promise<string> => {
    try {
      const { rows } = await pool.query<{ id: string }>(
        `SELECT a.id FROM "account" a JOIN "user" u ON u.id = a."userId"
         WHERE u.id = $1 AND a."providerId" = 'github' AND a."accountId" = u."githubId"::text
           AND (a."accessToken" ~ '^(\\$ba\\$[0-9]+\\$)?[0-9a-fA-F]{80,}$'
             OR (a."accessToken" IS NULL AND a."refreshToken" IS NOT NULL))
           AND (a."refreshToken" IS NULL OR a."refreshToken" ~ '^(\\$ba\\$[0-9]+\\$)?[0-9a-fA-F]{80,}$')`,
        [userId],
      )
      // The worker names the DB account explicitly. Better Auth handles decryption
      // and refresh internally, using the same credentials as the API.
      if (rows.length !== 1) throw new Error()
      const result = await auth.api.getAccessToken({ body: { userId, accountId: rows[0].id } })
      if (!result.accessToken || (result.accessTokenExpiresAt && result.accessTokenExpiresAt <= new Date())) {
        throw new Error()
      }
      return result.accessToken
    } catch {
      throw new Error('GitHub authorization is unavailable. Sign in with GitHub again.')
    }
  }
}
