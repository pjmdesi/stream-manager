import React, { useState, useRef, useCallback, useEffect } from 'react'
import { Popup } from './Popup'
import type { PopupPlace, PopupSide } from '../../../../shared/popupPlacement'

type TooltipSide = 'top' | 'bottom' | 'left' | 'right'

interface TooltipProps {
  content: React.ReactNode
  side?: TooltipSide
  width?: string
  /** Override the default `max-w-xs` cap. Use Tailwind classes like
   *  'max-w-md' or 'max-w-[480px]' for tooltips that need to fit longer
   *  prose (e.g. full stream descriptions). */
  maxWidth?: string
  /** Classes for the trigger wrapper div, REPLACING the default `flex`.
   *  Pass `flex w-fit` when the parent is a plain block (so the bubble
   *  anchors to the control, not the row), `inline-flex` when the trigger
   *  sits inside running text, `flex-1 min-w-0 flex` and friends when the
   *  trigger must be the flex item, or absolute-positioning classes when
   *  the wrapped control is a positioned badge. */
  triggerClassName?: string
  /** Inline style for the trigger wrapper. Used together with
   *  `triggerClassName="fixed pointer-events-none"` + an externally
   *  controlled `open` flag to position the wrapper precisely over a
   *  non-React-rendered visual element — the Tooltip then anchors off
   *  that fixed-position wrapper instead of wherever it'd otherwise
   *  flow in the DOM. */
  triggerStyle?: React.CSSProperties
  /** When true, the tooltip body becomes pointer-event-active and stays
   *  open while the cursor is over it (with a brief grace period to
   *  traverse the gap from trigger to tooltip). A click anywhere inside
   *  the tooltip auto-dismisses it, so consumers can wire selection
   *  handlers on inner buttons without managing tooltip visibility. */
  interactive?: boolean
  /** Optional shortcut hint rendered as a smaller, dimmer last line in the
   *  tooltip (e.g. "Ctrl+N") — surfaces a button's keyboard shortcut. */
  shortcut?: React.ReactNode
  /** Externally-controlled visibility. When set, the internal hover
   *  triggers are bypassed and the tooltip mirrors the prop. Used by
   *  consumers that can't make the actual visual element a React
   *  child (e.g. tokens inside a contenteditable). The caller is
   *  responsible for positioning the trigger wrapper over the real
   *  visual element so the tooltip is placed at the right spot. Leave
   *  undefined for the standard hover-driven behavior. */
  open?: boolean
  /** For a trigger that is one long line (the edge of a panel, clicked to
   *  fold it): the bubble sits where the pointer is along the line and
   *  follows it there. At the line's middle it could be far from the
   *  pointer and go unseen. */
  atPointer?: boolean
  children: React.ReactNode
}

/** The sides a tooltip tries, the one it was given first. It takes the
 *  first where it fits whole, centered on its trigger
 *  (src/shared/popupPlacement.ts, `whole`). */
const SIDES: Record<TooltipSide, PopupSide[]> = {
  top:    ['above', 'left',  'right', 'below'],
  bottom: ['below', 'left',  'right', 'above'],
  left:   ['left',  'above', 'below', 'right'],
  right:  ['right', 'above', 'below', 'left'],
}

/** The arrow on the bubble's edge, by the side of the trigger the bubble is
 *  on. Where along that edge it sits is set with the bubble's place. */
const ARROW: Record<PopupSide, string> = {
  above: 'absolute top-full -translate-x-1/2 border-4 border-transparent border-t-line',
  below: 'absolute bottom-full -translate-x-1/2 border-4 border-transparent border-b-line',
  left:  'absolute left-full -translate-y-1/2 border-4 border-transparent border-l-line',
  right: 'absolute right-full -translate-y-1/2 border-4 border-transparent border-r-line',
}

const GAP = 8
/** The arrow keeps this far from the bubble's corners. */
const ARROW_INSET = 6

