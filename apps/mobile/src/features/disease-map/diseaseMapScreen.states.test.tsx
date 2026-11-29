import { fireEvent, render, screen } from '@testing-library/react-native'

import type { MapRegion } from '@/api/diseaseMap'
import { initI18n } from '@/i18n'

import { DiseaseMapScreen } from './DiseaseMapScreen'
import { COUNTRY_CENTER, COUNTRY_ZOOM, REGION_ZOOM } from './helpers'
import type { DiseaseMapState } from './useDiseaseMap'

const mockBack = jest.fn()
const mockReload = jest.fn()
const mockLoad = jest.fn()
let mockState: DiseaseMapState = { status: 'loading' }
let mockEnabled = true
let mockProfile = { me: { regionId: 2 } as { regionId: number } | null, phase: 'ready' }
let mockInitial: unknown = null

jest.mock('@/lib/storage', () => ({
  storage: { getString: () => undefined, set: () => undefined, remove: () => undefined },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({}),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/features/access/featureAccess', () => ({ isFeatureEnabled: () => mockEnabled }))
jest.mock('@/services', () => ({
  useProfile: (select: (s: unknown) => unknown) => select({ ...mockProfile, load: mockLoad }),
}))
jest.mock('./DiseaseMap', () => {
  const { Text } = require('react-native')
  return {
    DiseaseMap: ({ regions, initial }: { regions: unknown[]; initial: unknown }) => {
      mockInitial = initial
      return <Text>{`map:${regions.length}`}</Text>
    },
  }
})
jest.mock('./useOutbreakAlert', () => ({ useOutbreakAlert: () => ({ alerts: [] }) }))
jest.mock('./useDiseaseMap', () => ({
  useDiseaseMap: () => ({ state: mockState, reload: mockReload }),
}))

function region(regionId: number, latitude: number, longitude: number): MapRegion {
  return {
    regionId,
    code: `r${regionId}`,
    name: `Region ${regionId}`,
    latitude,
    longitude,
    level: 'none',
    cases: null,
    confirmedCases: null,
    growth: null,
    outbreak: false,
    topDisease: null,
  } as MapRegion
}

function ready(): DiseaseMapState {
  return {
    status: 'ready',
    refreshing: false,
    failed: null,
    map: {
      level: 'region',
      period: '7d',
      minCases: 3,
      regions: [region(1, 43.2, 76.9), region(2, 50.3, 66.9)],
      diseases: [],
    } as never,
  }
}

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  mockState = { status: 'loading' }
  mockEnabled = true
  mockProfile = { me: { regionId: 2 }, phase: 'ready' }
  mockInitial = null
  mockBack.mockReset()
  mockReload.mockReset()
  mockLoad.mockReset()
})

describe('DiseaseMapScreen states', () => {
  it('shows a busy indicator while the map is being read', async () => {
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('Disease map')).toBeTruthy()
    expect(screen.queryByText(/map:/)).toBeNull()
  })

  it('asks for the profile once', async () => {
    await render(<DiseaseMapScreen />)
    expect(mockLoad).toHaveBeenCalledTimes(1)
  })

  it('offers to retry when the map did not load', async () => {
    mockState = { status: 'error', reason: 'network' }
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('No connection to the server. Check your internet')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(mockReload).toHaveBeenCalledTimes(1)
  })

  it('says the request limit is reached', async () => {
    mockState = { status: 'error', reason: 'rateLimited' }
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('Too many requests. Wait a minute')).toBeTruthy()
  })

  it('says the section is not available when the server refuses it', async () => {
    mockState = { status: 'error', reason: 'forbidden' }
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('This section is not available')).toBeTruthy()
  })

  it('says the section is not available when the flag is off', async () => {
    mockEnabled = false
    mockState = ready()
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('This section is not available')).toBeTruthy()
    expect(screen.queryByText(/map:/)).toBeNull()
  })

  it('waits for the profile before it shows the map', async () => {
    mockState = ready()
    mockProfile = { me: null, phase: 'loading' }
    await render(<DiseaseMapScreen />)
    expect(screen.queryByText(/map:/)).toBeNull()
  })

  it('starts the camera at the region of the profile', async () => {
    mockState = ready()
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('map:2')).toBeTruthy()
    expect(mockInitial).toEqual({
      center: { latitude: 50.3, longitude: 66.9 },
      zoom: REGION_ZOOM,
    })
  })

  it('starts the camera over the country when the profile has no region', async () => {
    mockState = ready()
    mockProfile = { me: null, phase: 'failed' }
    await render(<DiseaseMapScreen />)
    expect(mockInitial).toEqual({ center: COUNTRY_CENTER, zoom: COUNTRY_ZOOM })
  })

  it('goes back from the header', async () => {
    mockState = ready()
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByLabelText('Back'))
    expect(mockBack).toHaveBeenCalledTimes(1)
  })
})
