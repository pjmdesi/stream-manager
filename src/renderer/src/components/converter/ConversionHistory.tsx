import React, { useCallback, useEffect, useState } from 'react'
import type { HistoryEntry } from '../../../../shared/conversionHistory'
import { ActivityEmpty, ActivityHeader, ActivityItem, ActivityScroll, type ActivityStatus } from '../ui/ActivityList'
import { Button } from '../ui/Button'
import { Tooltip } from '../ui/Tooltip'
import { formatBytes } from '../../lib/formatBytes'
import { formatTimecode } from '../../lib/formatTimecode'
import { shownPath } from '../../lib/shownPath'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'

// The History of the Converter page (CONV-6): what the app converted,
// archived, exported and combined, read from the conversion log, so that it
// is still there after a restart or after the Finished list was cleared.
// It only shows: nothing here changes a file or the log.
//
// It is the list the Auto-Rules page's Activity is (ui/ActivityList). An
// item opens to show the rest of what the log holds about its job.

/** How many jobs are in the page at first, and how many more each press of
 *  "Show more" adds. The log holds a year. */
const PAGE = 100

const KIND_LABEL: Record<HistoryEntry['kind'], string> = {
  conversion: 'Conversion',
  archive: 'Archive',
  'clip-export': 'Clip export',
  combine: 'Combine',
}

const nameOf = (path: string): string => path.split(/[\\/]/).pop() || path
const folderOf = (path: string): string => path.replace(/[\\/][^\\/]*$/, '')

/** The mark of an item: an archive whose larger result did not replace its
 *  original finished, but did not do what it was for. */
function statusOf(entry: HistoryEntry): ActivityStatus {
  if (entry.outcome === 'done') return entry.keptOriginal && entry.kept !== 'replaced' ? 'warning' : 'done'
  return entry.outcome
}

