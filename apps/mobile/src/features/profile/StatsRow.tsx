import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, radii, spacing } from '@/theme/tokens'

import type { ProfileStats } from './useProfileStats'

const DASH = '–'

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
      <AppText variant="h1" color={colors.primary}>
        {value}
      </AppText>
      <AppText
        variant="small"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={styles.label}
      >
        {label}
      </AppText>
    </View>
  )
}

// The three counters under the user card (screen 21): fields, diagnoses, consultations.
export function StatsRow({ stats }: { stats: ProfileStats }) {
  const { t } = useTranslation()
  const { fields, diagnoses, consultations } = stats
  return (
    <View style={styles.row}>
      <Stat value={fields === null ? DASH : String(fields)} label={t('profile.stats.fields')} />
      <Stat
        value={diagnoses === null ? DASH : `${diagnoses.count}${diagnoses.more ? '+' : ''}`}
        label={t('profile.stats.diagnoses')}
      />
      <Stat
        value={consultations === null ? DASH : String(consultations)}
        label={t('profile.stats.consultations')}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  label: { textAlign: 'center' },
})
