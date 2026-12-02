import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import {
  Book,
  Calculator,
  Droplets,
  FlaskConical,
  Map as MapIcon,
  Store,
} from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import { AppText, Button, Screen, Tile } from '@/components/ui'
import { isFeatureEnabled } from '@/features/access/featureAccess'
import { hasAgrochemistRole } from '@/features/access/roles'
import { useFields } from '@/features/fields/useFields'
import { HeroCard } from '@/features/home/HeroCard'
import { HomeHeader } from '@/features/home/HomeHeader'
import { MyFields } from '@/features/home/MyFields'
import { useHomeWeather } from '@/features/home/useHomeWeather'
import { WeatherCard } from '@/features/home/WeatherCard'
import { HistoryLine } from '@/features/history/HistoryLine'
import { useDiseaseNames } from '@/features/history/useDiseaseNames'
import { useDiagnosis, useHistory, useProfile } from '@/services'
import { colors, radii, spacing } from '@/theme/tokens'

// How many of the latest diagnoses the home screen shows; the whole list is on the History screen.
const RECENT = 3

// The home of a farmer. An agrochemist has no diagnoses: the path /home (the start of the app) leads him to
// the requests tab.
export default function HomeScreen() {
  const roles = useProfile((s) => s.roles)
  if (hasAgrochemistRole(roles)) return <Redirect href="/requests" />
  return <FarmerHome />
}

function FarmerHome() {
  const { t } = useTranslation()
  const router = useRouter()
  const resetDiagnosis = useDiagnosis((s) => s.reset)
  // the latest answer whose result screen was not opened yet
  const unseenResultId = useDiagnosis((s) => s.unseenResultIds.at(-1))
  const queuedCount = useDiagnosis((s) => s.queued.length)
  const names = useDiseaseNames()
  const items = useHistory((s) => s.items)
  const fullName = useProfile((s) => s.me?.fullName)
  const { state: fieldsState, load: loadFields } = useFields()
  // raised on every focus: the weather card asks again (a day may have passed, or the first try failed)
  const [refresh, setRefresh] = useState(0)

  // the history is the same store as on the History screen: a diagnosis made meanwhile shows here
  useFocusEffect(
    useCallback(() => {
      void useHistory.getState().sync()
      // the backend closes the fields by the same flag: with it off the request only fails
      if (isFeatureEnabled('fields')) loadFields()
      setRefresh((n) => n + 1)
    }, [loadFields]),
  )

  const recent = items.slice(0, RECENT)

  // "Tips" lead to the agro-weather (spraying advice) of the first field that has a point on the map;
  // without one the farmer lands on the fields, where the point is set
  const located =
    fieldsState.status === 'ready' ? fieldsState.items.find((f) => f.location) : undefined
  const openTips = () =>
    located
      ? router.push({ pathname: '/weather', params: { fieldId: located.id } })
      : router.push('/fields')
  // the weather card is for the same field; with no such field, or no weather yet, it is not drawn
  const weather = useHomeWeather(
    isFeatureEnabled('weather') ? located?.location : undefined,
    refresh,
  )

  const mainTiles = [
    isFeatureEnabled('consultations') && {
      key: 'agrochemists',
      label: t('home.tiles.agrochemists'),
      icon: FlaskConical,
      tone: 'info' as const,
      onPress: () => router.push('/agrochemists'),
    },
    isFeatureEnabled('shops') && {
      key: 'shops',
      label: t('home.tiles.shops'),
      icon: Store,
      tone: 'primary' as const,
      onPress: () => router.push('/shops'),
    },
    isFeatureEnabled('weather') &&
      isFeatureEnabled('fields') && {
        key: 'tips',
        label: t('home.tiles.tips'),
        icon: Droplets,
        tone: 'warning' as const,
        onPress: openTips,
      },
  ].filter((tile) => tile !== false)

  const smallTiles = [
    isFeatureEnabled('diseaseMap') && {
      key: 'diseaseMap',
      label: t('home.tiles.diseaseMap'),
      icon: MapIcon,
      onPress: () => router.push('/disease-map'),
    },
    {
      key: 'catalog',
      label: t('home.tiles.catalog'),
      icon: Book,
      onPress: () => router.push('/catalog'),
    },
    isFeatureEnabled('calculator') && {
      key: 'economy',
      label: t('home.tiles.economy'),
      icon: Calculator,
      onPress: () => router.push('/calculator'),
    },
  ].filter((tile) => tile !== false)

  return (
    <Screen scroll>
      <HomeHeader fullName={fullName} />
      <HeroCard
        title={t('home.hero.title')}
        subtitle={t('home.hero.subtitle')}
        actionLabel={t('home.hero.action')}
        onAction={() => {
          resetDiagnosis()
          router.push('/diagnosis')
        }}
      />

      {unseenResultId ? (
        <View style={styles.section}>
          <Button
            label={t('home.resultReady')}
            onPress={() => router.push(`/diagnosis/result/${unseenResultId}`)}
          />
        </View>
      ) : null}

      {queuedCount > 0 ? (
        <View style={styles.section}>
          <Button
            label={t('home.queue', { count: queuedCount })}
            variant="secondary"
            onPress={() => router.push('/diagnosis/queue')}
          />
        </View>
      ) : null}

      {/* the shortcuts of the frame: three large tiles, then three small ones */}
      {mainTiles.length > 0 ? (
        <View style={[styles.section, styles.tiles]}>
          {mainTiles.map(({ key, ...tile }) => (
            <Tile key={key} size="large" {...tile} />
          ))}
        </View>
      ) : null}
      {weather ? (
        <View style={styles.section}>
          <WeatherCard weather={weather} onPress={openTips} />
        </View>
      ) : null}
      <View style={[styles.section, styles.tiles]}>
        {smallTiles.map(({ key, ...tile }) => (
          <Tile key={key} size="small" {...tile} />
        ))}
      </View>

      {/* the fields once they are read; when they cannot be read the header stays, the way to the fields screen */}
      {isFeatureEnabled('fields') && fieldsState.status !== 'loading' ? (
        <View style={styles.section}>
          <MyFields
            fields={fieldsState.status === 'ready' ? fieldsState.items : null}
            onOpenAll={() => router.push('/fields')}
            onOpenField={(id) => router.push({ pathname: '/fields/[id]', params: { id } })}
            onAdd={() => router.push('/fields/new')}
          />
        </View>
      ) : null}

      {/* Only when there is something to show: with no diagnoses the home screen is the card alone */}
      {recent.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <AppText variant="h2">{t('home.recent.title')}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.recent.all')}
              hitSlop={spacing.md}
              onPress={() => router.push('/history')}
            >
              <AppText variant="small" color={colors.primary}>
                {t('home.recent.all')}
              </AppText>
            </Pressable>
          </View>
          <View style={styles.card}>
            {recent.map((diagnosis, index) => (
              <View key={diagnosis.id} style={index > 0 ? styles.divider : undefined}>
                <HistoryLine diagnosis={diagnosis} names={names} />
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl, gap: spacing.md },
  tiles: { flexDirection: 'row' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: {
    overflow: 'hidden',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
})