/** The day an entry belongs under, as the list names it. */
function dayLabel(at: number, now: Date): string {
  const day = new Date(at)
  const midnight = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const daysAgo = Math.round((midnight(now) - midnight(day)) / 86_400_000)
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'
  return day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(day.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
}

const timeOf = (at: number): string => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** What is said first in an open item, when the job did not simply finish. */
function Outcome({ entry }: { entry: HistoryEntry }) {
  const reached = entry.percent !== undefined ? ` It had reached ${Math.round(entry.percent)}%.` : ''
  if (entry.outcome === 'error') {
    return <div className="text-xs text-danger-400 break-words whitespace-pre-wrap">{entry.error ?? 'The job failed.'}</div>
  }
  if (entry.outcome === 'cancelled') {
    return <div className="text-xs text-secondary">Cancelled{entry.percent !== undefined ? ` at ${Math.round(entry.percent)}%` : ''}.</div>
  }
  if (entry.outcome === 'interrupted') {
    return (
      <div className="text-xs text-caution-300">
        {entry.endedAt ? 'The app was closed while this ran.' : 'The app did not finish this job.'}{reached}
      </div>
    )
  }
  if (entry.keptOriginal) {
    return (
      <div className="text-xs text-caution-300">
        {entry.kept === 'replaced'
          ? 'The result was larger than the original. It replaced the original anyway.'
          : entry.kept
            ? 'The result was larger than the original, so the original was kept and the result removed.'
            : 'The result was larger than the original, so the original was kept.'}
      </div>
    )
  }
  return null
}

/** A file of a job: its name, which opens its folder while the file is
 *  there, and its size. `present` is undefined until the look is back. */
function FileLine({ path, bytes, present, gone }: {
  path: string
  bytes?: number
  present: boolean | undefined
  /** Why the file is not there, where the job itself is the reason. */
  gone?: string
}) {
  const name = nameOf(path)
  const size = bytes !== undefined ? formatBytes(bytes) : undefined
  return (
    <div className="flex items-baseline gap-2 min-w-0">
      {present ? (
        <Tooltip content={`Show in folder: ${shownPath(folderOf(path))}`} maxWidth="max-w-md" side="top" triggerClassName="block min-w-0">
          <button
            type="button"
            onClick={() => { void window.api.openInExplorer(path) }}
            className="block max-w-full truncate text-label hover:text-primary hover:underline transition-colors"
          >
            {name}
          </button>
        </Tooltip>
      ) : (
        <Tooltip content={gone ?? (present === false ? `No longer there: ${shownPath(path)}` : shownPath(path))} maxWidth="max-w-md" side="top" triggerClassName="block min-w-0">
          <span className="block truncate text-secondary">{name}</span>
        </Tooltip>
      )}
      {size && <span className="text-[11px] text-muted tabular-nums shrink-0">{size}</span>}
    </div>
  )
}

/** A row of the open item: what it is, and its value. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div className="text-secondary">{label}</div>
      <div className="min-w-0 text-label">{children}</div>
    </>
  )
}

function Details({ entry, present, streamTitle, onOpenStream }: {
  entry: HistoryEntry
  present: Record<string, boolean> | undefined
  streamTitle?: string
  onOpenStream?: (streamKey: string) => void
}) {
  const sourceBytes = entry.inputs.reduce((sum, input) => sum + (input.bytes ?? 0), 0)
  // A share of the source only where there is one source to compare with.
  const share = entry.outputBytes !== undefined && sourceBytes > 0 && entry.kind !== 'clip-export' && entry.kind !== 'combine'
    ? `(${Math.round((entry.outputBytes / sourceBytes) * 100)}% of source)`
    : undefined
  // A result that did not replace its original is not there to show.
  const showOutput = !(entry.keptOriginal && entry.kept !== 'replaced')
  const replacedInput = entry.kind === 'archive' && entry.outcome === 'done' && showOutput
  const took = [
    entry.encodeSec !== undefined ? formatTimecode(entry.encodeSec) : null,
    entry.speed !== undefined ? `${entry.speed}× speed` : null,
  ].filter(Boolean).join(' at ')
  const waits = [
    entry.pausedSec !== undefined ? `paused ${formatTimecode(entry.pausedSec)}` : null,
    entry.downloadSec !== undefined ? `download ${formatTimecode(entry.downloadSec)}` : null,
  ].filter(Boolean).join(', ')
  const encoder = [entry.videoEncoder, entry.audioEncoder].filter(Boolean).join(', ')
  const length = entry.inputs.length === 1 && entry.inputs[0].durationSec ? formatTimecode(entry.inputs[0].durationSec) : ''
  const started = entry.startedAt ? new Date(entry.startedAt) : null

  return (
    <div className="flex flex-col gap-1.5 pt-0.5">
      <Outcome entry={entry} />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
        <Row label="From">
          <div className="flex flex-col gap-0.5 min-w-0">
            {entry.inputs.map(input => (
              // An archive that finished took its original's place: the
              // original is the one file that is gone for a reason.
              <FileLine
                key={input.path}
                path={input.path}
                bytes={input.bytes}
                present={replacedInput ? false : present?.[input.path]}
                gone={replacedInput ? 'The archive took its place' : undefined}
              />
            ))}
          </div>
        </Row>
        {showOutput && (
          <Row label="To">
            <FileLine path={entry.output} present={present?.[entry.output]} />
          </Row>
        )}
        {/* The size on a row of its own, in the words the Finished rows use:
            beside the name it left the name no room. */}
        {showOutput && entry.outcome === 'done' && entry.outputBytes !== undefined && (
          <Row label="Final size"><span className="tabular-nums">{formatBytes(entry.outputBytes)}{share ? ` ${share}` : ''}</span></Row>
        )}
        {entry.stream && (
          <Row label="Stream">
            <Tooltip content={`Open “${streamTitle ?? shownPath(entry.stream)}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
              <button
                type="button"
                onClick={() => onOpenStream?.(entry.stream!)}
                className="block max-w-full truncate text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
              >
                {streamTitle ?? shownPath(entry.stream)}
              </button>
            </Tooltip>
          </Row>
        )}
        {entry.presetName && <Row label="Preset"><span className="block truncate">{entry.presetName}</span></Row>}
        {encoder && <Row label="Encoder"><span className="block truncate">{encoder}</span></Row>}
        {length && <Row label="Length"><span className="tabular-nums">{length}</span></Row>}
        {took && <Row label="Took"><span className="tabular-nums">{took}{waits ? ` (${waits})` : ''}</span></Row>}
        {started && !Number.isNaN(started.getTime()) && (
          <Row label="Started"><span className="tabular-nums">{started.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></Row>
        )}
      </div>
    </div>
  )
}

export function ConversionHistory({ streamTitleOf, onOpenStream }: {
  /** The title of a stream by its key, when it has one. */
  streamTitleOf?: (streamKey: string) => string | undefined
  onOpenStream?: (streamKey: string) => void
}) {
  const anim = useAnimationConfig()
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  // Which files of an open item are still there, by the item's id.
  const [present, setPresent] = useState<Record<string, Record<string, boolean>>>({})

  const look = useCallback((entry: HistoryEntry) => {
    const paths = [...entry.inputs.map(input => input.path), entry.output]
    window.api.conversionHistoryFilesExist(paths)
      .then(found => setPresent(prev => ({ ...prev, [entry.id]: found })))
      .catch(() => {})
  }, [])

  // The list, at the start and whenever the log gains a record. A change
  // comes in bursts (a group of jobs ending together), so one read follows
  // the last of them.
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const load = (): void => {
      window.api.getConversionHistory()
        .then(list => {
          if (disposed) return
          setEntries(list)
        })
        .catch(() => { if (!disposed) setEntries(prev => prev ?? []) })
    }
    load()
    const unsub = window.api.onConversionHistoryChanged(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(load, 400)
    })
    return () => { disposed = true; if (timer) clearTimeout(timer); unsub() }
  }, [])

  const toggle = (entry: HistoryEntry): void => {
    const opening = !open.has(entry.id)
    setOpen(prev => {
      const next = new Set(prev)
      if (opening) next.add(entry.id)
      else next.delete(entry.id)
      return next
    })
    // Looked at each time it opens: a file can have gone since.
    if (opening) look(entry)
  }

  const now = new Date()
  const list = entries ?? []
  const visible = list.slice(0, shown)
  let lastDay = ''

  return (
    <>
      <ActivityHeader title="History" />
      <ActivityScroll>
        {entries !== null && list.length === 0 && (
          <ActivityEmpty>Nothing yet. What you convert, archive, export, and combine is listed here.</ActivityEmpty>
        )}
        {visible.map(entry => {
          const day = dayLabel(entry.at, now)
          const first = day !== lastDay
          lastDay = day
          const isOpen = open.has(entry.id)
          return (
            <React.Fragment key={entry.id}>
              {first && (
                <div className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-secondary border-b border-line-soft">{day}</div>
              )}
              <ActivityItem
                status={statusOf(entry)}
                title={nameOf(entry.output)}
                detail={<>{KIND_LABEL[entry.kind]} · {timeOf(entry.at)}</>}
                unfold={{
                  open: isOpen,
                  onToggle: () => toggle(entry),
                  durationMs: anim.duration(150),
                  content: (
                    <Details
                      entry={entry}
                      present={present[entry.id]}
                      streamTitle={entry.stream ? streamTitleOf?.(entry.stream) : undefined}
                      onOpenStream={onOpenStream}
                    />
                  ),
                }}
              />
            </React.Fragment>
          )
        })}
        {list.length > shown && (
          <div className="px-3 py-3 flex justify-center">
            <Button variant="ghost" size="sm" onClick={() => setShown(n => n + PAGE)}>
              Show more
            </Button>
          </div>
        )}
      </ActivityScroll>
    </>
  )
}
