import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { DiseaseAlert, DiseaseMapPeriod } from '@/api/diseaseMap'
import { AppText, BackHeader, Button } from '@/components/ui'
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
  const params = useLocalSearchParams<{ alertId?: string | string[] }>()
  const alertId = Array.isArray(params.alertId) ? params.alertId[0] : params.alertId
  const { alerts, opened, openedMissing, openedFailed, retry } = useOutbreakAlert(alertId)
  const insets = useSafeAreaInsets()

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

  // a filter the server refuses (400: the disease is unknown or of another crop) is dropped; "retry" with
  // the same filter would fail again
  const refused =
    chosen !== null &&
    ((shown.status === 'ready' && shown.failed === 'invalid') ||
      (shown.status === 'error' && shown.reason === 'invalid'))
  const onRetry = () => {
    if (refused) setChosen(null)
    else reload()
  }

  if (!enabled || shown.status !== 'ready') {
    return <DiseaseMapStatus enabled={enabled} state={shown} reload={onRetry} />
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
      <View testID="disease-map-header" style={{ paddingTop: insets.top }}>
        <BackHeader
          title={t('diseaseMap.title')}
          backLabel={t('common.back')}
          onBack={() => router.back()}
        />
      </View>
      <View style={styles.map}>
        <DiseaseMap
          regions={shown.map.regions}
          selectedId={selectedId}
          focus={focus}
          initial={initial}
          onSelect={chooseRegion}
        />
        {/* the chips follow the filter that is asked for, the map under them the last answer; while a read
            is on the way (or failed) the notice over the map says so */}
        <DiseaseMapFilters
          period={period}
          disease={chosen?.code ?? null}
          diseaseName={chosen?.name ?? null}
          diseases={shown.map.diseases}
          onDisease={setChosen}
          onTogglePeriod={() => setPeriod((p) => (p === '7d' ? '30d' : '7d'))}
        />
        <DiseaseMapNotice refreshing={shown.refreshing} failed={shown.failed} onRetry={onRetry} />
        {openedMissing && (
          <View style={styles.missing} accessibilityLiveRegion="polite">
            <AppText variant="small" color={colors.textMuted}>
              {t('diseaseMap.alertGone')}
            </AppText>
          </View>
        )}
        {openedFailed && (
          <View style={[styles.missing, styles.failedAlert]} accessibilityLiveRegion="polite">
            <AppText variant="small" color={colors.danger}>
              {t('diseaseMap.alertFailed')}
            </AppText>
            <Button label={t('common.retry')} variant="ghost" onPress={retry} />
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
  failedAlert: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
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
