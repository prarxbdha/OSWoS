import type { Scan, ScanResponse, ScanStatus } from '@oswos/shared'

export type ScanFailure =
  'invalid' | 'forbidden' | 'missing' | 'active' | 'limit' | 'unavailable' | 'connection' | 'unexpected'

const failureByStatus: Partial<Record<number, ScanFailure>> = {
  400: 'invalid',
  403: 'forbidden',
  404: 'missing',
  409: 'active',
  429: 'limit',
}

class ScanRequestError extends Error {
  readonly reason: ScanFailure

  constructor(reason: ScanFailure) {
    super(reason)
    this.reason = reason
  }
}

export function scanFailure(error: unknown): ScanFailure {
  return error instanceof ScanRequestError ? error.reason : 'unexpected'
}

export function isScanActive(status: ScanStatus): boolean {
  return status === 'pending' || status === 'running'
}

async function requestScan(
  path: string,
  method: 'GET' | 'POST',
  signal: AbortSignal,
  body?: unknown,
): Promise<Scan> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)])
  let response: Response
  try {
    response = await fetch(path, {
      method,
      signal: requestSignal,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new ScanRequestError('connection')
  }

  if (response.status !== (method === 'POST' ? 202 : 200)) {
    throw new ScanRequestError(
      failureByStatus[response.status] ?? (response.status >= 500 ? 'unavailable' : 'unexpected'),
    )
  }

  let result: ScanResponse
  try {
    result = (await response.json()) as ScanResponse
  } catch (error) {
    throw new ScanRequestError(
      error instanceof TypeError || requestSignal.aborted ? 'connection' : 'unexpected',
    )
  }

  const scan = result?.scan
  if (typeof scan?.id !== 'string' || !scan.id) {
    throw new ScanRequestError('unexpected')
  }
  if (!isScanActive(scan.status) && scan.status !== 'done' && scan.status !== 'failed') {
    throw new ScanRequestError('unexpected')
  }
  return scan
}

export function startScan(username: string, signal: AbortSignal): Promise<Scan> {
  return requestScan('/api/scans', 'POST', signal, { username })
}

export async function fetchScan(id: string, signal: AbortSignal): Promise<Scan> {
  const scan = await requestScan(`/api/scans/${encodeURIComponent(id)}`, 'GET', signal)
  if (scan.id !== id) {
    throw new ScanRequestError('unexpected')
  }
  return scan
}
