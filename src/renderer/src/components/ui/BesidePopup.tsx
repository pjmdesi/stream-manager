import type { ReactNode, RefObject } from 'react'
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
 * longer in sight, on a click outside it and its anchor, and on Escape,
 * wherever the focus is. Escape is taken before anything else hears it: it
 * does not also close a dialog the anchor sits in, or clear a field.
 */
export function BesidePopup({ anchorRef, popRef, label, onClose, focusBack, prefer, className = '', children, ...rest }: {
  anchorRef: RefObject<HTMLElement>
  popRef: RefObject<HTMLDivElement>
  /** What the popup is, for a screen reader. */
  label: string
  onClose: () => void
  /** Gets the focus when Escape closes the popup: the button that opened
   *  it. */
  focusBack?: RefObject<HTMLElement | null>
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
      focusBack={focusBack}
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
