import { fireEvent, render, screen } from '@testing-library/react-native'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { initI18n } from '@/i18n'

import { DiseaseMapScreen } from './DiseaseMapScreen'
import type { DiseaseMapState } from './useDiseaseMap'

const mockPush = jest.fn()
const mockUse = jest.fn()
let mockState: DiseaseMapState
let mockAlerts: DiseaseAlert[]

jest.mock('@/lib/storage', () => ({
  storage: { getString: () => undefined, set: () => undefined, remove: () => undefined },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => ({}),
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
  DiseaseMap: ({
    regions,
    onSelect,
  }: {
    regions: { regionId: number }[]
    onSelect: (id: number) => void
  }) => {
    const { Text } = require('react-native')
    return regions.map((region) => (
      <Text key={region.regionId} onPress={() => onSelect(region.regionId)}>
        {`pick-${region.regionId}`}
      </Text>
    ))
  },
}))
jest.mock('./useOutbreakAlert', () => ({ useOutbreakAlert: () => ({ alerts: mockAlerts }) }))
jest.mock('./useDiseaseMap', () => ({
  useDiseaseMap: (filters: unknown) => {
    mockUse(filters)
    return { state: mockState, reload: jest.fn() }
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

function regionOf(over: Record<string, unknown>) {
  return {
    regionId: 1,
    code: 'KZ-ALM',
    name: 'Almaty Region',
    latitude: 45,
    longitude: 78,
    level: 'high',
    cases: 14,
    confirmedCases: 4,
    growth: 2,
    outbreak: true,
    topDisease: { code: 'wheat__septoria', name: 'Septoria' },
    ...over,
  }
}

function withRegions(regions: unknown[]) {
  if (mockState.status !== 'ready') throw new Error('not ready')
  mockState = { ...mockState, map: { ...mockState.map, regions } as never }
}

function lastFilters() {
  return mockUse.mock.calls[mockUse.mock.calls.length - 1][0]
}

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  mockAlerts = []
  mockPush.mockReset()
  mockUse.mockReset()
  mockState = {
    status: 'ready',
    refreshing: false,
    failed: null,
    map: {
      level: 'region',
      period: '7d',
      minCases: 3,
      regions: [],
      diseases: [
        { code: 'wheat__septoria', name: 'Septoria' },
        { code: 'potato__late_blight', name: 'Late blight' },
      ],
    } as never,
  }
})

describe('DiseaseMapScreen panel', () => {
  it('shows the legend and no banner or buttons without alerts and disease', async () => {
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('not enough data')).toBeTruthy()
    expect(screen.getByText('high')).toBeTruthy()
    expect(screen.queryByText('Outbreak near your field')).toBeNull()
    expect(screen.queryByText('Prevention')).toBeNull()
  })

  it('shows the banner of the newest alert with the growth', async () => {
    mockAlerts = [alertOf({})]
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('Outbreak near your field')).toBeTruthy()
    expect(
      screen.getByText('Septoria · Almaty Region · 14 cases in a week · growth ×2'),
    ).toBeTruthy()
  })

  it('leaves the growth out when it is unknown', async () => {
    mockAlerts = [alertOf({ growth: null })]
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('Septoria · Almaty Region · 14 cases in a week')).toBeTruthy()
  })

  it('shows the banner of the chosen disease only', async () => {
    mockAlerts = [
      alertOf({}),
      alertOf({
        id: 'a2',
        diseaseCode: 'potato__late_blight',
        diseaseName: 'Late blight',
        cases: 5,
      }),
    ]
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getAllByText('Late blight')[0])
    expect(
      screen.getByText('Late blight · Almaty Region · 5 cases in a week · growth ×2'),
    ).toBeTruthy()
  })

  it('filters the map by the disease of the alert when the banner is touched', async () => {
    mockAlerts = [alertOf({})]
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Outbreak near your field'))
    expect(lastFilters()).toEqual({ period: '7d', disease: 'wheat__septoria' })
  })

  it('shows the summary of the chosen region', async () => {
    withRegions([regionOf({})])
    await render(<DiseaseMapScreen />)
    expect(screen.queryByText(/Almaty Region: high/)).toBeNull()
    await fireEvent.press(screen.getByText('pick-1'))
    expect(
      screen.getByText(
        'Almaty Region: high, 14 farmers, confirmed by an expert: 4, most often: Septoria',
      ),
    ).toBeTruthy()
  })

  it.each([[undefined], [null]])(
    'leaves the experts and the top disease out when they are %s',
    async (top) => {
      withRegions([regionOf({ confirmedCases: null, topDisease: top })])
      await render(<DiseaseMapScreen />)
      await fireEvent.press(screen.getByText('pick-1'))
      expect(screen.getByText('Almaty Region: high, 14 farmers')).toBeTruthy()
    },
  )

  it('explains a hidden region with the threshold', async () => {
    withRegions([
      regionOf({ cases: null, confirmedCases: null, level: 'none', outbreak: false }),
      regionOf({ regionId: 2, name: 'Zhambyl Region' }),
    ])
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('pick-1'))
    expect(
      screen.getByText('Almaty Region: shown once at least 3 farmers mark a disease'),
    ).toBeTruthy()
  })

  it('shows the hint without a choice when every region is hidden', async () => {
    withRegions([
      regionOf({ cases: null, level: 'none', outbreak: false }),
      regionOf({ regionId: 2, cases: null, level: 'none', outbreak: false }),
    ])
    await render(<DiseaseMapScreen />)
    expect(
      screen.getByText('Too little data: a region shows once at least 3 farmers mark a disease'),
    ).toBeTruthy()
  })

  it('opens the top disease of the chosen region when no disease is filtered', async () => {
    withRegions([regionOf({ topDisease: { code: 'potato__late_blight', name: 'Late blight' } })])
    await render(<DiseaseMapScreen />)
    expect(screen.queryByText('Prevention')).toBeNull()
    await fireEvent.press(screen.getByText('pick-1'))
    await fireEvent.press(screen.getByText('Prevention'))
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/catalog/[code]',
      params: { code: 'potato__late_blight', section: 'prevention' },
    })
  })

  it('opens the catalogue and its prevention for the chosen disease', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Septoria'))
    await fireEvent.press(screen.getByText('About the disease'))
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/catalog/[code]',
      params: { code: 'wheat__septoria' },
    })
    await fireEvent.press(screen.getByText('Prevention'))
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/catalog/[code]',
      params: { code: 'wheat__septoria', section: 'prevention' },
    })
  })
})
