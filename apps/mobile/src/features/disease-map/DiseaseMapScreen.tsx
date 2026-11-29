import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { BackHeader } from '@/components/ui'
import { isFeatureEnabled } from '@/features/access/featureAccess'
import { useProfile } from '@/services'
import { colors } from '@/theme/tokens'

import { DiseaseMap } from './DiseaseMap'
import { DiseaseMapStatus } from './DiseaseMapStatus'
import { COUNTRY_CENTER, COUNTRY_ZOOM, REGION_ZOOM } from './helpers'
import { useDiseaseMap, type DiseaseMapState } from './useDiseaseMap'

// The disease map (screen 27): the map under the header and the states outside it (the section is closed,
// the map did not load). The filters, the panel and the opened alert come in the next steps.
export function DiseaseMapScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const enabled = isFeatureEnabled('diseaseMap')
  const { state, reload } = useDiseaseMap({ period: '7d', disease: null })
  const regionId = useProfile((s) => s.me?.regionId ?? null)
  const phase = useProfile((s) => s.phase)
  const load = useProfile((s) => s.load)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  useEffect(() => {
    void load()
  }, [load])

  // the camera starts at the region of the farmer, so the map waits for the profile
  const waiting = phase === 'idle' || phase === 'loading'
  const shown: DiseaseMapState = state.status === 'ready' && waiting ? { status: 'loading' } : state

  if (!enabled || shown.status !== 'ready') {
    return <DiseaseMapStatus enabled={enabled} state={shown} reload={reload} />
  }

  const own = shown.map.regions.find((region) => region.regionId === regionId)
  const initial = own
    ? { center: { latitude: own.latitude, longitude: own.longitude }, zoom: REGION_ZOOM }
    : { center: COUNTRY_CENTER, zoom: COUNTRY_ZOOM }

  return (
    <View style={styles.screen}>
      <BackHeader
        title={t('diseaseMap.title')}
        backLabel={t('common.back')}
        onBack={() => router.back()}
      />
      <DiseaseMap
        regions={shown.map.regions}
        selectedId={selectedId}
        focus={null}
        initial={initial}
        onSelect={setSelectedId}
      />
    </View>
  )
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } })
