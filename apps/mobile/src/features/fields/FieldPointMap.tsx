import { Camera, type CameraRef, Map, Marker } from '@maplibre/maplibre-react-native'
import { MapPin } from 'lucide-react-native'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { fromLngLat, type GeoPoint, MAP_STYLE, samePoint, toLngLat } from '@/lib/map'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

const FIELD_ZOOM = 15
const FLY_DURATION_MS = 600
// the whole of Kazakhstan, shown while the field has no point
const OVERVIEW = { center: [67.0, 48.0] as [number, number], zoom: 3 }

type Props = {
  point: GeoPoint | null
  onPick: (point: GeoPoint) => void
  // true while a finger is on the map: the form stops scrolling so that a drag moves the map only
  onTouchActive: (active: boolean) => void
}

// The map of the field form: a tap puts the pin, the next tap moves it. The map can be dragged and zoomed
// (rotation and tilt are off). Imports MapLibre, like ShopMap.
export function FieldPointMap({ point, onPick, onTouchActive }: Props) {
  const { t } = useTranslation()
  const camera = useRef<CameraRef>(null)
  const zoom = useRef(point ? FIELD_ZOOM : OVERVIEW.zoom)
  // the point of the last tap, to tell a tap from a point that came from outside (the farmer's place)
  const tapped = useRef<GeoPoint | null>(null)
  const shown = useRef(point)

  const latitude = point?.latitude
  const longitude = point?.longitude

  useEffect(() => {
    const before = shown.current
    const next = latitude === undefined || longitude === undefined ? null : { latitude, longitude }
    shown.current = next
    if (!next || samePoint(before, next)) return
    const near = zoom.current >= FIELD_ZOOM
    // a tap on a map that is already close does not move the camera
    if (near && samePoint(tapped.current, next)) return
    camera.current?.flyTo({
      center: toLngLat(next),
      zoom: Math.max(zoom.current, FIELD_ZOOM),
      duration: FLY_DURATION_MS,
    })
  }, [latitude, longitude])

  return (
    <View
      style={styles.frame}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t(point ? 'fields.point.mapSet' : 'fields.point.mapEmpty')}
      onTouchStart={() => onTouchActive(true)}
      onTouchEnd={(e) => onTouchActive(e.nativeEvent.touches.length > 0)}
      onTouchCancel={() => onTouchActive(false)}
    >
      <Map
        style={styles.map}
        mapStyle={MAP_STYLE}
        attribution
        // the "My place" button sits in the bottom right corner, so the attribution goes to the top right
        attributionPosition={{ top: spacing.sm, right: spacing.sm }}
        logo
        touchRotate={false}
        touchPitch={false}
        onPress={(event) => {
          const picked = fromLngLat(event.nativeEvent.lngLat)
          tapped.current = picked
          onPick(picked)
        }}
        onRegionDidChange={(event) => {
          zoom.current = event.nativeEvent.zoom
        }}
      >
        <Camera
          ref={camera}
          initialViewState={point ? { center: toLngLat(point), zoom: FIELD_ZOOM } : OVERVIEW}
        />
        {point ? (
          <Marker id="field" lngLat={toLngLat(point)} anchor="bottom">
            <View style={styles.pin} importantForAccessibility="no-hide-descendants">
              <MapPin
                size={sizes.fieldPin}
                color={colors.primary}
                fill={colors.white}
                importantForAccessibility="no"
              />
            </View>
          </Marker>
        ) : null}
      </Map>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    height: sizes.fieldMap,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  map: { flex: 1 },
  pin: { width: sizes.fieldPin, height: sizes.fieldPin },
})
