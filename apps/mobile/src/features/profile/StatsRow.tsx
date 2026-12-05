import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, radii, spacing } from '@/theme/tokens'

import type { ProfileStats, StatValue } from './useProfileStats'

const DASH = '–'
const ELLIPSIS = '…'

type StatKey = 'fields' | 'diagnoses' | 'consultations'

function Stat({ kind, stat }: { kind: StatKey; stat: StatValue }) {
  const { t } = useTranslation()
  const counted = typeof stat === 'object' ? stat : null
  // the name of the counter without a number ("полей"), for the states with no number
  const name = t(`profile.stats.${kind}`, { count: 0 })
  const value = counted
    ? `${counted.count}${counted.more ? '+' : ''}`
    : stat === 'loading'
      ? ELLIPSIS
      : DASH
  // the caption agrees with the number ("1 поле", "5 полей"); while loading it is the name, on a failure
  // with no earlier number it says there is no data
  // for a lower bound ("more than 21") the noun is always the plural form, whatever the last digit is
  const label = counted
    ? counted.more
      ? name
      : t(`profile.stats.${kind}`, { count: counted.count })
    : stat === 'loading'
      ? name
      : t('profile.stats.noData')
  // a screen reader hears "more than 20" for a lower bound, not "20 plus"
  const spoken = counted
    ? counted.more
      ? `${t('profile.stats.moreThan', { count: counted.count })} ${label}`
      : `${counted.count} ${label}`
    : `${name}: ${t(stat === 'loading' ? 'profile.stats.loading' : 'profile.stats.noData')}`
  return (
    <View accessible accessibilityLabel={spoken} style={styles.stat}>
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
        stats[kind] === undefined ? null : <Stat key={kind} kind={kind} stat={stats[kind]} />,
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
