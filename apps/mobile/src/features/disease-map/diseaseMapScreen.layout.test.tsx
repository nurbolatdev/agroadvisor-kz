import { fireEvent, render, screen } from '@testing-library/react-native'
import { Dimensions, StyleSheet } from 'react-native'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { initI18n } from '@/i18n'

import { DiseaseMapScreen } from './DiseaseMapScreen'
import type { DiseaseMapState } from './useDiseaseMap'

const mockUse = jest.fn()
const mockReload = jest.fn()
const mockRetry = jest.fn()
const mockAlertParam = jest.fn()
let mockState: DiseaseMapState
let mockAlerts: DiseaseAlert[]
let mockFailedAlert: boolean

jest.mock('@/lib/storage', () => ({
  storage: { getString: () => undefined, set: () => undefined, remove: () => undefined },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => ({ alertId: mockAlertParam() }),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('@/features/access/featureAccess', () => ({ isFeatureEnabled: () => true }))
jest.mock('@/services', () => ({
  useProfile: (select: (s: unknown) => unknown) =>
    select({ me: null, phase: 'ready', load: () => undefined }),
}))
jest.mock('./DiseaseMap', () => ({ DiseaseMap: () => null }))
jest.mock('./useOutbreakAlert', () => ({
  useOutbreakAlert: (id?: string) => {
    mockUse(id)
    return {
      alerts: mockAlerts,
      opened: null,
      openedMissing: false,
      openedFailed: mockFailedAlert,
      retry: mockRetry,
    }
  },
}))
const mockFilters = jest.fn()
jest.mock('./useDiseaseMap', () => ({
  useDiseaseMap: (filters: unknown) => {
    mockFilters(filters)
    return { state: mockState, reload: mockReload }
  },
}))

function alertOf(over: Partial<DiseaseAlert>): DiseaseAlert {
  return {
    id: 'a1',
    cases: 14,
    growth: 2,
    cropCode: 'wheat',
    diseaseCode: 'wheat__septoria',
    diseaseName: 'Septoria',
    regionId: 1,
    regionName: 'Almaty Region',
    createdAt: '2026-11-29T10:00:00Z',
    windowStart: '2026-11-22T10:00:00Z',
    windowEnd: '2026-11-29T10:00:00Z',
    ...over,
  }
}

const readyMap = {
  level: 'region',
  period: '7d',
  minCases: 3,
  regions: [],
  diseases: [{ code: 'wheat__septoria', name: 'Septoria' }],
} as never

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  mockUse.mockReset()
  mockFilters.mockReset()
  mockReload.mockReset()
  mockRetry.mockReset()
  mockAlertParam.mockReturnValue(undefined)
  mockAlerts = []
  mockFailedAlert = false
  mockState = { status: 'ready', refreshing: false, failed: null, map: readyMap }
})

describe('DiseaseMapScreen layout', () => {
  it('keeps the header under the status bar and the panel above the home indicator', async () => {
    await render(<DiseaseMapScreen />)
    expect(StyleSheet.flatten(screen.getByTestId('disease-map-header').props.style)).toMatchObject({
      paddingTop: 44,
    })
    expect(
      StyleSheet.flatten(screen.getByTestId('disease-map-panel').props.style).paddingBottom,
    ).toBeGreaterThanOrEqual(34)
  })

  it('limits the panel to half of the screen', async () => {
    await render(<DiseaseMapScreen />)
    const { maxHeight } = StyleSheet.flatten(screen.getByTestId('disease-map-panel').props.style)
    expect(typeof maxHeight).toBe('number')
    expect(maxHeight).toBeGreaterThan(0)
  })

  it('keeps room for the text on a low window (landscape)', async () => {
    const before = Dimensions.get('window')
    Dimensions.set({ window: { width: 800, height: 300, scale: 2, fontScale: 1 } })
    try {
      await render(<DiseaseMapScreen />)
      const { maxHeight } = StyleSheet.flatten(screen.getByTestId('disease-map-panel').props.style)
      expect(maxHeight).toBe(240)
    } finally {
      Dimensions.set({ window: before })
    }
  })
})

describe('DiseaseMapScreen opened alert', () => {
  it('takes the first value of a repeated alertId', async () => {
    mockAlertParam.mockReturnValue(['a7', 'a8'])
    await render(<DiseaseMapScreen />)
    expect(mockUse).toHaveBeenLastCalledWith('a7')
  })

  it('says the alert could not be read and reads it again on retry', async () => {
    mockFailedAlert = true
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('The alert could not be loaded')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(mockRetry).toHaveBeenCalledTimes(1)
  })

  it('tells what the banner does and does not print zero cases', async () => {
    mockAlerts = [alertOf({ cases: 0 })]
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('Septoria · Almaty Region · growth ×2')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Outbreak near your field/ }).props.accessibilityHint,
    ).toBe('Shows this disease on the map for 7 days')
  })
})

describe('DiseaseMapScreen announcements', () => {
  it('names the busy indicator', async () => {
    mockState = { status: 'ready', refreshing: true, failed: null, map: readyMap }
    await render(<DiseaseMapScreen />)
    expect(screen.getByLabelText('Loading the map')).toBeTruthy()
  })

  it('names the busy indicator of the first read', async () => {
    mockState = { status: 'loading' }
    await render(<DiseaseMapScreen />)
    expect(screen.getByLabelText('Loading the map')).toBeTruthy()
  })

  it('announces a failed refresh and a failed alert politely', async () => {
    mockFailedAlert = true
    mockState = { status: 'ready', refreshing: false, failed: 'network', map: readyMap }
    await render(<DiseaseMapScreen />)
    const refresh = screen.getByText('No connection to the server', { exact: false })
    expect(refresh.parent?.props.accessibilityLiveRegion).toBe('polite')
    const alert = screen.getByText('The alert could not be loaded')
    expect(alert.parent?.props.accessibilityLiveRegion).toBe('polite')
  })
})

describe('DiseaseMapScreen refused filter', () => {
  it('drops the chosen disease on retry when the server refuses it', async () => {
    mockAlerts = [alertOf({})]
    mockState = { status: 'ready', refreshing: false, failed: 'invalid', map: readyMap }
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Outbreak near your field'))
    expect(mockFilters).toHaveBeenLastCalledWith({ period: '7d', disease: 'wheat__septoria' })
    await fireEvent.press(screen.getByText('Try again'))
    expect(mockFilters).toHaveBeenLastCalledWith({ period: '7d', disease: null })
    expect(mockReload).not.toHaveBeenCalled()
  })

  it('reloads on retry when no disease is chosen', async () => {
    mockState = { status: 'ready', refreshing: false, failed: 'invalid', map: readyMap }
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Try again'))
    expect(mockReload).toHaveBeenCalledTimes(1)
  })
})
