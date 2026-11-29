import { useEffect, useState } from 'react'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { diseaseMapApi } from '@/services'

import { diseaseMapProblemOf } from './helpers'

type Opened = { id: string; alert: DiseaseAlert | null; missing: boolean }

// The newest outbreak alerts for the banner and, when the screen is opened from a notification, that alert.
// Alerts are never kept (the server sends them "no-store"); a failed list means no banner, a missing alert
// (404) is reported so the screen can say so. Answers are matched to the alert id at render time.
export function useOutbreakAlert(alertId?: string): {
  alerts: DiseaseAlert[]
  opened: DiseaseAlert | null
  openedMissing: boolean
} {
  const [alerts, setAlerts] = useState<DiseaseAlert[]>([])
  const [answer, setAnswer] = useState<Opened | null>(null)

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
  }, [])

  useEffect(() => {
    if (!alertId) return
    let current = true
    diseaseMapApi.alert(alertId).then(
      (alert) => {
        if (current) setAnswer({ id: alertId, alert, missing: false })
      },
      (error: unknown) => {
        if (current) {
          setAnswer({
            id: alertId,
            alert: null,
            missing: diseaseMapProblemOf(error) === 'notFound',
          })
        }
      },
    )
    return () => {
      current = false
    }
  }, [alertId])

  const matches = alertId !== undefined && answer?.id === alertId
  return {
    alerts,
    opened: matches ? answer.alert : null,
    openedMissing: matches ? answer.missing : false,
  }
}
