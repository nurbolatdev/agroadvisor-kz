import type { DiseaseApi, DiseaseDetail, DiseaseSummary } from '@/api/diseases'
import { NetworkError } from '@/api/errors'
import type { Language } from '@/i18n'

// The reference of diseases, kept in memory for the session. It always asks in the current language of
// the app, and the cache is dropped when that language changes, so the farmer never sees a card in the
// old language. A failed request is not remembered: the next ask tries again. The caller decides what to
// show when the request fails; a failure here must never take the diagnosis away from the screen.
// With a storage the last answers also stay on the phone and are given when there is no network; such an
// answer is not remembered in memory, so the next ask after the network is back gets a fresh one.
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

// The version is part of the key: a new shape of the data in a later app takes a new version, and the
// old copies are simply never read.
const KEY_PREFIX = 'diseases.v1'

type Saved<T> = { savedAt: number; data: T }
type Loaded<T> = { value: T; fromCopy: boolean }

function isDetail(value: unknown): value is DiseaseDetail {
  const detail = value as Partial<DiseaseDetail> | null
  return (
    typeof detail?.disease?.code === 'string' &&
    typeof detail.disease.kind === 'string' &&
    Array.isArray(detail.treatments)
  )
}

function isList(value: unknown): value is DiseaseSummary[] {
  return Array.isArray(value)
}

// The saved copy is used only when there is no network: a farmer in the field still opens a card he has
// seen. An answer of the server (even an error) is never replaced by the copy. A copy of a wrong shape
// is the same as no copy.
function readSaved<T>(
  store: CatalogStorage | undefined,
  key: string,
  isValid: (value: unknown) => value is T,
): T | null {
  if (!store) return null
  try {
    const raw = store.getString(key)
    if (!raw) return null
    const saved = JSON.parse(raw) as Partial<Saved<unknown>> | null
    return saved && isValid(saved.data) ? saved.data : null
  } catch {
    return null
  }
}

function save(store: CatalogStorage | undefined, key: string, data: unknown): void {
  if (!store) return
  try {
    const saved: Saved<unknown> = { savedAt: Date.now(), data }
    store.set(key, JSON.stringify(saved))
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
  async function loadOrSaved<T>(
    key: string,
    load: () => Promise<T>,
    isValid: (value: unknown) => value is T,
  ): Promise<Loaded<T>> {
    try {
      const fresh = await load()
      save(store, key, fresh)
      return { value: fresh, fromCopy: false }
    } catch (error) {
      if (error instanceof NetworkError) {
        const saved = readSaved(store, key, isValid)
        if (saved !== null) return { value: saved, fromCopy: true }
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

  // a failed request and an answer from the saved copy are both forgotten, so the next ask tries again
  function remember<T>(
    cache: Map<string, Promise<T>>,
    key: string,
    load: () => Promise<Loaded<T>>,
  ) {
    const cached = cache.get(key)
    if (cached) return cached
    const loading = load()
    const request = loading.then((loaded) => loaded.value)
    cache.set(key, request)
    const forget = () => {
      if (cache.get(key) === request) cache.delete(key)
    }
    loading.then((loaded) => {
      if (loaded.fromCopy) forget()
    }, forget)
    return request
  }

  return {
    detail: (code) => {
      const lang = syncLanguage()
      return remember(details, code, () =>
        loadOrSaved(`${KEY_PREFIX}.detail.${lang}.${code}`, () => api.get(code, lang), isDetail),
      )
    },
    list: (crop) => {
      const lang = syncLanguage()
      return remember(lists, crop ?? '', () =>
        loadOrSaved(
          `${KEY_PREFIX}.list.${lang}.${crop ?? ''}`,
          () => api.list({ crop, lang }),
          isList,
        ),
      )
    },
  }
}
