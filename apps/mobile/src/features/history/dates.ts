import type { Language } from '@/i18n'

const LOCALES: Record<Language, string> = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' }

// "24 сентября" and "9:38" of a diagnosis (frame 11), in the language of the app. An unreadable date gives
// empty texts, never "Invalid Date".
export function formatPhotoMoment(iso: string, language: Language): { date: string; time: string } {
  const moment = new Date(iso)
  if (Number.isNaN(moment.getTime())) return { date: '', time: '' }
  try {
    const locale = LOCALES[language]
    return {
      date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(moment),
      time: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(moment),
    }
  } catch {
    // a runtime without data for the locale
    return { date: moment.toISOString().slice(0, 10), time: moment.toISOString().slice(11, 16) }
  }
}

// "24 сент." in the language the farmer chose in the app, not the language of the phone (screen 19 shows the
// day and the month, no time). An unreadable date gives an empty text rather than "Invalid Date".
export function formatDiagnosisDate(iso: string, language: Language): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(LOCALES[language], { day: 'numeric', month: 'short' }).format(
      date,
    )
  } catch {
    // a runtime without data for the locale
    return date.toISOString().slice(0, 10)
  }
}
