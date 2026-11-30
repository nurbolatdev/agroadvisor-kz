import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { RISK_COLORS, RISK_LEVELS, RISK_STROKE } from './helpers'

// The colours of the circles in words (frame 27): high, medium, low and, for the grey ones, not enough data
export function RiskLegend() {
  const { t } = useTranslation()
  return (
    <View style={styles.row}>
      {RISK_LEVELS.map((level) => (
        <View key={level} style={styles.item}>
          <View
            style={[
              styles.swatch,
              { backgroundColor: RISK_COLORS[level], borderColor: RISK_STROKE[level] },
            ]}
          />
          <AppText variant="caption" color={colors.textMuted}>
            {t(`diseaseMap.level.${level}`)}
          </AppText>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: {
    width: sizes.iconXs,
    height: sizes.iconXs,
    borderRadius: radii.sm / 2,
    borderWidth: 1,
  },
})
