import type { Language } from '@/i18n'

const LOCALES: Record<Language, string> = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' }

export type DayPart = 'morning' | 'day' | 'evening' | 'night'

// The part of the day by the hour of the phone: the greeting of the home screen follows it
export function dayPartOf(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'day'
  if (hour >= 17 && hour < 23) return 'evening'
  return 'night'
}

// "Айгуль Сарсенова" -> "Айгуль": the greeting calls a farmer by the first word of the name. An empty or
// not yet loaded name gives an empty text, and the greeting goes without it.
export function firstNameOf(fullName: string | null | undefined): string {
  return fullName?.trim().split(/\s+/)[0] ?? ''
}

const capitalized = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)

// "Четверг, 24 сентября" in the language chosen in the app (screens 04 and 05). A runtime without data for
// the locale gives the ISO date rather than nothing.
export function formatToday(date: Date, language: Language): string {
  const locale = LOCALES[language]
  try {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date)
    const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date)
    return `${capitalized(weekday, locale)}, ${day}`
  } catch {
    return date.toISOString().slice(0, 10)
  }
}
