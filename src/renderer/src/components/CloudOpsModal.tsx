import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Tooltip } from './ui/Tooltip'
import { shownPath } from '../lib/displayPath'
import { Loader2, CheckCircle2, XCircle, Cloud, CloudAlert, CloudCheck, CloudDownload, CloudOff, Pin, Ban, Info, RotateCw } from 'lucide-react'
import { useCloudOps, isRetryable, type CloudOpItem, type CloudOpItemStatus, type CloudOpDirection } from '../context/CloudOpsContext'
import { formatBytes } from '../lib/formatBytes'

// A working row that has run this long shows how long, with a hint that
// the sync client may be paused (APP-37). SM cannot see download progress
// or the client's state, so the wait itself is the only honest signal;
// the row is not failed because a held request completes on unpause.
export const CLOUD_WAIT_HINT_MS = 3 * 60 * 1000

export function formatWait(ms: number): string {
  const mins = Math.floor(ms / 60000)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h} h ${m} min` : `${h} h`
}

export const CLOUD_WAIT_HINT = 'Stream Manager cannot see download progress. If the sync client is paused, this download continues on its own when it resumes; if it is stopped, the download fails.'

interface SectionTotals {
  total: number
  done: number
  alreadyDone: number
  failed: number
  protectedCount: number
  cancelledCount: number
  pendingOrRunning: number
  /** Bytes saved (offload) or bytes downloaded (hydrate). Same calc, the
   *  caller chooses the label. */
  bytesMoved: number
  /** Sum of size across files that count toward progress. Excludes
   *  protected/cancelled which the user didn't intend to move. */
  totalBytes: number
}

function computeTotals(items: CloudOpItem[]): SectionTotals {
  const t: SectionTotals = {
    total: 0, done: 0, alreadyDone: 0, failed: 0,
    protectedCount: 0, cancelledCount: 0, pendingOrRunning: 0,
    bytesMoved: 0, totalBytes: 0,
  }
  for (const it of items) {
    t.total += 1
    if (it.status === 'done') {
      t.done += 1
      t.bytesMoved += it.size
      t.totalBytes += it.size
    } else if (it.status === 'already-offline' || it.status === 'already-local') {
      t.alreadyDone += 1
    } else if (isRetryable(it.status)) {
      // Failures and the gate's refusals alike: the file was not moved and
      // Retry all picks the row up.
      t.failed += 1
      t.totalBytes += it.size
    } else if (it.status === 'skipped-protected') {
      t.protectedCount += 1
    } else if (it.status === 'cancelled') {
      t.cancelledCount += 1
    } else {
      t.pendingOrRunning += 1
      t.totalBytes += it.size
    }
  }
  return t
}

/**
 * Cloud sync progress modal. Shows two stacked sections — offload (top) and
 * download (bottom) — that surface only when their queue has rows. Closing
 * the modal is non-destructive: the underlying operations keep running, and
 * the sidebar widget continues to show progress until they finish. Per-
 * section cancel buttons let the user abort one direction without affecting
 * the other.
 */
export function CloudOpsModal() {
  const {
    offloadItems, hydrateItems,
    offloadActive, hydrateActive,
    offloadHasPending, hydrateHasPending,
    offloadCancelling, hydrateCancelling,
    modalOpen, closeModal,
    cancelOffload, cancelHydrate,
  } = useCloudOps()

  const anySectionVisible = offloadItems.length > 0 || hydrateItems.length > 0
  const anyActive = offloadActive || hydrateActive

  return (
    <Modal
      isOpen={modalOpen}
      onClose={closeModal}
      title="Cloud sync"
      width="2xl"
      dismissible
      footer={<Button variant="primary" onClick={closeModal}>{anyActive ? 'Run in background' : 'Close'}</Button>}
    >
      {!anySectionVisible ? (
        <div className="py-8 text-center text-sm text-secondary">No cloud operations.</div>
      ) : (
        <div className="space-y-5">
          {offloadItems.length > 0 && (
            <CloudOpsSection
              direction="offload"
              items={offloadItems}
              active={offloadActive}
              hasPending={offloadHasPending}
              cancelling={offloadCancelling}
              onCancel={cancelOffload}
            />
          )}
          {hydrateItems.length > 0 && (
            <CloudOpsSection
              direction="hydrate"
              items={hydrateItems}
              active={hydrateActive}
              hasPending={hydrateHasPending}
              cancelling={hydrateCancelling}
              onCancel={cancelHydrate}
            />
          )}
        </div>
      )}
    </Modal>
  )
}

interface SectionProps {
  direction: CloudOpDirection
  items: CloudOpItem[]
  active: boolean
  /** Rows still waiting for a worker: the only ones Cancel can skip, so
   *  the button shows only while there are some. */
  hasPending: boolean
  cancelling: boolean
  onCancel: () => void
}

function CloudOpsSection({ direction, items, active, hasPending, cancelling, onCancel }: SectionProps) {
  const { retryItem, retryFailed } = useCloudOps()
  const totals = useMemo(() => computeTotals(items), [items])
  const failedCount = totals.failed
  // Re-render every 30 s while rows are working so the wait hint can
  // appear and its minutes can advance without any event arriving.
  const [, setWaitTick] = useState(0)
  const anyRunning = items.some(it => it.status === 'running')
  useEffect(() => {
    if (!anyRunning) return
    const id = setInterval(() => setWaitTick(t => t + 1), 30_000)
    return () => clearInterval(id)
  }, [anyRunning])
  const isOffload = direction === 'offload'
  const title = isOffload ? 'Offload to cloud' : 'Download from cloud'
  const Icon = isOffload ? Cloud : CloudDownload
  const bytesLabel = isOffload ? 'Space saved' : 'Downloaded'

  // Auto-scroll the currently-running row into view, but only when the
  // user's cursor isn't inside the list (so they can scan freely without
  // the list yanking out from under them).
  const listRef = useRef<HTMLDivElement | null>(null)
  const isHovering = useRef(false)
  const runningPathRef = useRef<string | null>(null)
  useEffect(() => {
    const running = items.find(it => it.status === 'running')
    runningPathRef.current = running ? running.path : null
  }, [items])
  useEffect(() => {
    if (!active || isHovering.current) return
    const path = runningPathRef.current
    if (!path) return
    const list = listRef.current
    if (!list) return
    const row = list.querySelector<HTMLDivElement>(`[data-row="${cssEscape(path)}"]`)
    if (!row) return
    const rowTop = row.offsetTop
    const rowBottom = rowTop + row.offsetHeight
    if (rowTop < list.scrollTop || rowBottom > list.scrollTop + list.clientHeight) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [items, active])

  const denominator = totals.total - totals.protectedCount - totals.cancelledCount
  const doneCount = totals.done + totals.alreadyDone

  return (
    <div className="card-shape border-line bg-card-faint overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-line">
        <div className="flex items-center gap-2 text-sm text-primary">
          <Icon size={14} className={isOffload ? 'text-misc-300' : 'text-cloud-300'} />
          <span className="font-heading font-medium">{title}</span>
          {active && <Loader2 size={11} className="text-cloud-300 animate-spin" />}
        </div>
        <div className="flex items-center gap-1">
        {failedCount > 0 && (
          <Tooltip
            content={isOffload
              ? `Offload the ${failedCount === 1 ? 'file' : `${failedCount} files`} that failed again. Most failures are the sync client being busy, so a retry usually lands.`
              : `Download the ${failedCount === 1 ? 'file' : `${failedCount} files`} that failed again. Most failures are the sync client being busy, so a retry usually lands.`}
            side="top"
          >
            <Button variant="ghost" size="sm" icon={<RotateCw size={12} />} onClick={() => retryFailed(direction)}>
              Retry all
            </Button>
          </Tooltip>
        )}
        {(hasPending || cancelling) && (
          <Tooltip
            content={isOffload
              ? 'Skips the files still waiting. A file already being offloaded finishes first.'
              : 'Skips the files still waiting. A file already downloading finishes and stays on this PC; offload it again if you don’t want it kept local. Downloads started by the converter are cancelled from the Converter page.'}
            side="top"
          >
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel pending'}
            </Button>
          </Tooltip>
        )}
        </div>
      </div>
      <div className="px-3 py-3 space-y-3">
        {!isOffload && (
          <p className="flex items-start gap-1.5 text-[11px] text-secondary leading-relaxed">
            <Info size={11} className="shrink-0 mt-0.5" />
            <span>
              Stream Manager can only see per-file completion, not live byte progress. For real-time download progress, check your cloud app (Synology Drive, OneDrive, etc.) or the Windows notification center.
            </span>
          </p>
        )}
        <div className="grid grid-cols-4 gap-2 text-xs">
          <SummaryStat label="Files" value={`${totals.total}`} />
          <SummaryStat label="Done" value={`${doneCount} / ${denominator}`} />
          <SummaryStat
            label={bytesLabel}
            value={formatBytes(totals.bytesMoved)}
            sub={`of ${formatBytes(totals.totalBytes)}`}
          />
          <SummaryStat
            label="Failed"
            value={`${totals.failed}`}
            tone={totals.failed > 0 ? 'error' : 'muted'}
          />
        </div>
        <div className="border-line card-shape overflow-hidden">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-3 py-1.5 text-[10px] uppercase tracking-wide text-secondary border-b border-line bg-well-soft">
            <span>File</span>
            <span className="text-right">Size</span>
            <span className="text-right w-40">Status</span>
          </div>
          <div
            ref={listRef}
            onMouseEnter={() => { isHovering.current = true }}
            onMouseLeave={() => { isHovering.current = false }}
            className="max-h-[35vh] overflow-y-auto divide-y divide-line-soft"
          >
            {items.map(it => (
              <div
                key={`${it.batchId}:${it.path}`}
                data-row={it.path}
                className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-3 h-7 text-xs items-center hover-layer transition-colors"
              >
                <Tooltip content={shownPath(it.path)} maxWidth="max-w-md" triggerClassName="block min-w-0">
                  <span className="block truncate text-label">{it.name}</span>
                </Tooltip>
                <span className="text-right tabular-nums text-secondary">{it.size > 0 ? formatBytes(it.size) : ''}</span>
                <span className="w-40 inline-flex items-center justify-end gap-1.5">
                  {isRetryable(it.status) && (
                    <Tooltip content={isOffload ? 'Retry offload' : 'Retry download'}>
                      <button
                        onClick={() => retryItem(it)}
                        className="text-secondary hover:text-primary transition-colors"
                      >
                        <RotateCw size={11} />
                      </button>
                    </Tooltip>
                  )}
                  <StatusBadge status={it.status} reason={it.reason} runningSince={it.runningSince} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function SummaryStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'error' | 'muted' }) {
  const valueClass = tone === 'error' ? 'text-danger-300' : 'text-primary'
  return (
    <div className="bg-well border-line-soft card-shape px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-secondary">{label}</div>
      <div className={`text-sm tabular-nums ${valueClass}`}>
        {value}
        {sub && <span className="text-secondary text-[10px] ml-1.5">{sub}</span>}
      </div>
    </div>
  )
}

function StatusBadge({ status, reason, runningSince }: { status: CloudOpItemStatus; reason?: string; runningSince?: number }) {
  // Fixed-height wrapper + leading-none so icons (which lucide renders as
  // inline SVGs with implicit baseline whitespace) can't push the row
  // taller than text-only states like "Pending".
  const wrap = (className: string, content: React.ReactNode, title?: string) => {
    const badge = <span className={`inline-flex items-center gap-1 h-4 leading-none ${className}`}>{content}</span>
    return title ? <Tooltip content={title}>{badge}</Tooltip> : badge
  }
  const iconCls = 'shrink-0'
  switch (status) {
    case 'pending':
      return wrap('text-secondary', 'Pending')
    case 'running': {
      const waited = runningSince ? Date.now() - runningSince : 0
      if (waited >= CLOUD_WAIT_HINT_MS) {
        return wrap('text-cloud-300', <><Loader2 size={11} className={`${iconCls} animate-spin`} /> Working · {formatWait(waited)}</>, `Working for ${formatWait(waited)}. ${CLOUD_WAIT_HINT}`)
      }
      return wrap('text-cloud-300', <><Loader2 size={11} className={`${iconCls} animate-spin`} /> Working</>)
    }
    case 'done':
      return wrap('text-success-300', <><CheckCircle2 size={11} className={iconCls} /> Done</>)
    case 'already-offline':
      return wrap('text-secondary', <><Cloud size={11} className={iconCls} /> Already offline</>)
    case 'already-local':
      return wrap('text-secondary', <><CloudCheck size={11} className={iconCls} /> Already local</>)
    case 'skipped-protected':
      return wrap('text-caution-300/80', <><Pin size={11} className={iconCls} /> Pinned</>, "Kept local because it's the stream's primary thumbnail")
    case 'failed':
      return wrap('text-danger-300', <><XCircle size={11} className={iconCls} /> Failed</>, reason)
    case 'not-synced':
      return wrap('text-caution-300', <><CloudAlert size={11} className={iconCls} /> Not synced yet</>, reason)
    case 'cloud-incomplete':
      return wrap('text-danger-300', <><CloudOff size={11} className={iconCls} /> Cloud copy incomplete</>, reason)
    case 'cancelled':
      return wrap('text-secondary', <><Ban size={11} className={iconCls} /> Cancelled</>)
  }
}

// CSS.escape isn't typed on global in older lib targets; tiny hand-rolled
// equivalent for the data-row selector.
function cssEscape(s: string): string {
  return s.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~ ])/g, '\\$1')
}
