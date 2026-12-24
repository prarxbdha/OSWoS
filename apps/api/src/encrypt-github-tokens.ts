import { symmetricDecrypt, symmetricEncrypt, type SecretConfig } from 'better-auth/crypto'
import type pg from 'pg'

export const githubTokenMigrationId = '0006_encrypt_github_oauth_tokens'

interface AccountTokens {
  id: string
  accessToken: string | null
  refreshToken: string | null
}

export async function encryptExistingGitHubTokens(
  pool: pg.Pool,
  loadKey: () => Promise<string | SecretConfig>,
): Promise<boolean> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Serialize with another migration process and block concurrent token writes.
    await client.query('LOCK TABLE "account" IN SHARE ROW EXCLUSIVE MODE')
    const applied = await client.query('SELECT 1 FROM schema_migrations WHERE id = $1', [
      githubTokenMigrationId,
    ])
    if (applied.rowCount) {
      await client.query('COMMIT')
      return false
    }

    const { rows } = await client.query<AccountTokens>(
      `SELECT id, "accessToken", "refreshToken" FROM "account"
       WHERE "providerId" = 'github' AND ("accessToken" IS NOT NULL OR "refreshToken" IS NOT NULL)`,
    )
    if (rows.length) {
      const key = await loadKey()
      async function encrypt(token: string | null) {
        if (!token) return null
        // Better Auth uses an envelope or bare hex. Verify existing ciphertext
        // before preserving it so a key mismatch cannot silently corrupt a token.
        if (token.startsWith('$ba$') || /^(?:[0-9a-f]{2}){40,}$/i.test(token)) {
          await symmetricDecrypt({ key, data: token })
          return token
        }
        return symmetricEncrypt({ key, data: token })
      }

      for (const account of rows) {
        await client.query('UPDATE "account" SET "accessToken" = $1, "refreshToken" = $2 WHERE id = $3', [
          await encrypt(account.accessToken),
          await encrypt(account.refreshToken),
          account.id,
        ])
      }
    }

    await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [githubTokenMigrationId])
    await client.query('COMMIT')
    return true
  } catch {
    await client.query('ROLLBACK').catch(() => {})
    throw new Error('Could not migrate stored GitHub OAuth tokens')
  } finally {
    client.release()
  }
}
