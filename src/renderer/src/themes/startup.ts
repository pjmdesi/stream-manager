// The saved theme at startup (APP-86).
//
// What the window shows first is drawn before the app knows its settings:
// the window's own background (the main process), then the splash
// (index.html, before the stylesheet has loaded), then the app under the
// splash, which starts from the default settings until the saved ones have
// come from the main process. All three used to be the default theme's
// dark colors, so a light theme started with a dark flash, and a theme of
// the user's own showed the default theme for a moment.
//
// So the last run leaves a note for the next one, the way the window's
// border color is kept (windowBorder.ts): the saved theme's id, the file of
// a theme of the user's own (its rule is not in the stylesheet), and the
// few colors the splash is drawn in. The note is in localStorage, which
// can be read at once. index.html reads the colors and the id before the
// splash is drawn, `restoreStartupTheme` puts the theme on before the app
// first renders, and the main process keeps the splash's background as the
// window's own. On a first run there is no note, and the start is the
// default theme's, as before.
import { applyTheme, isBuiltInTheme } from './index'
import { themeFileOf, type ThemeFile } from './files'
import { registerRemembered } from './custom'

/** index.html reads this entry by name. */
const STORAGE_KEY = 'sm.startupTheme'

interface StartupTheme {
  id: string
  /** The file of a theme of the user's own. */
  file?: ThemeFile
  /** The splash: its background, the app's name, the window buttons and
   *  the line under the title bar, each as '#rrggbb'. `close` and
   *  `closeInk` are the close button under the pointer; a note from before
   *  they were kept has none, and the splash keeps its own red. */
  splash: { bg: string; title: string; button: string; line: string; close?: string; closeInk?: string }
}

/** Colors laid over one another, the first at the bottom, as one color
 *  without opacity: what a see-through surface comes to on the page. */
function flatten(colors: string[]): string | null {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!context) return null
  for (const color of colors) { context.fillStyle = color; context.fillRect(0, 0, 1, 1) }
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')
}

/** The colors of the title bar as the theme on the page draws it (the
 *  classes are the title bar's own, App.tsx), read from an element that is
 *  never shown. */
function splashColors(): StartupTheme['splash'] | null {
  const probe = document.createElement('div')
  probe.className = 'bg-page'
  probe.style.cssText = 'position:fixed;left:-99px;top:-99px;width:1px;height:1px;visibility:hidden'
  probe.innerHTML = '<div class="bg-sidebar border-b border-line-soft text-accent-400"><span class="text-secondary"></span><span class="bg-danger-600 text-strong"></span></div>'
  document.body.appendChild(probe)
  const bar = probe.firstElementChild as HTMLElement, button = bar.firstElementChild as HTMLElement, close = bar.lastElementChild as HTMLElement
  const page = getComputedStyle(probe).backgroundColor
  const barStyle = getComputedStyle(bar)
  const bg = flatten([page, barStyle.backgroundColor])
  const colors = bg && {
    bg,
    title: flatten([bg, barStyle.color]),
    button: flatten([bg, getComputedStyle(button).color]),
    line: flatten([bg, barStyle.borderBottomColor]),
    close: flatten([bg, getComputedStyle(close).backgroundColor]) ?? undefined,
    closeInk: flatten([bg, getComputedStyle(close).color]) ?? undefined,
  }
  probe.remove()
  return colors && colors.title && colors.button && colors.line ? (colors as StartupTheme['splash']) : null
}

/** Leaves the note for the next start. Called with the theme the settings
 *  name once it is on the page: after the settings have loaded, and when
 *  they change. A preview (the Settings page before Save) is not kept. */
export function rememberStartupTheme(id: string): void {
  const splash = splashColors()
  if (!splash) return
  const file = isBuiltInTheme(id) ? undefined : themeFileOf(id)
  if (!isBuiltInTheme(id) && !file) return
  const note: StartupTheme = { id, ...(file ? { file } : {}), splash }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(note)) } catch { /* the next start is the default theme's */ }
  window.api.setWindowBackgroundColor(splash.bg)
}

/** Puts the theme of the last run on the page, before the app renders. A
 *  theme of the user's own goes through the same check as a file from the
 *  themes folder; the folder's own reading replaces it a moment later. */
export function restoreStartupTheme(): void {
  try {
    const note = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<StartupTheme> | null
    if (!note || typeof note.id !== 'string') return
    if (!isBuiltInTheme(note.id) && !registerRemembered(note.id, note.file)) return
    applyTheme(note.id)
  } catch { /* no note that can be read: the start is the default theme's */ }
}
