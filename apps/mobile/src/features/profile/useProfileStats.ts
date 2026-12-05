import { useCallback, useRef, useState } from 'react'

import { isFeatureEnabled } from '@/features/access/featureAccess'
import { CHAT_STATUSES } from '@/features/chats/useChats'
import { consultationsApi, fieldsApi, useHistory } from '@/services'

// the largest page the server gives; a full page means the list may go on
export const CONSULTATIONS_PAGE = 50

export type Counted = { count: number; more: boolean }

export type ProfileStats = {
  // undefined: the feature is off, the counter is not shown; null: not known yet or could not be read
  fields: Counted | null | undefined
  // the pages of the history that are loaded; `more` means the list goes on, so the number is a lower bound
  diagnoses: Counted | null
  consultations: Counted | null | undefined
}

// The three numbers under the user card (screen 21). The server has no totals, so each one is counted from
// a list the app already reads: the fields, the loaded diagnoses, the accepted and closed conversations.
// A counter of a feature that is off is not asked for and not shown. One failed read leaves its number
// unknown and does not touch the others; an answer to an older request is dropped.
export function useProfileStats(): { stats: ProfileStats; load: () => void } {
  const [fields, setFields] = useState<Counted | null>(null)
  const [consultations, setConsultations] = useState<Counted | null>(null)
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
          if (latest.current === id) setFields(null)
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
          if (latest.current === id) setConsultations(null)
        },
      )
    }
    void useHistory.getState().sync()
  }, [])

  const known = phase === 'ready' || phase === 'refreshing' || phase === 'loadingMore'
  return {
    stats: {
      fields: isFeatureEnabled('fields') ? fields : undefined,
      diagnoses: known ? { count: items.length, more: hasMore } : null,
      consultations: isFeatureEnabled('consultations') ? consultations : undefined,
    },
    load,
  }
}
