import type { AuthUser } from '@oswos/shared'
import { createContext, useContext } from 'react'

export interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  error: string | null
  signIn: () => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
