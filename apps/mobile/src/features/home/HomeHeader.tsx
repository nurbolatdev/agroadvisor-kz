import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import type { Language } from '@/i18n'
import { NotificationsBell } from '@/features/notifications/NotificationsBell'
import { colors, spacing } from '@/theme/tokens'

import { dayPartOf, firstNameOf, formatToday } from './greeting'

type Props = {
  // the full name of the farmer; null while the profile is not loaded
  fullName: string | null | undefined
  now?: Date
}

// The top of the home screen (screens 04 and 05): the greeting by the part of the day, the date, and the bell
// of the notifications on the right.
export function HomeHeader({ fullName, now = new Date() }: Props) {
  const { t, i18n } = useTranslation()
  const name = firstNameOf(fullName)
  const greeting = t(`home.greeting.${dayPartOf(now.getHours())}`)

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <AppText variant="h1" accessibilityRole="header" numberOfLines={2}>
          {name ? t('home.greetingWithName', { greeting, name }) : greeting}
        </AppText>
        <AppText variant="small" color={colors.textMuted}>
          {formatToday(now, i18n.language as Language)}
        </AppText>
      </View>
      <NotificationsBell />
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  text: { flex: 1, gap: spacing.xs },
})
