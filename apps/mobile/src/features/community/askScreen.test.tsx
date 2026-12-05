import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { ApiError } from '@/api/errors'
import { initI18n } from '@/i18n'

import { AskScreen } from './AskScreen'

const mockAsk = jest.fn()
const mockReplace = jest.fn()
let mockParams: { diagnosisId?: string; crop?: string } = {}
let mockResults: Record<string, unknown> = {}
let mockMe: { regionId: number | null } | null = { regionId: 1 }
let mockRoles: string[] | null = ['farmer']

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ back: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a) }),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/features/agrochemists/useRegionName', () => ({
  useRegionName: () => (id: number | null | undefined) => (id === 1 ? 'Алматинская обл.' : null),
}))
jest.mock('@/features/diseases/useDiseaseDetail', () => ({
  useDiseaseDetail: () => ({
    state: { status: 'ready', detail: { disease: { name: 'Жёлтая ржавчина' } } },
  }),
}))
jest.mock('@/features/agrochemist/chooseDocument', () => ({ chooseDocument: jest.fn() }))
jest.mock('@/services', () => ({
  communityApi: { ask: (...a: unknown[]) => mockAsk(...a) },
  diagnosisApi: { get: jest.fn() },
  useDiagnosis: { getState: () => ({ results: mockResults }) },
  useProfile: (select: (state: { me: unknown; roles: string[] | null }) => unknown) =>
    select({ me: mockMe, roles: mockRoles }),
  useSession: (select: (s: { accessToken: string | null }) => unknown) =>
    select({ accessToken: 'token-1' }),
}))

const diagnosis = {
  id: 'd1',
  crop: 'wheat',
  createdAt: '2026-09-27T10:00:00Z',
  photoUrl: '/api/diagnoses/d1/photo',
  top1: { code: 'wheat__yellow_rust', confidence: 0.62 },
}

beforeAll(async () => {
  await initI18n('ru')
})

beforeEach(() => {
  jest.clearAllMocks()
  mockParams = {}
  mockResults = {}
  mockMe = { regionId: 1 }
  mockRoles = ['farmer']
})

