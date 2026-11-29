import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet } from 'react-native'

import { BackHeader, EmptyState, ErrorState, Screen } from '@/components/ui'
import { colors, spacing } from '@/theme/tokens'

import type { DiseaseMapState } from './useDiseaseMap'

type Props = {
  enabled: boolean
  state: DiseaseMapState
  reload: () => void
}

// The states of screen 27 outside the map: the section is closed, the map is being read, it did not load.
// The screen shows it whenever the map is not ready.
export function DiseaseMapStatus({ enabled, state, reload }: Props) {
  const { t } = useTranslation()
  const router = useRouter()

  const back = (
    <BackHeader
      title={t('diseaseMap.title')}
      backLabel={t('common.back')}
      onBack={() => router.back()}
    />
  )

  if (!enabled || (state.status === 'error' && state.reason === 'forbidden')) {
    return (
      <Screen>
        {back}
        <EmptyState title={t('diseaseMap.unavailable')} />
      </Screen>
    )
  }

  if (state.status === 'error') {
    return (
      <Screen>
        {back}
        <ErrorState message={t(`diseaseMap.errors.${state.reason}`)} onRetry={reload} />
      </Screen>
    )
  }

  return (
    <Screen>
      {back}
      <ActivityIndicator
        color={colors.primary}
        style={styles.loading}
        accessibilityLabel={t('diseaseMap.loading')}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({ loading: { marginTop: spacing.xl } })
