import { render, screen } from '@testing-library/react-native'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { initI18n } from '@/i18n'

import { DiseaseMapScreen } from './DiseaseMapScreen'
import type { DiseaseMapState } from './useDiseaseMap'

const mockUse = jest.fn()
const mockMap = jest.fn()
let mockOpened: DiseaseAlert | null
let mockMissing: boolean
let mockAlerts: DiseaseAlert[]

jest.mock('@/lib/storage', () => ({
  storage: { getString: () => undefined, set: () => undefined, remove: () => undefined },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => ({ alertId: 'a2' }),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/features/access/featureAccess', () => ({ isFeatureEnabled: () => true }))
jest.mock('@/services', () => ({
  useProfile: (select: (s: unknown) => unknown) =>
    select({ me: null, phase: 'ready', load: () => undefined }),
}))
jest.mock('./DiseaseMap', () => ({
  DiseaseMap: (props: unknown) => {
    mockMap(props)
    return null
  },
}))
jest.mock('./useOutbreakAlert', () => ({
  useOutbreakAlert: () => ({ alerts: mockAlerts, opened: mockOpened, openedMissing: mockMissing }),
}))
jest.mock('./useDiseaseMap', () => ({
  useDiseaseMap: (filters: unknown) => {
    mockUse(filters)
    return { state: mockState, reload: jest.fn() }
  },
}))

let mockState: DiseaseMapState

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

function lastFilters() {
  return mockUse.mock.calls[mockUse.mock.calls.length - 1][0]
}

function lastFocus() {
  return mockMap.mock.calls[mockMap.mock.calls.length - 1][0].focus
}

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  mockUse.mockReset()
  mockMap.mockReset()
  mockOpened = null
  mockMissing = false
  mockAlerts = []
  mockState = {
    status: 'ready',
    refreshing: false,
    failed: null,
    map: {
      level: 'region',
      period: '30d',
      minCases: 3,
      regions: [],
      diseases: [{ code: 'wheat__septoria', name: 'Septoria' }],
    } as never,
  }
})

describe('DiseaseMapScreen opened from an alert', () => {
  it('filters by the disease of the alert for a week and flies to its region', async () => {
    mockOpened = alertOf({
      id: 'a2',
      diseaseCode: 'potato__late_blight',
      diseaseName: 'Late blight',
      regionId: 7,
      regionName: 'Akmola Region',
      cases: 9,
    })
    mockAlerts = [alertOf({ id: 'a1' }), mockOpened]
    await render(<DiseaseMapScreen />)
    expect(lastFilters()).toEqual({ period: '7d', disease: 'potato__late_blight' })
    expect(lastFocus()).toEqual({ regionId: 7 })
  })

  it('starts the camera at the center of the region of the alert', async () => {
    mockOpened = alertOf({ id: 'a2', regionId: 7 })
    mockAlerts = [mockOpened]
    mockState = {
      ...mockState,
      map: {
        ...(mockState as { map: object }).map,
        regions: [
          { regionId: 3, latitude: 43.2, longitude: 76.9 },
          { regionId: 7, latitude: 51.1, longitude: 71.4 },
        ],
      },
    } as never
    await render(<DiseaseMapScreen />)
    const props = mockMap.mock.calls[mockMap.mock.calls.length - 1][0]
    expect(props.initial).toEqual({ center: { latitude: 51.1, longitude: 71.4 }, zoom: 6 })
  })

  it('shows the opened alert in the banner, not the first one of the list', async () => {
    mockOpened = alertOf({
      id: 'a2',
      diseaseCode: 'potato__late_blight',
      diseaseName: 'Late blight',
      regionName: 'Akmola Region',
      cases: 9,
    })
    mockAlerts = [alertOf({ id: 'a1' }), mockOpened]
    await render(<DiseaseMapScreen />)
    expect(screen.getByText(/Late blight · Akmola Region · 9/)).toBeTruthy()
    expect(screen.queryByText(/Septoria · Almaty Region/)).toBeNull()
  })

  it('says the alert is gone and leaves the filters as they were', async () => {
    mockMissing = true
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('The alert is no longer available')).toBeTruthy()
    expect(lastFilters()).toEqual({ period: '7d', disease: null })
    expect(lastFocus()).toBeNull()
  })
})
