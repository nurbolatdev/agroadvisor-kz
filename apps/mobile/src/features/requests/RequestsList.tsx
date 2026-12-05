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
          stamp={state.items}
          onOpen={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}
        />
      ))}
    </View>
  )
}

type CardProps = { item: Consultation; now: Date; onOpen: () => void; stamp?: unknown }

// A request is drawn by what is known about its diagnosis. Without one (none attached, or it could not be
// read) the farmer's name is the title; with one the title is the disease, or "not identified". A card never
// shows the farmer's name twice.
function RequestCard(props: CardProps) {
  const { t } = useTranslation()
  const { item } = props
  const diagnosis = useRequestDiagnosis(item.id, Boolean(item.diagnosisId), props.stamp)
  if (!diagnosis) {
    return <CardView {...props} headline={item.farmer.fullName} aiLine="" hasPhoto={false} />
  }
  const summary = summaryOf(diagnosis)
  const crop = isCrop(summary.crop) ? t(`diagnosis.crops.${summary.crop}`) : summary.crop
  const aiLine = [
    summary.confidencePercent === null
      ? null
      : t('requests.ai', { percent: summary.confidencePercent }),
    crop,
  ]
    .filter(Boolean)
    .join(' · ')
  if (!summary.diseaseCode) {
    return <CardView {...props} headline={t('requests.notIdentified')} aiLine={aiLine} hasPhoto />
  }
  return (
    <NamedCard
      {...props}
      code={summary.diseaseCode}
      healthy={summary.variant === 'healthy'}
      aiLine={aiLine}
    />
  )
}

// The name of the disease comes from the reference, in the language of the app. Until it answers, or if it
// cannot, the title says in a word what the AI found (never the code of the class, never the farmer).
function NamedCard({
  code,
  healthy,
  ...rest
}: CardProps & { code: string; healthy: boolean; aiLine: string }) {
  const { t } = useTranslation()
  const { state } = useDiseaseDetail(code)
  const headline =
    state.status === 'ready'
      ? state.detail.disease.name
      : t(healthy ? 'requests.chip.healthy' : 'requests.chip.disease')
  return <CardView {...rest} headline={headline} hasPhoto />
}

function CardView({
  item,
  now,
  onOpen,
  headline,
  aiLine,
  hasPhoto,
}: CardProps & { headline: string; aiLine: string; hasPhoto: boolean }) {
  const { t, i18n } = useTranslation()
  const ago = agoOf(item.createdAt, now)
  let when: string
  if (ago.kind === 'now') when = t('requests.agoNow')
  else if (ago.kind === 'minutes') when = t('requests.agoMinutes', { count: ago.count })
  else if (ago.kind === 'hours') when = t('requests.agoHours', { count: ago.count })
  else {
    const label = chatTimeLabel(item.createdAt, now, i18n.language)
    when = label.kind === 'yesterday' ? t('chats.yesterday') : label.value
  }
  // the farmer is the title of a card without a diagnosis, so the line under it tells only the time
  const farmer = [hasPhoto ? shortName(item.farmer.fullName) : '', when].filter(Boolean).join(' · ')
  const text = item.lastMessage?.text?.trim()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[headline, aiLine, farmer, t('requests.new'), text]
        .filter(Boolean)
        .join(', ')}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        {hasPhoto ? <RequestPhoto consultationId={item.id} style={styles.thumb} /> : null}
        <View style={styles.info}>
          <AppText variant="h2" numberOfLines={1}>
            {headline}
          </AppText>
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
