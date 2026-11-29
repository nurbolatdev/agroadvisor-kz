import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { DiseaseMap, DiseaseMapPeriod } from '@/api/diseaseMap'
import { diseaseMapCache } from '@/services'

import { type DiseaseMapProblem, diseaseMapProblemOf } from './helpers'

export type DiseaseMapState =
  | { status: 'loading' }
  // "refreshing": a new filter is being read, the previous map stays; "failed": the last read did not work
  | { status: 'ready'; map: DiseaseMap; refreshing: boolean; failed: DiseaseMapProblem | null }
  | { status: 'error'; reason: DiseaseMapProblem }

type Filters = { period: DiseaseMapPeriod; disease: string | null }

// What the last answer was about: the map that is kept, the read it answered and the reason it failed
type Answer = { map: DiseaseMap | null; key: string | null; problem: DiseaseMapProblem | null }

// The map for the chosen period and disease. A change of the filter reads again (the phone keeps answers for
// five minutes), "reload" skips the kept answer. A late answer of an older filter is dropped, a failed
// refresh keeps the map that is on screen. The state is derived from the answer and the current read.
export function useDiseaseMap({ period, disease }: Filters): {
  state: DiseaseMapState
  reload: () => void
} {
  const [answer, setAnswer] = useState<Answer>({ map: null, key: null, problem: null })
  const [nonce, setNonce] = useState(0)
  const forceNext = useRef(false)
  const { i18n } = useTranslation()
  const key = `${period}|${disease ?? ''}|${i18n.language}|${nonce}`

  // a new read starts: the answer of an earlier read of the same key (B -> C -> B) is not this read's
  const [seen, setSeen] = useState(key)
  if (seen !== key) {
    setSeen(key)
    setAnswer((a) => ({ ...a, key: null, problem: null }))
  }

  useEffect(() => {
    let current = true
    const force = forceNext.current
    forceNext.current = false
    diseaseMapCache.get({ period, disease }, force ? { force: true } : undefined).then(
      (map) => {
        if (current) setAnswer({ map, key, problem: null })
      },
      (error: unknown) => {
        if (current) setAnswer((a) => ({ ...a, key, problem: diseaseMapProblemOf(error) }))
      },
    )
    return () => {
      current = false
    }
  }, [period, disease, key])

  const reload = useCallback(() => {
    forceNext.current = true
    setNonce((n) => n + 1)
  }, [])

  const settled = answer.key === key
  let state: DiseaseMapState
  if (answer.map) {
    state = {
      status: 'ready',
      map: answer.map,
      refreshing: !settled,
      failed: settled ? answer.problem : null,
    }
  } else if (settled && answer.problem) state = { status: 'error', reason: answer.problem }
  else state = { status: 'loading' }

  return { state, reload }
}
