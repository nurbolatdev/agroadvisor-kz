import { act, renderHook, waitFor } from '@testing-library/react-native'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { ApiError, NetworkError } from '@/api/errors'

import { useOutbreakAlert } from './useOutbreakAlert'

const mockAlerts = jest.fn()
const mockAlert = jest.fn()
jest.mock('@/services', () => ({
  diseaseMapApi: {
    alerts: (...a: unknown[]) => mockAlerts(...a),
    alert: (...a: unknown[]) => mockAlert(...a),
  },
}))

const alertOf = (id: string): DiseaseAlert =>
  ({ id, diseaseCode: 'wheat__septoria' }) as unknown as DiseaseAlert

describe('useOutbreakAlert', () => {
  beforeEach(() => {
    mockAlerts.mockReset()
    mockAlert.mockReset()
  })

  it('reads only the list without an alert id', async () => {
    mockAlerts.mockResolvedValue([alertOf('a1')])
    const { result } = await renderHook(() => useOutbreakAlert())
    await waitFor(() => expect(result.current.alerts).toHaveLength(1))
    expect(mockAlerts).toHaveBeenCalledTimes(1)
    expect(mockAlert).not.toHaveBeenCalled()
    expect(result.current.opened).toBeNull()
    expect(result.current.openedMissing).toBe(false)
  })

  it('reads the opened alert too', async () => {
    mockAlerts.mockResolvedValue([alertOf('a1')])
    mockAlert.mockResolvedValue(alertOf('a2'))
    const { result } = await renderHook(() => useOutbreakAlert('a2'))
    await waitFor(() => expect(result.current.opened?.id).toBe('a2'))
    expect(mockAlert).toHaveBeenCalledWith('a2')
    expect(result.current.alerts).toHaveLength(1)
  })

  it('reports a missing alert on 404', async () => {
    mockAlerts.mockResolvedValue([])
    mockAlert.mockRejectedValue(new ApiError(404, 'alert_not_found', 'gone'))
    const { result } = await renderHook(() => useOutbreakAlert('x'))
    await waitFor(() => expect(result.current.openedMissing).toBe(true))
    expect(result.current.opened).toBeNull()
  })

  it('reports a missing alert on 400 too', async () => {
    mockAlerts.mockResolvedValue([])
    mockAlert.mockRejectedValue(new ApiError(400, 'bad_request', 'bad id'))
    const { result } = await renderHook(() => useOutbreakAlert('not-a-uuid'))
    await waitFor(() => expect(result.current.openedMissing).toBe(true))
    expect(result.current.openedFailed).toBe(false)
  })

  it('reports a failed read of the opened alert apart from a missing one', async () => {
    mockAlerts.mockResolvedValue([])
    mockAlert.mockRejectedValue(new NetworkError())
    const { result } = await renderHook(() => useOutbreakAlert('x'))
    await waitFor(() => expect(result.current.openedFailed).toBe(true))
    expect(result.current.opened).toBeNull()
    expect(result.current.openedMissing).toBe(false)
  })

  it('reads the list and the alert again on retry', async () => {
    mockAlerts.mockResolvedValue([])
    mockAlert.mockRejectedValueOnce(new ApiError(503, 'unavailable', 'down'))
    mockAlert.mockResolvedValue(alertOf('x'))
    const { result } = await renderHook(() => useOutbreakAlert('x'))
    await waitFor(() => expect(result.current.openedFailed).toBe(true))
    await act(async () => result.current.retry())
    await waitFor(() => expect(result.current.opened?.id).toBe('x'))
    expect(result.current.openedFailed).toBe(false)
    expect(mockAlerts).toHaveBeenCalledTimes(2)
    expect(mockAlert).toHaveBeenCalledTimes(2)
  })

  it('gives an empty list when the alerts fail', async () => {
    mockAlerts.mockRejectedValue(new NetworkError())
    const { result } = await renderHook(() => useOutbreakAlert())
    await waitFor(() => expect(mockAlerts).toHaveBeenCalled())
    expect(result.current.alerts).toEqual([])
  })

  it('ignores answers after unmount', async () => {
    let resolve!: (list: DiseaseAlert[]) => void
    mockAlerts.mockReturnValue(new Promise<DiseaseAlert[]>((r) => (resolve = r)))
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { unmount } = await renderHook(() => useOutbreakAlert())
    await unmount()
    resolve([alertOf('a1')])
    await Promise.resolve()
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})
