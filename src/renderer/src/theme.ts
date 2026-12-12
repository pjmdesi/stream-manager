// Theme colors as literal strings, for places that cannot read a CSS variable
// (canvas and Konva fills). The values come from the default theme file, the
// same source tailwind.config.js turns into the --c-* CSS variables, so they
// are not written twice.
import slate from './themes/slate.json'

const colors = slate.colors

export const theme = {
  bg: colors.surface['900'],
  bgElevated: colors.surface['800'],
  panel: colors.surface['700'],
  text: slate.base.text,
  accent: colors.accent['500'],
  accentLight: colors.accent['300'],
} as const

const withAlpha = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return (alpha: number) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

// Convenience: rgba helpers from the same palette
export const rgba = {
  bg: withAlpha(colors.surface['900']),
  panel: withAlpha(colors.surface['700']),
}
