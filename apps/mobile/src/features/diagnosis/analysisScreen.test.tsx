import { fireEvent, render, screen } from '@testing-library/react-native'

import AnalysisScreen from '@/app/(app)/diagnosis/analysis'
import { initI18n } from '@/i18n'

const calls: string[] = []
const mockReplace = jest.fn((href: string) => calls.push(`replace ${href}`))
const mockCancel = jest.fn(() => calls.push('cancel'))
const mockReset = jest.fn(() => calls.push('reset'))
const mockAnalyze = jest.fn()
const mockState = {
  photo: { uri: 'file:///leaf.jpg', width: 100, height: 100 },
  phase: 'sending',
  result: null,
  failure: null,
  queued: [] as unknown[],
}

jest.mock('expo-router', () => {
  const { Text } = require('react-native')
  return {
    useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
    Redirect: ({ href }: { href: string }) => <Text>{`redirect to ${href}`}</Text>,
  }
})
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/services', () => ({
  useDiagnosis: (select: (s: object) => unknown) =>
    select({
      ...mockState,
      analyze: mockAnalyze,
      retry: jest.fn(),
      cancel: mockCancel,
      reset: mockReset,
    }),
}))

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
  calls.length = 0
  mockState.phase = 'sending'
})

describe('analysis screen', () => {
  it('Cancel leaves the screen, then closes the request (cancel, not reset)', async () => {
    await render(<AnalysisScreen />)

    await fireEvent.press(screen.getByText('Cancel'))

    expect(mockCancel).toHaveBeenCalledTimes(1)
    expect(mockReset).not.toHaveBeenCalled()
    // leave first: after the cancel there is no photo and the screen would redirect itself
    expect(calls).toEqual(['replace /diagnosis', 'cancel'])
  })
})
