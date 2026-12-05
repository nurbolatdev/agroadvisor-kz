import type { DiagnosisResult } from '@/api/diagnosis'
import { toHistoryRow, type HistoryRowModel } from '@/features/history/historyRow'

// "Erlan Abenov" is "Erlan A." on a card of the list (screen 22b)
export function shortName(fullName: string): string {
  const [first, second] = fullName.trim().split(/\s+/)
  if (!first) return ''
  // by code points, so a letter outside the basic plane is not cut in half
  return second ? `${first} ${Array.from(second)[0]?.toUpperCase()}.` : first
}

export type Ago =
  | { kind: 'now' }
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  // a day or more: the caller writes "yesterday" or the date
  | { kind: 'older' }

// How long ago a request came: "12 min ago", "2 h ago" up to the day, then the date (screen 22b)
export function agoOf(iso: string, now: Date): Ago {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000))
  if (minutes < 1) return { kind: 'now' }
  if (minutes < 60) return { kind: 'minutes', count: minutes }
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? { kind: 'hours', count: hours } : { kind: 'older' }
}

// What a request card says about the attached diagnosis. A disease is named only for a confident answer, as
// on the result screen; the variant tells the chip of the request.
export type DiagnosisSummary = Pick<
  HistoryRowModel,
  'variant' | 'status' | 'diseaseCode' | 'confidencePercent' | 'crop'
>

export function summaryOf(diagnosis: DiagnosisResult): DiagnosisSummary {
  const { variant, status, diseaseCode, confidencePercent, crop } = toHistoryRow(diagnosis)
  return { variant, status, diseaseCode, confidencePercent, crop }
}
