import { ApiError, NetworkError } from '@/api/errors'
import type { DiseaseAlert, MapRegion } from '@/api/diseaseMap'
import { colors } from '@/theme/tokens'

import {
  buttonsDisease,
  chipOrder,
  diseaseMapProblemOf,
  growthLabel,
  pickAlert,
  RISK_COLORS,
  regionLabel,
  shortRegionName,
  toFeatureCollection,
} from './helpers'

const region = (over: Partial<MapRegion> = {}): MapRegion => ({
  regionId: 1,
  code: 'almaty',
  name: 'Алматинская область',
  latitude: 43.87,
  longitude: 77.07,
  level: 'high',
  cases: 14,
  confirmedCases: 5,
  growth: 2,
  outbreak: true,
  topDisease: { code: 'wheat__septoria', name: 'Септориоз' },
  ...over,
})

const alert = (code: string, id = code): DiseaseAlert => ({
  id,
  regionId: 1,
  regionName: 'Алматинская область',
  cropCode: 'wheat',
  diseaseCode: code,
  diseaseName: code,
  cases: 14,
  growth: 2,
  createdAt: '2026-11-29T10:00:00Z',
  windowStart: '2026-11-22T10:00:00Z',
  windowEnd: '2026-11-29T10:00:00Z',
})

describe('shortRegionName', () => {
  it('cuts the tail in ru, kk and en', () => {
    expect(shortRegionName('Алматинская область')).toBe('Алматинская')
    expect(shortRegionName('Алматы облысы')).toBe('Алматы')
    expect(shortRegionName('Almaty Region')).toBe('Almaty')
  })

  it('keeps a name without a tail', () => {
    expect(shortRegionName('Астана')).toBe('Астана')
    expect(shortRegionName('область')).toBe('область')
  })
})

describe('regionLabel', () => {
  it('adds the number of cases', () => {
    expect(regionLabel(region())).toBe('Алматинская · 14')
  })

  it('has no number for a hidden region', () => {
    expect(regionLabel(region({ cases: null, level: 'none' }))).toBe('Алматинская')
    expect(regionLabel(region({ cases: undefined }))).toBe('Алматинская')
  })
})

describe('growthLabel', () => {
  it('writes a whole number without a fraction', () => {
    expect(growthLabel(2, 'ru')).toBe('×2')
  })

  it('uses a comma in ru and kk and a point in en', () => {
    expect(growthLabel(2.4, 'ru')).toBe('×2,4')
    expect(growthLabel(2.4, 'kk')).toBe('×2,4')
    expect(growthLabel(2.4, 'en')).toBe('×2.4')
  })

  it('has no label without growth', () => {
    expect(growthLabel(null, 'ru')).toBeNull()
    expect(growthLabel(undefined, 'en')).toBeNull()
  })
})

describe('toFeatureCollection', () => {
  it('puts a point [lon, lat] per region with its properties', () => {
    const result = toFeatureCollection([region()])
    expect(result.type).toBe('FeatureCollection')
    expect(result.features[0].geometry.coordinates).toEqual([77.07, 43.87])
    expect(result.features[0].properties).toEqual({
      regionId: 1,
      code: 'almaty',
      level: 'high',
      cases: 14,
    })
  })

  it('gives a hidden region zero cases', () => {
    const [feature] = toFeatureCollection([region({ cases: null, level: 'none' })]).features
    expect(feature.properties.cases).toBe(0)
    expect(feature.properties.level).toBe('none')
  })
})

describe('RISK_COLORS', () => {
  it('maps the levels onto tokens', () => {
    expect(RISK_COLORS.high).toBe(colors.danger)
    expect(RISK_COLORS.low).toBe(colors.warning)
    expect(RISK_COLORS.medium).toBe(colors.riskMedium)
  })
})

describe('pickAlert', () => {
  const alerts = [alert('a'), alert('b')]

  it('takes the newest alert without a filter', () => {
    expect(pickAlert(alerts, null)?.id).toBe('a')
    expect(pickAlert([], null)).toBeNull()
  })

  it('takes the alert of the chosen disease', () => {
    expect(pickAlert(alerts, 'b')?.id).toBe('b')
    expect(pickAlert(alerts, 'c')).toBeNull()
  })
})

describe('chipOrder', () => {
  const diseases = [
    { code: 'a', name: 'A', cases: 9 },
    { code: 'b', name: 'B', cases: 5 },
    { code: 'c', name: 'C', cases: 3 },
  ]

  it('keeps the server order without a choice', () => {
    expect(chipOrder(diseases, null, null).map((chip) => chip.code)).toEqual(['a', 'b', 'c'])
  })

  it('puts the chosen disease first', () => {
    expect(chipOrder(diseases, 'c', null).map((chip) => chip.code)).toEqual(['c', 'a', 'b'])
  })

  it('keeps a chosen disease missing from the list under the remembered name', () => {
    expect(chipOrder(diseases, 'z', 'Zed')[0]).toEqual({ code: 'z', name: 'Zed' })
    expect(chipOrder(diseases, 'z', null)[0]).toEqual({ code: 'z', name: 'z' })
  })
})

describe('diseaseMapProblemOf', () => {
  const api = (status: number) => new ApiError(status, 'x', 'x')

  it('maps the statuses', () => {
    expect(diseaseMapProblemOf(api(429))).toBe('rateLimited')
    expect(diseaseMapProblemOf(api(404))).toBe('notFound')
    expect(diseaseMapProblemOf(api(403))).toBe('forbidden')
    expect(diseaseMapProblemOf(api(400))).toBe('invalid')
    expect(diseaseMapProblemOf(api(500))).toBe('server')
  })

  it('maps a lost connection and an unknown error', () => {
    expect(diseaseMapProblemOf(new NetworkError())).toBe('network')
    expect(diseaseMapProblemOf(new Error('boom'))).toBe('server')
  })
})

describe('buttonsDisease', () => {
  it('prefers the filter, then the top disease, then the alert', () => {
    const a = alert('from_alert')
    expect(buttonsDisease({ disease: 'chosen', region: region(), alert: a })).toBe('chosen')
    expect(buttonsDisease({ disease: null, region: region(), alert: a })).toBe('wheat__septoria')
    expect(buttonsDisease({ disease: null, region: null, alert: a })).toBe('from_alert')
    expect(buttonsDisease({ disease: null, region: null, alert: null })).toBeNull()
  })

  it('treats a missing and a null top disease the same', () => {
    const a = alert('from_alert')
    expect(buttonsDisease({ disease: null, region: region({ topDisease: null }), alert: a })).toBe(
      'from_alert',
    )
    expect(
      buttonsDisease({ disease: null, region: region({ topDisease: undefined }), alert: a }),
    ).toBe('from_alert')
  })
})
