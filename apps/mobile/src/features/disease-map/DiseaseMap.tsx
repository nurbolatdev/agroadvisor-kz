import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from '@maplibre/maplibre-react-native'
import { TriangleAlert } from 'lucide-react-native'
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import type { MapRegion } from '@/api/diseaseMap'
import { type GeoPoint, MAP_STYLE, toLngLat } from '@/lib/map'
import { colors, fonts, radii, sizes, spacing, typography } from '@/theme/tokens'

import { RISK_COLORS, regionLabel, toFeatureCollection } from './helpers'

const FLY_DURATION_MS = 600
// the number of farmers from which a circle has the largest radius
const FULL_CASES = 20
const NO_REGION = -1

type Props = {
  regions: MapRegion[]
  selectedId: number | null
  // the region the camera flies to; a new object (or id) on each request
  focus: { regionId: number } | null
  initial: { center: GeoPoint; zoom: number }
  onSelect: (regionId: number) => void
}

// The map of screen 27: a circle per region at its centre (colour = level, radius = farmers) and a pill with
// "<region> · N" over it. One of the map files (features/*/*Map.tsx) that import MapLibre (ADR 0013).
export function DiseaseMap({ regions, selectedId, focus, initial, onSelect }: Props) {
  const { t } = useTranslation()
  const camera = useRef<CameraRef>(null)
  const data = useMemo(() => toFeatureCollection(regions), [regions])

  const shown = useRef(regions)
  useEffect(() => {
    shown.current = regions
  }, [regions])

  useEffect(() => {
    if (!focus) return
    const target = shown.current.find((region) => region.regionId === focus.regionId)
    if (!target) return
    camera.current?.flyTo({ center: toLngLat(target), duration: FLY_DURATION_MS })
  }, [focus])

  return (
    <Map style={styles.map} mapStyle={MAP_STYLE} attribution logo>
      <Camera
        ref={camera}
        initialViewState={{ center: toLngLat(initial.center), zoom: initial.zoom }}
      />
      <GeoJSONSource id="disease-regions" data={data}>
        <Layer
          id="disease-regions-circle"
          type="circle"
          paint={{
            'circle-color': [
              'match',
              ['get', 'level'],
              'high',
              RISK_COLORS.high,
              'medium',
              RISK_COLORS.medium,
              'low',
              RISK_COLORS.low,
              RISK_COLORS.none,
            ],
            'circle-opacity': 0.35,
            // the tokens are diameters, the layer wants a radius
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['get', 'cases'],
              0,
              sizes.riskCircleMin / 2,
              FULL_CASES,
              sizes.riskCircleMax / 2,
            ],
            'circle-stroke-color': [
              'match',
              ['get', 'level'],
              'high',
              RISK_COLORS.high,
              'medium',
              RISK_COLORS.medium,
              'low',
              RISK_COLORS.low,
              RISK_COLORS.none,
            ],
            'circle-stroke-width': [
              'case',
              ['==', ['get', 'regionId'], selectedId ?? NO_REGION],
              spacing.xs,
              spacing.xs / 2,
            ],
          }}
        />
      </GeoJSONSource>
      {regions.map((region) => {
        const color = RISK_COLORS[region.level]
        const hidden = typeof region.cases !== 'number'
        const label = hidden
          ? t('diseaseMap.region.hidden', { name: region.name })
          : t(region.outbreak ? 'diseaseMap.region.outbreak' : 'diseaseMap.region.visible', {
              name: region.name,
              level: t(`diseaseMap.level.${region.level}`),
              count: region.cases ?? 0,
            })
        return (
          <Marker
            key={region.regionId}
            id={`region-${region.regionId}`}
            lngLat={toLngLat(region)}
            anchor="center"
            selected={region.regionId === selectedId}
            onPress={() => onSelect(region.regionId)}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: region.regionId === selectedId }}
              style={styles.pill}
            >
              {region.outbreak ? (
                <TriangleAlert
                  size={sizes.mapPinIcon / 2}
                  color={color}
                  importantForAccessibility="no"
                />
              ) : null}
              <Text style={[styles.pillText, { color }]}>{regionLabel(region)}</Text>
            </View>
          </Marker>
        )
      })}
    </Map>
  )
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
  },
  pillText: { ...typography.caption, fontFamily: fonts.semibold },
})
