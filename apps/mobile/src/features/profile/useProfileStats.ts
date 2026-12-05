import { useCallback, useState } from 'react'

import { CHAT_STATUSES } from '@/features/chats/useChats'
import { consultationsApi, fieldsApi, useHistory } from '@/services'

export type ProfileStats = {
  // null: not known yet, or could not be read; the card then shows a dash
  fields: number | null
  // the pages of the history that are loaded; "more" means the list goes on, so the number is a lower bound
  diagnoses: { count: number; more: boolean } | null
  consultations: number | null
}

// The three numbers under the user card (screen 21). The server has no totals, so each one is counted from
// a list the app already reads: the fields, the loaded diagnoses, the accepted and closed conversations.
// One failed read leaves its number as a dash and does not touch the others.
export function useProfileStats(): { stats: ProfileStats; load: () => void } {
  const [fields, setFields] = useState<number | null>(null)
  const [consultations, setConsultations] = useState<number | null>(null)
  const phase = useHistory((s) => s.phase)
  const items = useHistory((s) => s.items)
  const hasMore = useHistory((s) => s.hasMore)

  const load = useCallback(() => {
    fieldsApi.list().then(
      (list) => setFields(list.length),
      () => undefined,
    )
    consultationsApi.list({ status: [...CHAT_STATUSES], page: 0, size: 50 }).then(
      (list) => setConsultations(list.length),
      () => undefined,
    )
    void useHistory.getState().sync()
  }, [])

  const known = phase === 'ready' || phase === 'refreshing' || phase === 'loadingMore'
  return {
    stats: {
      fields,
      diagnoses: known ? { count: items.length, more: hasMore } : null,
      consultations,
    },
    load,
  }
}
