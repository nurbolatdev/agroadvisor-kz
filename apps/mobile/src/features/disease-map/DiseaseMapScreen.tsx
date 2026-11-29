import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { DiseaseAlert, DiseaseMapPeriod } from '@/api/diseaseMap'
import { AppText, BackHeader } from '@/components/ui'
import { isFeatureEnabled } from '@/features/access/featureAccess'
import { useProfile } from '@/services'
import { colors, radii, spacing } from '@/theme/tokens'

import { DiseaseMap } from './DiseaseMap'
import { DiseaseMapFilters, DiseaseMapNotice } from './DiseaseMapFilters'
import { DiseaseMapPanel } from './DiseaseMapPanel'
import { DiseaseMapStatus } from './DiseaseMapStatus'
import { COUNTRY_CENTER, COUNTRY_ZOOM, REGION_ZOOM, buttonsDisease, pickAlert } from './helpers'
import { useDiseaseMap, type DiseaseMapState } from './useDiseaseMap'
import { useOutbreakAlert } from './useOutbreakAlert'

// The disease map (screen 27): the map under the header, the filters over it, the panel with the outbreak
// banner and the states outside it (the section is closed, the map did not load).
export function DiseaseMapScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const enabled = isFeatureEnabled('diseaseMap')
  const [period, setPeriod] = useState<DiseaseMapPeriod>('7d')
  const [chosen, setChosen] = useState<{ code: string; name: string } | null>(null)
  const { state, reload } = useDiseaseMap({ period, disease: chosen?.code ?? null })
  const regionId = useProfile((s) => s.me?.regionId ?? null)
  const phase = useProfile((s) => s.phase)
  const load = useProfile((s) => s.load)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [focus, setFocus] = useState<{ regionId: number } | null>(null)
  const { alertId } = useLocalSearchParams<{ alertId?: string }>()
  const { alerts, opened, openedMissing } = useOutbreakAlert(alertId)

  useEffect(() => {
    void load()
  }, [load])

  // the screen opened from a notification starts on the disease and the region of that alert, for a week
  // (applied once per alert, while rendering; the alert can arrive after the first map request,
  // which is then read again with these filters)
  const [appliedId, setAppliedId] = useState<string | null>(null)
  if (opened && appliedId !== opened.id) {
    setAppliedId(opened.id)
    setChosen({ code: opened.diseaseCode, name: opened.diseaseName })
    setPeriod('7d')
    setFocus({ regionId: opened.regionId })
  }

  // the camera starts at the region of the farmer, so the map waits for the profile
  const waiting = phase === 'idle' || phase === 'loading'
  const shown: DiseaseMapState = state.status === 'ready' && waiting ? { status: 'loading' } : state

  if (!enabled || shown.status !== 'ready') {
    return <DiseaseMapStatus enabled={enabled} state={shown} reload={reload} />
  }

  // the camera starts at the region of the opened alert, else at the region of the farmer
  const start =
    shown.map.regions.find((region) => opened && region.regionId === opened.regionId) ??
    shown.map.regions.find((region) => region.regionId === regionId)
  const initial = start
    ? { center: { latitude: start.latitude, longitude: start.longitude }, zoom: REGION_ZOOM }
    : { center: COUNTRY_CENTER, zoom: COUNTRY_ZOOM }

  const alert =
    opened && chosen?.code === opened.diseaseCode ? opened : pickAlert(alerts, chosen?.code ?? null)
  const selected = shown.map.regions.find((region) => region.regionId === selectedId) ?? null
  const allHidden =
    shown.map.regions.length > 0 && shown.map.regions.every((r) => typeof r.cases !== 'number')
  const chooseRegion = (id: number) => {
    setSelectedId(id)
    setFocus({ regionId: id })
  }
  const openAlert = (opened: DiseaseAlert) => {
    setChosen({ code: opened.diseaseCode, name: opened.diseaseName })
    setPeriod('7d')
    setFocus({ regionId: opened.regionId })
  }

  return (
    <View style={styles.screen}>
      <BackHeader
        title={t('diseaseMap.title')}
        backLabel={t('common.back')}
        onBack={() => router.back()}
      />
      <View style={styles.map}>
        <DiseaseMap
          regions={shown.map.regions}
          selectedId={selectedId}
          focus={focus}
          initial={initial}
          onSelect={chooseRegion}
        />
        <DiseaseMapFilters
          period={period}
          disease={chosen?.code ?? null}
          diseaseName={chosen?.name ?? null}
          diseases={shown.map.diseases}
          onDisease={setChosen}
          onTogglePeriod={() => setPeriod((p) => (p === '7d' ? '30d' : '7d'))}
        />
        <DiseaseMapNotice refreshing={shown.refreshing} failed={shown.failed} onRetry={reload} />
        {openedMissing && (
          <View style={styles.missing}>
            <AppText variant="small" color={colors.textMuted}>
              {t('diseaseMap.alertGone')}
            </AppText>
          </View>
        )}
      </View>
      <DiseaseMapPanel
        alert={alert}
        region={selected}
        allHidden={allHidden}
        minCases={shown.map.minCases}
        disease={buttonsDisease({ disease: chosen?.code ?? null, region: selected, alert })}
        onAlert={openAlert}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  map: { flex: 1 },
  missing: {
    position: 'absolute',
    top: spacing.xxl + spacing.xl,
    alignSelf: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
})
