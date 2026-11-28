import { fireEvent, render, screen } from '@testing-library/react-native'

import { initI18n } from '@/i18n'

import { FieldPointMap } from './FieldPointMap'

const mockFlyTo = jest.fn()

jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    Map: ({
      children,
      onPress,
      onRegionDidChange,
      attributionPosition,
    }: {
      attributionPosition?: unknown
      children: unknown
      onPress: (e: unknown) => void
      onRegionDidChange: (e: unknown) => void
    }) => (
      <View
        testID="map"
        {...({ onTap: onPress, onZoom: onRegionDidChange, attributionPosition } as object)}
      >
        {children as never}
      </View>
    ),
    Camera: function Camera({ ref }: { ref?: React.Ref<unknown> }) {
      React.useImperativeHandle(ref, () => ({ flyTo: (...a: unknown[]) => mockFlyTo(...a) }))
      return null
    },
    Marker: ({ id, children }: { id: string; children: unknown }) => (
      <View testID={`marker-${id}`}>{children as never}</View>
    ),
  }
})

const tap = (lngLat: [number, number]) =>
  fireEvent(screen.getByTestId('map'), 'tap', { nativeEvent: { lngLat } })
const zoomTo = (zoom: number) =>
  fireEvent(screen.getByTestId('map'), 'zoom', { nativeEvent: { zoom } })

const view = (point: { latitude: number; longitude: number } | null, onPick = jest.fn()) => (
  <FieldPointMap point={point} onPick={onPick} onTouchActive={jest.fn()} />
)

beforeAll(async () => {
  await initI18n('ru')
})
beforeEach(() => mockFlyTo.mockClear())

describe('FieldPointMap', () => {
  it('picks the tapped point rounded to six digits, latitude first', async () => {
    const onPick = jest.fn()
    await render(view(null, onPick))
    await tap([76.9123456789, 43.2567891234])
    expect(onPick).toHaveBeenCalledWith({ latitude: 43.256789, longitude: 76.912346 })
  })

  it('draws the pin only when there is a point', async () => {
    const empty = await render(view(null))
    expect(screen.queryByTestId('marker-field')).toBeNull()
    await empty.rerender(view({ latitude: 43.2, longitude: 76.9 }))
    expect(screen.getByTestId('marker-field')).toBeTruthy()
  })

  it('flies to a point that comes from outside with a close zoom', async () => {
    const map = await render(view(null))
    expect(mockFlyTo).not.toHaveBeenCalled()
    await map.rerender(view({ latitude: 43.2, longitude: 76.9 }))
    expect(mockFlyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [76.9, 43.2], zoom: 15 }),
    )
  })

  it('does not move a close camera on a tap', async () => {
    const map = await render(view(null))
    await zoomTo(16)
    await tap([76.9, 43.2])
    await map.rerender(view({ latitude: 43.2, longitude: 76.9 }))
    expect(mockFlyTo).not.toHaveBeenCalled()
  })

  it('does not move the camera on a tap when editing a field that has a point', async () => {
    const map = await render(view({ latitude: 43.2, longitude: 76.9 }))
    await tap([77.0, 43.3])
    await map.rerender(view({ latitude: 43.3, longitude: 77.0 }))
    expect(mockFlyTo).not.toHaveBeenCalled()
  })

  it('exposes the map as one image for screen readers', async () => {
    await render(view(null))
    expect(screen.getByRole('image', { name: 'Карта поля: точка не отмечена' })).toBeTruthy()
  })

  it('keeps the attribution out of the bottom right corner of the "My place" button', async () => {
    await render(view(null))
    expect(screen.getByTestId('map').props.attributionPosition).toEqual({ top: 8, right: 8 })
  })

  it('reports the touch start and the end', async () => {
    const onTouchActive = jest.fn()
    await render(<FieldPointMap point={null} onPick={jest.fn()} onTouchActive={onTouchActive} />)
    const frame = screen.getByLabelText('Карта поля: точка не отмечена')
    await fireEvent(frame, 'touchStart')
    await fireEvent(frame, 'touchEnd', { nativeEvent: { touches: [] } })
    expect(onTouchActive.mock.calls).toEqual([[true], [false]])
  })

  it('stays active while a second finger is still on the map', async () => {
    const onTouchActive = jest.fn()
    await render(<FieldPointMap point={null} onPick={jest.fn()} onTouchActive={onTouchActive} />)
    const frame = screen.getByLabelText('Карта поля: точка не отмечена')
    await fireEvent(frame, 'touchStart')
    await fireEvent(frame, 'touchStart')
    await fireEvent(frame, 'touchEnd', { nativeEvent: { touches: [{}] } })
    await fireEvent(frame, 'touchEnd', { nativeEvent: { touches: [] } })
    expect(onTouchActive.mock.calls).toEqual([[true], [true], [true], [false]])
  })
})
