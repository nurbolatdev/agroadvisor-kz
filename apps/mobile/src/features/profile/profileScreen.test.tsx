import { fireEvent, render, screen } from '@testing-library/react-native'

import { NetworkError } from '@/api/errors'
import type { Me } from '@/api/users'
import ProfileScreen from '@/app/(app)/(tabs)/profile'
import { initI18n } from '@/i18n'

const mockMe = jest.fn()
const mockPush = jest.fn()
const mockLogout = jest.fn()
const mockFields = jest.fn()
const mockConsultations = jest.fn()
const mockDiagnoses = jest.fn()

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
jest.mock('@/store/settings', () => ({
  useSettings: (select: (s: { language: string }) => unknown) => select({ language: 'ru' }),
}))
jest.mock('@/services', () => {
  const { createProfileStore } = require('@/store/profile')
  const { createHistoryStore } = require('@/store/history')
  return {
    // looked up at call time: this factory runs when the screen is imported, before `mockMe` exists
    useProfile: createProfileStore({ api: { me: (...args: unknown[]) => mockMe(...args) } }),
    useHistory: createHistoryStore({
      api: { list: (...args: unknown[]) => mockDiagnoses(...args) },
      pageSize: 20,
    }),
    fieldsApi: { list: (...args: unknown[]) => mockFields(...args) },
    consultationsApi: { list: (...args: unknown[]) => mockConsultations(...args) },
    useSession: (select: (s: object) => unknown) => select({ logout: () => mockLogout() }),
  }
})

// eslint-disable-next-line import/first
import { useHistory, useProfile } from '@/services'

const ME: Me = {
  id: 'u1',
  fullName: 'Ерлан Абенов',
  phone: '+7 701 234 56 78',
  language: 'ru',
  roles: ['farmer'],
}

beforeAll(() => {
  initI18n('en')
})

beforeEach(() => {
  jest.clearAllMocks()
  mockMe.mockResolvedValue(ME)
  mockFields.mockResolvedValue([{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }])
  mockConsultations.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }])
  mockDiagnoses.mockResolvedValue(Array.from({ length: 12 }, (_, n) => ({ id: `d${n}` })))
  useProfile.getState().reset()
  useHistory.getState().reset()
})

describe('profile screen', () => {
  it('shows who is signed in: the initials, the name, the phone and the role', async () => {
    await render(<ProfileScreen />)

    expect(await screen.findByText('Ерлан Абенов')).toBeTruthy()
    // the initials are for the eye only: a screen reader reads the name, not the two letters
    expect(screen.getByText('ЕА', { includeHiddenElements: true })).toBeTruthy()
    expect(screen.getByText('+7 701 234 56 78 · Farmer')).toBeTruthy()
  })

  it('names the e-mail when there is no phone', async () => {
    mockMe.mockResolvedValue({ ...ME, phone: null, email: 'erlan@example.kz' })
    await render(<ProfileScreen />)

    expect(await screen.findByText('erlan@example.kz · Farmer')).toBeTruthy()
  })

  it('shows the language that is set and opens its screen', async () => {
    await render(<ProfileScreen />)

    expect(screen.getByText('Русский')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Language. Русский' }))

    expect(mockPush).toHaveBeenCalledWith('/settings/language')
  })

  it('opens the notifications and the fields from the menu', async () => {
    await render(<ProfileScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Notifications' }))
    await fireEvent.press(screen.getByRole('button', { name: 'My fields' }))

    expect(mockPush).toHaveBeenNthCalledWith(1, '/notifications')
    expect(mockPush).toHaveBeenNthCalledWith(2, '/fields')
  })

  it('counts the fields, the diagnoses and the consultations under the card', async () => {
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('fields: 3')).toBeTruthy()
    expect(screen.getByLabelText('consultations: 2')).toBeTruthy()
    expect(await screen.findByLabelText('diagnoses: 12')).toBeTruthy()
  })

  it('marks the number of diagnoses as a lower bound when the history goes on', async () => {
    mockDiagnoses.mockResolvedValue(Array.from({ length: 20 }, (_, n) => ({ id: `d${n}` })))
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('diagnoses: 20+')).toBeTruthy()
  })

  it('shows a dash for a number that cannot be read and keeps the others', async () => {
    mockFields.mockRejectedValue(new NetworkError())
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('consultations: 2')).toBeTruthy()
    expect(screen.getByLabelText('fields: –')).toBeTruthy()
  })

  it('signs out', async () => {
    await render(<ProfileScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }))

    expect(mockLogout).toHaveBeenCalledTimes(1)
  })

  it('has no version line, no history row and no stub for the help that is not built', async () => {
    await render(<ProfileScreen />)
    await screen.findByText('Ерлан Абенов')

    for (const text of [/^Version/, /^History$/, /help/i]) {
      expect(screen.queryByText(text)).toBeNull()
    }
  })

  it('says when the profile cannot be loaded, keeps the rest working, and asks again', async () => {
    mockMe.mockRejectedValueOnce(new NetworkError())
    await render(<ProfileScreen />)

    expect(await screen.findByText('No connection to the server. Check the internet')).toBeTruthy()
    // the language, the history and sign-out do not need the profile
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }))
    expect(mockLogout).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Ерлан Абенов')).toBeTruthy()
    expect(mockMe).toHaveBeenCalledTimes(2)
  })

  it('tells another text when the server fails, not the network', async () => {
    mockMe.mockRejectedValueOnce(new Error('boom'))
    await render(<ProfileScreen />)

    expect(await screen.findByText('The server did not answer. Try again')).toBeTruthy()
    expect(screen.queryByText(/No connection/)).toBeNull()
  })

  it('asks for the profile once when the tab is opened', async () => {
    await render(<ProfileScreen />)
    await screen.findByText('Ерлан Абенов')

    expect(mockMe).toHaveBeenCalledTimes(1)
  })
})
