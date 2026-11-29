import { fireEvent, render, screen } from '@testing-library/react-native'

import { StyleSheet } from 'react-native'

import type { MapRegion } from '@/api/diseaseMap'
import { initI18n } from '@/i18n'
import { colors, sizes } from '@/theme/tokens'

import { DiseaseMap } from './DiseaseMap'
import { circlePaint } from './helpers'

const mockFlyTo = jest.fn()
const mockSource = jest.fn()
const mockPaint = jest.fn()

jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react')
  const { Pressable, View } = require('react-native')
  return {
    Map: ({ children }: { children: unknown }) => <View testID="map">{children as never}</View>,
    Camera: function Camera({ ref }: { ref?: React.Ref<unknown> }) {
      React.useImperativeHandle(ref, () => ({ flyTo: (...a: unknown[]) => mockFlyTo(...a) }))
      return null
    },
    GeoJSONSource: ({ data, children }: { data: unknown; children: unknown }) => {
      mockSource(data)
      return <View testID="source">{children as never}</View>
    },
    Layer: ({ type, paint }: { type: string; paint?: unknown }) => {
      mockPaint(paint)
      return <View testID={`layer-${type}`} />
    },
    Marker: ({
      id,
      onPress,
      children,
    }: {
      id: string
      onPress?: () => void
      children: unknown
    }) => (
      <Pressable testID={`marker-${id}`} onPress={onPress}>
        {children as never}
      </Pressable>
    ),
  }
})

const region = (regionId: number, name: string, extra: Partial<MapRegion> = {}): MapRegion => ({
  regionId,
  code: `KZ-${regionId}`,
  name,
  latitude: 40 + regionId,
  longitude: 70 + regionId,
  level: 'none',
  cases: null,
  confirmedCases: null,
  growth: null,
  outbreak: false,
  topDisease: null,
  ...extra,
})

const regions = [
  region(1, 'Алматинская область', { level: 'high', cases: 14, outbreak: true }),
  region(2, 'Жамбылская область', { level: 'medium', cases: 7 }),
  region(3, 'Костанайская область'),
]
const initial = { center: { latitude: 48, longitude: 67 }, zoom: 3.5 }

const map = (
  selectedId: number | null = null,
  focus: { regionId: number } | null = null,
  onSelect = jest.fn(),
) => (
  <DiseaseMap
    regions={regions}
    selectedId={selectedId}
    focus={focus}
    initial={initial}
    onSelect={onSelect}
  />
)

beforeAll(async () => {
  await initI18n('ru')
})
beforeEach(() => {
  mockFlyTo.mockClear()
  mockSource.mockClear()
  mockPaint.mockClear()
})

describe('DiseaseMap', () => {
  it('draws a pill per region with the short name and the number', async () => {
    await render(map())
    expect(screen.getByText('Алматинская · 14')).toBeTruthy()
    expect(screen.getByText('Жамбылская · 7')).toBeTruthy()
    expect(screen.getByTestId('layer-circle')).toBeTruthy()
  })

  it('writes the pill in the text colour and gives it a touch-sized height', async () => {
    await render(map())
    const text = StyleSheet.flatten(screen.getByText('Алматинская · 14').props.style)
    expect(text.color).toBe(colors.text)
    const pill = screen.getByLabelText('Алматинская область: высокий уровень, 14 фермеров, вспышка')
    expect(StyleSheet.flatten(pill.props.style).minHeight).toBe(sizes.touch)
  })

  it('shows a hidden region without a number and labels it as too little data', async () => {
    await render(map())
    expect(screen.getByText('Костанайская')).toBeTruthy()
    expect(screen.getByLabelText('Костанайская область: мало данных')).toBeTruthy()
  })

  it('labels the level in words and marks an outbreak', async () => {
    await render(map())
    expect(
      screen.getByLabelText('Алматинская область: высокий уровень, 14 фермеров, вспышка'),
    ).toBeTruthy()
    expect(screen.getByLabelText('Жамбылская область: средний уровень, 7 фермеров')).toBeTruthy()
  })

  it('selects a region by a tap on its pill', async () => {
    const onSelect = jest.fn()
    await render(map(null, null, onSelect))
    await fireEvent.press(screen.getByTestId('marker-region-2'))
    expect(onSelect).toHaveBeenCalledWith(2)
  })

  it('marks the selected region', async () => {
    await render(map(2))
    expect(
      screen.getByLabelText('Жамбылская область: средний уровень, 7 фермеров').props
        .accessibilityState,
    ).toEqual({ selected: true })
  })

  it('gives the source one point per region, hidden ones with zero cases', async () => {
    await render(map())
    const data = mockSource.mock.calls[0][0]
    expect(data.features).toHaveLength(regions.length)
    expect(data.features[0].geometry.coordinates).toEqual([71, 41])
    expect(data.features[2].properties.cases).toBe(0)
  })

  it('paints the circles with the paint of the helper for the chosen region', async () => {
    await render(map())
    expect(mockPaint).toHaveBeenLastCalledWith(circlePaint(null))
    mockPaint.mockClear()
    await render(map(2))
    expect(mockPaint).toHaveBeenLastCalledWith(circlePaint(2))
  })

  it('flies to the region of a new focus and not on the first render', async () => {
    const view = await render(map())
    expect(mockFlyTo).not.toHaveBeenCalled()
    await view.rerender(map(2, { regionId: 2 }))
    expect(mockFlyTo).toHaveBeenCalledTimes(1)
    expect(mockFlyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [72, 42] }))
  })
})
