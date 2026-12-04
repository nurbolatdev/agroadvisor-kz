import { useRouter } from 'expo-router'
import {
  Check,
  ChevronLeft,
  MapPin,
  MessageCircle,
  ShieldCheck,
  TriangleAlert,
  Users,
} from 'lucide-react-native'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { DiagnosisResult } from '@/api/diagnosis'
import { AppText, Badge, Button, ProgressBar } from '@/components/ui'
import { isFeatureEnabled } from '@/features/access/featureAccess'
import { agrochemistsRoute } from '@/features/agrochemists/route'
import { askRoute } from '@/features/community/route'
import { shortSymptoms } from '@/features/diseases/symptoms'
import { useDiseaseDetail } from '@/features/diseases/useDiseaseDetail'
import { photoAttempt } from '@/features/history/photoSource'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { isCrop } from './crops'
import { hasTreatment } from './resultScreen'

type PhotoSource = { uri: string; headers?: Record<string, string> }

// Frame 10: the answer of a confident diagnosis. The photo fills the top of the screen with the back button
// on it; below, on a white sheet, come the status, the name of the disease, the confidence and the actions.
export function OkResult({
  view,
  photo,
  onBack,
}: {
  view: DiagnosisResult
  photo: PhotoSource | null
  onBack: () => void
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { state, reload } = useDiseaseDetail(view.top1.code)
  const [failedAttempt, setFailedAttempt] = useState<string | null>(null)

  const ready = state.status === 'ready'
  // while the reference loads or when it fails, the diagnosis is still there: it shows the class code
  const name = ready ? state.detail.disease.name : view.top1.code
  const latin = ready ? state.detail.disease.latinName : null
  // a healthy leaf is an answer too: no alarm and nothing to buy. It is told by the class code (the classes
  // are named "<crop>__healthy"), so it holds while the reference is still loading or has failed.
  const healthy = view.top1.code.endsWith('__healthy')
  const cropName = isCrop(view.crop) ? t(`diagnosis.crops.${view.crop}`) : view.crop
  const description = ready ? shortSymptoms(state.detail.symptoms, 1)[0] : undefined
  const confidence = view.top1.confidence
  const showPhoto = photo !== null && failedAttempt !== photoAttempt(photo)

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        {showPhoto ? (
          <Image
            source={photo}
            style={styles.image}
            onError={() => setFailedAttempt(photoAttempt(photo))}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={onBack}
          style={[styles.round, { top: insets.top + spacing.sm }]}
        >
          <ChevronLeft size={sizes.icon} color={colors.text} />
        </Pressable>
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.badge}>
          {healthy ? (
            <Badge label={t('diagnosis.result.status.healthy')} tone="success" icon={Check} />
          ) : (
            <Badge
              label={t('diagnosis.result.status.disease')}
              tone="danger"
              icon={TriangleAlert}
            />
          )}
        </View>
        <AppText variant="display" color={colors.text}>
          {name}
        </AppText>
        <AppText variant="small" color={colors.textMuted}>
          {latin ? `${latin} · ${cropName}` : cropName}
        </AppText>

        <View style={styles.tile}>
          <AppText variant="small">{t('diagnosis.result.confidence')}</AppText>
          <AppText variant="h1" color={colors.primaryDark}>
            {Math.round(confidence * 100)}%
          </AppText>
          <ProgressBar value={confidence} />
        </View>

        {description ? <AppText color={colors.textMuted}>{description}</AppText> : null}
        <AppText variant="small" color={colors.textMuted}>
          {t('diagnosis.result.hint')}
        </AppText>
        {view.placeholder ? (
          <AppText variant="small" color={colors.danger}>
            {t('diagnosis.result.placeholder')}
          </AppText>
        ) : null}
        {state.status === 'error' ? (
          <Button label={t('common.retry')} variant="secondary" compact onPress={reload} />
        ) : null}

        <View style={styles.actions}>
          {hasTreatment(view) ? (
            <Button
              label={t('diagnosis.treatment.open')}
              icon={ShieldCheck}
              onPress={() => router.push(`/diagnosis/treatment/${view.id}`)}
            />
          ) : null}
          {isFeatureEnabled('consultations') ? (
            <Button
              label={t('diagnosis.result.actions.askAgronomist')}
              icon={MessageCircle}
              variant="secondary"
              onPress={() =>
                router.push(
                  agrochemistsRoute({
                    diagnosisId: view.id,
                    crop: view.crop,
                    // the code of the class is not a name for the farmer: only the name from the reference goes on
                    name: ready ? name : undefined,
                  }),
                )
              }
            />
          ) : null}
          {!healthy && isFeatureEnabled('shops') ? (
            <Button
              label={t('diagnosis.result.actions.buy')}
              icon={MapPin}
              variant="secondary"
              onPress={() => router.push('/shops')}
            />
          ) : null}
          {isFeatureEnabled('community') ? (
            <Button
              label={t('diagnosis.result.actions.askCommunity')}
              icon={Users}
              variant="secondary"
              onPress={() => router.push(askRoute({ diagnosisId: view.id, crop: view.crop }))}
            />
          ) : null}
        </View>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.primaryDark },
  content: { flexGrow: 1 },
  header: { height: sizes.resultPhoto, backgroundColor: colors.primaryDark },
  image: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  round: {
    position: 'absolute',
    left: spacing.lg,
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    flexGrow: 1,
    marginTop: -spacing.xl,
    padding: spacing.xl,
    gap: spacing.md,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    backgroundColor: colors.white,
  },
  badge: { alignSelf: 'flex-start' },
  tile: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
  },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
})
