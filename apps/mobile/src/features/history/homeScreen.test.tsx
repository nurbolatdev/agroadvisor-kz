import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import { NetworkError } from '@/api/errors'
import HomeScreen from '@/app/(app)/(tabs)/home'
import { initI18n } from '@/i18n'

const mockApi = { list: jest.fn(), get: jest.fn() }
const mockPush = jest.fn()
const mockReset = jest.fn()
const mockRemember = jest.fn()
const mockDiagnosis = { unseenResultIds: [] as string[], queued: [] as unknown[] }

// the bell has its own tests (features/notifications)
jest.mock('@/features/notifications/NotificationsBell', () => ({ NotificationsBell: () => null }))
jest.mock('expo-router', () => {
  const react = require('react')
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void) => react.useEffect(effect, []),
  }
})
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
// the fields of the farmer (the tips tile leads to the weather of the first one with a point)
const mockWeatherGet = jest.fn()
const fieldOf = (id: string, extra: object = {}) => ({
  id,
  name: `Field ${id}`,
  crop: 'wheat',
  area: 10,
  areaUnit: 'ha',
  ...extra,
})
const mockLoadFields = jest.fn()
const mockFields = { state: { status: 'loading' } as unknown }
jest.mock('@/features/fields/useFields', () => ({
  useFields: () => ({ state: mockFields.state, load: mockLoadFields }),
}))
// these flags are switched per test; the others keep their real values
const mockFlags = { shops: true, diseaseMap: true, weather: true, fields: true }
jest.mock('@/features/access/featureAccess', () => {
  const actual = jest.requireActual('@/features/access/featureAccess')
  return {
    ...actual,
    isFeatureEnabled: (feature: string) =>
      feature in mockFlags
        ? mockFlags[feature as keyof typeof mockFlags]
        : actual.isFeatureEnabled(feature),
  }
})
jest.mock('@/store/settings', () => ({
  useSettings: (select: (s: object) => unknown) =>
    select({ language: 'en', setLanguage: jest.fn() }),
}))
jest.mock('@/services', () => {
  const { createHistoryStore } = require('@/store/history')
  const useDiagnosis = (select: (s: object) => unknown) =>
    select({ ...mockDiagnosis, reset: mockReset })
  useDiagnosis.getState = () => ({ rememberResult: mockRemember })
  return {
    // looked up at call time: this factory runs when the screen is imported, before `mockApi` exists
    useHistory: createHistoryStore({
      api: {
        list: (...args: unknown[]) => mockApi.list(...args),
        get: (...args: unknown[]) => mockApi.get(...args),
      },
      pageSize: 10,
    }),
    useDiagnosis,
    // a farmer: the home screen shows his home, not the redirect of an agrochemist
    useProfile: (select: (s: object) => unknown) => select({ roles: ['farmer'] }),
    useSession: (select: (s: object) => unknown) =>
      select({ accessToken: 'tok', logout: jest.fn() }),
    diseaseCatalog: {
      list: () => Promise.resolve([{ code: 'tomato__late_blight', name: 'Late blight' }]),
    },
    // the weather card: by default the answer never comes, so no card
    weatherApi: { get: (...args: unknown[]) => mockWeatherGet(...args) },
  }
})

// eslint-disable-next-line import/first
import { useHistory } from '@/services'

beforeAll(() => {
  initI18n('en')
})

beforeEach(() => {
  jest.clearAllMocks()
  mockFields.state = { status: 'loading' }
  mockWeatherGet.mockReset().mockReturnValue(new Promise(() => {}))
  mockDiagnosis.unseenResultIds = []
  mockDiagnosis.queued = []
  useHistory.getState().reset()
})

function diagnosis(n: number): DiagnosisResult {
  const top1 = { code: 'tomato__late_blight', confidence: 0.87 }
  return {
    id: `d${n}`,
    crop: 'tomato',
    status: 'ok',
    top1,
    top3: [top1],
    detectedCrop: null,
    modelVersion: 'effnet-b0-v1',
    classesVersion: 1,
    placeholder: false,
    descriptionReady: true,
    photoUrl: `/api/diagnoses/d${n}/photo`,
    createdAt: '2026-11-04T10:05:00Z',
  }
}

