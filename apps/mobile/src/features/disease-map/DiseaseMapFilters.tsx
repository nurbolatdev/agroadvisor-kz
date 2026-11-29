import { useTranslation } from 'react-i18next'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'

import type { DiseaseMapPeriod, MapDisease } from '@/api/diseaseMap'
import { AppText, Button, Chip } from '@/components/ui'
import { colors, radii, spacing } from '@/theme/tokens'

import { type DiseaseMapProblem, chipOrder } from './helpers'

type Props = {
  period: DiseaseMapPeriod
  disease: string | null
  // the name of the chosen disease remembered from the answer it came with
  diseaseName: string | null
  diseases: MapDisease[]
  onDisease: (disease: { code: string; name: string } | null) => void
  onTogglePeriod: () => void
}

// The chips over the map (frame 27): the chosen disease first, "All diseases", the period that switches
// 7 <-> 30 days with one touch, then the other diseases (most farmers first).
export function DiseaseMapFilters({
  period,
  disease,
  diseaseName,
  diseases,
  onDisease,
  onTogglePeriod,
}: Props) {
  const { t } = useTranslation()
  const chips = chipOrder(diseases, disease, diseaseName)
  const chosen = disease ? chips[0] : null
  const others = disease ? chips.slice(1) : chips

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      style={styles.row}
    >
      {chosen && <Chip label={chosen.name} selected onPress={() => onDisease(null)} />}
      <Chip
        label={t('diseaseMap.filters.all')}
        selected={!disease}
        onPress={() => onDisease(null)}
      />
      <Chip
        label={t(`diseaseMap.filters.period.${period}`)}
        hint={t('diseaseMap.filters.periodHint')}
        onPress={onTogglePeriod}
      />
      {others.map((chip) => (
        <Chip key={chip.code} label={chip.name} onPress={() => onDisease(chip)} />
      ))}
    </ScrollView>
  )
}

type NoticeProps = { refreshing: boolean; failed: DiseaseMapProblem | null; onRetry: () => void }

// What the shown map says about its refresh: an indicator on its way, the reason and a retry when it failed
export function DiseaseMapNotice({ refreshing, failed, onRetry }: NoticeProps) {
  const { t } = useTranslation()
  if (refreshing) {
    return (
      <ActivityIndicator
        color={colors.primary}
        style={styles.busy}
        accessibilityLabel={t('diseaseMap.loading')}
      />
    )
  }
  if (!failed) return null
  return (
    <View style={styles.failed} accessibilityLiveRegion="polite">
      <AppText variant="small" color={colors.danger} style={styles.text}>
        {t(`diseaseMap.errors.${failed}`)}
      </AppText>
      <Button label={t('common.retry')} variant="ghost" onPress={onRetry} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { position: 'absolute', top: spacing.sm, left: 0, right: 0 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  busy: { position: 'absolute', bottom: spacing.lg, alignSelf: 'center' },
  failed: {
    position: 'absolute',
    bottom: spacing.lg,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  text: { flex: 1 },
})
