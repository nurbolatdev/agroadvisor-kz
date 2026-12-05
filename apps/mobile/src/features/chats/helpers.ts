import type { Consultation } from '@/api/consultations'

export type ChatFilter = 'all' | 'unread' | 'active' | 'closed'

// The filters of the list, by role: a farmer has "Unread" (frame 17b), an agrochemist has "Active" and
// "Closed" (frame 17c).
export function chatFilters(asAgrochemist: boolean): ChatFilter[] {
  return asAgrochemist ? ['all', 'active', 'closed'] : ['all', 'unread']
}

// The other side of a consultation, by the role of the caller (the profile `me` may not be loaded yet, the
// roles are): a farmer sees the agrochemist, an agrochemist sees the farmer.
export function counterpartName(consultation: Consultation, asAgrochemist: boolean): string {
  return asAgrochemist ? consultation.farmer.fullName : consultation.agrochemist.fullName
}

export function filterChats(
  items: Consultation[],
  { query, filter, asAgrochemist }: { query: string; filter: ChatFilter; asAgrochemist: boolean },
): Consultation[] {
  const needle = query.trim().toLocaleLowerCase()
  return items.filter((item) => {
    if (filter === 'unread' && item.unreadCount === 0) return false
    if (filter === 'active' && item.status !== 'active') return false
    if (filter === 'closed' && item.status !== 'closed') return false
    if (needle === '') return true
    return counterpartName(item, asAgrochemist).toLocaleLowerCase().includes(needle)
  })
}

export type ChatTimeLabel =
  { kind: 'time'; value: string } | { kind: 'yesterday' } | { kind: 'date'; value: string }

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

// The time of the last message as the design shows it: the hour today, "yesterday", else the short date.
export function chatTimeLabel(iso: string, now: Date, language: string): ChatTimeLabel {
  const date = new Date(iso)
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
  if (days <= 0) {
    return {
      kind: 'time',
      value: date.toLocaleTimeString(language, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    }
  }
  if (days === 1) return { kind: 'yesterday' }
  return {
    kind: 'date',
    value: date.toLocaleDateString(language, { day: 'numeric', month: 'short' }),
  }
}
