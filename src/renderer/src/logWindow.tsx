// The page of the log window (IDEA-6): the app log, live. Its own entry
// (`log.html`), so it shows when a page of the app's own window has crashed.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { Check, Copy, FolderOpen, Minus, X } from 'lucide-react'
import './assets/index.css'
import { restoreStartupTheme } from './themes/startup'
import { Button } from './components/ui/Button'
import { SegmentedRadio } from './components/ui/SegmentedRadio'
import { Tooltip } from './components/ui/Tooltip'
import { formatLogLine, type LogLevel, type LogLine } from '../../shared/logLine'

declare global {
  interface Window {
    /** The log window's bridge (`preload/log.ts`). */
    logApi: {
      get(): Promise<{ lines: LogLine[]; fileFailed: boolean; file: string }>
      onLine(cb: (line: LogLine) => void): () => void
      copy(text: string): void
      showFile(): void
      close(): void
      minimize(): void
      report(level: LogLevel, text: string): void
    }
  }
}

// The theme the app last ran with, before anything is drawn, and again
// whenever the app's window leaves a new note: a theme chosen while this
// window is open reaches it that way (both pages read the same storage).
restoreStartupTheme()
window.addEventListener('storage', event => {
  if (event.key === 'sm.startupTheme') restoreStartupTheme()
})

// This window's own failures go into the log it shows.
window.addEventListener('error', event => {
  window.logApi.report('error', `Log window: ${event.error instanceof Error ? (event.error.stack ?? event.error.message) : event.message}`)
})
window.addEventListener('unhandledrejection', event => {
  const reason: unknown = event.reason
  window.logApi.report('error', `Log window, unhandled rejection: ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`)
})

// As many lines as the main process keeps.
const MAX_LINES = 3000

type Filter = 'all' | 'warn' | 'error'
const FILTERS: { value: Filter; label: string; tooltip: string }[] = [
  { value: 'all', label: 'All', tooltip: 'Every line' },
  { value: 'warn', label: 'Warnings', tooltip: 'Warnings and errors' },
  { value: 'error', label: 'Errors', tooltip: 'Errors only' },
]
const PASSES: Record<Filter, (level: LogLevel) => boolean> = {
  all: () => true,
  warn: level => level === 'warn' || level === 'error',
  error: level => level === 'error',
}

// The text of a line takes the color of its level; the columns before it
// stay quiet.
const LEVEL_TEXT: Record<LogLevel, string> = {
  debug: 'text-secondary',
  info: 'text-label',
  warn: 'text-caution-300',
  error: 'text-danger-300',
}
const LEVEL_MARK: Record<LogLevel, string> = {
  debug: 'text-muted',
  info: 'text-secondary',
  warn: 'text-caution-400',
  error: 'text-danger-400',
}

const DRAG = { WebkitAppRegion: 'drag' } as React.CSSProperties
const NO_DRAG = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

function LogWindow(): React.JSX.Element {
  const [lines, setLines] = useState<LogLine[]>([])
  const [fileFailed, setFileFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [copied, setCopied] = useState(false)

  // The lines so far, then each new one. Subscribed before the first read,
  // and merged by a line's number, so none is lost or shown twice between
  // the two.
  useEffect(() => {
    const add = (incoming: LogLine[]): void => setLines(prev => {
      const last = prev.length ? prev[prev.length - 1].n : 0
      const fresh = incoming.filter(line => line.n > last)
      if (fresh.length === 0) return prev
      const next = prev.concat(fresh)
      return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next
    })
    const stop = window.logApi.onLine(line => add([line]))
    window.logApi.get()
      .then(state => {
        setFileFailed(state.fileFailed)
        setLines(prev => {
          const have = new Set(prev.map(line => line.n))
          const merged = state.lines.filter(line => !have.has(line.n)).concat(prev).sort((a, b) => a.n - b.n)
          return merged.length > MAX_LINES ? merged.slice(merged.length - MAX_LINES) : merged
        })
      })
      .catch((err: unknown) => window.logApi.report('error', `Log window: the log could not be read: ${err instanceof Error ? err.message : String(err)}`))
    return stop
  }, [])

  const shown = useMemo(() => lines.filter(line => PASSES[filter](line.level)), [lines, filter])

  // The list follows its end, as a console does, until the user scrolls up
  // to read; scrolling back down to the end takes it up again.
  const listRef = useRef<HTMLDivElement>(null)
  const followRef = useRef(true)
  const onScroll = useCallback(() => {
    const el = listRef.current
    if (el) followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  }, [])
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && followRef.current) el.scrollTop = el.scrollHeight
  }, [shown])

  const copy = (): void => {
    window.logApi.copy(shown.map(formatLogLine).join('\n'))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex flex-col h-screen bg-page text-primary">
      <div className="flex items-center justify-between h-10 bg-sidebar border-b border-line-soft pl-4 pr-2 shrink-0" style={DRAG}>
        <span className="font-heading text-sm font-semibold text-accent-400 tracking-wide">App log</span>
        <div className="flex items-center gap-1" style={NO_DRAG}>
          <Tooltip content="Minimize" side="bottom">
            <button onClick={() => window.logApi.minimize()} className="p-1.5 btn-shape hover-layer text-secondary hover:text-label transition-colors">
              <Minus size={14} />
            </button>
          </Tooltip>
          <Tooltip content="Close the log" side="bottom" shortcut="Ctrl+Shift+`">
            <button onClick={() => window.logApi.close()} className="p-1.5 btn-shape window-close text-secondary transition-colors">
              <X size={14} />
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="flex items-center gap-3 px-3 py-2 border-b border-line-soft shrink-0">
        <SegmentedRadio aria-label="Lines shown" size="sm" fit value={filter} onChange={setFilter} options={FILTERS} tooltipSide="bottom" />
        <span className="text-[11px] text-secondary tabular-nums">
          {shown.length === lines.length ? `${lines.length} lines` : `${shown.length} of ${lines.length} lines`}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Tooltip content="Copy the lines shown" side="bottom">
            <Button size="sm" icon={copied ? <Check size={13} /> : <Copy size={13} />} onClick={copy} disabled={shown.length === 0}>
              Copy
            </Button>
          </Tooltip>
          <Tooltip content="Show the log file in its folder" side="bottom">
            <Button size="sm" icon={<FolderOpen size={13} />} onClick={() => window.logApi.showFile()}>
              Show file
            </Button>
          </Tooltip>
        </div>
      </div>

      {fileFailed && (
        <p className="px-3 py-1.5 text-[11px] text-caution-300 border-b border-line-soft shrink-0">
          The log file could not be written. These lines are kept in memory only, until the app closes.
        </p>
      )}

      <div ref={listRef} onScroll={onScroll} className="selectable flex-1 min-h-0 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed">
        {shown.map(line => (
          <div key={line.n} className="flex gap-2">
            {/* The clock time; the date is in the file and in what Copy takes. */}
            <span className="shrink-0 text-muted tabular-nums">{line.time.slice(11, 19)}</span>
            <span className={`shrink-0 w-[3.2em] uppercase ${LEVEL_MARK[line.level]}`}>{line.level}</span>
            <span className="shrink-0 w-[4em] text-muted">{line.from}</span>
            <span className={`min-w-0 whitespace-pre-wrap break-words ${LEVEL_TEXT[line.level]}`}>{line.text}</span>
          </div>
        ))}
        {shown.length === 0 && (
          <p className="text-secondary">{lines.length === 0 ? 'Nothing has been logged yet.' : 'No lines at this level.'}</p>
        )}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LogWindow />
  </React.StrictMode>
)
