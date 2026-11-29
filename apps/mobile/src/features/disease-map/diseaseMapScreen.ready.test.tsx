import { fireEvent, render, screen } from '@testing-library/react-native'

import { initI18n } from '@/i18n'

import { DiseaseMapScreen } from './DiseaseMapScreen'
import type { DiseaseMapState } from './useDiseaseMap'

const mockBack = jest.fn()
const mockReload = jest.fn()
const mockUse = jest.fn()
let mockState: DiseaseMapState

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
jest.mock('@/features/access/featureAccess', () => ({ isFeatureEnabled: () => true }))
jest.mock('@/services', () => ({
  useProfile: (select: (s: unknown) => unknown) =>
    select({ me: null, phase: 'ready', load: () => undefined }),
}))
jest.mock('./DiseaseMap', () => ({ DiseaseMap: () => null }))
jest.mock('./useOutbreakAlert', () => ({ useOutbreakAlert: () => ({ alerts: [] }) }))
jest.mock('./useDiseaseMap', () => ({
  useDiseaseMap: (filters: unknown) => {
    mockUse(filters)
    return { state: mockState, reload: mockReload }
  },
}))

function ready(over: Partial<Extract<DiseaseMapState, { status: 'ready' }>> = {}): DiseaseMapState {
  return {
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
    ...over,
  }
}

function lastFilters() {
  return mockUse.mock.calls[mockUse.mock.calls.length - 1][0]
}

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  mockState = ready()
  mockUse.mockReset()
  mockBack.mockReset()
  mockReload.mockReset()
})

describe('DiseaseMapScreen filters', () => {
  it('starts with all diseases for 7 days', async () => {
    await render(<DiseaseMapScreen />)
    expect(lastFilters()).toEqual({ period: '7d', disease: null })
    expect(screen.getByText('All diseases')).toBeTruthy()
    expect(screen.getByText('7 days')).toBeTruthy()
  })

  it('tells a screen reader that the period chip switches the period', async () => {
    await render(<DiseaseMapScreen />)
    expect(screen.getByRole('button', { name: '7 days' }).props.accessibilityHint).toBe(
      'Switches the period between 7 and 30 days',
    )
  })

  it('passes the chosen disease to the map and puts its chip first', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Late blight'))
    expect(lastFilters()).toEqual({ period: '7d', disease: 'potato__late_blight' })
    expect(screen.getAllByText('Late blight')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Late blight', selected: true })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'All diseases', selected: false })).toBeTruthy()
  })

  it('clears the disease with "All diseases"', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Septoria'))
    await fireEvent.press(screen.getByText('All diseases'))
    expect(lastFilters()).toEqual({ period: '7d', disease: null })
  })

  it('switches the period between 7 and 30 days', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('7 days'))
    expect(lastFilters()).toEqual({ period: '30d', disease: null })
    await fireEvent.press(screen.getByText('30 days'))
    expect(lastFilters()).toEqual({ period: '7d', disease: null })
  })

  it('keeps the chosen disease as a chip when the new answer does not list it', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByText('Septoria'))
    mockState = ready({ map: { diseases: [], regions: [] } as never })
    await fireEvent.press(screen.getByText('7 days'))
    expect(screen.getByText('Septoria')).toBeTruthy()
  })

  it('offers to retry when the refresh failed', async () => {
    mockState = ready({ failed: 'network' })
    await render(<DiseaseMapScreen />)
    expect(screen.getByText('No connection to the server. Check your internet')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(mockReload).toHaveBeenCalledTimes(1)
  })

  it('goes back from the header', async () => {
    await render(<DiseaseMapScreen />)
    await fireEvent.press(screen.getByLabelText('Back'))
    expect(mockBack).toHaveBeenCalledTimes(1)
  })
})
