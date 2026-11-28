import { act, renderHook } from '@testing-library/react-native'

import { useMyPlace } from './useMyPlace'

const mockPermission = jest.fn()
const mockRequest = jest.fn()
const mockPosition = jest.fn()

jest.mock('@/lib/location/expoLocation', () => ({
  getPermission: (...a: unknown[]) => mockPermission(...a),
  requestPermission: (...a: unknown[]) => mockRequest(...a),
  getPosition: (...a: unknown[]) => mockPosition(...a),
}))

beforeEach(() => {
  jest.resetAllMocks()
  mockPermission.mockResolvedValue('granted')
  mockPosition.mockResolvedValue({ latitude: 43.2567891234, longitude: 76.9512345678 })
})

describe('useMyPlace', () => {
  it('returns the position rounded to 6 digits and no problem', async () => {
    const { result } = await renderHook(() => useMyPlace())

    let point: unknown
    await act(async () => {
      point = await result.current.locate()
    })

    expect(point).toEqual({ latitude: 43.256789, longitude: 76.951235 })
    expect(result.current.problem).toBeNull()
    expect(result.current.locating).toBe(false)
  })

  it('reports a refused permission', async () => {
    mockPermission.mockResolvedValue('denied')
    const { result } = await renderHook(() => useMyPlace())

    let point: unknown
    await act(async () => {
      point = await result.current.locate()
    })

    expect(point).toBeNull()
    expect(result.current.problem).toBe('denied')
  })

  it('reports a permission that is blocked in the settings, and clear() drops it', async () => {
    mockPermission.mockResolvedValue('blocked')
    const { result } = await renderHook(() => useMyPlace())

    await act(async () => {
      await result.current.locate()
    })
    expect(result.current.problem).toBe('blocked')

    await act(async () => {
      result.current.clear()
    })
    expect(result.current.problem).toBeNull()
  })

  it('reports no position when it does not come in 10 s', async () => {
    jest.useFakeTimers()
    try {
      mockPosition.mockReturnValue(new Promise(() => undefined))
      const { result } = await renderHook(() => useMyPlace())

      let pending: Promise<unknown> = Promise.resolve()
      await act(async () => {
        pending = result.current.locate()
        await jest.advanceTimersByTimeAsync(10_000)
        await pending
      })

      expect(result.current.problem).toBe('noPosition')
    } finally {
      jest.useRealTimers()
    }
  })

  it('asks for the permission once when called twice during the search', async () => {
    mockPermission.mockResolvedValue('undetermined')
    mockRequest.mockResolvedValue('granted')
    const { result } = await renderHook(() => useMyPlace())

    let first: Promise<unknown> = Promise.resolve()
    let second: unknown
    await act(async () => {
      first = result.current.locate()
      second = await result.current.locate()
      await first
    })

    expect(second).toBeNull()
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })
})
