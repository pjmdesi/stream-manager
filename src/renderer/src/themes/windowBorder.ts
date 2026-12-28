// The border of the app's window (APP-14).
//
// Windows draws a border of one pixel around the window, outside the page,
// in a single color without opacity. It takes the theme's line color: the
// standard line (the Overlay tab's Lines) as it looks on the page's
// background, which is the color a card's border has on the page.
//
// The color is read from the page's own variables, so a theme, a draft in
// the theme editor and a theme of the user's own all give it the same way.
// The main process sets it and keeps it with the window's state, so the
// next start has it before the page has loaded (src/main/index.ts).

let timer: ReturnType<typeof setTimeout> | null = null
let sent = ''

function channels(value: string): number[] | null {
  const parts = value.trim().split(/[\s,]+/).map(Number)
  return parts.length === 3 && parts.every(n => Number.isFinite(n) && n >= 0 && n <= 255) ? parts : null
}

function read(): string | null {
  const style = getComputedStyle(document.documentElement)
  const line = channels(style.getPropertyValue('--c-line'))
  const page = channels(style.getPropertyValue('--c-page'))
  const opacity = Number(style.getPropertyValue('--c-line-a'))
  if (!line || !page || !Number.isFinite(opacity)) return null
  const a = Math.min(1, Math.max(0, opacity))
  return '#' + line.map((c, i) => Math.round(c * a + page[i] * (1 - a)).toString(16).padStart(2, '0')).join('')
}

/** Gives the window's border the theme's line color. Called whenever the
 *  colors on the page may have changed; a burst of calls (a slider being
 *  dragged in the theme editor) reads once, a moment after the last. */
export function syncWindowBorder(): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    const color = read()
    if (!color || color === sent) return
    sent = color
    // The log window has a page of the app's look and none of the app's
    // bridge: its border is given by the main process when it opens.
    ;(window as { api?: Pick<Window['api'], 'setWindowBorderColor'> }).api?.setWindowBorderColor(color)
  }, 60)
}
