import { ChevronDown } from 'lucide-react-native'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import { AppText, Chip } from '@/components/ui'
import { CROPS, type Crop } from '@/features/diagnosis/crops'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

type Props = {
  value: Crop | null
  // a question from a diagnosis keeps the crop of the diagnosis: the box shows it and does not open
  locked: boolean
  onChange: (crop: Crop) => void
  // the diagnosis could not be read: the crop will not come, so the box must not say "loading" for ever
  failed?: boolean
}

// The crop of a new question (screen 26): a box with the crop and an arrow; a tap opens the list of the four
// crops under it. A locked box keeps the arrow, as in the frame, but greyed and not pressable; while the
// diagnosis is still loading a locked box shows a dash, not the hint to choose.
export function CropSelect({ value, locked, onChange, failed = false }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const name = value ? t(`diagnosis.crops.${value}`) : null
  const shown = name ?? (locked ? '—' : t('community.ask.chooseCrop'))
  // a screen reader does not read a dash: while the crop of the diagnosis is not known it says "loading"
  const spoken =
    name ??
    (locked
      ? t(failed ? 'community.ask.cropUnknown' : 'community.ask.cropLoading')
      : t('community.ask.chooseCrop'))

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('community.ask.crop')}: ${spoken}`}
        accessibilityHint={locked ? undefined : t('community.ask.cropHint')}
        // a locked box is "disabled" through the `disabled` prop below: one source for the state and the press
        accessibilityState={locked ? undefined : { expanded: open }}
        disabled={locked}
        onPress={() => setOpen((o) => !o)}
        style={styles.box}
      >
        <AppText
          numberOfLines={1}
          color={name ? colors.text : colors.textMuted}
          style={styles.text}
        >
          {shown}
        </AppText>
        <ChevronDown size={sizes.iconSm} color={locked ? colors.textMuted : colors.text} />
      </Pressable>
      {open && !locked ? (
        <View style={styles.list}>
          {CROPS.map((crop) => (
            <Chip
              key={crop}
              label={t(`diagnosis.crops.${crop}`)}
              selected={value === crop}
              onPress={() => {
                onChange(crop)
                setOpen(false)
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.control,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  text: { flex: 1 },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
