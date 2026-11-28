// Helpers shared by the map components. The file does not import MapLibre, so it loads in tests as is.

export type GeoPoint = { latitude: number; longitude: number }

// The vector style of OpenFreeMap: no key, OpenStreetMap data; the attribution button of the map stays on
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'

// The backend accepts at most 6 digits after the point (about 0.1 m), a GPS fix has more
export const COORDINATE_DIGITS = 6

const FACTOR = 10 ** COORDINATE_DIGITS

const round = (value: number): number => Math.round(value * FACTOR) / FACTOR

// MapLibre takes [longitude, latitude]
export const toLngLat = (point: GeoPoint): [number, number] => [point.longitude, point.latitude]

export const roundPoint = (point: GeoPoint): GeoPoint => ({
  latitude: round(point.latitude),
  longitude: round(point.longitude),
})

export const fromLngLat = ([longitude, latitude]: [number, number]): GeoPoint =>
  roundPoint({ latitude, longitude })

// Equal after rounding to the digits the backend keeps; two missing points are equal
export function samePoint(a: GeoPoint | null | undefined, b: GeoPoint | null | undefined): boolean {
  if (!a || !b) return !a && !b
  const left = roundPoint(a)
  const right = roundPoint(b)
  return left.latitude === right.latitude && left.longitude === right.longitude
}
