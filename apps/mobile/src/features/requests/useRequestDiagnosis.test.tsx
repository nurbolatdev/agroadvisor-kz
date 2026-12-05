import { renderHook, waitFor } from '@testing-library/react-native'

import type { DiagnosisResult } from '@/api/diagnosis'

import { requestDiagnoses } from '@/services'

import { useRequestDiagnosis } from './useRequestDiagnosis'

const mockDiagnosis = jest.fn()
jest.mock('@/services', () => ({
  requestDiagnoses: jest
    .requireActual('./diagnosisCache')
    .createDiagnosisCache((id: string) => mockDiagnosis(id)),
}))

const diagnosis = { id: 'd1' } as unknown as DiagnosisResult

beforeEach(() => {
  mockDiagnosis.mockReset()
  requestDiagnoses.reset()
})

describe('useRequestDiagnosis', () => {
  it('sends one request when the list is read again while the first is on its way', async () => {
    let finish: (value: DiagnosisResult) => void = () => undefined
    mockDiagnosis.mockReturnValue(new Promise<DiagnosisResult>((resolve) => (finish = resolve)))
    const { result, rerender } = await renderHook(
      ({ stamp }: { stamp: number }) => useRequestDiagnosis('c1', true, stamp),
      { initialProps: { stamp: 1 } },
    )
    await rerender({ stamp: 2 })
    await rerender({ stamp: 3 })
    finish(diagnosis)

    await waitFor(() => expect(result.current).toEqual(diagnosis))
    expect(mockDiagnosis).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when the list is read again after a success', async () => {
    mockDiagnosis.mockResolvedValue(diagnosis)
    const { result, rerender } = await renderHook(
      ({ stamp }: { stamp: number }) => useRequestDiagnosis('c1', true, stamp),
      { initialProps: { stamp: 1 } },
    )
    await waitFor(() => expect(result.current).toEqual(diagnosis))
    await rerender({ stamp: 2 })

    expect(mockDiagnosis).toHaveBeenCalledTimes(1)
  })

  it('asks nothing for a request without a diagnosis', async () => {
    const { result } = await renderHook(() => useRequestDiagnosis('c1', false))

    expect(result.current).toBeNull()
    expect(mockDiagnosis).not.toHaveBeenCalled()
  })
})
