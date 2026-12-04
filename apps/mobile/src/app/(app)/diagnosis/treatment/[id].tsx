import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { AppText, BackHeader, EmptyState, ErrorState, Screen } from '@/components/ui'
import { hasTreatment } from '@/features/diagnosis/resultScreen'
import { TreatmentPlan } from '@/features/diagnosis/TreatmentPlan'
import { useDiseaseDetail } from '@/features/diseases/useDiseaseDetail'
import { useDiagnosis } from '@/services'
import { colors, spacing } from '@/theme/tokens'

// Screen 13: the treatment plan of a confident diagnosis (status ok). For any other status there is no
// plan: the route sends the farmer back to the result.
export default function TreatmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const view = useDiagnosis((s) => s.results[id])

  if (!view) return <Redirect href={`/diagnosis/result/${id}`} />
  if (!hasTreatment(view)) return <Redirect href={`/diagnosis/result/${id}`} />
  return <Plan id={id} code={view.top1.code} placeholder={view.placeholder} />
}

function Plan({ id, code, placeholder }: { id: string; code: string; placeholder: boolean }) {
  const { t } = useTranslation()
  const router = useRouter()
  const { state, reload } = useDiseaseDetail(code)
  // the plan may be the first screen of the stack (restored after a restart): then back goes to the result
  const back = () =>
    router.canGoBack() ? router.back() : router.replace(`/diagnosis/result/${id}`)

  return (
    <Screen scroll>
      <BackHeader
        title={t('diagnosis.treatment.title')}
        backLabel={t('common.back')}
        onBack={back}
      />
      {state.status === 'ready' ? (
        <AppText variant="small" color={colors.textMuted}>
          {state.detail.disease.name}
        </AppText>
      ) : null}

      {state.status === 'loading' ? (
        <View style={styles.block}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : null}

      {/* the reference did not answer: the diagnosis stays on its own screen, only this part asks again */}
      {state.status === 'error' ? (
        <ErrorState message={t('diagnosis.treatment.loadFailed')} onRetry={reload} />
      ) : null}

      {state.status === 'ready' ? (
        state.detail.disease.kind === 'healthy' ? (
          <View style={styles.block}>
            <EmptyState title={t('diagnosis.treatment.healthy')} />
          </View>
        ) : (
          <TreatmentPlan treatments={state.detail.treatments} placeholder={placeholder} />
        )
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  block: { marginTop: spacing.xl, gap: spacing.lg },
})
