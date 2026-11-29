import { useTranslation } from 'react-i18next'

import type { MapRegion } from '@/api/diseaseMap'
import { AppText } from '@/components/ui'
import { colors } from '@/theme/tokens'

type Props = {
  // the chosen region, or none
  region: MapRegion | null
  // every region has too few farmers
  allHidden: boolean
  minCases: number
}

// The line over the legend: the level of the chosen region in words, the farmers, the experts and the most
// frequent disease; a hidden region (or a map with only hidden ones) gets the hint about the threshold.
export function RegionSummary({ region, allHidden, minCases }: Props) {
  const { t } = useTranslation()

  if (region && typeof region.cases !== 'number') {
    return (
      <AppText variant="small" color={colors.textMuted}>
        {t('diseaseMap.summary.hidden', { name: region.name, minCases })}
      </AppText>
    )
  }
  if (!region) {
    return allHidden ? (
      <AppText variant="small" color={colors.textMuted}>
        {t('diseaseMap.summary.allHidden', { minCases })}
      </AppText>
    ) : null
  }

  const top = region.topDisease
  const line = [
    `${region.name}: ${t(`diseaseMap.level.${region.level}`)}`,
    t('diseaseMap.summary.farmers', { count: region.cases ?? 0 }),
    typeof region.confirmedCases === 'number'
      ? t('diseaseMap.summary.confirmed', { count: region.confirmedCases })
      : null,
    top ? t('diseaseMap.summary.top', { name: top.name }) : null,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <AppText variant="small" color={colors.text}>
      {line}
    </AppText>
  )
}
