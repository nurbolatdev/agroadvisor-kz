import { useRouter } from 'expo-router'
import { Camera, ScanLine } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import { AppText, BackHeader, Button, Screen } from '@/components/ui'
import { FEATURE_FLAGS } from '@/features/access/featureAccess'
import { agrochemistsRoute } from '@/features/agrochemists/route'
import { askRoute } from '@/features/community/route'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { isCrop } from './crops'
import { resultActions } from './resultActions'
import { useRetake } from './useRetake'

// Frame 12, the top part: the model could not tell (status unknown), most often because there is no plant of
// this crop in the picture. One big action, "Retake". The other next steps come from `resultActions` and
// stay below it as lighter buttons.
export function UnknownResult({ view, onBack }: { view: DiagnosisResult; onBack: () => void }) {
  const { t } = useTranslation()
  const router = useRouter()
  const retake = useRetake(view.crop)
  // the rule for `unknown` does not depend on the photo
  const actions = resultActions(
    { kind: 'unknown' },
    { hasPhoto: true, features: FEATURE_FLAGS },
  ).map((action) => action.type)
  // a crop outside the list: the photo may be fine, the app just does not know this crop
  const copy = isCrop(view.crop) ? 'unknown' : 'unsupported'

  return (
    <Screen scroll>
      <BackHeader title={t('diagnosis.title')} backLabel={t('common.back')} onBack={onBack} />
      <View style={styles.body}>
        <View style={styles.mark}>
          <ScanLine size={sizes.successIcon} color={colors.warningStrong} />
        </View>
        <AppText variant="h1" style={styles.center}>
          {t(`diagnosis.result.${copy}.title`)}
        </AppText>
        <AppText color={colors.textMuted} style={styles.center}>
          {t(`diagnosis.result.${copy}.text`)}
        </AppText>
        {view.placeholder ? (
          <AppText variant="small" color={colors.danger} style={styles.center}>
            {t('diagnosis.result.placeholder')}
          </AppText>
        ) : null}
        <View style={styles.actions}>
          <Button label={t('diagnosis.result.actions.retake')} icon={Camera} onPress={retake} />
          {actions.includes('askAgronomist') ? (
            <Button
              label={t('diagnosis.result.actions.askAgronomist')}
              variant="secondary"
              onPress={() =>
                router.push(agrochemistsRoute({ diagnosisId: view.id, crop: view.crop }))
              }
            />
          ) : null}
          {actions.includes('askCommunity') ? (
            <Button
              label={t('diagnosis.result.actions.askCommunity')}
              variant="secondary"
              onPress={() => router.push(askRoute({ diagnosisId: view.id, crop: view.crop }))}
            />
          ) : null}
          {actions.includes('offlineHint') ? (
            <AppText variant="small" color={colors.textMuted} style={styles.center}>
              {t('diagnosis.result.actions.offlineHint')}
            </AppText>
          ) : null}
        </View>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  body: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xl },
  mark: {
    width: sizes.successMark,
    height: sizes.successMark,
    borderRadius: radii.pill,
    backgroundColor: colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  center: { textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.md },
})
