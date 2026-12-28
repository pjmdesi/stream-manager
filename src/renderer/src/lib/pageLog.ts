/** A page's errors and warnings, sent to the app log (IDEA-6).
 *
 *  A packaged build shows a page's console only in DevTools, and an error
 *  there is a minified stack that is gone with the window. Forwarded to the
 *  main process, it lands in the same log as everything else the app
 *  prints: in the log window, and in the file a user can send when the app
 *  shows "Something went wrong on this page".
 *
 *  What is forwarded: `console.warn` and `console.error` (they still print
 *  as before), an error nothing caught, a promise nothing handled, and what
 *  an error boundary caught, with React's component stack. Each line says
 *  which page was showing and, on the Streams page, which stream was open.
 *  The main process scrubs every line (no secrets, no user folder). */

type Level = 'warn' | 'error'

let page = ''
let stream: string | null = null

/** The page that is showing, and the stream open on the Streams page. */
export function setLogContext(next: { page?: string; stream?: string | null }): void {
  if (next.page !== undefined) page = next.page
  if (next.stream !== undefined) stream = next.stream
}

function where(): string {
  if (!page) return ''
  return page === 'streams' && stream ? `[page ${page}, stream ${stream}] ` : `[page ${page}] `
}

function spell(value: unknown): string {
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  try { return JSON.stringify(value) ?? String(value) } catch { return String(value) }
}

// A page that warns on every frame would fill the log in seconds. Past this
// many lines in the window of time, the rest is held back and counted.
const MOST = 100
const WINDOW_MS = 10_000
let windowStart = 0
let sentInWindow = 0
let heldBack = 0

function send(level: Level, text: string): void {
  const now = Date.now()
  if (now - windowStart > WINDOW_MS) {
    if (heldBack > 0) {
      const count = heldBack
      heldBack = 0
      try { window.api.logToMain('warn', `${where()}${count} more lines from this page were held back (over ${MOST} in ${WINDOW_MS / 1000} s).`) } catch { /* the console has them */ }
    }
    windowStart = now
    sentInWindow = 0
  }
  if (sentInWindow >= MOST) { heldBack++; return }
  sentInWindow++
  // The console still has the line when the bridge is not there.
  try { window.api.logToMain(level, where() + text) } catch { /* nothing to add */ }
}

/** One line from the page into the app log. */
export function logFromPage(level: Level, ...parts: unknown[]): void {
  send(level, parts.map(spell).join(' '))
}

/** What an error boundary caught: the error, and where in the tree of
 *  components it happened, which the minified stack alone does not say. */
export function logPageCrash(what: string, error: Error, componentStack?: string | null): void {
  send('error', `${what}: ${spell(error)}${componentStack ? `\nComponents:${componentStack}` : ''}`)
}

let installed = false

/** Starts the forwarding. Called once, as the page starts, AFTER the
 *  listener that swallows the ResizeObserver noise, so that noise never
 *  gets here. */
export function installPageLog(): void {
  if (installed) return
  installed = true
  for (const level of ['warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]): void => {
      original(...args)
      send(level, args.map(spell).join(' '))
    }
  }
  window.addEventListener('error', event => {
    if (event.defaultPrevented) return
    send('error', `Uncaught: ${event.error instanceof Error ? spell(event.error) : event.message}`)
  })
  window.addEventListener('unhandledrejection', event => {
    send('error', `Unhandled rejection: ${spell(event.reason)}`)
  })
}
