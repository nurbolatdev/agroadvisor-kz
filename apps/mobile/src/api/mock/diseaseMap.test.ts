import { ApiError } from '../errors'
import { createMockDiseaseMapApi, MOCK_ALERT_ID } from './diseaseMap'

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    return error as ApiError
  }
  throw new Error('expected a failure')
}

const make = (language: 'ru' | 'kk' | 'en' = 'ru') =>
  createMockDiseaseMapApi({ delayMs: 0, language: () => language })

describe('mock disease map api', () => {
  it('returns the ten regions with a centre', async () => {
    const map = await make().map({ period: '7d' })
    expect(map.regions).toHaveLength(10)
    expect(map.level).toBe('region')
    expect(map.minCases).toBe(3)
    expect(map.regions.every((r) => r.latitude > 0 && r.longitude > 0)).toBe(true)
  })

  it('hides the regions with too few farmers', async () => {
    const map = await make().map({ period: '7d' })
    const hidden = map.regions.filter((r) => r.cases === null)
    expect(hidden).toHaveLength(7)
    for (const region of hidden) {
      expect(region).toMatchObject({
        level: 'none',
        confirmedCases: null,
        growth: null,
        outbreak: false,
        topDisease: null,
      })
    }
    const almaty = map.regions.find((r) => r.code === 'almaty')!
    expect(almaty).toMatchObject({ level: 'high', cases: 14, outbreak: true, growth: 2 })
    expect(map.regions.find((r) => r.code === 'zhambyl')?.level).toBe('medium')
    expect(map.regions.find((r) => r.code === 'turkistan')?.level).toBe('low')
  })

  it('shows more farmers for 30 days than for 7', async () => {
    const api = make()
    const week = await api.map({ period: '7d' })
    const month = await api.map({ period: '30d' })
    const total = (m: typeof week) => m.regions.reduce((sum, r) => sum + (r.cases ?? 0), 0)
    expect(total(month)).toBeGreaterThan(total(week))
    expect(month.period).toBe('30d')
  })

  it('narrows the numbers to a disease', async () => {
    const api = make()
    const all = await api.map({ period: '7d' })
    const one = await api.map({ period: '7d', disease: 'tomato__late_blight' })
    expect(one.disease).toBe('tomato__late_blight')
    expect(one.regions.find((r) => r.code === 'almaty')?.cases).toBeNull()
    expect(one.regions.find((r) => r.code === 'turkistan')?.cases).toBe(3)
    expect(all.regions.find((r) => r.code === 'almaty')?.cases).toBe(14)
    expect(all.diseases.map((d) => d.code)).toEqual(['wheat__septoria', 'tomato__late_blight'])
  })

  it('rejects an unknown period and an unknown disease', async () => {
    const api = make()
    const period = await failure(api.map({ period: 'season' as never }))
    expect([period.status, period.code]).toEqual([400, 'validation_failed'])
    const disease = await failure(api.map({ period: '7d', disease: 'nope' }))
    expect([disease.status, disease.code]).toEqual([400, 'unknown_disease'])
  })

  it('names the regions and diseases in the language', async () => {
    const kk = await make('kk').map({ period: '7d' })
    expect(kk.regions.find((r) => r.code === 'almaty')?.name).toBe('Алматы облысы')
    expect(kk.regions.find((r) => r.code === 'almaty')?.topDisease?.name).toBe('Бидай септориозы')
    const en = await make('en').map({ period: '7d' })
    expect(en.regions.find((r) => r.code === 'almaty')?.name).toBe('Almaty Region')
  })

  it('has one alert and a 404 for an unknown one', async () => {
    const api = make()
    const alerts = await api.alerts()
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toMatchObject({ id: MOCK_ALERT_ID, cases: 14, growth: 2 })
    expect((await api.alert(MOCK_ALERT_ID)).diseaseCode).toBe('wheat__septoria')
    const missing = await failure(api.alert('x'))
    expect([missing.status, missing.code]).toEqual([404, 'alert_not_found'])
  })
})
