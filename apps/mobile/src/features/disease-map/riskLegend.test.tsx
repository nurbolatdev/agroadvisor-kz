import { render, screen } from '@testing-library/react-native'

import { StyleSheet } from 'react-native'

import { initI18n } from '@/i18n'

import { RISK_COLORS, RISK_LEVELS, RISK_STROKE } from './helpers'
import { RiskLegend } from './RiskLegend'

type Node = { props?: { style?: unknown }; children?: unknown }

// the styles of the views that carry a border: the swatches of the legend
function swatchStyles(node: unknown): Record<string, unknown>[] {
  if (!node || typeof node !== 'object') return []
  const { props, children } = node as Node
  const own = StyleSheet.flatten(props?.style as never) as Record<string, unknown> | undefined
  const found = own?.borderWidth ? [own] : []
  const list = Array.isArray(children) ? children : []
  return [...found, ...list.flatMap(swatchStyles)]
}

beforeAll(async () => {
  await initI18n('ru')
})

describe('RiskLegend', () => {
  it('fills each swatch with the level colour and outlines it with the outline colour', async () => {
    await render(<RiskLegend />)
    const swatches = swatchStyles(screen.toJSON())
    expect(swatches).toHaveLength(RISK_LEVELS.length)
    RISK_LEVELS.forEach((level, index) => {
      expect(swatches[index]).toMatchObject({
        backgroundColor: RISK_COLORS[level],
        borderColor: RISK_STROKE[level],
        borderWidth: 1,
      })
    })
  })
})
