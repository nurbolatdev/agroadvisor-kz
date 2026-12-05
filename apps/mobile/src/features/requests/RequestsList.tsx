import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'

import type { Consultation } from '@/api/consultations'
import { AppText, Badge, EmptyState, ErrorState } from '@/components/ui'
import { chatTimeLabel } from '@/features/chats/helpers'
import { REQUEST_STATUSES, useConsultationList } from '@/features/chats/useChats'
import { isCrop } from '@/features/diagnosis/crops'
import { useDiseaseDetail } from '@/features/diseases/useDiseaseDetail'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { RequestPhoto } from './RequestPhoto'
import { agoOf, shortName, summaryOf } from './summary'
import { useRequestDiagnosis } from './useRequestDiagnosis'

// The new requests on the tab of a confirmed agrochemist (screen 22b): the photo, the disease the AI named,
// the farmer, how long ago, the start of the message. A request is opened to be read and answered (23a).
// Read again whenever the tab is shown. The title and the number of requests are drawn here, as the number
// is known only from the list.
export function RequestsList() {
  const { t } = useTranslation()
  const router = useRouter()
  const { state, load } = useConsultationList(REQUEST_STATUSES)
  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  const title = (count?: number): ReactNode => (
    <View style={styles.titleRow}>
      <AppText variant="h2" style={styles.title}>
        {t('agrochemist.cabinet.newRequests')}
      </AppText>
      {count ? (
        <AppText
          variant="small"
          color={colors.primary}
          accessibilityLabel={t('requests.count', { count })}
        >
          {count}
        </AppText>
      ) : null}
    </View>
  )

  if (state.status === 'loading') {
    return (
      <View style={styles.list}>
        {title()}
        <ActivityIndicator color={colors.primary} />
      </View>
    )
  }
  if (state.status === 'error') {
    return (
      <View style={styles.list}>
        {title()}
        <ErrorState message={t(`chats.errors.${state.reason}`)} onRetry={load} />
      </View>
    )
  }
  if (state.items.length === 0) {
    return (
      <View style={styles.list}>
        {title()}
        <EmptyState
          title={t('agrochemist.cabinet.noRequests.title')}
          message={t('agrochemist.cabinet.noRequests.hint')}
        />
      </View>
    )
  }

  const now = new Date()
  return (
    <View style={styles.list}>
      {title(state.items.length)}
      {state.failed ? (
        <AppText variant="small" color={colors.danger}>
          {t('chats.refreshFailed')}
        </AppText>
      ) : null}
      {state.items.map((item) => (
        <RequestCard
          key={item.id}
          item={item}
          now={now}
          onOpen={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}
        />
      ))}
    </View>
  )
}

function RequestCard({ item, now, onOpen }: { item: Consultation; now: Date; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const diagnosis = useRequestDiagnosis(item.id, Boolean(item.diagnosisId))
  const summary = diagnosis ? summaryOf(diagnosis) : null
  // only a confident answer names a disease; the name itself comes from the reference (DiseaseName)
  const named = summary?.diseaseCode ?? null
  const headline = summary && !named ? t('requests.notIdentified') : null
  const crop = summary
    ? isCrop(summary.crop)
      ? t(`diagnosis.crops.${summary.crop}`)
      : summary.crop
    : null
  const aiLine = summary
    ? [
        summary.confidencePercent === null
          ? null
          : t('requests.ai', { percent: summary.confidencePercent }),
        crop,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const ago = agoOf(item.createdAt, now)
  let when: string
  if (ago.kind === 'now') when = t('requests.agoNow')
  else if (ago.kind === 'minutes') when = t('requests.agoMinutes', { count: ago.count })
  else if (ago.kind === 'hours') when = t('requests.agoHours', { count: ago.count })
  else {
    const label = chatTimeLabel(item.createdAt, now, i18n.language)
    when = label.kind === 'yesterday' ? t('chats.yesterday') : label.value
  }
  const farmer = `${shortName(item.farmer.fullName)} · ${when}`
  const text = item.lastMessage?.text?.trim()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[headline, aiLine, farmer, text].filter(Boolean).join(', ')}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        {item.diagnosisId ? <RequestPhoto consultationId={item.id} style={styles.thumb} /> : null}
        <View style={styles.info}>
          {named ? (
            <DiseaseName code={named} fallback={item.farmer.fullName} />
          ) : (
            <AppText variant="h2" numberOfLines={1}>
              {headline ?? item.farmer.fullName}
            </AppText>
          )}
          {aiLine ? (
            <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
              {aiLine}
            </AppText>
          ) : null}
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
            {farmer}
          </AppText>
        </View>
        <Badge label={t('requests.new')} tone="warning" />
      </View>
      {text ? (
        <AppText variant="small" numberOfLines={2}>
          {text}
        </AppText>
      ) : null}
    </Pressable>
  )
}

// The name of the disease in the language of the app; until the reference answers, the farmer's name stands in
function DiseaseName({ code, fallback }: { code: string; fallback: string }) {
  const { state } = useDiseaseDetail(code)
  return (
    <AppText variant="h2" numberOfLines={1}>
      {state.status === 'ready' ? state.detail.disease.name : fallback}
    </AppText>
  )
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flex: 1 },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  pressed: { opacity: 0.7 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  thumb: { width: sizes.thumb, height: sizes.thumb, borderRadius: radii.md },
  info: { flex: 1, gap: spacing.xs },
})
