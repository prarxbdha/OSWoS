import { betterAuth, type BetterAuthOptions } from 'better-auth'
import type pg from 'pg'
import type { Env } from './env.js'

export const GITHUB_OAUTH_SCOPES = ['read:user', 'user:email'] as const

function githubIdAsNumber(value: unknown): number | null {
  // PostgreSQL returns bigint columns as strings.
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null
}

export function createAuthOptions(pool: pg.Pool | undefined, env: Env): BetterAuthOptions {
  const isProd = env.nodeEnv === 'production'
  const githubProfiles = new WeakMap<Request, { id: number; login: string }>()

  return {
    ...(pool ? { database: pool } : {}),
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: [env.webOrigin],
    account: {
      encryptOAuthTokens: true,
    },
    disabledPaths: ['/get-access-token', '/refresh-token'],
    user: {
      additionalFields: {
        githubId: {
          type: 'number',
          required: false,
          input: false,
          transform: { output: githubIdAsNumber },
        },
        githubUsername: {
          type: 'string',
          required: false,
          input: false,
        },
      },
      validateUserInfo: ({ source }, context) => {
        if (!pool || source.oauth?.providerId !== 'github') return

        const id = githubIdAsNumber(source.oauth.profile?.id)
        const login = source.oauth.profile?.login
        if (id === null || typeof login !== 'string' || !login || !context.request) {
          return { error: 'invalid_github_profile' }
        }
        // Better Auth filters input:false fields out of OAuth profile mappings.
        // Carry the verified profile forward only within this callback request.
        githubProfiles.set(context.request, { id, login })
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => {
            const request = context?.request
            if (!pool || !request) return
            const profile = githubProfiles.get(request)
            if (!profile) return

            const result = await pool.query(
              `UPDATE "user" AS u
               SET "githubId" = $1, "githubUsername" = $2, "updatedAt" = now()
               WHERE u.id = $3 AND EXISTS (
                 SELECT 1 FROM "account" a
                 WHERE a."userId" = u.id AND a."providerId" = 'github' AND a."accountId" = $4
               )`,
              [profile.id, profile.login, session.userId, String(profile.id)],
            )
            if (result.rowCount !== 1) return false
          },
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
