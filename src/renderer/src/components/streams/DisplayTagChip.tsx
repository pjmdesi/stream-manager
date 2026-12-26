import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Ban, Filter } from 'lucide-react'
import { Tooltip } from '../ui/Tooltip'

/** The clear sign of a tag that filters: a funnel with an x beside it. A
 *  drawing of our own, because the icon set's (a full-size funnel with an
 *  x of a fifth of its width in the corner) shows the x as a dot at the
 *  size of a tag's text. Here the funnel is the set's own at seven tenths,
 *  and the x is a third of the width with a heavier line. Otherwise it is
 *  drawn as the set draws: 24 units, round ends, the color of the text. */
function FilterClearSign({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <g transform="translate(0 6.5) scale(0.7)">
        <path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z" />
      </g>
      <path d="M14 2l8 8M22 2l-8 8" strokeWidth={2.6} />
    </svg>
  )
}

/**
 * DisplayTagChip — single non-editable tag chip with truncation-aware
 * Tooltip. Measures scrollWidth > clientWidth on the chip element after
 * layout and on resize; only wraps in a Tooltip when the chip is actually
 * clipped. Callers pass the chip's full className (including `truncate
 * max-w-full` so the chip stays a single line and clips with ellipsis).
 * For "detected from filename" games, pass `detectedTooltip` — the tip
 * always shows the detection note, and appends the full tag text when
 * the chip is truncated.
 *
 * `filterSign` makes the chip a filter button of the streams list (STR-11).
 * 'add' shows the filter sign while the pointer is on the chip, over the
 * end of the name, which fades out under it: the chip keeps its width, so
 * no tag beside it moves and no row changes its height. 'clear' is a tag
 * that filters already: it shows the clear sign for good, in room of its
 * own. While Alt is held over a list (an ancestor with `group/list` and
 * `data-exclude`), both show the slashed circle of a tag that is left out,
 * the sign its chip has in the search bar.
 */
export function DisplayTagChip({
  text, className, style, detectedTooltip, onClick, actionTooltip, filterSign,
}: {
  text: string
  className: string
  style?: React.CSSProperties
  detectedTooltip?: string
  /** When set, the chip becomes interactive (cursor + hover) and calls this
   *  on click. Used by the streams list's tag-based multi-select. The handler
   *  is responsible for stopping propagation if the chip sits inside another
   *  click target. */
  onClick?: (e: React.MouseEvent) => void
  /** Hint shown in the chip's tooltip while it's interactive (e.g. how
   *  click / ctrl-click behave). Always rendered when present. */
  actionTooltip?: string
  filterSign?: 'add' | 'clear'
}) {
  const [truncated, setTruncated] = useState(false)
  // The chip element changes identity when `truncated` toggles
  // (React unmounts the bare span and remounts a new one inside the
  // Tooltip wrapper, or vice versa). useRef + useLayoutEffect with
  // [text] deps wouldn't catch that — the effect doesn't re-run, so
  // the observer would stay bound to the detached previous element.
  // A callback ref re-fires on every element attach/detach, so the
  // observer always tracks whatever span is currently in the DOM.
  const obsCleanupRef = useRef<(() => void) | null>(null)
  const setRef = useCallback((el: HTMLSpanElement | null) => {
    obsCleanupRef.current?.()
    obsCleanupRef.current = null
    if (!el) return
    const check = () => setTruncated(el.scrollWidth > el.clientWidth)
    check()
    // Defer ResizeObserver-driven re-checks to the next frame to
    // avoid the "ResizeObserver loop completed with undelivered
    // notifications" warning.
    let raf = 0
    const obs = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(check)
    })
    obs.observe(el)
    obsCleanupRef.current = () => {
      cancelAnimationFrame(raf)
      obs.disconnect()
    }
  }, [])
  // Final cleanup on component unmount
  useEffect(() => () => { obsCleanupRef.current?.() }, [])

  // With a sign the name is a box of its own inside the chip: it is what
  // gets cut off and measured, and what fades under the sign.
  const signClass = 'shrink-0 group-data-[exclude]/list:hidden'
  const chip = (
    <span
      ref={filterSign ? undefined : setRef}
      className={`${className}${onClick ? ' cursor-pointer hover:brightness-125' : ''}${filterSign ? ' relative group/tag' : ''}`}
      style={style}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(e) } : undefined}
    >
      {filterSign ? (
        <>
          <span
            ref={setRef}
            className={`block truncate ${filterSign === 'clear' ? 'pe-[1.25em]' : 'group-hover/tag:[mask-image:linear-gradient(to_left,transparent_1em,black_1.75em)]'}`}
          >{text}</span>
          <span
            aria-hidden
            className={`absolute inset-y-0 right-[var(--tag-px)] flex items-center transition-opacity ${filterSign === 'clear' ? '' : 'opacity-0 group-hover/tag:opacity-100'}`}
          >
            {filterSign === 'clear' ? <FilterClearSign className={signClass} /> : <Filter size="1em" className={signClass} />}
            <Ban size="1em" className="shrink-0 hidden group-data-[exclude]/list:block" />
          </span>
        </>
      ) : text}
    </span>
  )

  // Tooltip's default trigger wrapper is `inline-flex` which shrinks to
  // fit the chip's content. The chip's `max-w-full` then resolves to
  // the wrapper's width (= chip natural), so no clamp happens and the
  // truncation reading oscillates each render.
  //
  // Fix: make the wrapper an inline-block (regular flow box, not a flex
  // container itself) with `max-w-full` + `min-w-0`. As a flex item in
  // the original flex-wrap parent, the wrapper's `min-width: auto`
  // would otherwise resolve to its content's min-content (= chip
  // natural width with `white-space: nowrap`), defeating the `max-w-full`
  // cap. `min-w-0` overrides that so the cascade actually reaches the
  // chip and truncation stays stable.
  const triggerCls = 'inline-block max-w-full min-w-0'

  // Action hint (interactive chips) takes priority and always shows; it
  // appends the full tag when the chip is also clipped. Detected-from-filename
  // note is next, then a plain truncation tooltip.
  const tip = actionTooltip
    ? (truncated ? `${actionTooltip} · ${text}` : actionTooltip)
    : detectedTooltip
      ? (truncated ? `${detectedTooltip} · ${text}` : detectedTooltip)
      : truncated ? text : null
  return tip != null
    ? <Tooltip content={tip} side="top" triggerClassName={triggerCls}>{chip}</Tooltip>
    : chip
}
