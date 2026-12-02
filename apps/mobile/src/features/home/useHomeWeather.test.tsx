import { renderHook, waitFor } from '@testing-library/react-native'

import type { Weather } from '@/api/weather'

import { useHomeWeather } from './useHomeWeather'

const mockGet = jest.fn()
jest.mock('@/services', () => ({
  weatherApi: { get: (...args: unknown[]) => mockGet(...args) },
}))

const forecast = (temperatureC: number) => ({ current: { temperatureC } }) as Weather

beforeEach(() => {
  mockGet.mockReset()
})

describe('useHomeWeather', () => {
  it('asks nothing and gives nothing without a point', async () => {
    const { result } = await renderHook(() => useHomeWeather(undefined))

    expect(result.current).toBeNull()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('gives the weather of the point once it arrives', async () => {
    mockGet.mockResolvedValue(forecast(21))
    const { result } = await renderHook(() => useHomeWeather({ latitude: 51, longitude: 71 }))

    await waitFor(() => expect(result.current?.current.temperatureC).toBe(21))
    expect(mockGet).toHaveBeenCalledWith({ latitude: 51, longitude: 71 })
  })

  it('stays quiet when the source does not answer', async () => {
    mockGet.mockRejectedValue(new Error('down'))
    const { result } = await renderHook(() => useHomeWeather({ latitude: 51, longitude: 71 }))

    await waitFor(() => expect(mockGet).toHaveBeenCalled())
    expect(result.current).toBeNull()
  })

  it('drops the weather of the previous point at once', async () => {
    mockGet.mockResolvedValueOnce(forecast(21)).mockReturnValueOnce(new Promise(() => {}))
    const { result, rerender } = await renderHook(
      (point: { latitude: number; longitude: number }) => useHomeWeather(point),
      { initialProps: { latitude: 51, longitude: 71 } },
    )
    await waitFor(() => expect(result.current).not.toBeNull())

    await rerender({ latitude: 43, longitude: 76 })

    expect(result.current).toBeNull()
  })
})
