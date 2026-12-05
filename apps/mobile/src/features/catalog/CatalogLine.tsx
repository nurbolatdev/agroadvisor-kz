import { CircleAlert, Info, Leaf, TriangleAlert, type LucideIcon } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import type { DiseaseSummary } from '@/api/diseases'
import { AppText, Badge, type BadgeTone } from '@/components/ui'
import { isCrop } from '@/features/diagnosis/crops'
import { colors, radii, sizes, spacing } from '@/theme/tokens'

import { hasLongWord, matchesByLatinOnly, severityLook } from './filter'

const SEVERITY_ICON: Record<BadgeTone, LucideIcon | undefined> = {
  danger: CircleAlert,
  warning: TriangleAlert,
  success: undefined,
  info: undefined,
  // a status is a word plus an icon, so "Low" has one too
  neutral: Info,
}

type Props = {
  item: DiseaseSummary
  // without it the line only shows (the card of a disease): it is not a button for a screen reader
  onPress?: () => void
  // the card of a disease shows the whole name and the whole second line
  expanded?: boolean
  // with every crop listed the crop opens the second line: the reference names a disease of two crops
  // the same ("Late blight" of potato and of tomato), and the lines would look alike
  showCrop?: boolean
  // the search of the screen: an entry found by its Latin name only shows that name
  query?: string
}

// One disease or pest of the reference (screen 29): a leaf, the name, "kind" under it and the danger said
// in words on the right. The API has no season, so the second line is "kind", not "kind · season"; the
// Latin name stays on the card of a disease. The card of the list draws the frame and the lines between rows.
export function CatalogLine({
  item,
  onPress,
  expanded = false,
  showCrop = false,
  query = '',
}: Props) {
  const { t } = useTranslation()
  const look = severityLook(item.severity)
  const crop = showCrop && isCrop(item.cropCode) ? t(`diagnosis.crops.${item.cropCode}`) : null
  const showLatin = expanded || matchesByLatinOnly(item, query)
  const subtitle = [crop, t(`catalog.kind.${item.kind}`), showLatin ? item.latinName : null]
    .filter(Boolean)
    .join(' · ')
  const severityWord = look ? t(look.key) : null
  const badge =
    look && severityWord ? (
      <Badge label={severityWord} tone={look.tone} icon={SEVERITY_ICON[look.tone]} />
    ) : null
  // a long word does not fit beside the badge: the badge goes under the name, as on the card of a disease
  const badgeBelow = expanded || hasLongWord(item.name)

  const label = [item.name, subtitle, severityWord].filter(Boolean).join('. ')
  const body = (
    <>
      <View style={styles.thumb}>
        <Leaf size={sizes.icon} color={colors.primarySoft} />
      </View>
      <View style={styles.texts}>
        {/* a list line keeps two lines and ends a long name with "…"; the card shows the whole name */}
        <AppText
          variant="h2"
          numberOfLines={expanded ? undefined : 2}
          ellipsizeMode="tail"
          adjustsFontSizeToFit={!expanded}
          minimumFontScale={0.85}
        >
          {item.name}
        </AppText>
        <AppText
          variant="small"
          color={colors.textMuted}
          numberOfLines={expanded ? undefined : 2}
          ellipsizeMode="tail"
        >
          {subtitle}
        </AppText>
        {/* The card of a disease and a name with a long word keep the badge under the name */}
        {badgeBelow ? badge : null}
      </View>
      {/* On the right as in the frame, centred on the row; the name keeps two lines in the rest of the width */}
      {badgeBelow || !badge ? null : <View style={styles.right}>{badge}</View>}
    </>
  )

  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={label} style={styles.row}>
      {body}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.touch,
    padding: spacing.md,
  },
  pressed: { opacity: 0.7 },
  thumb: {
    width: sizes.thumb,
    height: sizes.thumb,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryDark,
  },
  texts: { flex: 1, gap: spacing.xs },
  right: { alignSelf: 'center' },
})
