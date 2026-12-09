import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Tooltip } from '../ui/Tooltip'

/**
 * DisplayTagChip — single non-editable tag chip with truncation-aware
 * Tooltip. Measures scrollWidth > clientWidth on the chip element after
 * layout and on resize; only wraps in a Tooltip when the chip is actually
 * clipped. Callers pass the chip's full className (including `truncate
 * max-w-full` so the chip stays a single line and clips with ellipsis).
 * For "detected from filename" games, pass `detectedTooltip` — the tip
 * always shows the detection note, and appends the full tag text when
 * the chip is truncated.
 */
export function DisplayTagChip({
  text, className, style, detectedTooltip, onClick, actionTooltip,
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

  const chip = (
    <span
      ref={setRef}
      className={`${className}${onClick ? ' cursor-pointer hover:brightness-125' : ''}`}
      style={style}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(e) } : undefined}
    >{text}</span>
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
