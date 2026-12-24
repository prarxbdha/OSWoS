import { betterAuth, type BetterAuthOptions } from 'better-auth'
import type pg from 'pg'
import type { Env } from './env.js'

export const GITHUB_OAUTH_SCOPES = ['read:user', 'user:email'] as const

export function createAuthOptions(pool: pg.Pool | undefined, env: Env): BetterAuthOptions {
  const isProd = env.nodeEnv === 'production'

  return {
    ...(pool ? { database: pool } : {}),
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: [env.webOrigin],
    user: {
      additionalFields: {
        githubId: {
          type: 'number',
          required: false,
          input: false,
        },
        githubUsername: {
          type: 'string',
          required: false,
          input: false,
        },
      },
    },
    socialProviders: {
      github: {
        clientId: env.githubClientId,
        clientSecret: env.githubClientSecret,
        disableDefaultScope: true,
        scope: [...GITHUB_OAUTH_SCOPES],
        mapProfileToUser: (profile) => ({
          name: profile.name ?? profile.login,
          githubId: profile.id,
          githubUsername: profile.login,
        }),
      },
    },
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
      },
    },
  }
}

export function createAuth(pool: pg.Pool, env: Env) {
  return betterAuth(createAuthOptions(pool, env))
}

export type Auth = ReturnType<typeof createAuth>
