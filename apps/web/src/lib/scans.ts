import type { Scan, ScanResponse, ScanStatus } from '@oswos/shared'

export function isScanActive(status: ScanStatus): boolean {
  return status === 'pending' || status === 'running'
}

async function readScan(response: Response): Promise<Scan> {
  const result = (await response.json()) as ScanResponse
  const scan = result?.scan
  if (typeof scan?.id !== 'string' || !scan.id) {
    throw new Error('Scan response is missing its ID')
  }
  if (!isScanActive(scan.status) && scan.status !== 'done' && scan.status !== 'failed') {
    throw new Error('Scan response has an invalid status')
  }
  return scan
}

export async function startScan(): Promise<Scan> {
  const response = await fetch('/api/scans', {
    method: 'POST',
    credentials: 'include',
  })

  if (response.status !== 202) {
    throw new Error(`Scan submission failed (${response.status})`)
  }

  return readScan(response)
}

export async function fetchScan(id: string, signal: AbortSignal): Promise<Scan> {
  const response = await fetch(`/api/scans/${encodeURIComponent(id)}`, {
    credentials: 'include',
    signal,
  })

  if (!response.ok) {
    throw new Error(`Scan status lookup failed (${response.status})`)
  }

  const scan = await readScan(response)
  if (scan.id !== id) {
    throw new Error('Scan response has an unexpected ID')
  }
  return scan
}
