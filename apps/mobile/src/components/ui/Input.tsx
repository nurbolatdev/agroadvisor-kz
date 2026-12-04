import { CircleAlert, Eye, EyeOff } from 'lucide-react-native'
import { forwardRef, useState, type ComponentRef } from 'react'
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native'

import { colors, radii, sizes, spacing, typography } from '@/theme/tokens'

import { AppText } from './AppText'

type Props = Omit<TextInputProps, 'style'> & {
  label?: string
  error?: string
  // a password field with the eye at its right edge; the labels are for screen readers
  revealLabels?: { show: string; hide: string }
}

export const Input = forwardRef<ComponentRef<typeof TextInput>, Props>(function Input(
  { label, error, revealLabels, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border

  return (
    <View style={styles.wrapper}>
      {label ? (
        <AppText variant="caption" color={colors.textMuted}>
          {label}
        </AppText>
      ) : null}
      <View>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          aria-invalid={error ? true : undefined}
          placeholderTextColor={colors.textMuted}
          {...rest}
          secureTextEntry={revealLabels ? !revealed : rest.secureTextEntry}
          onFocus={(e) => {
            setFocused(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setFocused(false)
            onBlur?.(e)
          }}
          style={[
            styles.input,
            rest.multiline && styles.multiline,
            revealLabels && styles.withEye,
            { borderColor },
          ]}
        />
        {revealLabels ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? revealLabels.hide : revealLabels.show}
            onPress={() => setRevealed((value) => !value)}
            style={styles.eye}
          >
            {revealed ? (
              <EyeOff size={sizes.iconMd} color={colors.textMuted} />
            ) : (
              <Eye size={sizes.iconMd} color={colors.textMuted} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View style={styles.error} accessibilityRole="alert">
          <CircleAlert size={sizes.iconSm} color={colors.danger} />
          <AppText variant="small" color={colors.danger}>
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  input: {
    ...typography.body,
    minHeight: sizes.control,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    backgroundColor: colors.white,
    color: colors.text,
  },
  // a message of several lines: starts at the top and has room for about three lines
  multiline: {
    minHeight: sizes.control * 2,
    paddingVertical: spacing.md,
    textAlignVertical: 'top',
  },
  error: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // room for the eye so the text does not run under it
  withEye: { paddingRight: sizes.touch },
  eye: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: sizes.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
