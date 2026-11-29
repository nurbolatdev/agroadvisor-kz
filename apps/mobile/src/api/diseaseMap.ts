import type { ApiClient } from './client'
import type { components } from './schema'

type Schemas = components['schemas']

// Types come from docs/api/openapi.json (npm run gen:api); the contract is docs/api/disease-map.md,
// the decisions are docs/adr/0014-disease-map-and-alerts.md.
export type DiseaseMapPeriod = '7d' | '30d'
export type RiskLevel = Schemas['DiseaseMapRegion']['level']
export type NamedCode = Schemas['DiseaseMapNamedCode']
export type MapDisease = Schemas['DiseaseMapDisease']
export type DiseaseAlert = Schemas['DiseaseAlertView']

// The generator drops "| null" from topDisease (ADR 0014, known limits): the server sends null for a hidden top disease
export type MapRegion = Omit<Schemas['DiseaseMapRegion'], 'topDisease'> & {
  topDisease?: NamedCode | null
}
export type DiseaseMap = Omit<Schemas['DiseaseMapView'], 'regions'> & { regions: MapRegion[] }

export type DiseaseMapQuery = {
  period: DiseaseMapPeriod
  crop?: string | null
  disease?: string | null
}

export type DiseaseMapApi = {
  // the numbers per region; the language comes from Accept-Language, not from the path
  map: (query: DiseaseMapQuery) => Promise<DiseaseMap>
  // up to 20 alerts of the last 7 days, newest first
  alerts: () => Promise<DiseaseAlert[]>
  // 404 alert_not_found for an unknown alert
  alert: (id: string) => Promise<DiseaseAlert>
}

export function mapPath(query: DiseaseMapQuery): string {
  const parts = [`period=${encodeURIComponent(query.period)}`]
  if (query.crop) parts.push(`crop=${encodeURIComponent(query.crop)}`)
  if (query.disease) parts.push(`disease=${encodeURIComponent(query.disease)}`)
  return `/api/disease-map?${parts.join('&')}`
}

export function createDiseaseMapApi(client: ApiClient): DiseaseMapApi {
  return {
    map: (query) => client.request<DiseaseMap>(mapPath(query)),
    alerts: () => client.request<DiseaseAlert[]>('/api/disease-map/alerts'),
    alert: (id) =>
      client.request<DiseaseAlert>(`/api/disease-map/alerts/${encodeURIComponent(id)}`),
  }
}
