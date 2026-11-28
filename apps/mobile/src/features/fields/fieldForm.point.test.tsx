import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import type { Field } from '@/api/fields'
import { initI18n } from '@/i18n'

import { EditFieldScreen, NewFieldScreen } from './FieldFormScreen'
import { pointChange } from './helpers'

const mockApi = { get: jest.fn(), create: jest.fn(), update: jest.fn() }
const mockBack = jest.fn()
const mockTouch = { active: (_on: boolean) => {} }

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => ({ id: 'f1' }),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/lib/location/expoLocation')
jest.mock('./FieldPointMap', () => {
  const { Pressable, Text } = require('react-native')
  return {
    FieldPointMap: ({
      onPick,
      onTouchActive,
    }: {
      onPick: (p: unknown) => void
      onTouchActive: (on: boolean) => void
    }) => {
      mockTouch.active = onTouchActive
      return (
        <Pressable onPress={() => onPick({ latitude: 43.25, longitude: 76.9 })}>
          <Text>pick</Text>
        </Pressable>
      )
    },
  }
})
jest.mock('@/services', () => ({
  fieldsApi: {
    get: (...a: unknown[]) => mockApi.get(...a),
    create: (...a: unknown[]) => mockApi.create(...a),
    update: (...a: unknown[]) => mockApi.update(...a),
  },
}))

const POINT = { latitude: 43.25, longitude: 76.9 }
const field = (location: Field['location'] = null): Field => ({
  id: 'f1',
  name: 'Tomatoes',
  crop: 'tomato',
  area: 2.5,
  areaUnit: 'ha',
  areaHa: 2.5,
  location,
  regionId: null,
  districtId: null,
  createdAt: '2026-11-16T08:00:00Z',
  updatedAt: '2026-11-16T08:00:00Z',
})

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
  mockApi.create.mockResolvedValue(field())
  mockApi.update.mockResolvedValue(field())
})

const fillNew = async () => {
  await fireEvent.changeText(
    screen.getByPlaceholderText('For example, Tomatoes by the river'),
    'North',
  )
  await fireEvent.press(screen.getByText('Tomato'))
  await fireEvent.changeText(screen.getByPlaceholderText('2.5'), '3')
}

type Json = { props?: Record<string, unknown>; children?: Json[] | null } | string
// the `scrollEnabled` the form gave to its scroll view
const scrollEnabled = (): unknown => {
  const find = (node: Json | Json[] | null): unknown => {
    if (!node || typeof node === 'string') return undefined
    if (Array.isArray(node)) return node.map(find).find((v) => v !== undefined)
    if (node.props && 'scrollEnabled' in node.props) return node.props.scrollEnabled
    return find(node.children ?? null)
  }
  return find(screen.toJSON() as Json | Json[] | null)
}

describe('pointChange', () => {
  it('is empty for the same point, the new point or null', () => {
    expect(pointChange(POINT, { latitude: 43.2500001, longitude: 76.9 })).toEqual({})
    expect(pointChange(null, null)).toEqual({})
    expect(pointChange(POINT, { latitude: 44, longitude: 77 })).toEqual({
      location: { latitude: 44, longitude: 77 },
    })
    expect(pointChange(POINT, null)).toEqual({ location: null })
    expect(pointChange(undefined, POINT)).toEqual({ location: POINT })
  })
})

describe('the point in the field form', () => {
  it('creates a field with the point', async () => {
    await render(<NewFieldScreen />)
    await fillNew()
    await fireEvent.press(screen.getByText('pick'))
    await fireEvent.press(screen.getByText('Save the field'))
    await waitFor(() => expect(mockApi.create).toHaveBeenCalled())
    const body = mockApi.create.mock.calls[0][0]
    expect(body.location).toEqual(POINT)
    expect(body).not.toHaveProperty('regionId')
    expect(body).not.toHaveProperty('districtId')
  })

  it('creates a field without a location key when there is no point', async () => {
    await render(<NewFieldScreen />)
    await fillNew()
    await fireEvent.press(screen.getByText('Save the field'))
    await waitFor(() => expect(mockApi.create).toHaveBeenCalled())
    expect(mockApi.create.mock.calls[0][0]).not.toHaveProperty('location')
  })

  it('sends no location when an edit leaves the point as it was', async () => {
    mockApi.get.mockResolvedValue(field(POINT))
    await render(<EditFieldScreen />)
    await fireEvent.press(await screen.findByText('Save'))
    await waitFor(() => expect(mockApi.update).toHaveBeenCalled())
    const body = mockApi.update.mock.calls[0][1]
    expect(body).not.toHaveProperty('location')
    expect(body).not.toHaveProperty('regionId')
    expect(body).not.toHaveProperty('districtId')
  })

  it('sends the new point when it is moved', async () => {
    mockApi.get.mockResolvedValue(field({ latitude: 40, longitude: 70 }))
    await render(<EditFieldScreen />)
    await fireEvent.press(await screen.findByText('pick'))
    await fireEvent.press(screen.getByText('Save'))
    await waitFor(() => expect(mockApi.update).toHaveBeenCalled())
    expect(mockApi.update.mock.calls[0][1].location).toEqual(POINT)
  })

  it('sends null when the point is taken off', async () => {
    mockApi.get.mockResolvedValue(field(POINT))
    await render(<EditFieldScreen />)
    await fireEvent.press(await screen.findByText('Remove the point'))
    await fireEvent.press(screen.getByText('Save'))
    await waitFor(() => expect(mockApi.update).toHaveBeenCalled())
    expect(mockApi.update.mock.calls[0][1].location).toBeNull()
  })

  it('stops the form from scrolling while a finger is on the map', async () => {
    await render(<NewFieldScreen />)
    expect(scrollEnabled()).toBe(true)
    await act(async () => mockTouch.active(true))
    expect(scrollEnabled()).toBe(false)
    await act(async () => mockTouch.active(false))
    expect(scrollEnabled()).toBe(true)
  })
})
