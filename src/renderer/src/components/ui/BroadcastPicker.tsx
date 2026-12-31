import React, { useState, useRef, useMemo } from 'react'
import ReactDOM from 'react-dom'
import { ChevronDown, Loader2, AlertTriangle, Link2, Radio } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { useEscapeCloses } from '../../lib/escape'
import { formatScheduledTime } from '../../lib/formatScheduledTime'
import type { LiveBroadcast } from '../../types'

/** Cross-link map entry — surfaced under any broadcast in the dropdown that
 *  is already pointed to by a different stream item. Helps the user spot
 *  accidental double-links without preventing intentional ones. */
export interface BroadcastLinkRef {
  broadcastId: string
  folderDate: string
  folderTitle?: string
}

interface BroadcastPickerProps {
  value: string
  onChange: (broadcastId: string) => void
  broadcasts: LiveBroadcast[]
  /** Other stream items already linked to broadcasts in this list. Used to
   *  surface a "Linked to: …" hint under any conflicting option. Should NOT
   *  include the current stream item — the caller is responsible for
   *  filtering itself out before passing this in. */
  otherFolderLinks?: BroadcastLinkRef[]
  loading?: boolean
  /** Placeholder text when no broadcast is selected. */
  placeholder?: string
  /** Distinguishes the "nothing exists yet" empty state from the "select one"
   *  prompt. Surfaced in the trigger when value is empty AND broadcasts is empty. */
  emptyLabel?: string
  /** Past-streams variant — used by VOD picker. Disables the "future" lens
   *  on time formatting (so a VOD from last week reads as "Nov 12 2024"
   *  rather than as a relative day). */
  showDateOnly?: boolean
  /** Click handler for opening — used by the VOD picker to lazy-load the
   *  full list of completed broadcasts on first interaction. */
  onOpen?: () => void
  /** Open the dropdown above the trigger instead of below. For the new
   *  streams page's sidebar where the picker sits low in the viewport
   *  and the downward dropdown would clip against the window edge. */
  dropUp?: boolean
  /** Fallback metadata for the trigger label when the broadcast id in
   *  `value` isn't present in `broadcasts` (e.g. a quota outage blocked
   *  the pool fetch). Renders as the trigger label only — NOT added to
   *  the dropdown options and NOT plumbed into any mismatch logic.
   *  Caller passes locally-cached fields from meta so the link doesn't
   *  appear disconnected during an outage. */
  triggerFallback?: { title: string; scheduledIso?: string }
  /** Click-to-open is blocked when true. The trigger still renders
   *  (showing `selected` or `triggerFallback`) but the dropdown can't
   *  open — used while quota is exceeded since picking a different
   *  broadcast needs a fresh pool fetch. */
  disableOpen?: boolean
  /** Small hint string shown under the trigger when the fallback is in
   *  use — e.g. "Cached — refresh blocked by quota". */
  triggerHint?: string
}

