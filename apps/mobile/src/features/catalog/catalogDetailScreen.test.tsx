import { fireEvent, render, screen } from '@testing-library/react-native'

import type { DiseaseDetail } from '@/api/diseases'
import CatalogDetailScreen from '@/app/(app)/catalog/[code]'
import { initI18n } from '@/i18n'

const mockDetail = jest.fn()
const mockBack = jest.fn()
let mockParams: { code: string; section?: string } = { code: 'potato__late_blight' }

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => mockParams,
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/store/settings', () => ({
  useSettings: (select: (s: { language: string }) => unknown) => select({ language: 'en' }),
}))
jest.mock('@/services', () => ({
  diseaseCatalog: { detail: (...args: unknown[]) => mockDetail(...args) },
}))

const LONG_NAME = 'Potato tuber black scurf and stem canker caused by Rhizoctonia'

const DETAIL: DiseaseDetail = {
  disease: {
    code: 'potato__late_blight',
    cropCode: 'potato',
    kind: 'oomycete',
    severity: 'high',
    name: LONG_NAME,
    latinName: 'Phytophthora infestans',
  },
  symptoms: ['Dark spots on the leaves', 'White coating under the leaf'],
  conditions: 'Humid and cool weather',
  prevention: undefined,
  treatments: [
    { product: 'Fungicide A', type: 'chemical', dosage: '2 l/ha', method: 'Spray' },
    { product: 'Biological agent B', type: 'biological', dosage: '1 kg/ha' },
  ],
}

beforeAll(() => {
  initI18n('en')
})

beforeEach(() => {
  jest.clearAllMocks()
  mockParams = { code: 'potato__late_blight' }
  mockDetail.mockResolvedValue(DETAIL)
})

describe('catalog card section order', () => {
  const WITH_PREVENTION: DiseaseDetail = { ...DETAIL, prevention: 'Rotate the crops' }

  // the section headings in the order they appear on the screen
  async function headings(): Promise<string[]> {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    return screen
      .getAllByText(/^(Symptoms|Conditions for growth|Prevention)$/)
      .map((node) => String(node.props.children))
  }

  it('keeps the usual order without the parameter', async () => {
    mockDetail.mockResolvedValue(WITH_PREVENTION)
    expect(await headings()).toEqual(['Symptoms', 'Conditions for growth', 'Prevention'])
  })

  it('puts prevention before the symptoms for section=prevention', async () => {
    mockParams = { code: 'potato__late_blight', section: 'prevention' }
    mockDetail.mockResolvedValue(WITH_PREVENTION)
    expect(await headings()).toEqual(['Prevention', 'Symptoms', 'Conditions for growth'])
  })

  it('ignores an unknown section value', async () => {
    mockParams = { code: 'potato__late_blight', section: 'junk' }
    mockDetail.mockResolvedValue(WITH_PREVENTION)
    expect(await headings()).toEqual(['Symptoms', 'Conditions for growth', 'Prevention'])
  })
})

describe('catalog card screen', () => {
  it('asks the reference for the code of the route', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    expect(mockDetail).toHaveBeenCalledWith('potato__late_blight')
  })

  it('shows the name in full, with the kind, the Latin name and the danger', async () => {
    await render(<CatalogDetailScreen />)
    const name = await screen.findByText(LONG_NAME)
    // the list keeps two lines; the card does not cut the name
    expect(name.props.numberOfLines).toBeUndefined()
    expect(screen.getByText('Oomycete · Phytophthora infestans')).toBeTruthy()
    expect(screen.getByText('Dangerous')).toBeTruthy()
  })

  it('does not make the line of the disease a button: a tap on it does nothing', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    // the only button of the screen that carries the name would be a dead one
    expect(screen.queryByRole('button', { name: new RegExp(LONG_NAME) })).toBeNull()
    expect(screen.getByLabelText(new RegExp(`^${LONG_NAME}\\.`))).toBeTruthy()
  })

  it('has no treatment and no dosage notice for a healthy leaf', async () => {
    mockDetail.mockResolvedValue({
      disease: {
        code: 'potato__healthy',
        cropCode: 'potato',
        kind: 'healthy',
        severity: null,
        name: 'Healthy potato leaf',
      },
      treatments: [],
    } satisfies DiseaseDetail)
    await render(<CatalogDetailScreen />)
    await screen.findByText('Healthy potato leaf')
    expect(screen.queryByText('Treatment')).toBeNull()
    expect(screen.queryByText(/Check the dosage/)).toBeNull()
    expect(screen.queryByText('Dangerous')).toBeNull()
  })

  it('shows a disease of the kind "other" like any other disease', async () => {
    mockDetail.mockResolvedValue({
      disease: {
        code: 'potato__other',
        cropCode: 'potato',
        kind: 'other',
        severity: 'low',
        name: 'Other trouble',
      },
      treatments: [{ product: 'Remedy C', type: 'chemical' }],
    } satisfies DiseaseDetail)
    await render(<CatalogDetailScreen />)
    expect(await screen.findByText('Other trouble')).toBeTruthy()
    expect(screen.getByText('Other')).toBeTruthy()
    expect(screen.getByText('Remedy C')).toBeTruthy()
  })

  it('shows the sections that have a text, and skips the ones that have none', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    expect(screen.getByText('Symptoms')).toBeTruthy()
    expect(screen.getByText('Dark spots on the leaves')).toBeTruthy()
    expect(screen.getByText('White coating under the leaf')).toBeTruthy()
    expect(screen.getByText('Conditions for growth')).toBeTruthy()
    expect(screen.getByText('Humid and cool weather')).toBeTruthy()
    expect(screen.queryByText('Prevention')).toBeNull()
  })

  it('opens on the chemical treatment and has the biological one in its tab', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    expect(screen.getByText('Treatment')).toBeTruthy()
    expect(screen.getByText('Fungicide A')).toBeTruthy()
    expect(screen.queryByText('Biological agent B')).toBeNull()
    await fireEvent.press(screen.getByText('Biological'))
    expect(screen.getByText('Biological agent B')).toBeTruthy()
    expect(screen.queryByText('Fungicide A')).toBeNull()
    await fireEvent.press(screen.getByText('Chemical'))
    expect(screen.getByText('Fungicide A')).toBeTruthy()
  })

  it('always shows the safety notice above the treatment', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    expect(screen.getByText(/Check the dosage against the product label/)).toBeTruthy()
  })

  it('shows a failure with a retry that loads the card again', async () => {
    mockDetail.mockRejectedValueOnce(new Error('boom'))
    await render(<CatalogDetailScreen />)
    expect(await screen.findByText('Could not load the card from the catalog')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByText(LONG_NAME)).toBeTruthy()
  })

  it('goes back with the arrow', async () => {
    await render(<CatalogDetailScreen />)
    await screen.findByText(LONG_NAME)
    await fireEvent.press(screen.getByLabelText('Back'))
    expect(mockBack).toHaveBeenCalled()
  })
})
