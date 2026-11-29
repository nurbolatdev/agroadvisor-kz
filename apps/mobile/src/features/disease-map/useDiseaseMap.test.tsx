import { act, renderHook, waitFor } from '@testing-library/react-native'

import type { DiseaseMap, DiseaseMapPeriod } from '@/api/diseaseMap'
import { ApiError, NetworkError } from '@/api/errors'

import { useDiseaseMap } from './useDiseaseMap'

const mockGet = jest.fn()
jest.mock('@/services', () => ({
  diseaseMapCache: { get: (...a: unknown[]) => mockGet(...a) },
}))

const mapOf = (disease: string | null): DiseaseMap =>
  ({
    level: 'region',
    period: '7d',
    from: '2026-11-22T00:00:00Z',
    to: '2026-11-29T00:00:00Z',
    generatedAt: '2026-11-29T00:00:00Z',
    minCases: 3,
    regions: [],
    diseases: disease ? [{ code: disease, name: disease, cases: 1 }] : [],
  }) as unknown as DiseaseMap

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type Props = { period: DiseaseMapPeriod; disease: string | null }

describe('useDiseaseMap', () => {
  beforeEach(() => mockGet.mockReset())

  it('loads the map and becomes ready', async () => {
    const held = deferred<DiseaseMap>()
    mockGet.mockReturnValue(held.promise)
    const { result } = await renderHook(() => useDiseaseMap({ period: '7d', disease: null }))
    expect(result.current.state.status).toBe('loading')
    await act(async () => held.resolve(mapOf(null)))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    expect(mockGet).toHaveBeenCalledWith({ period: '7d', disease: null }, undefined)
  })

  it('asks again for another disease and keeps the map while it is read', async () => {
    const first = mapOf(null)
    const second = deferred<DiseaseMap>()
    mockGet.mockResolvedValueOnce(first).mockReturnValueOnce(second.promise)
    const { result, rerender } = await renderHook<ReturnType<typeof useDiseaseMap>, Props>(
      (p) => useDiseaseMap(p),
      { initialProps: { period: '7d', disease: null } },
    )
    await waitFor(() => expect(result.current.state.status).toBe('ready'))

    await rerender({ period: '7d', disease: 'wheat__septoria' })
    expect(mockGet).toHaveBeenLastCalledWith(
      { period: '7d', disease: 'wheat__septoria' },
      undefined,
    )
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ status: 'ready', refreshing: true, map: first }),
    )

    const next = mapOf('wheat__septoria')
    await act(async () => second.resolve(next))
    expect(result.current.state).toMatchObject({ status: 'ready', refreshing: false, map: next })
  })

  it('drops a late answer of an older filter', async () => {
    const old = deferred<DiseaseMap>()
    const fresh = mapOf('wheat__septoria')
    mockGet.mockReturnValueOnce(old.promise).mockResolvedValueOnce(fresh)
    const { result, rerender } = await renderHook<ReturnType<typeof useDiseaseMap>, Props>(
      (p) => useDiseaseMap(p),
      { initialProps: { period: '7d', disease: null } },
    )
    await rerender({ period: '7d', disease: 'wheat__septoria' })
    await waitFor(() => expect(result.current.state).toMatchObject({ map: fresh }))

    await act(async () => old.resolve(mapOf(null)))
    expect(result.current.state).toMatchObject({ status: 'ready', map: fresh })
  })

  it('reports why the first load failed', async () => {
    mockGet.mockRejectedValue(new NetworkError())
    const { result } = await renderHook(() => useDiseaseMap({ period: '7d', disease: null }))
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'error', reason: 'network' }),
    )
  })

  it('keeps the map when a refresh fails', async () => {
    const first = mapOf(null)
    mockGet
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new ApiError(429, 'rate_limited', 'Too many requests'))
    const { result, rerender } = await renderHook<ReturnType<typeof useDiseaseMap>, Props>(
      (p) => useDiseaseMap(p),
      { initialProps: { period: '7d', disease: null } },
    )
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    await rerender({ period: '30d', disease: null })
    await waitFor(() =>
      expect(result.current.state).toMatchObject({
        status: 'ready',
        map: first,
        refreshing: false,
        failed: 'rateLimited',
      }),
    )
  })

  it('does not show an old failure when the filter comes back while it is read again', async () => {
    const first = mapOf(null)
    const again = deferred<DiseaseMap>()
    mockGet
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new NetworkError())
      .mockReturnValueOnce(new Promise<DiseaseMap>(() => undefined))
      .mockReturnValueOnce(again.promise)
    const { result, rerender } = await renderHook<ReturnType<typeof useDiseaseMap>, Props>(
      (p) => useDiseaseMap(p),
      { initialProps: { period: '7d', disease: null } },
    )
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    await rerender({ period: '30d', disease: null })
    await waitFor(() => expect(result.current.state).toMatchObject({ failed: 'network' }))
    await rerender({ period: '7d', disease: 'wheat__septoria' })
    await rerender({ period: '30d', disease: null })
    expect(result.current.state).toMatchObject({ status: 'ready', refreshing: true, failed: null })
  })

  it('skips the kept answer on reload', async () => {
    mockGet.mockResolvedValue(mapOf(null))
    const { result } = await renderHook(() => useDiseaseMap({ period: '7d', disease: null }))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))

    await act(async () => result.current.reload())
    expect(mockGet).toHaveBeenLastCalledWith({ period: '7d', disease: null }, { force: true })
  })
})