export function BroadcastPicker({
  value,
  onChange,
  broadcasts,
  otherFolderLinks = [],
  loading = false,
  placeholder = 'Select a broadcast…',
  emptyLabel,
  showDateOnly = false,
  onOpen,
  dropUp = false,
  triggerFallback,
  disableOpen = false,
  triggerHint,
}: BroadcastPickerProps) {
  const [open, setOpen] = useState(false)
  useEscapeCloses(open, () => setOpen(false))
  const anchorRef = useRef<HTMLButtonElement>(null)

  // Pre-index cross-links for O(1) lookup while rendering rows.
  const linkMap = useMemo(() => {
    const m = new Map<string, BroadcastLinkRef[]>()
    for (const link of otherFolderLinks) {
      const arr = m.get(link.broadcastId) ?? []
      arr.push(link)
      m.set(link.broadcastId, arr)
    }
    return m
  }, [otherFolderLinks])

  const selected = useMemo(
    () => broadcasts.find(b => b.id === value) ?? null,
    [broadcasts, value],
  )

  const handleOpen = () => {
    if (loading || disableOpen) return
    if (open) { setOpen(false); return }
    onOpen?.()
    setOpen(true)
  }
  const pick = (broadcastId: string) => {
    onChange(broadcastId)
    setOpen(false)
  }

  // Show the cached fallback only when the pool genuinely missed AND
  // the caller passed a fallback. `value` is the bound broadcast id —
  // having one but no `selected` is the "linked but pool-blind" case
  // we want to cover. Falsy `value` means truly unlinked → fall through
  // to the placeholder.
  const fallbackInUse = !selected && !!value && !!triggerFallback
  const cursorCls = disableOpen
    ? 'cursor-not-allowed'
    : loading
      ? 'cursor-wait'
      : 'cursor-pointer'

  return (
    <>
      {/* Stable Tooltip wrapper (visibility via `open`) — only surfaces the
          quota explanation while the picker is actually disabled. */}
      <Tooltip content="Picker disabled while YouTube quota is exhausted." open={disableOpen ? undefined : false} triggerClassName="block w-full">
      <button
        ref={anchorRef}
        type="button"
        onClick={handleOpen}
        disabled={loading}
        className={`w-full bg-field border border-line text-primary text-xs rounded-lg px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary/[var(--focus-ring-a)] disabled:opacity-50 ${cursorCls} text-left relative ${
          open ? 'ring-2 ring-inset ring-primary/[var(--focus-ring-a)]' : ''
        } ${disableOpen ? 'opacity-70' : ''}`}
      >
        {selected ? (
          <RowContent broadcast={selected} showDateOnly={showDateOnly} compact />
        ) : fallbackInUse ? (
          <RowContent
            broadcast={{
              id: value,
              snippet: {
                title: triggerFallback!.title || 'Untitled broadcast',
                description: '',
                scheduledStartTime: triggerFallback!.scheduledIso,
              },
              status: { lifeCycleStatus: '', privacyStatus: '' },
            }}
            showDateOnly={showDateOnly}
            compact
          />
        ) : (
          <span className="text-secondary">
            {broadcasts.length === 0 ? (emptyLabel ?? placeholder) : placeholder}
          </span>
        )}
        {loading
          ? <Loader2 size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary animate-spin" />
          : <ChevronDown size={12} className={`absolute right-3 top-1/2 -translate-y-1/2 text-secondary transition-transform ${open ? 'rotate-180' : ''} ${disableOpen ? 'opacity-40' : ''}`} />
        }
      </button>
      </Tooltip>
      {triggerHint && fallbackInUse && (
        <p className="mt-1 text-[10px] text-secondary italic">{triggerHint}</p>
      )}

      {open && anchorRef.current && ReactDOM.createPortal(
        (() => {
          const rect = anchorRef.current.getBoundingClientRect()
          return (
            <>
              {/* Backdrop swallows outside clicks. Below the dropdown z-wise
                  so clicks on the items still go through. */}
              <div className="fixed inset-0 z-[9998]" onClick={() => setOpen(false)} />
              <div
                style={{
                  position: 'fixed',
                  left: rect.left,
                  width: rect.width,
                  zIndex: 9999,
                  // `dropUp` flips the anchor edge: the dropdown grows
                  // upward from the trigger, max height capped by space
                  // above the trigger so it never clips past the
                  // viewport top.
                  ...(dropUp
                    ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(160, rect.top - 16) }
                    : { top: rect.bottom + 4, maxHeight: Math.max(160, window.innerHeight - rect.bottom - 16) }),
                }}
                className="bg-panel border-line menu-shape shadow-xl overflow-y-auto"
              >
                {broadcasts.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-secondary italic">
                    {emptyLabel ?? 'No broadcasts available.'}
                  </p>
                ) : broadcasts.map(b => {
                  const isCurrent = b.id === value
                  const links = linkMap.get(b.id) ?? []
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => pick(b.id)}
                      className={`flex flex-col items-start w-full px-3 py-2 text-left transition-colors border-b border-line-soft last:border-b-0 ${
                        isCurrent ? 'bg-fill hover-layer text-strong' : 'text-label hover-layer'
                      }`}
                    >
                      <RowContent broadcast={b} showDateOnly={showDateOnly} />
                      {isLikelyDefaultBroadcast(b) && (
                        <span className="mt-1 inline-flex items-start gap-1 text-[10px] text-label bg-fill-soft border border-line rounded px-1.5 py-0.5">
                          <Radio size={9} className="shrink-0 mt-0.5" />
                          <span>Default livestream (no scheduled time)</span>
                        </span>
                      )}
                      {links.length > 0 && (
                        <span className="mt-1 inline-flex items-start gap-1 text-[10px] text-caution-300 bg-caution-500/10 border border-caution-500/30 rounded px-1.5 py-0.5">
                          <Link2 size={9} className="shrink-0 mt-0.5" />
                          <span>
                            Linked to{links.length > 1 ? ` ${links.length} other stream items` : `: ${links[0].folderTitle || links[0].folderDate}`}
                          </span>
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </>
          )
        })(),
        document.body,
      )}
    </>
  )
}

/** Renders title + scheduled time. `compact` truncates the title so the
 *  closed-anchor state stays single-line. Exported for the sidebar's
 *  linked-video row and the link modal (STR-39), which replaced this
 *  dropdown in the live streams page. */
export function RowContent({
  broadcast,
  showDateOnly,
  compact,
}: {
  broadcast: LiveBroadcast
  showDateOnly?: boolean
  compact?: boolean
}) {
  const title = broadcast.snippet?.title?.trim() || 'Untitled broadcast'
  const start = broadcast.snippet?.actualStartTime ?? broadcast.snippet?.scheduledStartTime ?? ''
  const formatted = start ? (showDateOnly ? formatDateOnly(start) : formatScheduledTime(start)) : ''

  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0 w-full leading-tight">
      <span className={`text-xs text-primary ${compact ? 'truncate' : 'break-words'} flex-shrink min-w-0`}>
        {title}
      </span>
      {formatted && (
        <span className="text-[10px] text-secondary tabular-nums shrink-0">
          {formatted}
        </span>
      )}
    </div>
  )
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** YouTube's persistent "Stream now" default broadcast has no
 *  scheduledStartTime — event broadcasts always do (it's required at
 *  creation). YouTube's own `snippet.isDefaultBroadcast` field is
 *  deprecated and no longer reliably returned, so we lean on the
 *  data we already have. A broadcast in 'live' state that's the
 *  default will have actualStartTime but still no
 *  scheduledStartTime, so this check works across lifecycle states. */
export function isLikelyDefaultBroadcast(b: LiveBroadcast): boolean {
  return !b.snippet?.scheduledStartTime
}

/** Date only, for past streams where the time isn't meaningful. */
export function formatDateOnly(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
