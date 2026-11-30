import { colors, sizes, typography } from './tokens'

// WCAG 2.x contrast ratio of two #RRGGBB colours
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('design tokens', () => {
  it('keep touch targets at least 48 px', () => {
    expect(sizes.touch).toBeGreaterThanOrEqual(48)
    expect(sizes.control).toBeGreaterThanOrEqual(48)
  })

  it('use six-digit HEX colors, except the translucent glass ones', () => {
    for (const [name, value] of Object.entries(colors)) {
      if (name.startsWith('glass')) {
        expect(value).toMatch(/^rgba\(/)
      } else {
        expect(value).toMatch(/^#[0-9A-F]{6}$/)
      }
    }
  })

  it('keep warningStrong readable as an icon colour on white and on warningSoft (WCAG AA)', () => {
    expect(colors.warningStrong).toBe('#8A5A00')
    expect(contrast(colors.warningStrong, colors.white)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(colors.warningStrong, colors.warningSoft)).toBeGreaterThanOrEqual(4.5)
  })

  it('keep the line height above the font size', () => {
    for (const style of Object.values(typography)) {
      expect(style.lineHeight).toBeGreaterThan(style.fontSize)
    }
  })
})
