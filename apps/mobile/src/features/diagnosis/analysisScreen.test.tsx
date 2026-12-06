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

// what the navigation was told to call when the screen has been removed (the Back button, the swipe)
const mockRemoveListeners = new Set<() => void>()
const mockUnsubscribes: (() => void)[] = []
const mockNavigation = {
  addListener: jest.fn((event: string, listener: () => void) => {
    if (event === 'removed') mockRemoveListeners.add(listener)
    const unsubscribe = () => void mockRemoveListeners.delete(listener)
    mockUnsubscribes.push(unsubscribe)
    return unsubscribe
  }),
}
const leaveByBack = () => mockRemoveListeners.forEach((listener) => listener())

jest.mock('expo-router', () => {
  const { Text } = require('react-native')
  return {
    useNavigation: () => mockNavigation,
    useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
    Redirect: ({ href }: { href: string }) => <Text>{`redirect to ${href}`}</Text>,
  }
})
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/services', () => {
  const state = () => ({
    ...mockState,
    analyze: mockAnalyze,
    retry: jest.fn(),
    cancel: mockCancel,
    reset: mockReset,
  })
  // a hook for the screen, and `getState` for what is read after the screen is gone
  const useDiagnosis = Object.assign((select: (s: object) => unknown) => select(state()), {
    getState: state,
  })
  return { useDiagnosis }
})

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
  calls.length = 0
  mockRemoveListeners.clear()
  mockUnsubscribes.length = 0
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

  describe('leaving by the system Back button or the swipe', () => {
    it.each(['preparing', 'sending'])('closes the request while it is %s', async (phase) => {
      mockState.phase = phase
      await render(<AnalysisScreen />)

      leaveByBack()

      expect(mockCancel).toHaveBeenCalledTimes(1)
    })

    it.each(['done', 'failed'])('leaves the work alone when it is %s', async (phase) => {
      mockState.phase = phase
      await render(<AnalysisScreen />)

      leaveByBack()

      expect(mockCancel).not.toHaveBeenCalled()
    })

    it('lets go of the listener one microtask after the screen unmounted, not at once', async () => {
      // The event of a removed screen may come after the effect cleanup, so the cleanup must not unsubscribe
      // synchronously: it hands the unsubscribe function to queueMicrotask.
      const deferred: (() => void)[] = []
      const realQueue = globalThis.queueMicrotask.bind(globalThis)
      const queue = jest.spyOn(globalThis, 'queueMicrotask').mockImplementation((task) => {
        // only what the screen defers is held back; React and the test tools keep their own microtasks
        if (mockUnsubscribes.includes(task)) deferred.push(task)
        else realQueue(task)
      })
      try {
        const view = await render(<AnalysisScreen />)
        await view.unmount()

        expect(mockRemoveListeners.size).toBe(1) // still listening: nothing let go yet
        expect(deferred).toHaveLength(1)
        leaveByBack() // the late event still reaches the screen's listener
        expect(mockCancel).toHaveBeenCalledTimes(1)

        deferred[0]()
        expect(mockRemoveListeners.size).toBe(0)
      } finally {
        queue.mockRestore()
      }
    })
  })
})
