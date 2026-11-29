import { ApiError } from '../errors'
import type { Language } from '@/i18n'
import { REGION_CENTERS } from '@/features/shops/regionCenters'

import type {
  DiseaseAlert,
  DiseaseMap,
  DiseaseMapApi,
  DiseaseMapPeriod,
  MapRegion,
  NamedCode,
} from '../diseaseMap'
import { createMockRegionsApi } from './regions'

type Options = { delayMs?: number; language?: () => Language }

const MIN_CASES = 3
const HOUR_MS = 3_600_000
const WEEK_MS = 7 * 24 * HOUR_MS
const ALERT_ID = '00000000-0000-4000-a000-000000000001'

// The disease codes of the mock catalog with their names; the crop is the part of the code before "__".
const DISEASES: Record<string, Record<Language, string>> = {
  wheat__septoria: { ru: 'Септориоз пшеницы', kk: 'Бидай септориозы', en: 'Wheat septoria' },
  potato__late_blight: {
    ru: 'Фитофтороз картофеля',
    kk: 'Картоп фитофторозы',
    en: 'Potato late blight',
  },
  tomato__late_blight: {
    ru: 'Фитофтороз томата',
    kk: 'Қызанақ фитофторозы',
    en: 'Tomato late blight',
  },
}

// Farmers with a disease in the last 7 days, by region code: Almaty is high with an outbreak (14), Zhambyl
// is medium (7), Turkistan is low (3); the other regions have too few farmers and stay hidden.
const DEMO: Record<string, Record<string, number>> = {
  almaty: { wheat__septoria: 14 },
  zhambyl: { wheat__septoria: 4, tomato__late_blight: 3 },
  turkistan: { tomato__late_blight: 3 },
}

const invalid = (field: string, message: string) =>
  new ApiError(400, 'validation_failed', 'Validation failed', [{ field, message }])

const levelOf = (cases: number): MapRegion['level'] =>
  cases >= 10 ? 'high' : cases >= 5 ? 'medium' : cases >= MIN_CASES ? 'low' : 'none'

const cropOf = (code: string) => code.split('__')[0]

// Works without the backend and follows its rules (docs/api/disease-map.md): an unknown period is 400
// validation_failed, an unknown disease is 400 unknown_disease, a region under minCases is hidden.
export function createMockDiseaseMapApi({
  delayMs = 300,
  language = () => 'ru',
}: Options = {}): DiseaseMapApi {
  const wait = () =>
    delayMs > 0 ? new Promise<void>((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve()
  const name = (code: string): NamedCode => ({ code, name: DISEASES[code][language()] })

  return {
    map: async ({ period, crop, disease }) => {
      await wait()
      if (period !== '7d' && period !== '30d') throw invalid('period', 'must be 7d or 30d')
      if (disease && !DISEASES[disease]) {
        throw new ApiError(400, 'unknown_disease', 'Unknown disease')
      }
      const factor = (period as DiseaseMapPeriod) === '30d' ? 2 : 1
      const codes = Object.keys(DISEASES).filter(
        (code) => (!disease || code === disease) && (!crop || cropOf(code) === crop),
      )
      const regions = await createMockRegionsApi({ delayMs: 0 }).list(language())
      const counts = (regionCode: string) =>
        codes.map((code) => ({ code, cases: (DEMO[regionCode]?.[code] ?? 0) * factor }))
      const shown: MapRegion[] = regions.map((region) => {
        const centre = REGION_CENTERS[region.code]
        const byDisease = counts(region.code)
        const cases = byDisease.reduce((sum, item) => sum + item.cases, 0)
        const base = { regionId: region.id, code: region.code, name: region.name, ...centre }
        if (cases < MIN_CASES) {
          return {
            ...base,
            level: 'none',
            cases: null,
            confirmedCases: null,
            growth: null,
            outbreak: false,
            topDisease: null,
          }
        }
        const top = [...byDisease].sort((a, b) => b.cases - a.cases)[0]
        const outbreak = levelOf(cases) === 'high'
        return {
          ...base,
          level: levelOf(cases),
          cases,
          confirmedCases: Math.floor(cases / 2),
          growth: outbreak ? 2 : null,
          outbreak,
          topDisease: name(top.code),
        }
      })
      const diseases = codes
        .map((code) => ({
          code,
          name: DISEASES[code][language()],
          cropCode: cropOf(code),
          cases: regions.reduce((sum, r) => sum + (DEMO[r.code]?.[code] ?? 0) * factor, 0),
        }))
        .filter((item) => item.cases >= MIN_CASES)
        .sort((a, b) => b.cases - a.cases)
      const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
      return {
        level: 'region',
        period,
        crop: crop ?? null,
        disease: disease ?? null,
        from: new Date(hour - factor * WEEK_MS).toISOString(),
        to: new Date(hour).toISOString(),
        generatedAt: new Date().toISOString(),
        minCases: MIN_CASES,
        regions: shown,
        diseases,
      } satisfies DiseaseMap
    },
    alerts: async () => {
      await wait()
      return [await alertOf(language())]
    },
    alert: async (id) => {
      await wait()
      if (id !== ALERT_ID) throw new ApiError(404, 'alert_not_found', 'Alert not found')
      return alertOf(language())
    },
  }
}

async function alertOf(lang: Language): Promise<DiseaseAlert> {
  const almaty = (await createMockRegionsApi({ delayMs: 0 }).list(lang)).find(
    (region) => region.code === 'almaty',
  )!
  const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  return {
    id: ALERT_ID,
    regionId: almaty.id,
    regionName: almaty.name,
    cropCode: 'wheat',
    diseaseCode: 'wheat__septoria',
    diseaseName: DISEASES.wheat__septoria[lang],
    cases: 14,
    confirmedCases: 7,
    growth: 2,
    windowStart: new Date(hour - WEEK_MS).toISOString(),
    windowEnd: new Date(hour).toISOString(),
    createdAt: new Date().toISOString(),
  }
}

export const MOCK_ALERT_ID = ALERT_ID