/** Where the pointer is, for every tooltip: one listener for the app. A
 *  tooltip that shows on hover is in sight for as long as the pointer is on
 *  its trigger, which is not the same as "until the pointer leaves": the
 *  page can scroll under a pointer at rest, and something can open over the
 *  trigger, and neither tells the trigger that the pointer has left. */
const pointer = { x: -1, y: -1 }
window.addEventListener('mousemove', e => { pointer.x = e.clientX; pointer.y = e.clientY }, { capture: true, passive: true })

/**
 * The app's tooltip: a bubble with an arrow at the thing it explains. It is
 * a `Popup` (ui/Popup.tsx, the one popup of the app) that shows on hover:
 * on the side it was given, or the next where it fits whole, centered on
 * its trigger and following it.
 */
export function Tooltip({ content, side = 'top', width = 'w-max', maxWidth = 'max-w-xs', triggerClassName, triggerStyle, interactive, open, atPointer, shortcut, children }: TooltipProps) {
  const [visible, setVisible] = useState(false)
  const triggerRef            = useRef<HTMLDivElement>(null)
  const arrowRef              = useRef<HTMLDivElement>(null)
  const closeTimerRef         = useRef<ReturnType<typeof setTimeout> | null>(null)
  // When `open` is supplied, externally-controlled visibility wins —
  // internal hover state is ignored. Default to the hover-driven flag.
  const effectiveVisible = open ?? visible
  // Internal hover handlers are wired only while `open` is uncontrolled —
  // callers using external control don't want surprise visibility changes
  // from a stray mouse event on the (typically invisible) trigger wrapper.
  const wantsInternalHover = open === undefined

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const show = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // What the trigger draws in a portal of its own (a popup that opened
    // from it) is its child for React, so the pointer over that arrives
    // here too. It is not the pointer over the trigger.
    if (!e.currentTarget.contains(e.target as Node)) return
    cancelClose()
    pointer.x = e.clientX
    pointer.y = e.clientY
    setVisible(true)
  }, [cancelClose])

  // For interactive tooltips the user needs a moment to traverse the
  // gap between the trigger and the tooltip body without it disappearing.
  // Non-interactive tooltips close instantly to match prior behavior.
  const close = useCallback(() => {
    if (!interactive) { setVisible(false); return }
    cancelClose()
    closeTimerRef.current = setTimeout(() => {
      setVisible(false)
      closeTimerRef.current = null
    }, 140)
  }, [interactive, cancelClose])

  // Dismiss immediately when the trigger is clicked. Without this a
  // non-interactive tooltip can stick open after a click that re-renders or
  // disables the trigger (the browser may never fire mouseleave), leaving the
  // portaled bubble floating at z-[10001] over the rest of the UI.
  const hideNow = useCallback(() => {
    cancelClose()
    setVisible(false)
  }, [cancelClose])

  useEffect(() => () => cancelClose(), [cancelClose])

  // Reset latched hover state on every control-mode switch: a hover recorded
  // while uncontrolled can never receive its mouseleave once `open` takes
  // over (the handlers unbind), so `visible` stayed true and popped the
  // tooltip — with no pointer near it — the moment control returned to hover.
  useEffect(() => { hideNow() }, [wantsInternalHover, hideNow])

  // In sight: shown by its owner (`open`), always, since the owner decides.
  // Shown on hover, while what is under the pointer is the trigger or the
  // bubble. On the way from one to the other (an interactive tooltip, with
  // its moment to cross the gap) the wait that is running decides.
  const seen = useCallback((trigger: HTMLElement, bubble: HTMLElement): boolean => {
    if (!wantsInternalHover || closeTimerRef.current) return true
    const hit = document.elementFromPoint(pointer.x, pointer.y)
    return !!hit && (trigger.contains(hit) || bubble.contains(hit))
  }, [wantsInternalHover])

  // `atPointer`: of a long line, the spot the pointer is at, along the
  // line's longer side. The bubble and its arrow are placed by that spot.
  const pointerSpot = useCallback((line: DOMRect): DOMRect => {
    const within = (n: number, from: number, to: number): number => Math.max(from, Math.min(to, n))
    return line.height >= line.width
      ? new DOMRect(line.left, within(pointer.y, line.top, line.bottom), line.width, 0)
      : new DOMRect(within(pointer.x, line.left, line.right), line.top, 0, line.height)
  }, [])

  // The arrow points at the middle of the trigger (or of the spot it goes
  // by), also where the bubble had to be pushed along its side to stay in
  // the window. (Its offset is counted from inside the bubble's border,
  // hence `clientLeft`.)
  const placeArrow = useCallback((place: PopupPlace, trigger: DOMRect, bubble: HTMLElement) => {
    const arrow = arrowRef.current
    if (!arrow) return
    const within = (n: number, size: number): string => `${Math.max(ARROW_INSET, Math.min(size - ARROW_INSET, n))}px`
    arrow.className = ARROW[place.side]
    if (place.side === 'above' || place.side === 'below') {
      arrow.style.left = within(trigger.left + trigger.width / 2 - place.left - bubble.clientLeft, bubble.clientWidth)
      arrow.style.top = ''
    } else {
      arrow.style.top = within(trigger.top + trigger.height / 2 - place.top - bubble.clientTop, bubble.clientHeight)
      arrow.style.left = ''
    }
  }, [])

  return (
    <>
      <div
        ref={triggerRef}
        // `flex`, not `inline-flex` (APP-27): an inline-flex trigger inside a
        // plain block parent sat on a line box and inherited the parent's
        // line-height, so wrapped controls rendered 1px taller than their
        // unwrapped siblings (three separate sightings). A block-level
        // trigger creates no line box. Inside flex/grid parents, where most
        // Tooltips live, both values blockify identically, so nothing moves
        // there. In a block parent the trigger now spans the row, which
        // would re-anchor the bubble to the row's center; those sites pass
        // `triggerClassName="flex w-fit"` (or carry the absolute
        // positioning themselves). Inline contexts pass `inline-flex`.
        className={triggerClassName ?? 'flex'}
        style={triggerStyle}
        onMouseEnter={wantsInternalHover ? show : undefined}
        onMouseLeave={wantsInternalHover ? close : undefined}
        onClick={wantsInternalHover && !interactive ? hideNow : undefined}
        // Native drag suppresses mouse events, so a drag started from the
        // trigger (palette swatches, layer rows) would leave the tooltip
        // stranded open for the whole gesture — hide it the moment the
        // drag begins.
        onDragStart={wantsInternalHover ? hideNow : undefined}
      >
        {children}
      </div>
      {effectiveVisible && (
        <Popup
          anchor={triggerRef}
          // Its owner decides when it shows: the hover, or `open`.
          dismiss={false}
          onClose={hideNow}
          sides={SIDES[side]}
          align="center"
          sideAlign="center"
          gap={GAP}
          // At the pointer it keeps its side and stops at the window's edge,
          // where changing sides would make it jump under a moving pointer.
          whole={!atPointer}
          anchorPart={atPointer ? pointerSpot : undefined}
          overTitleBar
          seen={seen}
          onPlace={placeArrow}
          // Over every other popup (which are at 10000).
          style={{ zIndex: 10001 }}
          className={`${interactive ? 'pointer-events-auto' : 'pointer-events-none'} ${width} ${maxWidth} menu-shape bg-panel border-line px-3 py-2.5 text-xs text-label leading-relaxed shadow-xl`}
          onMouseEnter={interactive ? cancelClose : undefined}
          onMouseLeave={interactive ? close : undefined}
          onClick={interactive ? () => setVisible(false) : undefined}
        >
          {content}
          {shortcut != null && <div className="mt-1 text-[10px] text-center text-secondary">{shortcut}</div>}
          {/* Its classes and its place along the edge come with the bubble's place (placeArrow). */}
          <div ref={arrowRef} />
        </Popup>
      )}
    </>
  )
}
