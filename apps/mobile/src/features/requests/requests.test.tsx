import { fireEvent, render, screen } from '@testing-library/react-native'

import type { ChatMessage, Consultation } from '@/api/consultations'
import { ApiError, NetworkError } from '@/api/errors'
import { initI18n } from '@/i18n'

import { requestDiagnoses } from '@/services'

import { decideProblemOf } from './useRequest'
import { RequestScreen } from './RequestScreen'
import { RequestsList } from './RequestsList'

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  messages: jest.fn(),
  accept: jest.fn(),
  decline: jest.fn(),
  diagnosis: jest.fn(),
}
const mockPush = jest.fn()
const mockReplace = jest.fn()
const mockBack = jest.fn()
let mockRoles: string[] = ['agrochemist']

jest.mock('expo-router', () => {
  const { useEffect } = require('react')
  return {
    useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
    useLocalSearchParams: () => ({ id: 'c1' }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  }
})
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/services', () => ({
  requestDiagnoses: jest
    .requireActual('./diagnosisCache')
    .createDiagnosisCache((id: string) => mockApi.diagnosis(id)),
  consultationsApi: {
    list: (...a: unknown[]) => mockApi.list(...a),
    get: (...a: unknown[]) => mockApi.get(...a),
    messages: (...a: unknown[]) => mockApi.messages(...a),
    accept: (...a: unknown[]) => mockApi.accept(...a),
    decline: (...a: unknown[]) => mockApi.decline(...a),
    diagnosis: (...a: unknown[]) => mockApi.diagnosis(...a),
  },
  useProfile: Object.assign(
    (select: (s: { roles: string[]; phase: string; error: null }) => unknown) =>
      select({ roles: mockRoles, phase: 'ready', error: null }),
    { getState: () => ({ load: () => Promise.resolve() }) },
  ),
  useSession: (select: (s: { accessToken: string; logout: () => void }) => unknown) =>
    select({ accessToken: 't', logout: () => undefined }),
}))
jest.mock('@/features/agrochemists/useRegionName', () => ({
  useRegionName: () => (id: number | null | undefined) => (id === 7 ? 'Turkestan region' : null),
}))
let mockDisease: { status: string; detail?: unknown } = { status: 'loading' }
jest.mock('@/features/diseases/useDiseaseDetail', () => ({
  useDiseaseDetail: () => ({ state: mockDisease }),
}))
const lateBlight = {
  status: 'ready',
  detail: {
    disease: {
      code: 'tomato__late_blight',
      name: 'Late blight',
      latinName: 'Phytophthora infestans',
    },
  },
}
const diagnosisOf = (extra: Record<string, unknown> = {}) => ({
  id: 'd1',
  crop: 'tomato',
  status: 'ok',
  top1: { code: 'tomato__late_blight', confidence: 0.94 },
  top3: [],
  photoUrl: '/api/diagnoses/d1/photo',
  createdAt: '2026-11-16T09:40:00Z',
  ...extra,
})

const request = (extra: Partial<Consultation> = {}): Consultation => ({
  id: 'c1',
  status: 'requested',
  unreadCount: 1,
  createdAt: '2026-11-16T09:41:00Z',
  farmer: { id: 'f1', fullName: 'Erlan Abenov' },
  agrochemist: { id: 'a1', fullName: 'Aigul Sarsenova' },
  lastMessage: {
    id: 'm1',
    senderId: 'f1',
    hasPhoto: false,
    text: 'Spots appeared 3 days ago',
    createdAt: '2026-11-16T09:41:00Z',
  },
  ...extra,
})

const first: ChatMessage = {
  id: 'm1',
  senderId: 'f1',
  text: 'Spots appeared 3 days ago',
  createdAt: '2026-11-16T09:41:00Z',
}

beforeAll(() => {
  initI18n('en')
})

beforeEach(() => {
  jest.clearAllMocks()
  requestDiagnoses.reset()
  mockDisease = { status: 'loading' }
  mockRoles = ['agrochemist']
  mockApi.list.mockResolvedValue([request()])
  mockApi.get.mockResolvedValue(request())
  mockApi.messages.mockResolvedValue([first])
  mockApi.accept.mockResolvedValue(request({ status: 'active' }))
  mockApi.decline.mockResolvedValue(request({ status: 'declined' }))
  mockApi.diagnosis.mockRejectedValue(new ApiError(404, 'diagnosis_not_found', 'none'))
})

