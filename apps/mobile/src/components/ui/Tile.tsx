import type { LucideIcon } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { AppText } from './AppText'

export type TileTone = 'primary' | 'info' | 'warning'

type Props = {
  label: string
  icon: LucideIcon
  // large: the icon in a coloured circle (the first row of the home screen); small: the bare icon above
  // the label (the second row)
  size?: 'large' | 'small'
  tone?: TileTone
  onPress: () => void
  testID?: string
}

// the circle and the icon of a tone; the dark yellow is for the icon, the plain one is 2:1 on white
const TONES: Record<TileTone, { circle: string; icon: string }> = {
  primary: { circle: colors.primarySoft, icon: colors.primary },
  info: { circle: colors.infoSoft, icon: colors.info },
  warning: { circle: colors.warningSoft, icon: colors.warningStrong },
}

// A square-ish tile with an icon and a label (screens 04 and 05): a shortcut to a section. The tiles of
// a row share its width, so the row does not need to know how many of them there are.
export function Tile({
  label,
  icon: Icon,
  size = 'large',
  tone = 'primary',
  onPress,
  testID,
}: Props) {
  const large = size === 'large'
  const colorsOfTone = TONES[tone]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.tile,
        large ? styles.large : styles.small,
        pressed && styles.pressed,
      ]}
    >
      {large ? (
        <View style={[styles.circle, { backgroundColor: colorsOfTone.circle }]}>
          <Icon size={sizes.icon} color={colorsOfTone.icon} />
        </View>
      ) : (
        <Icon size={sizes.iconMd} color={colors.primary} />
      )}
      <AppText
        variant="caption"
        color={colors.text}
        numberOfLines={2}
        style={styles.label}
        // a long word (kk "Агрохимиктер") shrinks rather than breaking in the middle
        adjustsFontSizeToFit
      >
        {label}
      </AppText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  large: { gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing.sm },
  small: {
    gap: spacing.xs,
    minHeight: sizes.touch,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  pressed: { opacity: 0.7 },
  circle: {
    width: sizes.controlCompact,
    height: sizes.controlCompact,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
})
