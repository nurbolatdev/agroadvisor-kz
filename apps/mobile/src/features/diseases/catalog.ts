import type { DiseaseApi, DiseaseDetail, DiseaseSummary } from '@/api/diseases'
import { NetworkError } from '@/api/errors'
import type { Language } from '@/i18n'

// The reference of diseases, kept in memory for the session. It always asks in the current language of
// the app, and the cache is dropped when that language changes, so the farmer never sees a card in the
// old language. A failed request is not remembered: the next ask tries again. The caller decides what to
// show when the request fails; a failure here must never take the diagnosis away from the screen.
// With a storage the last answers also stay on the phone and are given when there is no network.
export type DiseaseCatalog = {
  detail: (code: string) => Promise<DiseaseDetail>
  list: (crop?: string) => Promise<DiseaseSummary[]>
}

// Where the last answers are kept on the phone (the MMKV storage of the app, a fake in the tests). The
// reference is public data, so it may be stored as it is.
export type CatalogStorage = {
  getString: (key: string) => string | undefined
  set: (key: string, value: string) => void
}

// The saved copy is used only when there is no network: a farmer in the field still opens a card he has
// seen. An answer of the server (even an error) is never replaced by the copy.
function readSaved<T>(store: CatalogStorage | undefined, key: string): T | null {
  if (!store) return null
  try {
    const raw = store.getString(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function save(store: CatalogStorage | undefined, key: string, value: unknown): void {
  if (!store) return
  try {
    store.set(key, JSON.stringify(value))
  } catch {
    // an unwritable storage means no copy, not a failure of the screen
  }
}

export function createDiseaseCatalog(
  api: DiseaseApi,
  getLanguage: () => Language,
  store?: CatalogStorage,
): DiseaseCatalog {
  // loads from the server, keeps the answer on the phone; with no network gives the saved copy if any
  async function loadOrSaved<T>(key: string, load: () => Promise<T>): Promise<T> {
    try {
      const fresh = await load()
      save(store, key, fresh)
      return fresh
    } catch (error) {
      if (error instanceof NetworkError) {
        const saved = readSaved<T>(store, key)
        if (saved !== null) return saved
      }
      throw error
    }
  }

  let cachedFor: Language | null = null
  const details = new Map<string, Promise<DiseaseDetail>>()
  const lists = new Map<string, Promise<DiseaseSummary[]>>()

  function syncLanguage(): Language {
    const lang = getLanguage()
    if (lang !== cachedFor) {
      details.clear()
      lists.clear()
      cachedFor = lang
    }
    return lang
  }

  function remember<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
    const cached = cache.get(key)
    if (cached) return cached
    const request = load()
    cache.set(key, request)
    request.catch(() => {
      if (cache.get(key) === request) cache.delete(key)
    })
    return request
  }

  return {
    detail: (code) => {
      const lang = syncLanguage()
      return remember(details, code, () =>
        loadOrSaved(`diseases.detail.${lang}.${code}`, () => api.get(code, lang)),
      )
    },
    list: (crop) => {
      const lang = syncLanguage()
      return remember(lists, crop ?? '', () =>
        loadOrSaved(`diseases.list.${lang}.${crop ?? ''}`, () => api.list({ crop, lang })),
      )
    },
  }
}
