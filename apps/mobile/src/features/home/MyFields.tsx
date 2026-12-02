import { ChevronRight, Plus, Sprout } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import type { Field } from '@/api/fields'
import { AppText } from '@/components/ui'
import { isCrop } from '@/features/diagnosis/crops'
import { formatArea } from '@/features/fields/helpers'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

// How many fields the home screen lists; all of them are on the fields screen ("All")
export const FIELDS_ON_HOME = 2

type Props = {
  // null: the fields could not be read; the header with "All" stays, the way to the fields screen
  fields: Field[] | null
  onOpenAll: () => void
  onOpenField: (id: string) => void
  onAdd: () => void
}

// "My fields" of the home screen (screens 04 and 05): the first fields, a card each, and "All" to the list.
// The card has the crop and the area as the frame has; the frame's status ("signs of disease", "all is well")
// does not exist on the server, so the name of the field stands in its place. With no fields the block is
// the way to add the first one.
export function MyFields({ fields, onOpenAll, onOpenField, onAdd }: Props) {
  const { t, i18n } = useTranslation()
  const cropName = (field: Field) =>
    isCrop(field.crop) ? t(`diagnosis.crops.${field.crop}`) : field.crop
  const areaOf = (field: Field) =>
    `${formatArea(field.area, i18n.language)} ${t(`fields.units.${field.areaUnit}`)}`

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <AppText variant="h2" accessibilityRole="header">
          {t('home.fields')}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.fieldsAll')}
          hitSlop={spacing.md}
          onPress={onOpenAll}
        >
          <AppText variant="small" color={colors.primary}>
            {t('home.fieldsAll')}
          </AppText>
        </Pressable>
      </View>

      {fields === null ? null : fields.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('fields.add')}
          onPress={onAdd}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <View style={styles.icon}>
            <Plus size={sizes.icon} color={colors.primary} />
          </View>
          <View style={styles.text}>
            <AppText variant="h2">{t('fields.add')}</AppText>
            <AppText variant="small" color={colors.textMuted}>
              {t('fields.noneHint')}
            </AppText>
          </View>
        </Pressable>
      ) : (
        fields.slice(0, FIELDS_ON_HOME).map((field) => (
          <Pressable
            key={field.id}
            accessibilityRole="button"
            accessibilityLabel={`${cropName(field)}, ${areaOf(field)}, ${field.name}`}
            onPress={() => onOpenField(field.id)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Sprout size={sizes.icon} color={colors.primary} />
            </View>
            <View style={styles.text}>
              <AppText variant="h2" numberOfLines={1}>
                {cropName(field)}
              </AppText>
              <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
                {`${areaOf(field)} · ${field.name}`}
              </AppText>
            </View>
            <ChevronRight size={sizes.icon} color={colors.textMuted} />
          </Pressable>
        ))
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  pressed: { opacity: 0.7 },
  icon: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  text: { flex: 1, gap: spacing.xs },
})
