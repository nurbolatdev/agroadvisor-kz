import { ApiError, NetworkError } from '@/api/errors'
import { samePoint, type GeoPoint } from '@/lib/map'

// What a change of the point adds to the body of an update: nothing when it is the same point (6 digits), the
// new point, or `null` when the point was taken off.
export function pointChange(
  before: GeoPoint | null | undefined,
  after: GeoPoint | null,
): { location?: GeoPoint | null } {
  if (samePoint(before, after)) return {}
  return { location: after }
}

// The area the backend takes: up to 7 digits and up to 2 after the point (@Digits(integer = 7, fraction = 2)).
// More digits are a 400 there, so the form refuses them before the request.
const AREA_PATTERN = /^\d{1,7}(\.\d{1,2})?$/

// The area a farmer types: "2,5" and "2.5" are the same, the number must be above zero. Null when it is not a
// number the server would take.
export function parseArea(text: string): number | null {
  const normalized = text.trim().replace(',', '.')
  if (!AREA_PATTERN.test(normalized)) return null
  const value = Number(normalized)
  return Number.isFinite(value) && value > 0 ? value : null
}

// "2,5" for the field of the farmer, in the language of the app; the unit word is added by the screen
export function formatArea(area: number, language: string): string {
  return area.toLocaleString(language, { maximumFractionDigits: 2 })
}

// the text of an area field when an existing field is edited: no grouping, the decimal point of the language
export function areaToText(area: number, language: string): string {
  return area.toLocaleString(language, { maximumFractionDigits: 2, useGrouping: false })
}

// Why saving or deleting did not work; the screen has a sentence for each.
export type FieldProblem =
  | 'offline'
  | 'notFound'
  | 'invalid'
  | 'rateLimited'
  // 100 fields are the most a farmer may have: a retry does not help
  | 'limit'
  // not a farmer, or the feature is switched off: a retry does not help either
  | 'forbidden'
  | 'server'

export function fieldProblemOf(error: unknown): FieldProblem {
  if (error instanceof NetworkError) return 'offline'
  if (error instanceof ApiError) {
    if (error.status === 404) return 'notFound'
    if (error.status === 400) return 'invalid'
    if (error.status === 403) return 'forbidden'
    if (error.status === 409 && error.code === 'field_limit_reached') return 'limit'
    if (error.status === 429) return 'rateLimited'
  }
  return 'server'
}
