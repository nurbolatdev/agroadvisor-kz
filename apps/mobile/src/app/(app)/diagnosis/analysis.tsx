import { Redirect, useNavigation, useRouter } from 'expo-router'
import { Check, X } from 'lucide-react-native'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native'

import { AppText, Button, Screen } from '@/components/ui'
import { OfflineCard } from '@/features/diagnosis/OfflineCard'
import { STEPS, stepStates } from '@/features/diagnosis/steps'
import { useAfter, useCountdown } from '@/features/diagnosis/timers'
import { useDiagnosis } from '@/services'
import { colors, fonts, radii, sizes, spacing } from '@/theme/tokens'

// After this long without an answer the screen says that the network is slow.
const SLOW_AFTER_MS = 15_000

// Screen 09: the photo is compressed once, then sent with one Idempotency-Key; every resend (the
// automatic one and the "Retry" button) sends that key and that file again.
export default function AnalysisScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const photo = useDiagnosis((s) => s.photo)
  const phase = useDiagnosis((s) => s.phase)
  const result = useDiagnosis((s) => s.result)
  const failure = useDiagnosis((s) => s.failure)
  const analyze = useDiagnosis((s) => s.analyze)
  const retry = useDiagnosis((s) => s.retry)
  const cancel = useDiagnosis((s) => s.cancel)
  const queued = useDiagnosis((s) => s.queued.length)
  // no answer at all from the server: the photo is kept in the queue (shown as an offline card)
  const offline = failure?.messageKey === 'diagnosis.errors.network'

  useEffect(() => {
    if (phase === 'idle') void analyze()
  }, [phase, analyze])

  // The system Back button (Android) and the swipe (iOS) leave without the "Cancel" button: the work that
  // is still going on is closed the same way. A screen that ends on its own (an answer, an error) is left
  // alone, and so is the "Cancel" button, which has cancelled already. `removed` comes after the screen is
  // gone, so the state is read from the store, not from this component; it may also come after the cleanup
  // of this effect, so the listener is let go one microtask later (as the documentation of the event says).
  const navigation = useNavigation()
  useEffect(() => {
    const unsubscribe = navigation.addListener('removed', () => {
      const { phase: now, cancel: stop } = useDiagnosis.getState()
      if (now === 'preparing' || now === 'sending') stop()
    })
    return () => queueMicrotask(unsubscribe)
  }, [navigation])

  // "Slow network" after a while in flight; the "Retry" button waits as long as the server asks
  const slow = useAfter(phase === 'sending', SLOW_AFTER_MS)
  const wait = useCountdown(failure?.retryAfterSeconds, failure)

  // no photo and nothing started: the screen was opened by itself. An analysis of an earlier photo under
  // another crop (reanalyze) has no `photo` but is already past "idle".
  if (photo === null && phase === 'idle') return <Redirect href="/diagnosis" />

  const states = stepStates(phase)

  return (
    <Screen scroll>
      <View style={styles.center}>
        <View style={styles.photo}>
          {photo ? <Image source={{ uri: photo.uri }} style={styles.image} /> : null}
          <View style={styles.scanLine} />
        </View>
        <AppText variant="h1" color={colors.primaryDark} style={styles.centered}>
          {t('diagnosis.analysis.title')}
        </AppText>
        <AppText variant="small" color={colors.textMuted} style={styles.centered}>
          {t('diagnosis.analysis.subtitle')}
        </AppText>

        {phase !== 'done' ? (
          <View style={styles.steps}>
            {STEPS.map((key) => {
              const state = states[key]
              const label =
                key === 'prepare' && state === 'done'
                  ? t('diagnosis.analysis.steps.prepareDone')
                  : t(`diagnosis.analysis.steps.${key}`)
              // a screen reader gets the state in words (the marker alone is a color and a picture)
              const stateWord = t(
                `diagnosis.analysis.state.${state === 'current' && phase === 'failed' ? 'failed' : state}`,
              )
              return (
                <View
                  key={key}
                  accessible
                  accessibilityLabel={`${label}, ${stateWord}`}
                  style={styles.step}
                >
                  <View style={[styles.marker, state === 'done' && styles.markerDone]}>
                    {state === 'done' ? (
                      <Check size={sizes.iconSm} color={colors.white} />
                    ) : state === 'current' && phase === 'failed' ? (
                      <X size={sizes.iconSm} color={colors.danger} />
                    ) : state === 'current' ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : null}
                  </View>
                  <AppText
                    style={state === 'current' ? styles.current : undefined}
                    color={state === 'pending' ? colors.textMuted : colors.text}
                  >
                    {label}
                  </AppText>
                </View>
              )
            })}
            {slow ? (
              <AppText variant="small" color={colors.textMuted}>
                {t('diagnosis.analysis.slow')}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </View>

      {phase === 'failed' && offline ? (
        <View style={styles.block}>
          <OfflineCard queued={queued} onOpenQueue={() => router.push('/diagnosis/queue')} />
        </View>
      ) : null}

      {phase === 'failed' && failure ? (
        <View style={styles.block}>
          {offline ? null : (
            <AppText
              color={colors.danger}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(failure.messageKey)}
            </AppText>
          )}
          {failure.action === 'retry' && wait > 0 ? (
            <AppText variant="small" color={colors.textMuted}>
              {t('diagnosis.analysis.retryIn', { seconds: wait })}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            {failure.action === 'retry' ? (
              <Button
                label={t('diagnosis.analysis.retry')}
                disabled={wait > 0}
                onPress={() => void retry()}
              />
            ) : null}
            <Button
              label={t('diagnosis.analysis.newPhoto')}
              variant={failure.action === 'retry' ? 'secondary' : 'primary'}
              onPress={() => router.replace('/diagnosis/camera')}
            />
          </View>
        </View>
      ) : null}

      {/* leaving starts the flow over and closes the request: `cancel` bumps the flow, so a late answer does
          not open this screen's result. The server may already have made the diagnosis: it is in the history,
          and an answer that came before the request was closed is also offered by the home screen */}
      <View style={styles.cancel}>
        <Button
          label={t('diagnosis.analysis.cancel')}
          variant="ghost"
          onPress={() => {
            // leave first: after the cancel there is no photo, and this screen would redirect itself
            router.replace('/diagnosis')
            cancel()
          }}
        />
      </View>

      {/* the answer, whatever its status, is shown by the result screen; only its id goes in the route */}
      {phase === 'done' && result ? <Redirect href={`/diagnosis/result/${result.id}`} /> : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  photo: {
    width: sizes.analysisPhoto,
    height: sizes.analysisPhoto,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  image: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  scanLine: { height: sizes.scanLine, backgroundColor: colors.primarySoft, opacity: 0.9 },
  centered: { textAlign: 'center' },
  block: { marginTop: spacing.xl, gap: spacing.lg },
  steps: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.lg },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  marker: {
    width: sizes.stepMark,
    height: sizes.stepMark,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  current: { fontFamily: fonts.semibold },
  actions: { gap: spacing.sm },
  cancel: { marginTop: spacing.lg },
})
