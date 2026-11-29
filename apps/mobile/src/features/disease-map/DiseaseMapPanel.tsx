import { useRouter } from 'expo-router'
import { MessageSquare, SprayCan } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { DiseaseAlert, MapRegion } from '@/api/diseaseMap'
import { Button } from '@/components/ui'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { OutbreakBanner } from './OutbreakBanner'
import { RegionSummary } from './RegionSummary'
import { RiskLegend } from './RiskLegend'

type Props = {
  alert: DiseaseAlert | null
  region: MapRegion | null
  allHidden: boolean
  minCases: number
  // the disease the buttons open; none, no buttons
  disease: string | null
  onAlert: (alert: DiseaseAlert) => void
}

// The sheet under the map (frame 27): the outbreak banner, the legend and the two ways into the catalogue
export function DiseaseMapPanel({ alert, region, allHidden, minCases, disease, onAlert }: Props) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  return (
    <View style={[styles.panel, { paddingBottom: insets.bottom + spacing.lg }]}>
      <View style={styles.handle} />
      {alert && <OutbreakBanner alert={alert} onPress={() => onAlert(alert)} />}
      <RegionSummary region={region} allHidden={allHidden} minCases={minCases} />
      <RiskLegend />
      {disease && (
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button
              label={t('diseaseMap.actions.about')}
              variant="secondary"
              icon={MessageSquare}
              onPress={() =>
                router.push({ pathname: '/catalog/[code]', params: { code: disease } })
              }
            />
          </View>
          <View style={styles.action}>
            <Button
              label={t('diseaseMap.actions.prevention')}
              icon={SprayCan}
              onPress={() =>
                router.push({
                  pathname: '/catalog/[code]',
                  params: { code: disease, section: 'prevention' },
                })
              }
            />
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    backgroundColor: colors.white,
  },
  handle: {
    alignSelf: 'center',
    width: sizes.sheetHandleWidth,
    height: sizes.sheetHandleHeight,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
})
