import React, { useEffect, useRef } from 'react'
import { useEscapeClosesDialog } from '../../lib/escape'
import { X } from 'lucide-react'

// Global open-modal tracker so app/page keyboard shortcuts can suppress
// themselves while any Modal is open. Incremented while a Modal is open.
let openModalCount = 0
export function isAnyModalOpen(): boolean { return openModalCount > 0 }

/** Counts a NON-Modal overlay (Lightbox, etc.) as open for
 *  isAnyModalOpen() while `open` is true. Page/app shortcut handlers —
 *  notably the streams page's Esc-closes-the-sidebar — then stand down
 *  exactly as they do for real Modals, so the overlay's own Escape
 *  handling doesn't double-fire into the page underneath. */
export function useModalOpenRegistration(open: boolean): void {
  useEffect(() => {
    if (!open) return
    openModalCount++
    return () => { openModalCount-- }
  }, [open])
}

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  width?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  footer?: React.ReactNode
  dismissible?: boolean
  /** Optional content rendered in the header to the right of the title.
   *  Sits next to (or in place of) the dismissible X button — useful for
   *  modal-scoped actions like "Clear all fields" that should always be
   *  reachable regardless of where the user is in the body. */
  headerExtra?: React.ReactNode
  /** When true, skip the fixed overlay + backdrop (caller handles positioning and animation) */
  noOverlay?: boolean
  /**
   * Auto-focus policy:
   *   'default'      — focus first input on open + watch footer for a
   *                    primary action that transitions from disabled to
   *                    enabled and refocus it. Right for most modals.
   *   'initial-only' — focus first input on open, then leave focus alone.
   *                    Right for long forms where re-focusing on every
   *                    `disabled` change steals focus mid-edit.
   *   'none'         — never auto-focus anything. Right for edit-mode
   *                    forms where the user opens the modal already
   *                    knowing what they want to change.
   */
  autoFocus?: 'default' | 'initial-only' | 'none'
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  width = 'md',
  footer,
  dismissible = true,
  headerExtra,
  noOverlay = false,
  autoFocus = 'default',
}) => {
  // Escape closes the dialog at once, whatever has the focus in it, as its
  // Cancel or Close button would (lib/escape.ts). A dialog that needs an
  // answer holds the key, so that nothing under it acts on the press.
  useEscapeClosesDialog(isOpen, dismissible ? onClose : null)
  useEffect(() => {
    if (!isOpen || noOverlay) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [isOpen, noOverlay])

  // Count this modal as open for isAnyModalOpen() while it's mounted + open.
  useEffect(() => {
    if (!isOpen) return
    openModalCount++
    return () => { openModalCount-- }
  }, [isOpen])

  // Auto-focus is controlled by the `autoFocus` prop (see ModalProps docs).
  //
  // On open ('default' or 'initial-only'): focus the first interactive
  // input in the body. If there are no inputs (info-only confirm modals),
  // focus the rightmost footer action button (primary / danger / success
  // via Button's data-variant) so Enter confirms. Children that claim
  // focus themselves (autoFocus on a deeper element) opt out — we detect
  // that via document.activeElement and bail.
  //
  // On enable ('default' only): a MutationObserver on the footer watches
  // for `disabled` attribute changes. When the primary action transitions
  // from disabled to enabled — e.g. a modal that starts disabled while
  // its initial data loads — we move focus to it. This observer NEVER
  // re-focuses inputs; doing so would steal focus mid-edit on long forms
  // (any chip removal or button click that drops the focused element from
  // the DOM would otherwise trigger an input refocus).
  const bodyRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isOpen) return
    if (autoFocus === 'none') return

    const ACTION_SELECTOR = 'button[data-variant="primary"]:not([disabled]), button[data-variant="danger"]:not([disabled]), button[data-variant="success"]:not([disabled])'

    const focusInitial = () => {
      const body = bodyRef.current
      if (body && body.contains(document.activeElement)) return // child claimed focus

      const input = body?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
      )
      if (input) {
        input.focus()
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
          input.select?.()
        }
        return
      }
      const footer = footerRef.current
      if (!footer) return
      const action = footer.querySelectorAll<HTMLButtonElement>(ACTION_SELECTOR)
      if (action.length > 0) { action[action.length - 1].focus(); return }
      // No action variant available — fall back to rightmost any-button.
      const all = footer.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
      if (all.length > 0) all[all.length - 1].focus()
    }

    const focusPrimaryActionIfIdle = () => {
      const focused = document.activeElement as HTMLElement | null
      // Leave the user alone if focus is already on a real interactive
      // element somewhere in the document — they're using the modal.
      if (focused && focused !== document.body && focused.tagName !== 'HTML') return
      const footer = footerRef.current
      if (!footer) return
      const action = footer.querySelectorAll<HTMLButtonElement>(ACTION_SELECTOR)
      if (action.length > 0) action[action.length - 1].focus()
    }

    // setTimeout(0) lets children's mount effects (autoFocus props, refs,
    // etc.) run first so we can detect them via activeElement.
    const initial = setTimeout(focusInitial, 0)

    let observer: MutationObserver | null = null
    let obsTimer: ReturnType<typeof setTimeout> | null = null
    if (autoFocus === 'default') {
      obsTimer = setTimeout(() => {
        const footer = footerRef.current
        if (!footer) return
        observer = new MutationObserver(focusPrimaryActionIfIdle)
        observer.observe(footer, { attributes: true, subtree: true, attributeFilter: ['disabled'] })
      }, 0)
    }

    return () => {
      clearTimeout(initial)
      if (obsTimer) clearTimeout(obsTimer)
      observer?.disconnect()
    }
  }, [isOpen, autoFocus])

  if (!isOpen) return null

  const widthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
    '2xl': 'max-w-4xl'
  }

  const panel = (
    <div className={`relative w-full ${widthClasses[width]} bg-panel border-line dialog-shape shadow-2xl shadow-black/50 flex flex-col max-h-[90vh]`}>
      <div className="flex items-center justify-between px-6 py-4 border-b border-line shrink-0">
        <h2 className="text-lg font-semibold text-strong">{title}</h2>
        <div className="flex items-center gap-2">
          {headerExtra}
          {dismissible && (
            <button
              onClick={onClose}
              className="p-1.5 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      <div ref={bodyRef} className="flex-1 overflow-y-auto px-6 py-4">
        {children}
      </div>
      {footer && (
        <div ref={footerRef} className="px-6 py-4 border-t border-line flex justify-end gap-2 shrink-0">
          {footer}
        </div>
      )}
    </div>
  )

  if (noOverlay) return panel

  return (
    <div className="fixed inset-x-0 bottom-0 top-10 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={dismissible ? onClose : undefined}
      />
      {panel}
    </div>
  )
}
