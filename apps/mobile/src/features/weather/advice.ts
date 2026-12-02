import type { TFunction } from 'i18next'

import { type Advice, clock, weekday } from './helpers'

// The two lines that say whether to spray: the answer ("Spraying is fine today") and the window under it.
// The weather screen and the home screen say the same words.
export function adviceTexts(
  advice: Advice,
  t: TFunction,
  language: string,
): { title: string; detail: string } {
  if (advice.kind === 'today') {
    return {
      title: t('weather.today'),
      detail: t('weather.todayWindow', {
        from: clock(advice.window.from),
        to: clock(advice.window.to),
      }),
    }
  }
  if (advice.kind === 'later') {
    return {
      title: t('weather.later'),
      detail: t('weather.laterWindow', {
        day: weekday(advice.window.from.slice(0, 10), language),
        from: clock(advice.window.from),
        to: clock(advice.window.to),
      }),
    }
  }
  return { title: t('weather.none'), detail: t('weather.noneWindow') }
}
