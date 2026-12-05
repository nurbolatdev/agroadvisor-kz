// Design tokens from the Figma design system of the project.
// Components take values from here, never hardcoded HEX or px.

export const colors = {
  primary: '#2D6A3E',
  primaryDark: '#1E4D2B',
  primarySoft: '#E4F0E5',
  text: '#1C2620',
  textMuted: '#46564B',
  bg: '#F4F6F2',
  border: '#DCE3DC',
  warning: '#E3A82B',
  warningSoft: '#FBEFD2',
  // warning for icons, borders and dots: 5.2:1 on warningSoft and 5.9:1 on white (the plain warning is 2:1)
  warningStrong: '#8A5A00',
  danger: '#B0412A',
  dangerSoft: '#FBE7E1',
  info: '#2A6592',
  infoSoft: '#E2EDF6',
  white: '#FFFFFF',
  glassFill: 'rgba(255, 255, 255, 0.45)',
  glassBorder: 'rgba(255, 255, 255, 0.6)',
  // the dimming behind a sheet that slides over a screen
  glassScrim: 'rgba(0, 0, 0, 0.4)',
  // the dark plate under buttons and text that lie over the live picture of the camera: 0.4 is not enough on
  // a bright scene (white text 2.9:1), 0.6 keeps AA; not part of the palette (frame 08)
  glassDark: 'rgba(0, 0, 0, 0.6)',
  // brand colors of the navigator tiles in the route choice sheet (frame 18b); not part of the palette
  brand2gis: '#1BA136',
  brandYandex: '#FC3F1D',
  // the medium risk level of the disease map (frame 27); not part of the palette
  riskMedium: '#F0A03C',
} as const

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const

// Touch targets: at least 48 px, main controls 52 px.
export const sizes = {
  // the height kept for a list that is still loading in a sheet, so the sheet does not jump
  listPlaceholder: 120,
  touch: 48,
  control: 52,
  controlCompact: 40,
  chip: 36,
  badge: 24,
  // the small number circle on an icon of the bottom bar
  badgeSm: 20,
  progress: 8,
  icon: 24,
  iconXs: 14,
  iconSm: 16,
  iconMd: 20,
  iconLg: 48,
  // the sky on the weather card of the home screen (frame 04)
  weatherIcon: 32,
  // the photo in a list line (history)
  thumb: 56,
  // the round camera button in the middle of the bottom bar
  fab: 60,
  // the tallest the message field of a chat grows before it scrolls
  composerMax: 120,
  // the photo under analysis (frame 09), the round mark of a step in its list, and the scan line over the photo
  analysisPhoto: 220,
  stepMark: 28,
  // the small dot before "In the queue" on the offline card (frame 12)
  dot: 8,
  // the photo at the top of the result screen (frame 10)
  resultPhoto: 280,
  // the photo at the top of a request an agrochemist opens (frame 23a)
  requestPhoto: 180,
  scanLine: 3,
  // the camera screen (frame 08): the ring of the shutter (the white disc in it is `fab`), the arm and the
  // stroke of the corner brackets of the frame
  shutter: 76,
  bracketArm: 44,
  bracketStroke: 4,
  // the leaf drawn on the green card of the home screen
  hero: 140,
  // the green tile with the sprout on the first launch screen, and the sprout in it
  logo: 64,
  logoIcon: 32,
  // the round avatar with the initials on the profile card
  avatar: 56,
  // the small round avatar with the initials of the author of a question or an answer
  avatarSm: 40,
  // the picture of a question on a card of the community feed
  thumbLg: 64,
  // the big round avatar on the profile of an agrochemist
  avatarLg: 96,
  // the big round mark on the "application sent" screen (frame 03b), and the check in it
  successMark: 96,
  successIcon: 40,
  // the grip on top of a sheet that slides over a screen
  sheetHandleWidth: 40,
  sheetHandleHeight: 4,
  // the shop pin on the map and the store icon in it (frame 18)
  mapPin: 48,
  mapPinIcon: 24,
  // the blue dot of the farmer on the map and the translucent circle around it (frame 18)
  userDot: 20,
  userHalo: 96,
  // the map in the field form where the farmer marks the field, and the box of its pin (frame 07)
  fieldMap: 170,
  fieldPin: 40,
  // the diameter of a risk circle on the disease map: the smallest (few cases) and the largest (20 and more) (frame 27)
  riskCircleMin: 14,
  riskCircleMax: 36,
} as const

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const

export const typography = {
  display: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
  h1: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28 },
  h2: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  // the number in a small circle on an icon
  badge: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
} as const

export const theme = { colors, spacing, radii, sizes, fonts, typography } as const

export type Theme = typeof theme
