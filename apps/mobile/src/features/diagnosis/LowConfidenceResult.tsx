import { useRouter } from 'expo-router'
import { Camera, Info, Send } from 'lucide-react-native'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, StyleSheet, View } from 'react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import { AppText, BackHeader, Button, ProgressBar, Screen } from '@/components/ui'
import { FEATURE_FLAGS } from '@/features/access/featureAccess'
import { agrochemistsRoute } from '@/features/agrochemists/route'
import { useDiseaseDetail } from '@/features/diseases/useDiseaseDetail'
import { formatPhotoMoment } from '@/features/history/dates'
import { photoAttempt } from '@/features/history/photoSource'
import { useDiagnosis } from '@/services'
import { useSettings } from '@/store/settings'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { isCrop } from './crops'
import { resultActions } from './resultActions'

type PhotoSource = { uri: string; headers?: Record<string, string> }

// Frame 11: the model is not sure. A yellow note, the photo it looked at, the possible variants with their
// shares (no treatment, not even for the first one), and the next steps. The buttons come from
// `resultActions`, so the rules of which one is offered stay in one place.
export function LowConfidenceResult({
  view,
  photo,
  hasPhoto,
  onBack,
}: {
  view: DiagnosisResult
  photo: PhotoSource | null
  hasPhoto: boolean
  onBack: () => void
}) {
  const { t } = useTranslation()
  const language = useSettings((s) => s.language)
  const router = useRouter()
  const selectCrop = useDiagnosis((s) => s.selectCrop)
  const [failedAttempt, setFailedAttempt] = useState<string | null>(null)

  const actions = resultActions(
    { kind: 'lowConfidence', candidates: view.top3 },
    { hasPhoto, features: FEATURE_FLAGS },
  ).map((action) => action.type)
  const candidates = view.top3.filter((candidate) => candidate.code !== 'unknown')
  const showPhoto = photo !== null && failedAttempt !== photoAttempt(photo)
  const taken = formatPhotoMoment(view.createdAt, language)
  const cropName = isCrop(view.crop) ? t(`diagnosis.crops.${view.crop}`) : view.crop

  const retake = () => {
    // a crop the app does not know cannot be kept for the next photo: the farmer picks one again
    if (isCrop(view.crop)) {
      selectCrop(view.crop)
      router.replace('/diagnosis/camera')
    } else {
      router.replace('/diagnosis')
    }
  }

  return (
    <Screen scroll>
      <BackHeader
        title={t('diagnosis.result.title')}
        backLabel={t('common.back')}
        onBack={onBack}
      />
      <View style={styles.body}>
        <View style={styles.note}>
          <Info size={sizes.iconMd} color={colors.warningStrong} />
          <View style={styles.noteText}>
            <AppText variant="h2" color={colors.warningStrong}>
              {t('diagnosis.result.low.title')}
            </AppText>
            <AppText variant="small" color={colors.warningStrong}>
              {t('diagnosis.result.low.text')}
            </AppText>
          </View>
        </View>

        <View style={styles.photoRow}>
          {showPhoto ? (
            <Image
              source={photo}
              style={styles.thumb}
              onError={() => setFailedAttempt(photoAttempt(photo))}
            />
          ) : null}
          <View style={styles.photoText}>
            <AppText variant="h2">
              {taken.date ? t('diagnosis.result.low.photoFrom', { date: taken.date }) : cropName}
            </AppText>
            <AppText variant="small" color={colors.textMuted}>
              {taken.date ? `${cropName} · ${taken.time}` : ''}
            </AppText>
          </View>
        </View>

        <View style={styles.list}>
          {candidates.map((candidate, index) => (
            <Candidate
              key={candidate.code}
              code={candidate.code}
              confidence={candidate.confidence}
              first={index === 0}
            />
          ))}
        </View>
      </View>

      {view.placeholder ? (
        <AppText variant="small" color={colors.danger} style={styles.placeholder}>
          {t('diagnosis.result.placeholder')}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        {actions.includes('askAgronomist') ? (
          <Button
            label={t('diagnosis.result.actions.sendToAgronomist')}
            icon={Send}
            onPress={() =>
              router.push(agrochemistsRoute({ diagnosisId: view.id, crop: view.crop }))
            }
          />
        ) : null}
        {actions.includes('offlineHint') ? (
          <AppText variant="small" color={colors.textMuted}>
            {t('diagnosis.result.actions.offlineHint')}
          </AppText>
        ) : null}
        <Button
          label={t('diagnosis.result.actions.newPhoto')}
          icon={Camera}
          variant="secondary"
          onPress={retake}
        />
      </View>
    </Screen>
  )
}

// One possible variant: the name and the Latin name from the reference (the class code while it does not
// answer), the share and a bar. It opens no card.
function Candidate({
  code,
  confidence,
  first,
}: {
  code: string
  confidence: number
  first: boolean
}) {
  const { state } = useDiseaseDetail(code)
  const ready = state.status === 'ready'
  const name = ready ? state.detail.disease.name : code
  const latin = ready ? state.detail.disease.latinName : null

  return (
    <View style={[styles.candidate, !first && styles.candidateBorder]}>
      <View style={styles.candidateHead}>
        <AppText variant="h2" style={styles.candidateName}>
          {name}
        </AppText>
        <AppText variant="h2" color={first ? colors.primary : colors.textMuted}>
          {Math.round(confidence * 100)}%
        </AppText>
      </View>
      {latin ? (
        <AppText variant="small" color={colors.textMuted}>
          {latin}
        </AppText>
      ) : null}
      <ProgressBar value={confidence} color={first ? colors.primary : colors.textMuted} />
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, marginTop: spacing.md },
  note: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.warningSoft,
  },
  noteText: { flex: 1, gap: spacing.xs },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: sizes.thumbLg, height: sizes.thumbLg, borderRadius: radii.md },
  photoText: { flex: 1, gap: spacing.xs },
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  candidate: { gap: spacing.xs, padding: spacing.lg },
  candidateBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  candidateHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  candidateName: { flex: 1 },
  placeholder: { marginTop: spacing.lg },
  actions: { gap: spacing.sm, marginTop: 'auto', paddingTop: spacing.xl },
})
