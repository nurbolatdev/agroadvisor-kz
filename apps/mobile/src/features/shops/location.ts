import type { ShopPoint } from '@/api/shops'
import {
  type KnownPermission,
  type LocateDeps,
  type LocationPermission,
  POSITION_TIMEOUT_MS,
  locate,
} from '@/lib/location/locate'

import { REGION_CENTERS } from './regionCenters'

export { POSITION_TIMEOUT_MS }
export type { KnownPermission, LocationPermission }

export type ResolvedPoint =
  | { kind: 'gps'; point: ShopPoint }
  // `permission` says why there is no GPS point: refused, never to be asked again, or given but no position
  | { kind: 'region'; point: ShopPoint; regionId: number; permission: KnownPermission }
  | { kind: 'none'; permission: KnownPermission }

export type ResolveDeps = LocateDeps & {
  // the region from the farmer's profile
  regionId: () => Promise<number | null>
  regionCode: (id: number) => Promise<string | null>
}

async function regionPoint(
  deps: ResolveDeps,
  permission: KnownPermission,
): Promise<ResolvedPoint | null> {
  try {
    const id = await deps.regionId()
    if (id === null) return null
    const code = await deps.regionCode(id)
    const point = code === null ? undefined : REGION_CENTERS[code]
    return point ? { kind: 'region', point, regionId: id, permission } : null
  } catch {
    return null
  }
}

// The point to search shops around: the GPS position, else the centre of the profile region, else nothing.
export async function resolvePoint(deps: ResolveDeps): Promise<ResolvedPoint> {
  const located = await locate(deps)
  if (located.kind === 'gps') return located
  const region = await regionPoint(deps, located.permission)
  if (region) return region
  return located
}
