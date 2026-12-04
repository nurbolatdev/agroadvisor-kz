import type { LucideIcon } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { AppText } from '@/components/ui'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

// The parts of the camera screen (frame 08): the round buttons at the top, the corner brackets of the frame,
// the side button with a label, and the shutter. They sit over the picture of the camera, so they are
// translucent dark with white icons.

type RoundProps = {
  icon: LucideIcon
  label: string
  // a toggle (the flash): lit white when on; omit for a plain button
  selected?: boolean
  onPress: () => void
}

// The round button of the top bar: close, flash
export function RoundButton({ icon: Icon, label, selected, onPress }: RoundProps) {
  const toggle = selected !== undefined
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={toggle ? { selected } : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.round, selected && styles.roundOn, pressed && styles.dim]}
    >
      <Icon size={sizes.icon} color={selected ? colors.text : colors.white} />
    </Pressable>
  )
}

// The four corner brackets that mark where the leaf goes; they do not take touches
export function ViewfinderFrame() {
  return (
    <View pointerEvents="none" style={styles.frame}>
      <View style={[styles.bracket, styles.topLeft]} />
      <View style={[styles.bracket, styles.topRight]} />
      <View style={[styles.bracket, styles.bottomLeft]} />
      <View style={[styles.bracket, styles.bottomRight]} />
    </View>
  )
}

type SideProps = { icon: LucideIcon; label: string; disabled?: boolean; onPress: () => void }

// The square button with a label under it: the gallery
export function SideButton({ icon: Icon, label, disabled, onPress }: SideProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.side, (disabled || pressed) && styles.dim]}
    >
      <View style={styles.sideSquare}>
        <Icon size={sizes.icon} color={colors.white} />
      </View>
      <AppText variant="caption" color={colors.white}>
        {label}
      </AppText>
    </Pressable>
  )
}

// The big round shutter: a white disc in a white ring
export function ShutterButton({
  label,
  busy,
  onPress,
}: {
  label: string
  busy: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.ring, pressed && styles.dim]}
    >
      <View style={[styles.disc, busy && styles.discBusy]} />
    </Pressable>
  )
}

const bracket = { width: sizes.bracketArm, height: sizes.bracketArm, borderColor: colors.white }

const styles = StyleSheet.create({
  round: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassDark,
  },
  roundOn: { backgroundColor: colors.white },
  dim: { opacity: 0.6 },
  frame: { width: '78%', aspectRatio: 1 },
  bracket: { position: 'absolute', ...bracket },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: sizes.bracketStroke,
    borderLeftWidth: sizes.bracketStroke,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: sizes.bracketStroke,
    borderRightWidth: sizes.bracketStroke,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: sizes.bracketStroke,
    borderLeftWidth: sizes.bracketStroke,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: sizes.bracketStroke,
    borderRightWidth: sizes.bracketStroke,
  },
  side: { alignItems: 'center', gap: spacing.xs, minWidth: sizes.control },
  sideSquare: {
    width: sizes.control,
    height: sizes.control,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassDark,
  },
  ring: {
    width: sizes.shutter,
    height: sizes.shutter,
    borderRadius: radii.pill,
    borderWidth: sizes.bracketStroke,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: sizes.fab,
    height: sizes.fab,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
  },
  discBusy: { opacity: 0.5 },
})
