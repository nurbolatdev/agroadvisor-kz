import { ApiError, NetworkError } from '@/api/errors'
import type { DiseaseApi, DiseaseDetail } from '@/api/diseases'
import type { Language } from '@/i18n'

import { createDiseaseCatalog } from './catalog'

const detail = (code: string): DiseaseDetail => ({
  disease: { code, name: code, kind: 'fungal' },
  treatments: [],
})

function setup() {
  const get = jest.fn(async (code: string, _lang: Language) => detail(code))
  const list = jest.fn(async () => [])
  const api: DiseaseApi = { get, list }
  let lang: Language = 'ru'
  const catalog = createDiseaseCatalog(api, () => lang)
  return {
    catalog,
    get,
    list,
    setLanguage: (next: Language) => {
      lang = next
    },
  }
}

describe('disease catalog', () => {
  it('asks in the language of the app', async () => {
    const { catalog, get, setLanguage } = setup()
    setLanguage('kk')
    await catalog.detail('tomato__late_blight')
    expect(get).toHaveBeenCalledWith('tomato__late_blight', 'kk')
  })

  it('remembers a card for the session', async () => {
    const { catalog, get } = setup()
    await catalog.detail('a')
    await catalog.detail('a')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('shares one request between two asks made at the same time', async () => {
    const { catalog, get } = setup()
    await Promise.all([catalog.detail('a'), catalog.detail('a')])
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('drops the cache when the language changes', async () => {
    const { catalog, get, list, setLanguage } = setup()
    await catalog.detail('a')
    await catalog.list('tomato')

    setLanguage('en')
    await catalog.detail('a')
    await catalog.list('tomato')

    expect(get.mock.calls.map((c) => c[1])).toEqual(['ru', 'en'])
    expect(list).toHaveBeenCalledTimes(2)
  })

  describe('with a storage on the phone', () => {
    function withStorage() {
      const data = new Map<string, string>()
      const store = {
        getString: (key: string) => data.get(key),
        set: (key: string, value: string) => void data.set(key, value),
      }
      const get = jest.fn(async (code: string, _lang: Language) => detail(code))
      const list = jest.fn(async () => [{ code: 'a', name: 'a', kind: 'fungal' as const }])
      let lang: Language = 'ru'
      const make = () => createDiseaseCatalog({ get, list } as DiseaseApi, () => lang, store)
      return { make, get, list, data, setLanguage: (l: Language) => void (lang = l) }
    }

    it('gives the saved card and list when there is no network (a new start of the app)', async () => {
      const { make, get, list } = withStorage()
      const first = make()
      await first.detail('a')
      await first.list('tomato')

      get.mockRejectedValue(new NetworkError())
      list.mockRejectedValue(new NetworkError())
      const afterRestart = make()
      await expect(afterRestart.detail('a')).resolves.toEqual(detail('a'))
      await expect(afterRestart.list('tomato')).resolves.toHaveLength(1)
    })

    it('fails offline when nothing was saved for that card', async () => {
      const { make, get } = withStorage()
      get.mockRejectedValue(new NetworkError())
      await expect(make().detail('never-seen')).rejects.toBeInstanceOf(NetworkError)
    })

    it('does not replace an answer of the server with the saved copy', async () => {
      const { make, get } = withStorage()
      await make().detail('a')
      get.mockRejectedValue(new ApiError(404, 'not_found', 'gone'))
      await expect(make().detail('a')).rejects.toBeInstanceOf(ApiError)
    })

    it('keeps a copy per language', async () => {
      const { make, get, setLanguage } = withStorage()
      await make().detail('a')
      setLanguage('en')
      get.mockRejectedValue(new NetworkError())
      await expect(make().detail('a')).rejects.toBeInstanceOf(NetworkError)
    })

    it('ignores a saved value that is corrupt or of an old shape', async () => {
      const { make, get, list, data } = withStorage()
      get.mockRejectedValue(new NetworkError())
      list.mockRejectedValue(new NetworkError())
      const envelope = (value: unknown) => JSON.stringify({ savedAt: 1, data: value })

      data.set('diseases.v1.detail.ru.a', '{not json')
      await expect(make().detail('a')).rejects.toBeInstanceOf(NetworkError)
      data.set('diseases.v1.detail.ru.a', envelope({ code: 'a', name: 'a' }))
      await expect(make().detail('a')).rejects.toBeInstanceOf(NetworkError)
      data.set('diseases.v1.list.ru.tomato', envelope({ not: 'a list' }))
      await expect(make().list('tomato')).rejects.toBeInstanceOf(NetworkError)
    })

    it('keeps the time of saving and a version in the key', async () => {
      const { make, data } = withStorage()
      await make().detail('a')
      const saved = JSON.parse(data.get('diseases.v1.detail.ru.a')!)
      expect(typeof saved.savedAt).toBe('number')
      expect(saved.data).toEqual(detail('a'))
    })

    it('asks the server again once the network is back, the saved copy is not pinned', async () => {
      const { make, get } = withStorage()
      await make().detail('a')
      const catalog = make()
      get.mockRejectedValueOnce(new NetworkError())
      await catalog.detail('a')
      get.mockClear()
      await catalog.detail('a')
      expect(get).toHaveBeenCalledTimes(1)
    })

    it('does not replace an answer of the server for the list either, and isolates languages', async () => {
      const { make, list, setLanguage } = withStorage()
      await make().list('tomato')
      list.mockRejectedValue(new ApiError(500, 'oops', 'down'))
      await expect(make().list('tomato')).rejects.toBeInstanceOf(ApiError)
      list.mockRejectedValue(new NetworkError())
      setLanguage('kk')
      await expect(make().list('tomato')).rejects.toBeInstanceOf(NetworkError)
    })

    it('survives a storage that fails', async () => {
      const get = jest.fn(async (code: string, _lang: Language) => detail(code))
      const store = {
        getString: () => {
          throw new Error('broken')
        },
        set: () => {
          throw new Error('broken')
        },
      }
      const catalog = createDiseaseCatalog(
        { get, list: jest.fn() } as DiseaseApi,
        () => 'ru',
        store,
      )
      await expect(catalog.detail('a')).resolves.toEqual(detail('a'))
      get.mockRejectedValue(new NetworkError())
      await expect(
        createDiseaseCatalog({ get, list: jest.fn() } as DiseaseApi, () => 'ru', store).detail('b'),
      ).rejects.toBeInstanceOf(NetworkError)
    })
  })

  it('does not remember a failed request, the next ask tries again', async () => {
    const { catalog, get } = setup()
    get.mockRejectedValueOnce(new ApiError(503, 'unavailable', 'down'))

    await expect(catalog.detail('a')).rejects.toBeInstanceOf(ApiError)
    await expect(catalog.detail('a')).resolves.toEqual(detail('a'))

    expect(get).toHaveBeenCalledTimes(2)
  })
})
