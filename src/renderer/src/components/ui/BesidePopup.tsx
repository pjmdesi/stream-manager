import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useEscapeCloses } from '../../lib/escape'
import { Popup } from './Popup'

/**
 * A popup beside the thing it belongs to, never on it
 * (src/shared/popupPlacement.ts): the color picker beside its color field,
 * the contrast note beside its warning in the theme editor. An anchor inside
 * an element marked `data-popup-avoid` (the theme editor's panel) gets its
 * popup beside that whole element, so the rows around the anchor stay in
 * reach.
 *
 * It is `Popup` (the one popup of the app, ui/Popup.tsx) with these
 * choices and this look: below the anchor when there is room, else above,
 * else to a side; following the anchor; closing when the anchor is no
 * longer in sight. Closing on a click elsewhere and on Escape is its
 * owner's, through `usePopupDismiss`, below.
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
  return (
    <Popup
      {...rest}
      anchor={anchorRef}
      popRef={popRef}
      onClose={onClose}
      dismiss={false}
      sides={['below', 'above', 'left', 'right']}
      align="end"
      gap={6}
      avoidPanel
      prefer={prefer}
      role="dialog"
      aria-label={label}
      className={`bg-panel border-line-strong menu-shape shadow-2xl shadow-black/50 ${className}`}
    >
      {children}
    </Popup>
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
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('mousedown', onDown) }
  }, [open])
  useEscapeCloses(open, () => { closeRef.current(); focusBack?.current?.focus() })
}
