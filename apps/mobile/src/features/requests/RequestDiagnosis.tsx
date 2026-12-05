import { Check, TriangleAlert } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { DiagnosisResult } from '@/api/diagnosis'
import { AppText, Badge, type BadgeTone } from '@/components/ui'
import { useDiseaseDetail } from '@/features/diseases/useDiseaseDetail'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { RequestPhoto } from './RequestPhoto'
import { summaryOf } from './summary'

// The diagnosis the farmer attached, at the top of a request (screen 23a): the photo, a chip that says in a
// word what the AI found, the name of the disease and its Latin name with the confidence of the model. A
// disease is named only for a confident answer, the same rule as on the result screen.
export function RequestDiagnosis({ consultationId, diagnosis }: Props) {
  const { t } = useTranslation()
  const summary = summaryOf(diagnosis)
  const chip = chipOf(summary.variant, summary.status)

  return (
    <View style={styles.block}>
      <RequestPhoto
        consultationId={consultationId}
        style={styles.photo}
        label={t('requests.photo')}
      />
      {chip.key === 'notIdentified' ? null : (
        <View style={styles.chip}>
          <Badge
            label={t(`requests.chip.${chip.key}`)}
            tone={chip.tone}
            icon={
              chip.key === 'disease' ? TriangleAlert : chip.key === 'healthy' ? Check : undefined
            }
          />
        </View>
      )}
      {summary.diseaseCode ? (
        <Named
          code={summary.diseaseCode}
          healthy={summary.variant === 'healthy'}
          percent={summary.confidencePercent}
        />
      ) : (
        <>
          <AppText variant="h1" accessibilityRole="header">
            {t('requests.notIdentified')}
          </AppText>
          {summary.confidencePercent === null ? null : (
            <AppText variant="small" color={colors.textMuted}>
              {t('requests.aiConfidence', { percent: summary.confidencePercent })}
            </AppText>
          )}
        </>
      )}
    </View>
  )
}

// Until the reference answers, or if it cannot, a word for what the AI found stands in for the name (never
// the code of the class)
function Named({
  code,
  healthy,
  percent,
}: {
  code: string
  healthy: boolean
  percent: number | null
}) {
  const { t } = useTranslation()
  const { state } = useDiseaseDetail(code)
  const disease = state.status === 'ready' ? state.detail.disease : null
  const line = [
    disease?.latinName,
    percent === null ? null : t('requests.aiConfidence', { percent }),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      <AppText variant="h1" accessibilityRole="header">
        {disease?.name ?? t(healthy ? 'requests.chip.healthy' : 'requests.chip.disease')}
      </AppText>
      {line ? (
        <AppText variant="small" color={colors.textMuted}>
          {line}
        </AppText>
      ) : null}
    </>
  )
}

function chipOf(
  variant: ReturnType<typeof summaryOf>['variant'],
  status: DiagnosisResult['status'],
): { key: 'disease' | 'healthy' | 'lowConfidence' | 'notIdentified'; tone: BadgeTone } {
  if (variant === 'disease') return { key: 'disease', tone: 'danger' }
  if (variant === 'healthy') return { key: 'healthy', tone: 'success' }
  if (status === 'low_confidence') return { key: 'lowConfidence', tone: 'warning' }
  return { key: 'notIdentified', tone: 'neutral' }
}

type Props = { consultationId: string; diagnosis: DiagnosisResult }

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  photo: { width: '100%', height: sizes.requestPhoto, borderRadius: radii.lg },
  chip: { alignSelf: 'flex-start', marginTop: spacing.xs },
})
