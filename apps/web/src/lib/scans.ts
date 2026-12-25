import type { Scan, ScanResponse } from '@oswos/shared'

export async function startScan(): Promise<Scan> {
  const response = await fetch('/api/scans', {
    method: 'POST',
    credentials: 'include',
  })

  if (response.status !== 202) {
    throw new Error(`Scan submission failed (${response.status})`)
  }

  const result = (await response.json()) as ScanResponse
  if (typeof result?.scan?.id !== 'string' || !result.scan.id) {
    throw new Error('Scan response is missing its ID')
  }
  return result.scan
}