describe('home screen', () => {
  it('has the green card of the design and starts a new diagnosis from a clean flow', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.getByText('Photograph the plant')).toBeTruthy()
    expect(screen.getByText('We will find the disease in 10 seconds')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Open camera' }))

    expect(mockReset).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/diagnosis')
  })

  it('has no language choice and no sign-out: they moved to the profile', async () => {
    mockApi.list.mockResolvedValue([diagnosis(1)])
    await render(<HomeScreen />)
    await screen.findByText('Late blight')

    expect(screen.queryByText('Language')).toBeNull()
    expect(screen.queryByText('Sign out')).toBeNull()
    for (const name of ['Русский', 'Қазақша', 'English']) {
      expect(screen.queryByText(name)).toBeNull()
    }
  })

  it('opens the catalog with its button, with nothing to reset', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Catalog' }))

    expect(mockPush).toHaveBeenCalledWith('/catalog')
    expect(mockReset).not.toHaveBeenCalled()
  })

  it('opens the shop map with its button when the flag is on', async () => {
    mockFlags.shops = true
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Shops' }))

    expect(mockPush).toHaveBeenCalledWith('/shops')
  })

  it('has no shop button when the flag is off', async () => {
    mockFlags.shops = false
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.queryByRole('button', { name: 'Shops' })).toBeNull()
    mockFlags.shops = true
  })

  it('opens the list of agrochemists and the calculator with their tiles', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Agrochemists' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Farm economics' }))

    expect(mockPush).toHaveBeenCalledWith('/agrochemists')
    expect(mockPush).toHaveBeenCalledWith('/calculator')
  })

  it('leads the tips to the fields while no field has a point on the map', async () => {
    mockFields.state = { status: 'ready', items: [fieldOf('f1')], failed: false }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Tips' }))

    expect(mockPush).toHaveBeenCalledWith('/fields')
  })

  it('leads the tips to the weather of the first field that has a point', async () => {
    mockFields.state = {
      status: 'ready',
      items: [fieldOf('f1'), fieldOf('f2', { location: { latitude: 51, longitude: 71 } })],
      failed: false,
    }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Tips' }))

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/weather', params: { fieldId: 'f2' } })
  })

  it('draws the weather card of the first field with a point and opens its weather', async () => {
    mockFields.state = {
      status: 'ready',
      items: [fieldOf('f2', { location: { latitude: 51, longitude: 71 } })],
      failed: false,
    }
    mockWeatherGet.mockResolvedValue({
      current: {
        time: '2026-11-17T08:00',
        temperatureC: 24,
        precipitationMm: 0,
        weatherCode: 1,
        windMs: 2,
      },
      hours: [],
      sprayWindows: [],
    })
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: /^\+24°/ }))

    expect(mockWeatherGet).toHaveBeenCalledWith({ latitude: 51, longitude: 71 })
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/weather', params: { fieldId: 'f2' } })
  })

  it('lists the fields once they are read and opens one, all of them, or a new one', async () => {
    mockFields.state = { status: 'ready', items: [fieldOf('f1')], failed: false }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: /^Wheat, 10 ha/ }))
    await fireEvent.press(screen.getByRole('button', { name: 'All' }))

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fields/[id]', params: { id: 'f1' } })
    expect(mockPush).toHaveBeenCalledWith('/fields')
  })

  it('offers to add the first field when there are none', async () => {
    mockFields.state = { status: 'ready', items: [], failed: false }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Add a field' }))

    expect(mockPush).toHaveBeenCalledWith('/fields/new')
  })

  it('keeps the way to the fields when they cannot be read', async () => {
    mockFields.state = { status: 'error', reason: 'offline' }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'All' }))

    expect(mockPush).toHaveBeenCalledWith('/fields')
    expect(screen.queryByRole('button', { name: 'Add a field' })).toBeNull()
  })

  it('reads the fields when the screen is shown, and not with the flag off', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)
    expect(mockLoadFields).toHaveBeenCalledTimes(1)
    await screen.unmount()

    mockFlags.fields = false
    await render(<HomeScreen />)

    expect(mockLoadFields).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('My fields')).toBeNull()
    mockFlags.fields = true
  })

  it('draws neither the weather card nor the tips with the weather flag off', async () => {
    mockFlags.weather = false
    mockFields.state = {
      status: 'ready',
      items: [fieldOf('f2', { location: { latitude: 51, longitude: 71 } })],
      failed: false,
    }
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.queryByRole('button', { name: 'Tips' })).toBeNull()
    expect(mockWeatherGet).not.toHaveBeenCalled()
    mockFlags.weather = true
  })

  it('draws no block of fields while they load', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.queryByText('My fields')).toBeNull()
  })

  it('draws no weather card without a field that has a point', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.queryByRole('button', { name: /^\+/ })).toBeNull()
    expect(mockWeatherGet).not.toHaveBeenCalled()
  })

  it('opens the disease map with its button when the flag is on', async () => {
    mockFlags.diseaseMap = true
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Disease map' }))

    expect(mockPush).toHaveBeenCalledWith('/disease-map')
  })

  it('has no disease map button when the flag is off', async () => {
    mockFlags.diseaseMap = false
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)

    expect(screen.queryByRole('button', { name: 'Disease map' })).toBeNull()
    mockFlags.diseaseMap = true
  })

  it('shows only the latest three diagnoses and leads to the whole history', async () => {
    mockApi.list.mockResolvedValue([1, 2, 3, 4, 5].map(diagnosis))
    await render(<HomeScreen />)

    expect(await screen.findAllByText('Late blight')).toHaveLength(3)
    expect(screen.getByText('Latest diagnoses')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'All' }))

    expect(mockPush).toHaveBeenCalledWith('/history')
  })

  it('opens the result of a diagnosis from the list', async () => {
    const first = diagnosis(1)
    mockApi.list.mockResolvedValue([first])
    await render(<HomeScreen />)
    await screen.findByText('Late blight')

    await fireEvent.press(screen.getAllByRole('button', { name: /Late blight/ })[0])

    expect(mockRemember).toHaveBeenCalledWith(first)
    expect(mockPush).toHaveBeenCalledWith('/diagnosis/result/d1')
  })

  it('with no diagnoses the screen is the card alone: no title, no link, no message', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<HomeScreen />)
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled())

    expect(screen.queryByText('Latest diagnoses')).toBeNull()
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull()
    expect(screen.queryByText(/appear here/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Open camera' })).toBeTruthy()
  })

  it('shows nothing about the history while it loads or when it cannot be loaded', async () => {
    mockApi.list.mockRejectedValueOnce(new NetworkError())
    await render(<HomeScreen />)
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled())

    expect(screen.queryByText('Latest diagnoses')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    // the main action is still there
    expect(screen.getByRole('button', { name: 'Open camera' })).toBeTruthy()
  })

  it('appears when the first diagnosis does: the history is caught up when the screen is opened', async () => {
    mockApi.list.mockResolvedValueOnce([])
    await render(<HomeScreen />)
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled())
    expect(screen.queryByText('Latest diagnoses')).toBeNull()

    mockApi.list.mockResolvedValueOnce([diagnosis(1)])
    await act(async () => {
      await useHistory.getState().sync()
    })

    expect(await screen.findByText('Latest diagnoses')).toBeTruthy()
  })

  it('offers the unseen result and the queue', async () => {
    mockApi.list.mockResolvedValue([])
    mockDiagnosis.unseenResultIds = ['d7']
    mockDiagnosis.queued = [{}, {}]
    await render(<HomeScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Result is ready — open' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Not sent: 2' }))

    expect(mockPush).toHaveBeenCalledWith('/diagnosis/result/d7')
    expect(mockPush).toHaveBeenCalledWith('/diagnosis/queue')
  })
})
