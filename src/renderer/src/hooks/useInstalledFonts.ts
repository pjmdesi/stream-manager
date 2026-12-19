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
const publish = (next: InstalledFonts): void => { state = next; for (const listener of listeners) listener() }

function ask(): void {
  if (asking || state.loaded) return
  const query = (window as unknown as { queryLocalFonts?: FontQuery }).queryLocalFonts
  if (!query) { if (!state.failed) publish({ ...state, failed: true }); return }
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
    console.error('queryLocalFonts failed:', err)
    publish({ ...state, failed: true })
  }).finally(() => { asking = false })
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
    window.addEventListener('focus', ask)
    return () => window.removeEventListener('focus', ask)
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
