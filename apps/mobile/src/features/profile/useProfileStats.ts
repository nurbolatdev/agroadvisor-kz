import { useCallback, useRef, useState } from 'react'

import { isFeatureEnabled } from '@/features/access/featureAccess'
import { CHAT_STATUSES } from '@/features/chats/useChats'
import { consultationsApi, fieldsApi, useHistory } from '@/services'

// the largest page the server gives; a full page means the list may go on
export const CONSULTATIONS_PAGE = 50

export type Counted = { count: number; more: boolean }

// 'loading': the first read is under way; 'failed': it did not work and there is no earlier number
export type StatValue = Counted | 'loading' | 'failed'

export type ProfileStats = {
  // undefined: the feature is off, the counter is not shown
  fields: StatValue | undefined
  // the pages of the history that are loaded; `more` means the list goes on, so the number is a lower bound
  diagnoses: StatValue
  consultations: StatValue | undefined
}

// A failed re-read keeps the number that is already known (like the history does); only a counter that
// never had a number turns to 'failed'.
function afterFailure(current: StatValue): StatValue {
  return typeof current === 'object' ? current : 'failed'
}

// The three numbers under the user card (screen 21). The server has no totals, so each one is counted from
// a list the app already reads: the fields, the loaded diagnoses, the accepted and closed conversations.
// A counter of a feature that is off is not asked for and not shown. One failed read does not touch the
// others; an answer to an older request is dropped.
export function useProfileStats(): { stats: ProfileStats; load: () => void } {
  const [fields, setFields] = useState<StatValue>('loading')
  const [consultations, setConsultations] = useState<StatValue>('loading')
  const phase = useHistory((s) => s.phase)
  const items = useHistory((s) => s.items)
  const hasMore = useHistory((s) => s.hasMore)
  const latest = useRef(0)

  const load = useCallback(() => {
    const id = (latest.current += 1)
    if (isFeatureEnabled('fields')) {
      fieldsApi.list().then(
        (list) => {
          if (latest.current === id) setFields({ count: list.length, more: false })
        },
        () => {
          if (latest.current === id) setFields(afterFailure)
        },
      )
    }
    if (isFeatureEnabled('consultations')) {
      consultationsApi.list({ status: [...CHAT_STATUSES], page: 0, size: CONSULTATIONS_PAGE }).then(
        (list) => {
          if (latest.current === id)
            setConsultations({ count: list.length, more: list.length >= CONSULTATIONS_PAGE })
        },
        () => {
          if (latest.current === id) setConsultations(afterFailure)
        },
      )
    }
    void useHistory.getState().sync()
  }, [])

  const diagnoses: StatValue =
    phase === 'idle' || phase === 'loading'
      ? 'loading'
      : phase === 'failed'
        ? 'failed'
        : { count: items.length, more: hasMore }
  return {
    stats: {
      fields: isFeatureEnabled('fields') ? fields : undefined,
      diagnoses,
      consultations: isFeatureEnabled('consultations') ? consultations : undefined,
    },
    load,
  }
}
