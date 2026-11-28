import { LocateFixed } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { Linking, StyleSheet, View } from 'react-native'

import { AppText, Button } from '@/components/ui'
import type { GeoPoint } from '@/lib/map'
import { colors, spacing } from '@/theme/tokens'

import { FieldPointMap } from './FieldPointMap'
import { useMyPlace } from './useMyPlace'

type Props = {
  point: GeoPoint | null
  onChange: (point: GeoPoint | null) => void
  onTouchActive: (active: boolean) => void
}

// The "Location" block of the field form: the map with the pin, "My place" in its corner,
// a hint, "Remove the point" and the reason when the place could not be found.
export function FieldPointSection({ point, onChange, onTouchActive }: Props) {
  const { t } = useTranslation()
  const place = useMyPlace()

  const findPlace = async () => {
    const found = await place.locate()
    if (found) onChange(found)
  }

  return (
    <View style={styles.block}>
      <AppText variant="caption" color={colors.textMuted}>
        {t('fields.point.label')}
      </AppText>
      <View>
        <FieldPointMap
          point={point}
          onPick={(picked) => {
            place.clear()
            onChange(picked)
          }}
          onTouchActive={onTouchActive}
        />
        <View style={styles.corner}>
          <Button
            variant="secondary"
            compact
            icon={LocateFixed}
            label={t('fields.point.myPlace')}
            loading={place.locating}
            onPress={() => void findPlace()}
          />
        </View>
      </View>
      <AppText variant="small" color={colors.textMuted}>
        {t(point ? 'fields.point.hint' : 'fields.point.hintEmpty')}
      </AppText>
      {place.problem ? (
        <AppText variant="small" color={colors.danger} accessibilityRole="alert">
          {t(`fields.point.${place.problem}`)}
        </AppText>
      ) : null}
      {place.problem === 'blocked' ? (
        <Button
          variant="secondary"
          compact
          label={t('fields.point.openSettings')}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {point ? (
        <Button
          variant="ghost"
          compact
          label={t('fields.point.remove')}
          onPress={() => onChange(null)}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  corner: { position: 'absolute', right: spacing.md, bottom: spacing.md },
})
