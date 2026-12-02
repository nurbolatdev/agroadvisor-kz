import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import type { Weather } from '@/api/weather'
import { AppText } from '@/components/ui'
import { adviceTexts } from '@/features/weather/advice'
import { adviceOf, skyOf } from '@/features/weather/helpers'
import { SKY_ICON } from '@/features/weather/skyIcon'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

type Props = {
  weather: Weather
  onPress: () => void
}

// "+24°", "-3°", "0°": the frame writes the plus
export const signedDegrees = (value: number) => {
  const rounded = Math.round(value)
  return `${rounded > 0 ? '+' : ''}${rounded}°`
}

// The weather card of the home screen (screens 04 and 05): the sky and the temperature on the left, on the
// right today's line, whether to spray today and the window. The frame says "water the tomatoes tomorrow
// morning" and gives a moisture index: the server has neither, so the spraying advice stands in its place.
export function WeatherCard({ weather, onPress }: Props) {
  const { t, i18n } = useTranslation()
  const { current } = weather
  const sky = skyOf(current.weatherCode)
  const Icon = SKY_ICON[sky]
  const temperature = signedDegrees(current.temperatureC)
  const { title, detail } = adviceTexts(adviceOf(weather), t, i18n.language)
  const today = t('home.weather.today', {
    // "Today · rain", as "Today · no rain": the sky is written in lower case inside the line
    sky:
      current.precipitationMm > 0
        ? t(`weather.sky.${sky}`).toLocaleLowerCase(i18n.language)
        : t('home.weather.noRain'),
  })

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${temperature}. ${today}. ${title}. ${detail}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.now}>
        <Icon size={sizes.weatherIcon} color={colors.info} />
        <AppText variant="h1">{temperature}</AppText>
      </View>
      <View style={styles.divider} />
      <View style={styles.text}>
        <AppText variant="caption" color={colors.info}>
          {today}
        </AppText>
        <AppText variant="h2">{title}</AppText>
        <AppText variant="small" color={colors.textMuted}>
          {detail}
        </AppText>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  pressed: { opacity: 0.7 },
  now: { alignItems: 'center', gap: spacing.xs },
  divider: { alignSelf: 'stretch', width: 1, backgroundColor: colors.border },
  text: { flex: 1, gap: spacing.xs },
})
