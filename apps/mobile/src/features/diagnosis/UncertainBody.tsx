import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import { AppText, Button, Chip } from '@/components/ui'
import { FEATURE_FLAGS } from '@/features/access/featureAccess'
import { agrochemistsRoute } from '@/features/agrochemists/route'
import { askRoute } from '@/features/community/route'
import { useDiagnosis } from '@/services'
import { colors, spacing } from '@/theme/tokens'

import { CROPS, type Crop, isCrop } from './crops'
import { type ResultAction, resultActions } from './resultActions'
import type { ResultScreen } from './resultScreen'

// the unsure answer with variants (low_confidence) has its own screen, LowConfidenceResult
type UncertainScreen = Exclude<ResultScreen, { kind: 'ok' | 'lowConfidence' }>

function useCropName() {
  const { t } = useTranslation()
  return (code: string) => (isCrop(code) ? t(`diagnosis.crops.${code}`) : code)
}

// The result when the model is not sure (low_confidence, unknown, crop_mismatch). No treatment is shown,
// not even for the top class: the farmer gets the possible variants or the next step. The layout of the
// buttons comes from `resultActions`.
export function UncertainBody({
  view,
  screen,
  photoPath,
}: {
  view: DiagnosisResult
  screen: UncertainScreen
  photoPath: string | null
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const cropName = useCropName()
  const selectCrop = useDiagnosis((s) => s.selectCrop)
  const reanalyze = useDiagnosis((s) => s.reanalyze)
  const [choosing, setChoosing] = useState(false)

  const actions = resultActions(screen, { hasPhoto: photoPath !== null, features: FEATURE_FLAGS })

  const phase = useDiagnosis((s) => s.phase)

  const analyzeAs = (crop: Crop) => {
    // another diagnosis is being prepared or sent: opening its analysis screen would show it as this one
    if (phase === 'preparing' || phase === 'sending') return
    void reanalyze(view.id, crop)
    router.replace('/diagnosis/analysis')
  }

  const run = (action: ResultAction) => {
    switch (action.type) {
      case 'retake':
        // a crop the app does not know cannot be kept for the next photo: the farmer picks one again
        if (isCrop(view.crop)) {
          selectCrop(view.crop)
          router.replace('/diagnosis/camera')
        } else {
          router.replace('/diagnosis')
        }
        return
      case 'useCrop':
        analyzeAs(action.crop)
        return
      case 'chooseCrop':
        setChoosing(true)
        return
      // These buttons appear only behind their flags.
      case 'askAgronomist':
        router.push(agrochemistsRoute({ diagnosisId: view.id, crop: view.crop }))
        return
      case 'askCommunity':
        router.push(askRoute({ diagnosisId: view.id, crop: view.crop }))
        return
      case 'offlineHint':
        return
    }
  }

  return (
    <View style={styles.rows}>
      <AppText color={colors.textMuted}>
        {t('diagnosis.result.crop')}: {cropName(view.crop)}
      </AppText>

      {screen.kind === 'cropMismatch' && screen.detectedCrop ? (
        <AppText variant="h2">
          {t('diagnosis.result.seesCrop', {
            crop: cropName(screen.detectedCrop).toLocaleLowerCase(),
          })}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        {actions.map((action) =>
          action.type === 'offlineHint' ? (
            <AppText key="hint" variant="small" color={colors.textMuted}>
              {t('diagnosis.result.actions.offlineHint')}
            </AppText>
          ) : (
            <Button
              key={action.type === 'useCrop' ? `useCrop-${action.crop}` : action.type}
              label={
                action.type === 'useCrop'
                  ? t('diagnosis.result.actions.useCrop', {
                      crop: cropName(action.crop).toLocaleLowerCase(),
                    })
                  : t(`diagnosis.result.actions.${action.type}`)
              }
              variant={
                action.type === 'retake' || action.type === 'chooseCrop' ? 'secondary' : 'primary'
              }
              onPress={() => run(action)}
            />
          ),
        )}
      </View>

      {choosing ? (
        <View style={styles.rows}>
          <AppText variant="small" color={colors.textMuted}>
            {t('diagnosis.result.chooseCropTitle')}
          </AppText>
          <View style={styles.chips}>
            {CROPS.map((crop) => (
              <Chip
                key={crop}
                label={t(`diagnosis.crops.${crop}`)}
                selected={false}
                onPress={() => analyzeAs(crop)}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  rows: { gap: spacing.sm },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
