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
}

// The crop of a new question (screen 26): a box with the crop and an arrow; a tap opens the list of the four
// crops under it. A locked box has no arrow, so it does not look like a choice.
export function CropSelect({ value, locked, onChange }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const name = value ? t(`diagnosis.crops.${value}`) : null

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole={locked ? undefined : 'button'}
        accessibilityLabel={[t('community.ask.crop'), name].filter(Boolean).join(': ')}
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
          {name ?? t('community.ask.chooseCrop')}
        </AppText>
        {locked ? null : <ChevronDown size={sizes.iconSm} color={colors.text} />}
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
