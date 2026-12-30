import React from 'react'
import { AlertCircle, AlertTriangle, Ban, CheckCircle, ChevronRight, Clock, PowerOff } from 'lucide-react'
import { SlideBlock } from './Slide'

// A list of things that happened, for a sidebar.
//
// The Auto-Rules page had it first (its Activity sidebar), and the
// Converter page's History is the same list (CONV-6): a title strip, then
// one item per event with a small mark for how it went, its name, and a
// line of detail. An item can also open to show more.

/** How an item went. */
export type ActivityStatus = 'done' | 'error' | 'cancelled' | 'pending' | 'warning' | 'interrupted'

/** The mark in front of an item. */
export function ActivityBadge({ status }: { status: ActivityStatus }) {
  return (
    <div className="w-3 h-3 shrink-0 flex items-center justify-center mt-0.5">
      {status === 'done'        && <CheckCircle size={12} className="text-success-400" />}
      {status === 'error'       && <AlertCircle size={12} className="text-danger-400" />}
      {status === 'cancelled'   && <Ban size={12} className="text-muted" />}
      {status === 'pending'     && <Clock size={12} className="text-caution-500" />}
      {status === 'warning'     && <AlertTriangle size={12} className="text-caution-500" />}
      {status === 'interrupted' && <PowerOff size={12} className="text-caution-500" />}
    </div>
  )
}

/** The strip at the top of the list: its title, and to the right whatever
 *  the page puts there. */
export function ActivityHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-3 border-b border-line-soft flex items-center justify-between shrink-0">
      <h3 className="text-xs font-semibold text-secondary uppercase tracking-wider">{title}</h3>
      {children}
    </div>
  )
}

/** The part of the sidebar that scrolls. */
export function ActivityScroll({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 overflow-hidden pr-2"><div className="h-full overflow-y-auto">
      {children}
    </div></div>
  )
}

/** What the list says while it has no item. */
export function ActivityEmpty({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-xs text-secondary py-8 px-3">{children}</div>
}

/** One item: its mark, its name, a line of detail, and under them whatever
 *  else the page has to say about it (`children`). `trailing` sits at the
 *  item's right, for a button that acts on it.
 *
 *  With `unfold` the item opens: its name and detail become the button that
 *  opens and closes it, a chevron shows which way it is, and
 *  `unfold.content` shows under them while it is open. */
export function ActivityItem({ status, title, detail, children, trailing, unfold }: {
  status: ActivityStatus
  title: React.ReactNode
  detail?: React.ReactNode
  children?: React.ReactNode
  trailing?: React.ReactNode
  unfold?: { open: boolean; onToggle: () => void; durationMs: number; content: React.ReactNode }
}) {
  const head = (
    <>
      <div className="text-xs text-label truncate">{title}</div>
      {detail != null && <div className="text-xs text-secondary truncate">{detail}</div>}
    </>
  )
  if (!unfold) {
    return (
      <div className="px-3 py-2 border-b border-line-soft flex items-start gap-2">
        <ActivityBadge status={status} />
        <div className="min-w-0 w-full">
          {head}
          {children}
        </div>
        {trailing}
      </div>
    )
  }
  return (
    <div className="border-b border-line-soft">
      <button
        type="button"
        onClick={unfold.onToggle}
        aria-expanded={unfold.open}
        className="w-full px-3 py-2 flex items-start gap-2 text-left hover-layer transition-colors"
      >
        <ActivityBadge status={status} />
        <div className="min-w-0 flex-1">{head}</div>
        <ChevronRight size={12} className={`shrink-0 mt-0.5 text-secondary transition-transform ${unfold.open ? 'rotate-90' : ''}`} />
      </button>
      {/* In the page only while the item is open, so a closed item holds
          nothing the keyboard could land on. */}
      <SlideBlock show={unfold.open} durationMs={unfold.durationMs}>
        {/* Under the name: in from the left by the mark and its gap. */}
        <div className="ps-8 pe-3 pb-2.5">
          {unfold.content}
          {children}
        </div>
      </SlideBlock>
    </div>
  )
}
