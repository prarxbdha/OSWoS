import type { AuthUser } from '@oswos/shared'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { fetchMe, logoutRequest, signInWithGitHub } from '../lib/auth'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const me = await fetchMe()
      setUser(me)
    } catch (err) {
      setUser(null)
      setError(err instanceof Error ? err.message : 'Unable to check sign-in status')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchMe()
      .then((me) => {
        if (!cancelled) {
          setUser(me)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setUser(null)
          setError(err instanceof Error ? err.message : 'Unable to check sign-in status')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const signIn = useCallback(async () => {
    setError(null)
    try {
      await signInWithGitHub()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start GitHub sign-in')
    }
  }, [])

  const logout = useCallback(async () => {
    setError(null)
    try {
      await logoutRequest()
      setUser(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign out')
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, error, signIn, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}
