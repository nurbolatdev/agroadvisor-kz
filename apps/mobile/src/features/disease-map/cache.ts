import type { DiseaseMap, DiseaseMapApi, DiseaseMapQuery } from '@/api/diseaseMap'
import type { Language } from '@/i18n'

// The answer of the map is the same for everybody and the server lets it live for five minutes
// (Cache-Control: max-age=300, docs/api/disease-map.md), so the phone keeps it as long. The language is
// part of the key, the names come in it. Only a successful answer is kept; equal requests made at the same
// time share one call. "force" skips the kept answer (the "Retry" button).
export const TTL_MS = 5 * 60_000

export type DiseaseMapCache = {
  get: (query: DiseaseMapQuery, options?: { force?: boolean }) => Promise<DiseaseMap>
}

type Entry = { value: DiseaseMap; at: number }

export function createDiseaseMapCache(
  api: DiseaseMapApi,
  getLanguage: () => Language,
  now: () => number = Date.now,
): DiseaseMapCache {
  const kept = new Map<string, Entry>()
  const pending = new Map<string, Promise<DiseaseMap>>()

  function keyOf(query: DiseaseMapQuery, language: Language): string {
    return [query.period, query.crop ?? '', query.disease ?? '', language].join('|')
  }

  return {
    get(query, options) {
      const key = keyOf(query, getLanguage())
      if (!options?.force) {
        const entry = kept.get(key)
        if (entry && now() - entry.at <= TTL_MS) return Promise.resolve(entry.value)
        const running = pending.get(key)
        if (running) return running
      }
      const request = api
        .map(query)
        .then((value) => {
          // a slower plain read must not overwrite what a forced read has put there since
          if (pending.get(key) === request) kept.set(key, { value, at: now() })
          return value
        })
        .finally(() => {
          if (pending.get(key) === request) pending.delete(key)
        })
      pending.set(key, request)
      return request
    },
  }
}