describe('requests list', () => {
  it('asks for the requested ones and opens a request on press', async () => {
    await render(<RequestsList />)

    expect(await screen.findByText('Erlan Abenov')).toBeTruthy()
    expect(screen.getByText('Spots appeared 3 days ago')).toBeTruthy()
    expect(mockApi.list).toHaveBeenCalledWith(expect.objectContaining({ status: ['requested'] }))

    await fireEvent.press(screen.getByText('Erlan Abenov'))
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/request/[id]', params: { id: 'c1' } })
  })

  it('names the disease, the confidence and the crop of the attached diagnosis (22b)', async () => {
    mockDisease = lateBlight
    const createdAt = new Date(Date.now() - 12 * 60_000 - 5_000).toISOString()
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1', createdAt })])
    mockApi.diagnosis.mockResolvedValue(diagnosisOf())
    await render(<RequestsList />)

    expect(await screen.findByText('Late blight')).toBeTruthy()
    expect(screen.getByText('AI: 94% · Tomato')).toBeTruthy()
    expect(screen.getByText('Erlan A. · 12 min ago')).toBeTruthy()
    expect(screen.getByText('New requests')).toBeTruthy()
    expect(screen.getByLabelText('New requests: 1')).toBeTruthy()
  })

  it('says "not identified" when the model was not sure', async () => {
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockResolvedValue(
      diagnosisOf({ status: 'unknown', top1: { code: 'tomato__late_blight', confidence: 0.3 } }),
    )
    await render(<RequestsList />)

    expect(await screen.findByText('Not identified')).toBeTruthy()
    // no disease is named and no confidence is told for an answer that names none
    expect(screen.queryByText('Late blight')).toBeNull()
    expect(screen.getByText('Tomato')).toBeTruthy()
  })

  it("tells only the time under the farmer's name on a card without a diagnosis", async () => {
    const createdAt = new Date(Date.now() - 5 * 60_000 - 5_000).toISOString()
    mockApi.list.mockResolvedValue([request({ createdAt })])
    await render(<RequestsList />)

    expect(await screen.findByText('5 min ago')).toBeTruthy()
    expect(screen.queryByText(/Erlan A\./)).toBeNull()
  })

  it('reads "New" in the label of the card', async () => {
    await render(<RequestsList />)

    expect(await screen.findByLabelText(/, New, Spots appeared 3 days ago$/)).toBeTruthy()
  })

  it('puts the name of the disease first in the label of the card', async () => {
    mockDisease = lateBlight
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockResolvedValue(diagnosisOf())
    await render(<RequestsList />)

    expect(await screen.findByLabelText(/^Late blight, AI: 94% · Tomato/)).toBeTruthy()
  })

  it('says "not identified" and keeps the confidence for an unsure answer', async () => {
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockResolvedValue(
      diagnosisOf({
        status: 'low_confidence',
        top1: { code: 'tomato__late_blight', confidence: 0.4 },
      }),
    )
    await render(<RequestsList />)

    expect(await screen.findByText('Not identified')).toBeTruthy()
    expect(screen.getByText('AI: 40% · Tomato')).toBeTruthy()
  })

  it('does not show the farmer or the class code while the reference has not answered', async () => {
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockResolvedValue(diagnosisOf())
    await render(<RequestsList />)

    expect(await screen.findByText('Disease detected')).toBeTruthy()
    expect(screen.queryByText('Erlan Abenov')).toBeNull()
    expect(screen.queryByText('tomato__late_blight')).toBeNull()
  })

  it('names a healthy plant in the card', async () => {
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockResolvedValue(
      diagnosisOf({ top1: { code: 'tomato__healthy', confidence: 0.97 } }),
    )
    await render(<RequestsList />)

    expect(await screen.findByText('Plant is healthy')).toBeTruthy()
  })

  it('keeps the card of the farmer when the diagnosis cannot be read, and tries again', async () => {
    mockApi.list.mockResolvedValue([request({ diagnosisId: 'd1' })])
    mockApi.diagnosis.mockRejectedValueOnce(new NetworkError())
    await render(<RequestsList />)

    expect(await screen.findByText('Erlan Abenov')).toBeTruthy()
    expect(screen.queryByText('Not identified')).toBeNull()
  })

  it('draws a request without a diagnosis by the name of the farmer', async () => {
    await render(<RequestsList />)

    expect(await screen.findByText('Erlan Abenov')).toBeTruthy()
    expect(mockApi.diagnosis).not.toHaveBeenCalled()
  })

  it('says there are no requests', async () => {
    mockApi.list.mockResolvedValue([])
    await render(<RequestsList />)

    expect(await screen.findByText('No requests yet')).toBeTruthy()
  })

  it('shows the error with a retry', async () => {
    mockApi.list.mockRejectedValueOnce(new NetworkError())
    await render(<RequestsList />)

    expect(await screen.findByText('No connection to the server. Check the internet')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByText('Erlan Abenov')).toBeTruthy()
  })
})

