import { renderHook, waitFor } from '@testing-library/react-native'

import type { Weather } from '@/api/weather'

import { useHomeWeather } from './useHomeWeather'

const mockGet = jest.fn()
jest.mock('@/services', () => ({
  weatherApi: { get: (...args: unknown[]) => mockGet(...args) },
}))

const forecast = (temperatureC: number) => ({ current: { temperatureC } }) as Weather
const here = { latitude: 51, longitude: 71 }
const there = { latitude: 43, longitude: 76 }

type Props = { point: typeof here | undefined; refresh: number }
const run = (initialProps: Props) =>
  renderHook(({ point, refresh }: Props) => useHomeWeather(point, refresh), { initialProps })

beforeEach(() => {
  mockGet.mockReset()
})

describe('useHomeWeather', () => {
  it('asks nothing and gives nothing without a point', async () => {
    const { result } = await run({ point: undefined, refresh: 0 })

    expect(result.current).toBeNull()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('gives the weather of the point once it arrives', async () => {
    mockGet.mockResolvedValue(forecast(21))
    const { result } = await run({ point: here, refresh: 0 })

    await waitFor(() => expect(result.current?.current.temperatureC).toBe(21))
    expect(mockGet).toHaveBeenCalledWith(here)
  })

  it('drops the weather of the previous point at once', async () => {
    mockGet.mockResolvedValueOnce(forecast(21)).mockReturnValueOnce(new Promise(() => {}))
    const { result, rerender } = await run({ point: here, refresh: 0 })
    await waitFor(() => expect(result.current).not.toBeNull())

    await rerender({ point: there, refresh: 0 })

    expect(result.current).toBeNull()
  })

  it('ignores a late answer for the point that was left', async () => {
    let answerOld: (w: Weather) => void = () => {}
    mockGet
      .mockReturnValueOnce(new Promise<Weather>((resolve) => (answerOld = resolve)))
      .mockResolvedValueOnce(forecast(30))
    const { result, rerender } = await run({ point: here, refresh: 0 })

    await rerender({ point: there, refresh: 0 })
    await waitFor(() => expect(result.current?.current.temperatureC).toBe(30))
    answerOld(forecast(-5))
    await Promise.resolve()

    expect(result.current?.current.temperatureC).toBe(30)
  })

  it('asks again when the screen is shown again, and keeps the last answer meanwhile', async () => {
    let answerNew: (w: Weather) => void = () => {}
    mockGet
      .mockResolvedValueOnce(forecast(21))
      .mockReturnValueOnce(new Promise<Weather>((resolve) => (answerNew = resolve)))
    const { result, rerender } = await run({ point: here, refresh: 0 })
    await waitFor(() => expect(result.current?.current.temperatureC).toBe(21))

    await rerender({ point: here, refresh: 1 })

    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(result.current?.current.temperatureC).toBe(21)
    answerNew(forecast(24))
    await waitFor(() => expect(result.current?.current.temperatureC).toBe(24))
  })

  it('shows nothing when the source does not answer, and tries again on the next show', async () => {
    mockGet.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(forecast(19))
    const { result, rerender } = await run({ point: here, refresh: 0 })
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1))
    expect(result.current).toBeNull()

    await rerender({ point: here, refresh: 1 })

    await waitFor(() => expect(result.current?.current.temperatureC).toBe(19))
  })
})
