import { useEffect, useState } from 'react'

import type { Weather, WeatherPoint } from '@/api/weather'
import { weatherApi } from '@/services'

// The weather for the card of the home screen. It is a secondary block: while it loads, or when the source
// does not answer, there is nothing to show and the screen does not complain (the weather screen does).
// Another point drops the weather of the previous one at once, and a late answer for it is ignored.
// `refresh` is a number the screen raises whenever it is shown again: the weather is asked for once more
// (the last answer stays on screen meanwhile), so a card left open overnight does not keep yesterday's advice
// and a card that failed to load gets another try.
export function useHomeWeather(
  point: WeatherPoint | null | undefined,
  refresh: number,
): Weather | null {
  const latitude = point?.latitude
  const longitude = point?.longitude
  const key = latitude === undefined || longitude === undefined ? null : `${latitude},${longitude}`
  const [loaded, setLoaded] = useState<{ key: string; weather: Weather } | null>(null)

  useEffect(() => {
    if (key === null || latitude === undefined || longitude === undefined) return
    let cancelled = false
    weatherApi.get({ latitude, longitude }).then(
      (weather) => {
        if (!cancelled) setLoaded({ key, weather })
      },
      () => {
        if (!cancelled) setLoaded(null)
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, latitude, longitude, refresh])

  return key !== null && loaded?.key === key ? loaded.weather : null
}
