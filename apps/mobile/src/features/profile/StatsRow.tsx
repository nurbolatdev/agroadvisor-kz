import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, radii, spacing } from '@/theme/tokens'

import type { Counted, ProfileStats } from './useProfileStats'

const DASH = '–'

type StatKey = 'fields' | 'diagnoses' | 'consultations'

function Stat({ kind, counted }: { kind: StatKey; counted: Counted | null }) {
  const { t } = useTranslation()
  const value = counted === null ? DASH : `${counted.count}${counted.more ? '+' : ''}`
  // the caption agrees with the number ("1 поле", "5 полей"); with no number it is neutral
  const label =
    counted === null
      ? t('profile.stats.noData')
      : t(`profile.stats.${kind}`, { count: counted.count })
  const name = t(`profile.stats.${kind}`, { count: counted?.count ?? 0 })
  return (
    <View
      accessible
      accessibilityLabel={
        counted === null ? `${name}: ${t('profile.stats.noData')}` : `${value} ${label}`
      }
      style={styles.stat}
    >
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

// The counters under the user card (screen 21): fields, diagnoses, consultations. A counter of a feature
// that is off (undefined) is not drawn; the others share the width.
export function StatsRow({ stats }: { stats: ProfileStats }) {
  const kinds: StatKey[] = ['fields', 'diagnoses', 'consultations']
  return (
    <View style={styles.row}>
      {kinds.map((kind) =>
        stats[kind] === undefined ? null : <Stat key={kind} kind={kind} counted={stats[kind]} />,
      )}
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