describe('request screen', () => {
  it('shows the farmer and the message', async () => {
    await render(<RequestScreen />)

    expect(await screen.findByText('from Erlan Abenov')).toBeTruthy()
    expect(screen.getByText('Spots appeared 3 days ago')).toBeTruthy()
  })

  it('accepts and opens the chat in place of the request', async () => {
    await render(<RequestScreen />)
    await fireEvent.press(await screen.findByText('Accept and reply'))

    expect(mockApi.accept).toHaveBeenCalledWith('c1')
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/chat/[id]', params: { id: 'c1' } })
  })

  it('declines and goes back', async () => {
    await render(<RequestScreen />)
    await fireEvent.press(await screen.findByText('Decline'))

    expect(mockApi.decline).toHaveBeenCalledWith('c1')
    expect(mockBack).toHaveBeenCalled()
  })

  it('says so when the request was withdrawn meanwhile and stays on the screen', async () => {
    mockApi.accept.mockRejectedValue(new ApiError(409, 'invalid_consultation_state', 'state'))
    await render(<RequestScreen />)
    await fireEvent.press(await screen.findByText('Accept and reply'))

    expect(
      await screen.findByText('The request is already closed or withdrawn by the farmer'),
    ).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('reads the answered state again after a 409 on decline, and drops the buttons', async () => {
    mockApi.decline.mockRejectedValue(new ApiError(409, 'invalid_consultation_state', 'state'))
    await render(<RequestScreen />)
    mockApi.get.mockResolvedValue(request({ status: 'closed' }))
    await fireEvent.press(await screen.findByText('Decline'))

    expect(await screen.findByText('This request has already been answered')).toBeTruthy()
    expect(screen.queryByText('Decline')).toBeNull()
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('tells an agrochemist who left the directory apart from a withdrawn request', async () => {
    mockApi.accept.mockRejectedValue(new ApiError(409, 'agrochemist_not_listed', 'not listed'))
    await render(<RequestScreen />)
    await fireEvent.press(await screen.findByText('Accept and reply'))

    expect(
      await screen.findByText(
        'You are not in the list of agrochemists, so you cannot take the request',
      ),
    ).toBeTruthy()
  })

  it('sends one answer when both buttons are pressed before the first one returns', async () => {
    let finish: (value: Consultation) => void = () => undefined
    mockApi.accept.mockReturnValue(new Promise<Consultation>((resolve) => (finish = resolve)))
    await render(<RequestScreen />)
    const accept = await screen.findByText('Accept and reply')
    const decline = screen.getByText('Decline')

    await fireEvent.press(accept)
    await fireEvent.press(decline)
    finish(request({ status: 'active' }))

    expect(mockApi.accept).toHaveBeenCalledTimes(1)
    expect(mockApi.decline).not.toHaveBeenCalled()
  })

  it('shows the attached diagnosis, the chip, the Latin name and the field (23a)', async () => {
    mockDisease = lateBlight
    mockApi.get.mockResolvedValue(
      request({ diagnosisId: 'd1', farmer: { id: 'f1', fullName: 'Erlan Abenov', regionId: 7 } }),
    )
    mockApi.diagnosis.mockResolvedValue(diagnosisOf())
    await render(<RequestScreen />)

    expect(await screen.findByText('Late blight')).toBeTruthy()
    expect(screen.getByText('Disease detected')).toBeTruthy()
    expect(screen.getByText('Phytophthora infestans · AI confidence 94%')).toBeTruthy()
    expect(screen.getByText('Crop and region')).toBeTruthy()
    expect(screen.getByText('Tomato · Turkestan region')).toBeTruthy()
  })

  it('does not name a disease the model was not sure about', async () => {
    mockDisease = lateBlight
    mockApi.get.mockResolvedValue(request({ diagnosisId: 'd1' }))
    mockApi.diagnosis.mockResolvedValue(
      diagnosisOf({
        status: 'low_confidence',
        top1: { code: 'tomato__late_blight', confidence: 0.4 },
      }),
    )
    await render(<RequestScreen />)

    expect(await screen.findByText('AI is not sure')).toBeTruthy()
    expect(screen.getByText('Not identified')).toBeTruthy()
    expect(screen.getByText('AI confidence 40%')).toBeTruthy()
    expect(screen.queryByText('Late blight')).toBeNull()
  })

  it('names no class code and shows no chip twice when the reference is down (23a)', async () => {
    mockApi.get.mockResolvedValue(request({ diagnosisId: 'd1' }))
    mockApi.diagnosis.mockResolvedValue(diagnosisOf())
    await render(<RequestScreen />)

    expect(await screen.findAllByText('Disease detected')).toHaveLength(2)
    expect(screen.getByLabelText('Diagnosis photo')).toBeTruthy()
    expect(screen.getAllByRole('header').length).toBeGreaterThan(0)
    expect(screen.queryByText('tomato__late_blight')).toBeNull()
  })

  it('draws no chip beside "Not identified" for an unknown answer', async () => {
    mockApi.get.mockResolvedValue(request({ diagnosisId: 'd1' }))
    mockApi.diagnosis.mockResolvedValue(diagnosisOf({ status: 'unknown' }))
    await render(<RequestScreen />)

    expect(await screen.findAllByText('Not identified')).toHaveLength(1)
  })

  it('tells a healthy plant', async () => {
    mockApi.get.mockResolvedValue(request({ diagnosisId: 'd1' }))
    mockApi.diagnosis.mockResolvedValue(
      diagnosisOf({ top1: { code: 'tomato__healthy', confidence: 0.97 } }),
    )
    await render(<RequestScreen />)

    expect((await screen.findAllByText('Plant is healthy')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Disease detected')).toBeNull()
  })

  it('has no photo, chip or field block for a request without a diagnosis', async () => {
    await render(<RequestScreen />)

    await screen.findByText('from Erlan Abenov')
    expect(screen.queryByText('Disease detected')).toBeNull()
    expect(screen.queryByText('Crop and region')).toBeNull()
  })

  it('does not take the reply of the agrochemist for the message of the farmer', async () => {
    mockApi.messages.mockResolvedValue([
      { id: 'm9', senderId: 'a1', text: 'my own reply', createdAt: '2026-11-16T10:00:00Z' },
    ])
    await render(<RequestScreen />)

    expect(await screen.findByText('No message')).toBeTruthy()
    expect(screen.queryByText('my own reply')).toBeNull()
  })

  it('leaves for the chat when the request is already accepted', async () => {
    mockApi.get.mockResolvedValue(request({ status: 'active' }))
    await render(<RequestScreen />)

    await screen.findByText('Request')
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/chat/[id]', params: { id: 'c1' } })
  })

  it('does not open for a farmer', async () => {
    mockRoles = ['farmer']
    await render(<RequestScreen />)

    expect(await screen.findByText('Request not found')).toBeTruthy()
    expect(mockApi.get).not.toHaveBeenCalled()
  })

  it('does not offer the answers once the request is answered', async () => {
    mockApi.get.mockResolvedValue(request({ status: 'active' }))
    await render(<RequestScreen />)

    expect(await screen.findByText('This request has already been answered')).toBeTruthy()
    expect(screen.queryByText('Accept and reply')).toBeNull()
  })
})

describe('decideProblemOf', () => {
  it('maps the answers of the server', () => {
    expect(decideProblemOf(new NetworkError())).toBe('offline')
    expect(decideProblemOf(new ApiError(409, 'x', 'x'))).toBe('gone')
    expect(decideProblemOf(new ApiError(404, 'x', 'x'))).toBe('gone')
    expect(decideProblemOf(new ApiError(429, 'x', 'x'))).toBe('rateLimited')
    expect(decideProblemOf(new ApiError(500, 'x', 'x'))).toBe('server')
  })
})
