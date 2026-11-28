import { fireEvent, render, screen } from '@testing-library/react-native'
import { Linking } from 'react-native'

import { initI18n } from '@/i18n'
import type { GeoPoint } from '@/lib/map'

import { FieldPointSection } from './FieldPointSection'

const mockLocate = jest.fn()
const mockClear = jest.fn()
let mockProblem: string | null = null

jest.mock('./useMyPlace', () => ({
  useMyPlace: () => ({
    locating: false,
    problem: mockProblem,
    locate: mockLocate,
    clear: mockClear,
  }),
}))

jest.mock('./FieldPointMap', () => {
  const { Pressable, Text } = require('react-native')
  return {
    FieldPointMap: ({ onPick }: { onPick: (p: unknown) => void }) => (
      <Pressable onPress={() => onPick({ latitude: 1, longitude: 2 })}>
        <Text>map</Text>
      </Pressable>
    ),
  }
})

const POINT: GeoPoint = { latitude: 43.25, longitude: 76.9 }

const view = (point: GeoPoint | null, onChange = jest.fn()) => (
  <FieldPointSection point={point} onChange={onChange} onTouchActive={jest.fn()} />
)

beforeAll(async () => {
  await initI18n('ru')
})
beforeEach(() => {
  mockProblem = null
  mockLocate.mockReset()
  mockClear.mockReset()
})

describe('FieldPointSection', () => {
  it('puts the point of "My place"', async () => {
    mockLocate.mockResolvedValue(POINT)
    const onChange = jest.fn()
    await render(view(null, onChange))
    await fireEvent.press(screen.getByRole('button', { name: 'Моё место' }))
    expect(onChange).toHaveBeenCalledWith(POINT)
  })

  it('keeps the point when no place was found', async () => {
    mockLocate.mockResolvedValue(null)
    const onChange = jest.fn()
    await render(view(POINT, onChange))
    await fireEvent.press(screen.getByRole('button', { name: 'Моё место' }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('takes a tap on the map and clears the problem', async () => {
    const onChange = jest.fn()
    await render(view(null, onChange))
    await fireEvent.press(screen.getByText('map'))
    expect(mockClear).toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledWith({ latitude: 1, longitude: 2 })
  })

  it.each([
    ['denied', 'Доступ к геолокации не дан'],
    ['blocked', 'Геолокация запрещена'],
    ['noPosition', 'Не удалось определить место'],
  ])('says why for %s', async (problem, text) => {
    mockProblem = problem
    await render(view(null))
    expect(screen.getByRole('alert')).toHaveTextContent(new RegExp(text))
  })

  it('offers the settings only when location is blocked', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue()
    mockProblem = 'denied'
    const denied = await render(view(null))
    expect(screen.queryByRole('button', { name: 'Открыть настройки' })).toBeNull()
    await denied.unmount()

    mockProblem = 'blocked'
    await render(view(null))
    await fireEvent.press(screen.getByRole('button', { name: 'Открыть настройки' }))
    expect(open).toHaveBeenCalled()
  })

  it('removes the point, and only when there is one', async () => {
    const onChange = jest.fn()
    const empty = await render(view(null, onChange))
    expect(screen.queryByRole('button', { name: 'Убрать точку' })).toBeNull()
    await empty.unmount()

    await render(view(POINT, onChange))
    await fireEvent.press(screen.getByRole('button', { name: 'Убрать точку' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('changes the hint with the point', async () => {
    const empty = await render(view(null))
    expect(screen.getByText(/Нажмите на карту/)).toBeTruthy()
    await empty.unmount()
    await render(view(POINT))
    expect(screen.queryByText(/Нажмите на карту/)).toBeNull()
    expect(screen.getByText(/Координаты нужны для погоды/)).toBeTruthy()
  })
})
