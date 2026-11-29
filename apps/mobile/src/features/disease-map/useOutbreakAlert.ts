import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { diseaseMapApi } from '@/services'

import { diseaseMapProblemOf } from './helpers'

// "missing": the server has no such alert (404); "failed": it could not be read (network, 429, 5xx)
type Opened = { id: string; alert: DiseaseAlert | null; outcome: 'ok' | 'missing' | 'failed' }

// The newest outbreak alerts for the banner and, when the screen is opened from a notification, that alert.
// Alerts are never kept (the server sends them "no-store"); a failed list means no banner, a missing alert
// (404) and a failed read of it are reported apart so the screen can say so and offer "retry", which reads
// both again. Answers are matched to the alert id at render time.
export function useOutbreakAlert(alertId?: string): {
  alerts: DiseaseAlert[]
  opened: DiseaseAlert | null
  openedMissing: boolean
  openedFailed: boolean
  retry: () => void
} {
  const { i18n } = useTranslation()
  const language = i18n.language
  const [alerts, setAlerts] = useState<DiseaseAlert[]>([])
  const [answer, setAnswer] = useState<Opened | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let current = true
    diseaseMapApi.alerts().then(
      (list) => {
        if (current) setAlerts(list)
      },
      () => {
        if (current) setAlerts([])
      },
    )
    return () => {
      current = false
    }
  }, [language, nonce])

  useEffect(() => {
    if (!alertId) return
    let current = true
    diseaseMapApi.alert(alertId).then(
      (alert) => {
        if (current) setAnswer({ id: alertId, alert, outcome: 'ok' })
      },
      (error: unknown) => {
        if (current) {
          // 404 and 400 (an id the server cannot read) both mean there is no such alert
          const problem = diseaseMapProblemOf(error)
          const outcome = problem === 'notFound' || problem === 'invalid' ? 'missing' : 'failed'
          setAnswer({ id: alertId, alert: null, outcome })
        }
      },
    )
    return () => {
      current = false
    }
  }, [alertId, language, nonce])

  const retry = useCallback(() => {
    setAnswer(null)
    setNonce((n) => n + 1)
  }, [])

  const matches = alertId !== undefined && answer?.id === alertId
  return {
    alerts,
    opened: matches ? answer.alert : null,
    openedMissing: matches ? answer.outcome === 'missing' : false,
    openedFailed: matches ? answer.outcome === 'failed' : false,
    retry,
  }
}
