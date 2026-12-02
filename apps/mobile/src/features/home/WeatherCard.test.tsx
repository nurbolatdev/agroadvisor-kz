import { fireEvent, render, screen } from '@testing-library/react-native'

import type { Weather } from '@/api/weather'
import { initI18n } from '@/i18n'

import { signedDegrees, WeatherCard } from './WeatherCard'

const weather = (extra: Partial<Weather['current']> = {}, windows: Weather['sprayWindows'] = []) =>
  ({
    current: {
      time: '2026-11-17T08:00',
      temperatureC: 24.4,
      precipitationMm: 0,
      weatherCode: 1,
      windMs: 2,
      ...extra,
    },
    hours: [],
    sprayWindows: windows,
    timezone: 'Asia/Almaty',
    utcOffsetSeconds: 18000,
  }) as Weather

beforeAll(() => {
  initI18n('en')
})

describe('signedDegrees', () => {
  it('writes the plus as the frame does', () => {
    expect(signedDegrees(24.4)).toBe('+24°')
    expect(signedDegrees(-3.2)).toBe('-3°')
    expect(signedDegrees(0)).toBe('0°')
  })
})

describe('WeatherCard', () => {
  it('shows the temperature, a dry day and the window to spray today', async () => {
    const window = [{ from: '2026-11-17T09:00', to: '2026-11-17T12:00' }]
    await render(<WeatherCard weather={weather({}, window)} onPress={jest.fn()} />)

    expect(screen.getByText('+24°')).toBeTruthy()
    expect(screen.getByText('Today · no rain')).toBeTruthy()
    expect(screen.getByText('You can spray today')).toBeTruthy()
    expect(screen.getByText('Best window: 09:00 – 12:00')).toBeTruthy()
  })

  it('names the sky when it rains and advises against spraying with no window', async () => {
    await render(
      <WeatherCard
        weather={weather({ precipitationMm: 1.2, weatherCode: 63 })}
        onPress={jest.fn()}
      />,
    )

    expect(screen.getByText('Today · Rain')).toBeTruthy()
    expect(screen.getByText('Better not to spray today')).toBeTruthy()
    expect(screen.getByText('No good window in the next 5 days')).toBeTruthy()
  })

  it('is one button that carries the whole card for a screen reader', async () => {
    const onPress = jest.fn()
    await render(<WeatherCard weather={weather()} onPress={onPress} />)

    const button = screen.getByRole('button', { name: /^\+24°\. Today · no rain\./ })
    await fireEvent.press(button)

    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
