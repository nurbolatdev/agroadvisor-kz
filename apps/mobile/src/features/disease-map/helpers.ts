import type { CircleLayerSpecification } from '@maplibre/maplibre-react-native'

import { ApiError, NetworkError } from '@/api/errors'
import type {
  DiseaseAlert,
  DiseaseMapPeriod,
  MapDisease,
  MapRegion,
  NamedCode,
  RiskLevel,
} from '@/api/diseaseMap'
import type { GeoPoint } from '@/lib/map'
import { colors, sizes, spacing } from '@/theme/tokens'

export const DISEASE_MAP_PERIODS: readonly DiseaseMapPeriod[] = ['7d', '30d']
export const RISK_LEVELS: readonly RiskLevel[] = ['high', 'medium', 'low', 'none']

// The colour of each level on the circles and in the legend; hidden regions are grey (frame 27, ADR 0014)
export const RISK_COLORS: Record<RiskLevel, string> = {
  high: colors.danger,
  medium: colors.riskMedium,
  low: colors.warning,
  none: colors.textMuted,
}

// The outline of the circles and legend swatches: the yellow fills are 2:1 on the map, so their outline is darker (3:1 and more)
export const RISK_STROKE: Record<RiskLevel, string> = {
  high: colors.danger,
  medium: colors.warningStrong,
  low: colors.warningStrong,
  none: colors.textMuted,
}

// the number of farmers from which a circle has the largest radius
export const FULL_CASES = 20
const NO_REGION = -1

type CirclePaint = NonNullable<CircleLayerSpecification['paint']>

const levelColor = (colorsByLevel: Record<RiskLevel, string>): CirclePaint['circle-color'] => [
  'match',
  ['get', 'level'],
  'high',
  colorsByLevel.high,
  'medium',
  colorsByLevel.medium,
  'low',
  colorsByLevel.low,
  colorsByLevel.none,
]

// The paint of the circle layer: colour by level, radius by farmers, a thicker outline on the chosen region
export function circlePaint(selectedId: number | null): CirclePaint {
  return {
    'circle-color': levelColor(RISK_COLORS),
    'circle-opacity': 0.35,
    // the tokens are diameters, the layer wants a radius
    'circle-radius': [
      'interpolate',
      ['linear'],
      ['get', 'cases'],
      0,
      sizes.riskCircleMin / 2,
      FULL_CASES,
      sizes.riskCircleMax / 2,
    ],
    'circle-stroke-color': levelColor(RISK_STROKE),
    'circle-stroke-width': [
      'case',
      ['==', ['get', 'regionId'], selectedId ?? NO_REGION],
      spacing.xs,
      spacing.xs / 2,
    ],
  }
}

// The first view of the map: a region of the farmer, or the whole country
export const REGION_ZOOM = 6
export const COUNTRY_ZOOM = 3.5
export const COUNTRY_CENTER: GeoPoint = { latitude: 48.0, longitude: 67.0 }

// "Алматинская область" -> "Алматинская", "Алматы облысы" -> "Алматы", "Almaty Region" -> "Almaty"
const NAME_TAILS = /\s+(область|облысы|region)$/i

export function shortRegionName(name: string): string {
  return name.replace(NAME_TAILS, '').trim() || name
}

// The text of a pill on the map: "Алматинская · 14"; a hidden region has no number
export function regionLabel(region: MapRegion): string {
  const name = shortRegionName(region.name)
  return typeof region.cases === 'number' ? `${name} · ${region.cases}` : name
}

// "×2" for 2.0, "×2,4" in ru and kk, "×2.4" in en; no growth, no label
export function growthLabel(growth: number | null | undefined, language: string): string | null {
  if (typeof growth !== 'number' || !Number.isFinite(growth) || growth <= 0) return null
  const value = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(growth)
  return `×${value}`
}

export type RegionFeature = {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: { regionId: number; code: string; level: RiskLevel; cases: number }
}
export type RegionFeatureCollection = { type: 'FeatureCollection'; features: RegionFeature[] }

// One point per region at its centre; a hidden region has cases 0 so the radius stays the smallest
export function toFeatureCollection(regions: MapRegion[]): RegionFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: regions.map((region) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [region.longitude, region.latitude] },
      properties: {
        regionId: region.regionId,
        code: region.code,
        level: region.level,
        cases: region.cases ?? 0,
      },
    })),
  }
}

// The banner shows the newest alert of the chosen disease, or the newest one without a filter
export function pickAlert(alerts: DiseaseAlert[], disease: string | null): DiseaseAlert | null {
  if (!disease) return alerts[0] ?? null
  return alerts.find((alert) => alert.diseaseCode === disease) ?? null
}

export type DiseaseChip = { code: string; name: string }

// The chosen disease first, then the others as the server sent them (most farmers first). A chosen disease
// missing from the list (another period) stays, under the name remembered from before.
export function chipOrder(
  diseases: MapDisease[],
  selected: string | null,
  fallbackName: string | null,
): DiseaseChip[] {
  const chips = diseases.map(({ code, name }) => ({ code, name }))
  if (!selected) return chips
  const index = chips.findIndex((chip) => chip.code === selected)
  if (index >= 0) return [chips[index], ...chips.slice(0, index), ...chips.slice(index + 1)]
  return [{ code: selected, name: fallbackName ?? selected }, ...chips]
}

// Why the map or an alert could not be shown; the screen has a sentence for each
export type DiseaseMapProblem =
  'network' | 'rateLimited' | 'forbidden' | 'invalid' | 'notFound' | 'server'

export function diseaseMapProblemOf(error: unknown): DiseaseMapProblem {
  if (error instanceof NetworkError) return 'network'
  if (error instanceof ApiError) {
    if (error.status === 429) return 'rateLimited'
    if (error.status === 404) return 'notFound'
    if (error.status === 403) return 'forbidden'
    if (error.status === 400) return 'invalid'
  }
  return 'server'
}

type ButtonsInput = {
  disease: string | null
  region: MapRegion | null
  alert: DiseaseAlert | null
}

// The disease the buttons "About" and "Prevention" open: the filter, then the top disease of the chosen
// region, then the disease of the banner; none, no buttons
export function buttonsDisease({ disease, region, alert }: ButtonsInput): string | null {
  const top: NamedCode | null | undefined = region?.topDisease
  return disease ?? top?.code ?? alert?.diseaseCode ?? null
}
