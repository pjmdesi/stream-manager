import { useEffect, useState } from 'react'
import { cssToWeight, styleNameToCSSFont, type FontStyle } from '../lib/fontStyles'
import { readFontInfo, type FontFace, type FontInfo } from '../lib/fontInfo'

/** The fonts installed on this computer, as the pickers need them. */
export interface InstalledFonts {
  /** The family names, sorted. Empty until the list has come. */
  families: string[]
  /** The styles each family has (Regular, Bold Italic and so on), lightest
   *  first, upright before italic. */
  styles: Record<string, FontStyle[]>
  /** The faces of each family, whose font files can be read
   *  (lib/fontInfo.ts). */
  faces: Record<string, FontFace[]>
  /** The list has come. */
  loaded: boolean
  /** The last try to get it failed (it is tried again when the window gets
   *  the focus). */
  failed: boolean
}

type FontQuery = () => Promise<FontFace[]>

// One list for every picker in the app, asked for once and kept.
let state: InstalledFonts = { families: [], styles: {}, faces: {}, loaded: false, failed: false }
let asking = false
const listeners = new Set<() => void>()
// The families whose font files are read as soon as the list has come.
const wanted = new Set<string>()
const readWanted = (): void => { for (const family of wanted) void readFontInfo(family, state.faces[family] ?? []); wanted.clear() }
const publish = (next: InstalledFonts): void => { state = next; if (next.loaded) readWanted(); for (const listener of listeners) listener() }

/** Asks for the list. `quiet` is a try nobody is waiting for (the fonts of
 *  the theme, at startup): one that fails is not reported as a failure, so
 *  no picker says the list could not be read before it has asked itself. */
function ask(quiet = false): void {
  if (asking || state.loaded) return
  const query = (window as unknown as { queryLocalFonts?: FontQuery }).queryLocalFonts
  if (!query) { if (!quiet && !state.failed) publish({ ...state, failed: true }); return }
  asking = true
  query().then(fonts => {
    const families = [...new Set(fonts.map(f => f.family))].sort()
    if (!families.length) return
    const styles: Record<string, FontStyle[]> = {}
    const faces: Record<string, FontFace[]> = {}
    for (const font of fonts) {
      ;(faces[font.family] ??= []).push(font)
      const list = (styles[font.family] ??= [])
      if (!list.some(s => s.name === font.style)) list.push({ name: font.style, css: styleNameToCSSFont(font.style) })
    }
    for (const list of Object.values(styles)) {
      list.sort((a, b) => cssToWeight(a.css) - cssToWeight(b.css) || (a.css.includes('italic') ? 1 : 0) - (b.css.includes('italic') ? 1 : 0))
    }
    publish({ families, styles, faces, loaded: true, failed: false })
  }).catch((err: unknown) => {
    if (quiet) return
    console.error('queryLocalFonts failed:', err)
    publish({ ...state, failed: true })
  }).finally(() => { asking = false })
}

let waiting = false

/** Has the font files of these families read as soon as that can be done,
 *  which makes the font rule of each one that is a variable font
 *  (lib/fontAlias.ts) or brings it up to date. For the fonts a theme
 *  names: they are drawn before any picker has asked for the list of
 *  installed fonts. The list is asked for now and, while the browser
 *  refuses it, each time the window gets the focus. A family is read once
 *  in a run, so asking again costs nothing. */
export function wantFontInfo(families: string[]): void {
  if (!families.length) return
  for (const family of families) wanted.add(family)
  if (state.loaded) { readWanted(); return }
  if (!waiting) {
    waiting = true
    const again = (): void => { if (state.loaded) { window.removeEventListener('focus', again); waiting = false } else ask(true) }
    window.addEventListener('focus', again)
  }
  ask(true)
}

/** The fonts installed on this computer, for a font picker (the theme
 *  editor's and the thumbnail editor's).
 *
 *  The browser refuses the question in a window that does not have the
 *  focus or that the user has not touched yet, which is what a page mounted
 *  in the background at startup is. So a page that stays mounted passes
 *  `enabled` as "I am on screen": the list is asked for when that turns
 *  true and again each time the window gets the focus, until it has come.
 *  It is shared: once one picker has it, every one does. */
export function useInstalledFonts(enabled = true): InstalledFonts {
  const [, redraw] = useState(0)
  useEffect(() => {
    const listener = (): void => redraw(n => n + 1)
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [])
  const { loaded } = state
  useEffect(() => {
    if (!enabled || loaded) return
    ask()
    const again = (): void => ask()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [enabled, loaded])
  return state
}

/** What a family can do (its weights, whether it is variable or
 *  monospaced), read from its font files. Null while it is being read and
 *  when it cannot be told: the family is not installed, or the list of
 *  installed fonts has not come. */
export function useFontInfo(family: string): FontInfo | null {
  const { faces, loaded } = useInstalledFonts()
  const [read, setRead] = useState<{ family: string; info: FontInfo | null } | null>(null)
  const own = faces[family]
  useEffect(() => {
    let alive = true
    readFontInfo(family, own ?? []).then(info => { if (alive) setRead({ family, info }) })
    return () => { alive = false }
  }, [family, own, loaded])
  return read?.family === family ? read.info : null
}
