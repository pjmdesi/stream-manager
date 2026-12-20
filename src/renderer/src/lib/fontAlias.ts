// The font rules that make installed variable fonts variable (APP-88).
//
// The browser draws a font that is installed on the computer as a set of
// fixed styles when text names it by its family: the weight snaps to the
// styles the font names, and its other axes do nothing. A font the browser
// opens itself is variable, and a font rule with a `local()` source has it
// open an installed one (src/shared/themeFonts.ts and fontInfo.ts say more).
// This module keeps one such rule for every variable family the app has
// looked at, in a stylesheet of its own. A kind of text names the rule
// first and the family after it, so a family without a rule is drawn as
// before.
//
// What a rule holds comes from the font's files, which can only be read
// once the list of installed fonts has been had, and the browser refuses
// that list to a window that has not had the focus yet. So the faces are
// remembered from one run to the next: the rules are there before the
// first text is drawn, and are made anew whenever a family is read again.
// The stylesheet is built through the CSS object model, as the themes of
// the user's own are, so its text never passes through markup.

import { aliasRules, isAliasFaces, type AliasFace } from '../../../shared/fontInfo'
import { fontAlias, isFontName } from '../../../shared/themeFonts'

const STORAGE_KEY = 'sm.fontRules'
/** How many families are remembered. A family is looked at when a theme or
 *  a picker has it, so this is far more than are in use. */
const KEPT = 80

// Null is a family that was read and has no variable font: it needs no
// rule, and nobody has to look again.
const known = new Map<string, AliasFace[] | null>()
let sheet: CSSStyleSheet | null = null

function remember(): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...known].slice(-KEPT))) } catch { /* the rules still hold for this run */ }
}

/** Takes a family's rule out of the stylesheet and puts the new one in.
 *  The other families' rules stay as they are, so their fonts are not
 *  opened again. */
function write(family: string, faces: AliasFace[] | null): void {
  if (!sheet) {
    sheet = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }
  const name = fontAlias(family)
  for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
    const rule = sheet.cssRules[i]
    if (rule instanceof CSSFontFaceRule && rule.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '') === name) sheet.deleteRule(i)
  }
  if (!faces) return
  for (const rule of aliasRules(family, faces).split('\n').filter(Boolean)) {
    try { sheet.insertRule(rule, sheet.cssRules.length) } catch { /* a rule the browser does not take is left out */ }
  }
}

/** Sets the rule of a family: its faces, or null for a family that has no
 *  variable font. */
export function registerAlias(family: string, faces: AliasFace[] | null): void {
  if (!isFontName(family) || (faces !== null && !isAliasFaces(faces))) return
  if (known.has(family) && JSON.stringify(known.get(family)) === JSON.stringify(faces)) return
  // Taken out and put back, so the families looked at last are the ones kept.
  known.delete(family)
  known.set(family, faces)
  write(family, faces)
  remember()
}

// The rules of the earlier runs, before the first text is drawn.
try {
  const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  if (Array.isArray(stored)) {
    for (const entry of stored.slice(-KEPT)) {
      if (!Array.isArray(entry) || entry.length !== 2) continue
      const [family, faces] = entry as [unknown, unknown]
      if (!isFontName(family) || (faces !== null && !isAliasFaces(faces))) continue
      known.set(family, faces)
      write(family, faces)
    }
  }
} catch { /* nothing remembered: the families are read again when they can be */ }
