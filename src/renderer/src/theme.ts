// Theme colors as literal strings, for places that cannot read a CSS variable
// (canvas and Konva fills). The values come from the default theme file, the
// same source tailwind.config.js turns into the --c-* CSS variables, so they
// are not written twice.
import { slateShade, slateSurface, slateText } from './themes/files'

// The backgrounds are the named surfaces. Each names a shade of a ramp, so
// its color is worked out here the way tailwind.config.js works it out.
const surfaces = { page: slateSurface('page'), sidebar: slateSurface('sidebar'), panel: slateSurface('panel') }

export const theme = {
  bg: surfaces.page,
  bgElevated: surfaces.sidebar,
  panel: surfaces.panel,
  text: slateText('primary'),
  accent: slateShade('accent', '500') as string,
  accentLight: slateShade('accent', '300') as string,
} as const

const withAlpha = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return (alpha: number) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

// Convenience: rgba helpers from the same palette
export const rgba = {
  bg: withAlpha(surfaces.page),
  panel: withAlpha(surfaces.panel),
}
