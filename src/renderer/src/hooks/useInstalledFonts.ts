import { useEffect, useState } from 'react'
import { cssToWeight, styleNameToCSSFont, type FontStyle } from '../lib/fontStyles'

/** The fonts installed on this computer, as the pickers need them. */
export interface InstalledFonts {
  /** The family names, sorted. Empty until the list has come. */
  families: string[]
  /** The styles each family has (Regular, Bold Italic and so on), lightest
   *  first, upright before italic. */
  styles: Record<string, FontStyle[]>
  /** The list has come. */
  loaded: boolean
  /** The last try to get it failed (it is tried again when the window gets
   *  the focus). */
  failed: boolean
}

type LocalFont = { family: string; style: string }
type FontQuery = () => Promise<LocalFont[]>

// One list for every picker in the app, asked for once and kept.
let state: InstalledFonts = { families: [], styles: {}, loaded: false, failed: false }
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
    for (const font of fonts) {
      const list = (styles[font.family] ??= [])
      if (!list.some(s => s.name === font.style)) list.push({ name: font.style, css: styleNameToCSSFont(font.style) })
    }
    for (const list of Object.values(styles)) {
      list.sort((a, b) => cssToWeight(a.css) - cssToWeight(b.css) || (a.css.includes('italic') ? 1 : 0) - (b.css.includes('italic') ? 1 : 0))
    }
    publish({ families, styles, loaded: true, failed: false })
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
