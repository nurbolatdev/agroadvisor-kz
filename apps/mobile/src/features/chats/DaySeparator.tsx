import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, spacing } from '@/theme/tokens'

import { dayLabel } from './messages'

// The line above the first message of a day, in the middle of the chat ("Today", frames 17, 17a).
export function DaySeparator({ at }: { at: string }) {
  const { t, i18n } = useTranslation()
  const label = dayLabel(at, new Date(), i18n.language)
  if (label === null) return null
  const text =
    label === 'today'
      ? t('chats.chat.today')
      : label === 'yesterday'
        ? t('chats.chat.yesterday')
        : label.date
  return (
    <AppText variant="small" color={colors.textMuted} style={styles.text}>
      {text}
    </AppText>
  )
}

const styles = StyleSheet.create({
  text: { textAlign: 'center', paddingVertical: spacing.sm },
})
