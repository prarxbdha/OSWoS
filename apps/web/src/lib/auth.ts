import type { AuthUser, MeResponse } from '@oswos/shared'

export async function fetchMe(): Promise<AuthUser | null> {
  const res = await fetch('/api/me', {
    credentials: 'include',
  })

  if (res.status === 401) {
    return null
  }

  if (!res.ok) {
    throw new Error(`Failed to load session (${res.status})`)
  }

  const data = (await res.json()) as MeResponse
  return data.user
}

export async function signInWithGitHub(): Promise<void> {
  const res = await fetch('/api/auth/sign-in/social', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'github',
      callbackURL: window.location.origin,
    }),
  })

  if (!res.ok) {
    throw new Error(`Failed to start GitHub sign-in (${res.status})`)
  }

  const data = (await res.json()) as { url?: string; redirect?: boolean }
  if (data.url) {
    window.location.href = data.url
  } else {
    throw new Error('GitHub sign-in did not return a redirect URL')
  }
}

export async function logoutRequest(): Promise<void> {
  const res = await fetch('/api/logout', {
    method: 'POST',
    credentials: 'include',
  })

  if (!res.ok) {
    throw new Error(`Failed to sign out (${res.status})`)
  }
}