describe('AskScreen', () => {
  it('shows an agrochemist a note instead of the form', async () => {
    mockRoles = ['agrochemist']
    await render(<AskScreen />)
    expect(screen.getByText('Вопросы задают фермеры')).toBeTruthy()
    expect(screen.queryByText('Опубликовать')).toBeNull()
    expect(screen.queryByText('Пшеница')).toBeNull()
  })

  it('has no diagnosis card without a diagnosis and lets the crop be chosen from a list', async () => {
    await render(<AskScreen />)
    expect(screen.queryByTestId('ask-diagnosis')).toBeNull()
    expect(screen.getByText('Алматинская обл.')).toBeTruthy()
    // a closed box with a hint, the four crops appear under it on a tap
    expect(screen.getByText('Выберите культуру')).toBeTruthy()
    expect(screen.queryByText('Томат')).toBeNull()
    const box = screen.getByLabelText('Культура: Выберите культуру')
    expect(box.props.accessibilityState).toMatchObject({ expanded: false, disabled: false })
    await fireEvent.press(box)
    expect(
      screen.getByLabelText('Культура: Выберите культуру').props.accessibilityState,
    ).toMatchObject({
      expanded: true,
    })
    expect(screen.getByText('Пшеница')).toBeTruthy()
    expect(screen.getByText('Томат')).toBeTruthy()
    await fireEvent.press(screen.getByText('Томат'))
    // the list closes and the box shows the choice
    expect(screen.queryByText('Пшеница')).toBeNull()
    expect(screen.getByLabelText('Культура: Томат').props.accessibilityState).toMatchObject({
      expanded: false,
    })
  })

  it('shows a dash, not the hint, in the locked box while the diagnosis is loading', async () => {
    mockParams = { diagnosisId: 'd1' }
    // the diagnosis is not in the store and the request does not answer
    jest.requireMock('@/services').diagnosisApi.get.mockReturnValueOnce(new Promise(() => {}))
    await render(<AskScreen />)
    expect(screen.queryByText('Выберите культуру')).toBeNull()
    const box = screen.getByLabelText('Культура: загружается')
    expect(box.props.accessibilityState).toMatchObject({ disabled: true })
  })

  it('does not say "loading" for ever when the diagnosis could not be read', async () => {
    mockParams = { diagnosisId: 'd1' }
    jest
      .requireMock('@/services')
      .diagnosisApi.get.mockReturnValueOnce(Promise.reject(new Error('x')))
    await render(<AskScreen />)
    expect(await screen.findByText(/Не удалось прочитать диагноз/)).toBeTruthy()
    expect(screen.getByLabelText('Культура: не определена')).toBeTruthy()
    expect(screen.queryByLabelText(/загружается/)).toBeNull()
  })

  it('shows the diagnosis and locks the crop it came with', async () => {
    mockParams = { diagnosisId: 'd1', crop: 'wheat' }
    mockResults = { d1: diagnosis }
    await render(<AskScreen />)
    expect(await screen.findByText('Жёлтая ржавчина · 62%')).toBeTruthy()
    expect(screen.getByText('Фото и результат ИИ добавлены')).toBeTruthy()
    expect(screen.getByText('Пшеница')).toBeTruthy()
    // the box of the crop of a diagnosis does not open: no list of other crops
    const box = screen.getByLabelText('Культура: Пшеница')
    expect(box.props.accessibilityState).toMatchObject({ disabled: true })
    await fireEvent.press(box)
    expect(screen.queryByText('Томат')).toBeNull()
  })

  it('shows the error of the title once it is touched', async () => {
    await render(<AskScreen />)
    expect(screen.queryByText('Заголовок слишком короткий: от 3 символов')).toBeNull()
    await fireEvent.changeText(screen.getByLabelText('Заголовок'), 'ab')
    expect(await screen.findByText('Заголовок слишком короткий: от 3 символов')).toBeTruthy()
  })

  it('warns about a missing region and does not let the question go', async () => {
    mockMe = { regionId: null }
    await render(<AskScreen />)
    expect(screen.getByText('Укажите регион в профиле, чтобы задать вопрос')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('Культура: Выберите культуру'))
    await fireEvent.press(screen.getByText('Пшеница'))
    await fireEvent.changeText(screen.getByLabelText('Заголовок'), 'Жёлтые полосы')
    await fireEvent.changeText(screen.getByLabelText('Описание'), 'Появились после жары')
    await fireEvent.press(screen.getByText('Опубликовать'))
    expect(mockAsk).not.toHaveBeenCalled()
  })

  it('publishes and opens the new question', async () => {
    mockAsk.mockResolvedValueOnce({ id: 'q9' })
    await render(<AskScreen />)
    await fireEvent.press(screen.getByLabelText('Культура: Выберите культуру'))
    await fireEvent.press(screen.getByText('Пшеница'))
    await fireEvent.changeText(screen.getByLabelText('Заголовок'), 'Жёлтые полосы')
    await fireEvent.changeText(screen.getByLabelText('Описание'), 'Появились после жары')
    await fireEvent.press(screen.getByText('Опубликовать'))
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/question/[id]',
        params: { id: 'q9' },
      }),
    )
    expect(mockAsk).toHaveBeenCalledWith(
      expect.objectContaining({ cropCode: 'wheat', title: 'Жёлтые полосы', photos: [] }),
    )
  })

  it('says what went wrong and stays on the screen', async () => {
    mockAsk.mockRejectedValueOnce(new ApiError(429, 'rate_limited', 'slow down'))
    await render(<AskScreen />)
    await fireEvent.press(screen.getByLabelText('Культура: Выберите культуру'))
    await fireEvent.press(screen.getByText('Пшеница'))
    await fireEvent.changeText(screen.getByLabelText('Заголовок'), 'Жёлтые полосы')
    await fireEvent.changeText(screen.getByLabelText('Описание'), 'Появились после жары')
    await fireEvent.press(screen.getByText('Опубликовать'))
    expect(await screen.findByText('Слишком много действий. Подождите немного')).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
  })
})
