// The styles of an installed font family, as the system names them
// ("Regular", "SemiBold Italic"), turned into what CSS and the thumbnail
// canvas take. Shared by the list of installed fonts
// (hooks/useInstalledFonts.ts) and the thumbnail editor.

/** One style of a family: the system's name for it and the CSS form. */
export interface FontStyle {
  name: string
  css: string
}

/** Maps a font style name (from queryLocalFonts) to a CSS-compatible
 *  fontStyle prefix for Konva: `italic 700`, `300`, or `normal`. */
export function styleNameToCSSFont(name: string): string {
  const l = name.toLowerCase()
  const italic = /italic|oblique/.test(l)
  let w = 400
  if (/thin|hairline/.test(l)) w = 100
  else if (/extra\s*light|ultra\s*light/.test(l)) w = 200
  else if (/light/.test(l)) w = 300
  else if (/medium/.test(l)) w = 500
  else if (/demi\s*bold|semi\s*bold/.test(l)) w = 600
  else if (/extra\s*bold|ultra\s*bold/.test(l)) w = 800
  else if (/black|heavy/.test(l)) w = 900
  else if (/bold/.test(l)) w = 700
  const parts: string[] = []
  if (italic) parts.push('italic')
  if (w !== 400) parts.push(String(w))
  return parts.length ? parts.join(' ') : 'normal'
}

/** Returns the numeric weight from a CSS fontStyle string. */
export function cssToWeight(css: string): number {
  const m = css.match(/\b(\d{3})\b/)
  if (m) return parseInt(m[1])
  if (css.includes('bold')) return 700
  return 400
}
