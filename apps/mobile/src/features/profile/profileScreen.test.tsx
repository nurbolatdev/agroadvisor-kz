import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native'
import { getFixedT } from 'i18next'

import { NetworkError } from '@/api/errors'
import type { Me } from '@/api/users'
import ProfileScreen from '@/app/(app)/(tabs)/profile'
import { useProfileStats } from '@/features/profile/useProfileStats'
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
const mockFlags = { fields: true, consultations: true }
jest.mock('@/features/access/featureAccess', () => ({
  isFeatureEnabled: (feature: 'fields' | 'consultations') => mockFlags[feature],
}))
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
  mockFlags.fields = true
  mockFlags.consultations = true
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

    expect(await screen.findByLabelText('3 fields')).toBeTruthy()
    expect(screen.getByLabelText('2 consultations')).toBeTruthy()
    expect(await screen.findByLabelText('12 diagnoses')).toBeTruthy()
  })

  it('agrees the caption with the number', async () => {
    mockFields.mockResolvedValue([{ id: 'f1' }])
    mockConsultations.mockResolvedValue([{ id: 'c1' }])
    mockDiagnoses.mockResolvedValue([{ id: 'd1' }])
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('1 field')).toBeTruthy()
    expect(screen.getByLabelText('1 consultation')).toBeTruthy()
    expect(await screen.findByLabelText('1 diagnosis')).toBeTruthy()
  })

  it('has the forms of the Russian captions for one, few and many', () => {
    const ru = getFixedT('ru')
    expect(ru('profile.stats.fields', { count: 1 })).toBe('поле')
    expect(ru('profile.stats.fields', { count: 3 })).toBe('поля')
    expect(ru('profile.stats.fields', { count: 5 })).toBe('полей')
    expect(ru('profile.stats.consultations', { count: 21 })).toBe('консультация')
    expect(ru('profile.stats.diagnoses', { count: 12 })).toBe('диагнозов')
  })

  it('marks the number of diagnoses as a lower bound when the history goes on', async () => {
    mockDiagnoses.mockResolvedValue(Array.from({ length: 20 }, (_, n) => ({ id: `d${n}` })))
    await render(<ProfileScreen />)

    // seen as "20+", heard as a lower bound
    expect(await screen.findByLabelText('more than 20 diagnoses')).toBeTruthy()
    expect(screen.getByText('20+')).toBeTruthy()
  })

  it('marks the consultations as a lower bound on a full page', async () => {
    mockConsultations.mockResolvedValue(Array.from({ length: 50 }, (_, n) => ({ id: `c${n}` })))
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('more than 50 consultations')).toBeTruthy()
  })

  it('uses the plural noun for a lower bound whatever the number ends with', async () => {
    // 21 would be "диагноз" in Russian as a plain number; "more than 21" takes the plural
    mockDiagnoses.mockResolvedValue(Array.from({ length: 21 }, (_, n) => ({ id: `d${n}` })))
    mockConsultations.mockResolvedValue(Array.from({ length: 50 }, (_, n) => ({ id: `c${n}` })))
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('more than 21 diagnoses')).toBeTruthy()
    expect(await screen.findByLabelText('more than 50 consultations')).toBeTruthy()
    // in Russian the caption is the genitive plural next to "21+" and "50+"
    const ru = getFixedT('ru')
    expect(ru('profile.stats.diagnoses', { count: 0 })).toBe('диагнозов')
    expect(ru('profile.stats.consultations', { count: 0 })).toBe('консультаций')
    expect(ru('profile.stats.moreThan', { count: 21 })).toBe('более 21')
    expect(getFixedT('kk')('profile.stats.moreThan', { count: 50 })).toBe('кемінде 50')
  })

  it('shows a neutral placeholder with the name while the first read is under way, not "no data"', async () => {
    mockFields.mockReturnValue(new Promise(() => undefined))
    mockConsultations.mockReturnValue(new Promise(() => undefined))
    mockDiagnoses.mockReturnValue(new Promise(() => undefined))
    await render(<ProfileScreen />)

    expect(screen.getByLabelText('fields: loading')).toBeTruthy()
    expect(screen.getByLabelText('consultations: loading')).toBeTruthy()
    expect(screen.getByLabelText('diagnoses: loading')).toBeTruthy()
    expect(screen.getAllByText('…')).toHaveLength(3)
    expect(screen.queryByText('no data')).toBeNull()
  })

  it('keeps the number that is known when a later read fails', async () => {
    const { result } = await renderHook(() => useProfileStats())
    await act(async () => result.current.load())
    await waitFor(() => expect(result.current.stats.fields).toEqual({ count: 3, more: false }))

    mockFields.mockRejectedValue(new NetworkError())
    mockConsultations.mockRejectedValue(new NetworkError())
    await act(async () => result.current.load())

    expect(result.current.stats.fields).toEqual({ count: 3, more: false })
    expect(result.current.stats.consultations).toEqual({ count: 2, more: false })
  })

  it('says "failed" only when there never was a number', async () => {
    mockFields.mockRejectedValue(new NetworkError())
    const { result } = await renderHook(() => useProfileStats())
    await act(async () => result.current.load())

    expect(result.current.stats.fields).toBe('failed')
  })

  it('shows a dash and "no data" for a number that cannot be read and keeps the others', async () => {
    mockFields.mockRejectedValue(new NetworkError())
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('2 consultations')).toBeTruthy()
    expect(screen.getByLabelText('fields: no data')).toBeTruthy()
    expect(screen.getByText('–')).toBeTruthy()
  })

  it('does the same for the consultations and the history', async () => {
    mockConsultations.mockRejectedValue(new Error('boom'))
    mockDiagnoses.mockRejectedValue(new Error('boom'))
    await render(<ProfileScreen />)

    expect(await screen.findByLabelText('3 fields')).toBeTruthy()
    expect(screen.getByLabelText('consultations: no data')).toBeTruthy()
    expect(screen.getByLabelText('diagnoses: no data')).toBeTruthy()
  })

  it('keeps the newer answer when the tab is focused twice and the first answer comes late', async () => {
    let late: (list: unknown[]) => void = () => undefined
    mockFields.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)))
    mockFields.mockResolvedValueOnce([{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }])
    const { result } = await renderHook(() => useProfileStats())
    // the tab is focused twice: the second read answers before the first
    await act(async () => {
      result.current.load()
      result.current.load()
    })
    await waitFor(() => expect(result.current.stats.fields).toEqual({ count: 3, more: false }))

    await act(async () => late([{ id: 'old' }]))

    expect(result.current.stats.fields).toEqual({ count: 3, more: false })
  })

  it('hides "My fields", its counter and its request when the fields are off', async () => {
    mockFlags.fields = false
    await render(<ProfileScreen />)
    await screen.findByLabelText('2 consultations')

    expect(screen.queryByRole('button', { name: 'My fields' })).toBeNull()
    expect(screen.queryByLabelText(/field/)).toBeNull()
    expect(mockFields).not.toHaveBeenCalled()
  })

  it('hides the counter and the request of the consultations when they are off', async () => {
    mockFlags.consultations = false
    await render(<ProfileScreen />)
    await screen.findByLabelText('3 fields')

    expect(screen.queryByLabelText(/consultation/)).toBeNull()
    expect(mockConsultations).not.toHaveBeenCalled()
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
