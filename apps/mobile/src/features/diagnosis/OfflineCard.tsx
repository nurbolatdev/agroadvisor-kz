import { WifiOff } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText, Button } from '@/components/ui'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

// Frame 12, the bottom part: there is no connection, the photo is kept on the phone and goes out when the
// connection is back. `queued` is the number of diagnoses waiting in the queue.
export function OfflineCard({ queued, onOpenQueue }: { queued: number; onOpenQueue: () => void }) {
  const { t } = useTranslation()
  return (
    <View style={styles.card}>
      <WifiOff size={sizes.iconMd} color={colors.info} />
      <View style={styles.text}>
        <AppText variant="h2">{t('diagnosis.offline.title')}</AppText>
        <AppText variant="small" color={colors.textMuted}>
          {t('diagnosis.offline.text')}
        </AppText>
        {queued > 0 ? (
          <View style={styles.queue}>
            <View style={styles.dot} />
            <AppText variant="small">{t('diagnosis.offline.queued', { count: queued })}</AppText>
          </View>
        ) : null}
        {queued > 0 ? (
          <Button
            label={t('diagnosis.offline.open')}
            variant="ghost"
            compact
            onPress={onOpenQueue}
          />
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  text: { flex: 1, gap: spacing.xs },
  queue: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  dot: {
    width: sizes.dot,
    height: sizes.dot,
    borderRadius: radii.pill,
    backgroundColor: colors.warning,
  },
})
