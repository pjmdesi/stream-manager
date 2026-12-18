// Colors of the theme on show as plain values, for what cannot read a CSS
// variable: a fill drawn on a canvas. (theme.ts has the default theme's
// colors as fixed values; what is drawn with those does not follow a theme.)
//
// The first user is the thumbnail editor's matte, the page-colored veil over
// everything outside the artboard: it was always Slate's page color, so the
// area around the artboard stayed navy in every other theme (found
// 2026-12-17).
import { useSyncExternalStore } from 'react'
import { isLightColor } from '../../../shared/themeRamp'

const listeners = new Set<() => void>()
let page = ''

/** The page's color as 'r, g, b', read from the page's own variables, so a
 *  theme, a draft in the theme editor and a theme of the user's own all
 *  give it the same way. */
function readPage(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--c-page').trim().split(/[\s,]+/).join(', ')
}

/** Tells whoever draws with these colors that they may have changed. Called
 *  where the colors on the page change: a theme switch, a change of the
 *  draft, a theme of the user's own arriving. */
export function themeColorsChanged(): void {
  const next = readPage()
  if (next === page) return
  page = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function snapshot(): string {
  if (!page) page = readPage()
  return page
}

/** The page's color as 'r, g, b' (for `rgba(${color}, 0.9)`), kept current. */
export function usePageColor(): string {
  return useSyncExternalStore(subscribe, snapshot)
}

/** The theme's accent (its main shade) as a CSS color, read at the moment
 *  it is asked for: for what is drawn on a canvas outside React, such as the
 *  snap guides of the thumbnail editor, which were Slate's accent in every
 *  theme. */
export function accentColor(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--c-accent-500').trim()
  return value ? `rgb(${value.split(/[\s,]+/).join(', ')})` : '#c9d5e3'
}

/** Whether the page is light, as the stylesheet's `--page-light` has it
 *  (the lightness of the page's color at one half): for a pattern that is
 *  drawn on a canvas and has a dark and a light version. */
export function usePageIsLight(): boolean {
  const [r, g, b] = usePageColor().split(', ').map(Number)
  if (![r, g, b].every(Number.isFinite)) return false
  return isLightColor('#' + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, '0')).join(''))
}
