import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { placeBeside } from '../../../../shared/popupPlacement'

/**
 * A popup beside the thing it belongs to, never on it
 * (src/shared/popupPlacement.ts): the color picker beside its color field,
 * the contrast note beside its warning in the theme editor. An anchor inside
 * an element marked `data-popup-avoid` (the theme editor's panel) gets its
 * popup beside that whole element, so the rows around the anchor stay in
 * reach.
 *
 * The anchor can move under it (a panel that scrolls or is dragged, a window
 * that is resized), so the popup looks where the anchor is on every frame
 * and follows; if the anchor is no longer in sight, it closes. It is drawn
 * above everything but tooltips, since the theme editor's own panel floats
 * high.
 *
 * Closing on a click elsewhere and on Escape is `usePopupDismiss`, below.
 */
export function BesidePopup({ anchorRef, popRef, label, onClose, prefer, className = '', children, ...rest }: {
  anchorRef: RefObject<HTMLElement>
  popRef: RefObject<HTMLDivElement>
  /** What the popup is, for a screen reader. */
  label: string
  onClose: () => void
  /** The side of a panel it avoids that the popup takes when it fits
   *  there; without one it takes the side with more room. */
  prefer?: 'left' | 'right'
  /** Appended to the popup's classes: its padding and its width. */
  className?: string
  children: ReactNode
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'className' | 'children' | 'style' | 'role'>) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useLayoutEffect(() => {
    let frame = 0
    let last = ''
    const follow = (): void => {
      frame = requestAnimationFrame(follow)
      const anchor = anchorRef.current, pop = popRef.current
      if (!anchor || !pop) return
      const a = anchor.getBoundingClientRect()
      const place = placeBeside(a, pop.offsetWidth, pop.offsetHeight, window.innerWidth, window.innerHeight, anchor.closest('[data-popup-avoid]')?.getBoundingClientRect(), undefined, undefined, prefer)
      // Scrolled out of its panel or out of the window, or covered by
      // something that opened: whatever is at the anchor's middle is then
      // no part of the anchor, or nothing is. (The popup itself only ever
      // reaches there in a window too small for it, where it must not
      // close itself.)
      const cx = a.left + a.width / 2, cy = a.top + a.height / 2
      const hit = document.elementFromPoint(cx, cy)
      if (!hit || (!anchor.contains(hit) && !pop.contains(hit))) { closeRef.current(); return }
      const key = `${place.left},${place.top}`
      if (key !== last) { last = key; setPos({ left: place.left, top: place.top }) }
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [anchorRef, popRef, prefer])
  return createPortal(
    <div
      {...rest}
      ref={popRef}
      role="dialog"
      aria-label={label}
      className={`fixed z-[10000] bg-panel border-line-strong menu-shape shadow-2xl shadow-black/50 ${className}`}
      // Out of sight until it has been measured and placed.
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      // The popup is drawn elsewhere in the page but is a child of its
      // anchor for React, whose click handler is not meant for it.
      onClick={e => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  )
}

/**
 * What closes a popup that is open: a click outside it and outside what
 * opened it (`inside`), and Escape, wherever the focus is. Escape is taken
 * before anything else hears it (innermost overlay wins): it must not also
 * close a dialog the popup's anchor sits in, or clear a field. The focus
 * then goes back to `focusBack`, the button that opened the popup.
 */
export function usePopupDismiss(open: boolean, inside: RefObject<HTMLElement>[], onClose: () => void, focusBack?: RefObject<HTMLElement>): void {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const insideRef = useRef(inside)
  insideRef.current = inside
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (insideRef.current.some(ref => ref.current?.contains(t))) return
      closeRef.current()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current()
      focusBack?.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, focusBack])
}
