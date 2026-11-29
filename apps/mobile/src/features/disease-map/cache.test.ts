import type { DiseaseMap, DiseaseMapApi } from '@/api/diseaseMap'
import type { Language } from '@/i18n'

import { createDiseaseMapCache, TTL_MS } from './cache'

function aMap(tag: string): DiseaseMap {
  return {
    level: 'region',
    period: '7d',
    from: tag,
    to: tag,
    generatedAt: tag,
    minCases: 3,
    regions: [],
    diseases: [],
  } as unknown as DiseaseMap
}

function setup() {
  let clock = 1_000
  let language: Language = 'ru'
  let calls = 0
  const map = jest.fn(async () => aMap(`call-${++calls}`))
  const api: DiseaseMapApi = { map, alerts: jest.fn(), alert: jest.fn() }
  const cache = createDiseaseMapCache(
    api,
    () => language,
    () => clock,
  )
  return {
    cache,
    map,
    tick: (ms: number) => {
      clock += ms
    },
    setLanguage: (value: Language) => {
      language = value
    },
  }
}

describe('disease map cache', () => {
  it('does not ask again within five minutes', async () => {
    const { cache, map, tick } = setup()
    const first = await cache.get({ period: '7d' })
    tick(TTL_MS)
    const second = await cache.get({ period: '7d' })
    expect(second).toBe(first)
    expect(map).toHaveBeenCalledTimes(1)
  })

  it('asks again after five minutes and a millisecond', async () => {
    const { cache, map, tick } = setup()
    await cache.get({ period: '7d' })
    tick(TTL_MS + 1)
    await cache.get({ period: '7d' })
    expect(map).toHaveBeenCalledTimes(2)
  })

  it('keeps a separate answer for each period, disease and language', async () => {
    const { cache, map, setLanguage } = setup()
    await cache.get({ period: '7d' })
    await cache.get({ period: '30d' })
    await cache.get({ period: '7d', disease: 'wheat__septoria' })
    setLanguage('kk')
    await cache.get({ period: '7d' })
    expect(map).toHaveBeenCalledTimes(4)
  })

  it('force asks again and refreshes the entry', async () => {
    const { cache, map } = setup()
    await cache.get({ period: '7d' })
    const forced = await cache.get({ period: '7d' }, { force: true })
    expect(map).toHaveBeenCalledTimes(2)
    expect(await cache.get({ period: '7d' })).toBe(forced)
    expect(map).toHaveBeenCalledTimes(2)
  })

  it('does not let an earlier plain read overwrite a forced one that finished first', async () => {
    const { cache, map } = setup()
    let release: (value: DiseaseMap) => void = () => undefined
    map.mockImplementationOnce(() => new Promise<DiseaseMap>((resolve) => (release = resolve)))
    const slow = cache.get({ period: '7d' })
    const forced = await cache.get({ period: '7d' }, { force: true })
    release(aMap('slow'))
    await slow
    expect(await cache.get({ period: '7d' })).toBe(forced)
    expect(map).toHaveBeenCalledTimes(2)
  })

  it('passes a failure on and does not keep it', async () => {
    const { cache, map } = setup()
    map.mockRejectedValueOnce(new Error('down'))
    await expect(cache.get({ period: '7d' })).rejects.toThrow('down')
    await expect(cache.get({ period: '7d' })).resolves.toBeDefined()
    expect(map).toHaveBeenCalledTimes(2)
  })

  it('shares one call between equal requests made at the same time', async () => {
    const { cache, map } = setup()
    const [a, b] = await Promise.all([cache.get({ period: '7d' }), cache.get({ period: '7d' })])
    expect(a).toBe(b)
    expect(map).toHaveBeenCalledTimes(1)
  })
})
