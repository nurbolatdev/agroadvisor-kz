import { fireEvent, render, screen } from '@testing-library/react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import type { Treatment } from '@/api/diseases'
import { initI18n } from '@/i18n'

import { OfflineCard } from './OfflineCard'
import { OkResult } from './OkResult'
import { TreatmentPlan } from './TreatmentPlan'
import { UnknownResult } from './UnknownResult'

const mockPush = jest.fn()
const mockReplace = jest.fn()
let mockDetail: { status: 'loading' | 'error' | 'ready'; detail?: object } = { status: 'error' }
let mockShops = true

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/services', () => ({
  useDiagnosis: (select: (s: object) => unknown) => select({ selectCrop: jest.fn() }),
  useSession: (select: (s: object) => unknown) => select({ accessToken: null }),
}))
jest.mock('@/features/diseases/useDiseaseDetail', () => ({
  useDiseaseDetail: () => ({ state: mockDetail, reload: jest.fn() }),
}))
jest.mock('@/features/access/featureAccess', () => ({
  ...jest.requireActual('@/features/access/featureAccess'),
  isFeatureEnabled: (feature: string) => (feature === 'shops' ? mockShops : false),
}))

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
  mockDetail = { status: 'error' }
  mockShops = true
})

const view = (code: string, crop = 'tomato'): DiagnosisResult =>
  ({
    id: 'd1',
    crop,
    status: 'ok',
    placeholder: false,
    createdAt: '2026-09-24T09:38:00Z',
    top1: { code, confidence: 0.93 },
    top3: [{ code, confidence: 0.93 }],
  }) as DiagnosisResult

describe('the confident result', () => {
  it('shows a healthy leaf as healthy, with nothing to buy, even if the reference did not answer', async () => {
    await render(<OkResult view={view('tomato__healthy')} photo={null} onBack={jest.fn()} />)

    expect(screen.getByText('The plant is healthy')).toBeTruthy()
    expect(screen.queryByText('Disease detected')).toBeNull()
    expect(screen.queryByText('Where to buy the product')).toBeNull()
  })

  it('shows a disease with the shop button, and hides the shop button when the feature is off', async () => {
    const { unmount } = await render(
      <OkResult view={view('tomato__late_blight')} photo={null} onBack={jest.fn()} />,
    )
    expect(screen.getByText('Disease detected')).toBeTruthy()
    await fireEvent.press(screen.getByText('Where to buy the product'))
    expect(mockPush).toHaveBeenCalledWith('/shops')
    await unmount()

    mockShops = false
    await render(<OkResult view={view('tomato__late_blight')} photo={null} onBack={jest.fn()} />)
    expect(screen.queryByText('Where to buy the product')).toBeNull()
  })
})

describe('the unknown result', () => {
  it('says there is no plant for a crop of the list and offers the retake', async () => {
    await render(<UnknownResult view={view('unknown')} onBack={jest.fn()} />)

    expect(screen.getByText('No plant visible in the photo')).toBeTruthy()
    await fireEvent.press(screen.getByText('Retake'))
    expect(mockReplace).toHaveBeenCalledWith('/diagnosis/camera')
  })

  it('names the real reason for a crop outside the list and sends to the choice of the crop', async () => {
    await render(<UnknownResult view={view('unknown', 'banana')} onBack={jest.fn()} />)

    expect(screen.getByText('The app does not recognize this crop yet')).toBeTruthy()
    await fireEvent.press(screen.getByText('Retake'))
    expect(mockReplace).toHaveBeenCalledWith('/diagnosis')
  })
})

describe('the offline card', () => {
  it('shows the number in the queue and opens the queue', async () => {
    const onOpenQueue = jest.fn()
    await render(<OfflineCard queued={2} onOpenQueue={onOpenQueue} />)

    expect(screen.getByText('No connection to the server')).toBeTruthy()
    expect(screen.getByText('In the queue: 2')).toBeTruthy()
    await fireEvent.press(screen.getByText('Open the queue'))
    expect(onOpenQueue).toHaveBeenCalledTimes(1)
  })

  it('has no queue line and no button for an empty queue', async () => {
    await render(<OfflineCard queued={0} onOpenQueue={jest.fn()} />)

    expect(screen.queryByText(/In the queue/)).toBeNull()
    expect(screen.queryByText('Open the queue')).toBeNull()
  })
})

describe('the treatment plan', () => {
  const treatments: Treatment[] = [
    { product: 'Bio', type: 'biological', method: 'Spray.' },
    {
      product: 'Chem',
      type: 'chemical',
      dosage: '25 g per 10 l',
      method: 'Remove leaves. Spray in the evening.',
    },
  ]

  it('puts the first chemical product first as the main one, with numbered steps and the other below', async () => {
    await render(<TreatmentPlan treatments={treatments} placeholder={false} />)

    expect(screen.getByText('Chem')).toBeTruthy()
    expect(screen.getByText('Main')).toBeTruthy()
    expect(screen.getByText('25 g per 10 l')).toBeTruthy()
    expect(screen.getByLabelText('1. Remove leaves.')).toBeTruthy()
    expect(screen.getByLabelText('2. Spray in the evening.')).toBeTruthy()
    expect(screen.getByText('Other products')).toBeTruthy()
  })

  it('hides the shop button when the feature is off', async () => {
    mockShops = false
    await render(<TreatmentPlan treatments={treatments} placeholder={false} />)

    expect(screen.queryByText('Find in shops')).toBeNull()
  })
})
