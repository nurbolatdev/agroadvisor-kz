import { Bell } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import type { DiseaseAlert } from '@/api/diseaseMap'
import { AppText } from '@/components/ui'
import { colors, fonts, radii, sizes, spacing } from '@/theme/tokens'

import { growthLabel } from './helpers'

type Props = { alert: DiseaseAlert; onPress: () => void }

// "Outbreak near your field" (frame 27): the disease, the region, the farmers of the week and the growth.
// A touch filters the map by the disease of the alert.
export function OutbreakBanner({ alert, onPress }: Props) {
  const { t, i18n } = useTranslation()
  const growth = growthLabel(alert.growth, i18n.language)
  const line = [
    alert.diseaseName,
    alert.regionName,
    t('diseaseMap.banner.cases', { count: alert.cases }),
    growth ? t('diseaseMap.banner.growth', { value: growth }) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.banner}>
      <Bell size={sizes.iconMd} color={colors.danger} />
      <View style={styles.text}>
        <AppText variant="body" color={colors.danger} style={styles.title}>
          {t('diseaseMap.banner.title')}
        </AppText>
        <AppText variant="small" color={colors.text}>
          {line}
        </AppText>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  text: { flex: 1 },
  title: { fontFamily: fonts.semibold },
})
