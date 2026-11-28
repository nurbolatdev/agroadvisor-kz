// The farmer's position, shared by the features that ask for it (shops, field point).
import type { GeoPoint } from '@/lib/map'

export const POSITION_TIMEOUT_MS = 10_000

// 'blocked' = the system will not ask again (the farmer has to open the settings)
export type LocationPermission = 'granted' | 'denied' | 'blocked' | 'undetermined'

export type KnownPermission = 'granted' | 'denied' | 'blocked'

export type LocateDeps = {
  // current permission, without a prompt
  permission: () => Promise<LocationPermission>
  // shows the system prompt
  request: () => Promise<LocationPermission>
  // last known or current position; null when there is none
  position: () => Promise<GeoPoint | null>
}

export type Located =
  | { kind: 'gps'; point: GeoPoint }
  // `permission` says why there is no point: refused, never to be asked again, or given but no position
  | { kind: 'none'; permission: KnownPermission }

export function withTimeout<T>(task: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer))
}

// The GPS position: asks for the permission when it was never asked, waits for the position up to 10 s.
export async function locate(deps: LocateDeps): Promise<Located> {
  let permission: LocationPermission = 'denied'
  try {
    permission = await deps.permission()
    if (permission === 'undetermined') permission = await deps.request()
  } catch {
    permission = 'denied'
  }

  if (permission === 'granted') {
    try {
      const point = await withTimeout(deps.position(), POSITION_TIMEOUT_MS)
      if (point) return { kind: 'gps', point }
    } catch {
      // no position
    }
  }

  return { kind: 'none', permission: permission === 'undetermined' ? 'denied' : permission }
}
