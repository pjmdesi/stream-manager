import React from 'react'
import { ChevronLeft } from 'lucide-react'
import { Tooltip } from './Tooltip'

// A page's right-hand sidebar that folds to a rail.
//
// The Streams page had it first (its sidebar with the calendar, while no
// stream is open), and the Converter page's History uses the same thing
// (CONV-6): open, the sidebar is 288 wide; folded, it is a rail of 40 with
// a chevron and the name of what it holds; a strip on its left edge folds
// it and opens it again. Whether it is folded is a setting of its page, so
// it is the same after a restart.

/** The sidebar's width, open and folded. */
export const SIDEBAR_WIDTH = 288
export const SIDEBAR_RAIL_WIDTH = 40

/** The strip on the left edge of a sidebar that folds. A click anywhere on
 *  it folds the sidebar or opens it again; under the pointer the edge line
 *  takes the accent color. Its parent is the sidebar, which is positioned. */
export function SidebarEdgeToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  return (
    <Tooltip content={label} side="left" atPointer triggerClassName="group/edge absolute left-0 inset-y-0 w-2 z-20">
      <button
        type="button"
        onClick={onToggle}
        className="absolute inset-0 cursor-col-resize"
        aria-label={label}
      />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-px bg-line-soft group-hover/edge:w-0.5 group-hover/edge:bg-accent-500 transition-all duration-150" />
    </Tooltip>
  )
}

/** A folded sidebar: a rail with a chevron and, written up its side, the
 *  name of what the sidebar holds. The whole rail opens it. */
export function SidebarRail({ label, onExpand }: { label: string; onExpand: () => void }) {
  return (
    <Tooltip content="Expand sidebar" side="left" triggerClassName="block h-full w-full">
      <button
        type="button"
        onClick={onExpand}
        className="flex flex-col items-center justify-start pt-4 gap-2 h-full w-full text-secondary hover:text-primary hover-layer transition-colors"
        aria-label="Expand sidebar"
      >
        <ChevronLeft size={16} />
        <span className="[writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold uppercase tracking-wider text-muted mt-2">{label}</span>
      </button>
    </Tooltip>
  )
}

/** A sidebar that holds one panel and folds to its rail, for a page that
 *  lays it out beside its content. Only the sidebar's width moves: what is
 *  inside stands at its final width from the first frame, so nothing in it
 *  reflows while the sidebar slides. (The Streams page builds its own
 *  sidebar from the two pieces above, since a stream's details open in it
 *  too.) */
export function CollapsibleSidebar({ label, collapsed, onToggle, durationMs, children }: {
  /** The name on the rail. */
  label: string
  collapsed: boolean
  onToggle: () => void
  /** How long the slide takes, from `useAnimationConfig`. */
  durationMs: number
  children: React.ReactNode
}) {
  const width = collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH
  return (
    <aside
      className="relative shrink-0 overflow-hidden bg-sidebar transition-[width] ease-linear"
      style={{ width, transitionDuration: `${durationMs}ms` }}
    >
      <SidebarEdgeToggle collapsed={collapsed} onToggle={onToggle} />
      <div className="absolute top-0 left-0 bottom-0" style={{ width }}>
        {collapsed
          ? <SidebarRail label={label} onExpand={onToggle} />
          : <div className="h-full flex flex-col">{children}</div>}
      </div>
    </aside>
  )
}
