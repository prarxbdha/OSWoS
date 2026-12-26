/** Fixed-window, in-memory limiter. Returns false once a key has used its allowance. */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const windows = new Map<string, { count: number; resetAt: number }>()

  return (key: string): boolean => {
    const time = now()
    if (windows.size > 10_000) {
      for (const [k, w] of windows) if (w.resetAt <= time) windows.delete(k)
    }
    const current = windows.get(key)
    if (!current || current.resetAt <= time) {
      windows.set(key, { count: 1, resetAt: time + windowMs })
      return true
    }
    current.count += 1
    return current.count <= limit
  }
}
