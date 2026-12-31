/**
 * The Escape key, and the key that closes what a page has open (APP-62).
 *
 * Escape goes back one level per press. What the levels are and in what
 * order they go is in src/shared/escapeLevels.ts, with tests. This file is
 * the page side: the ONE listener for the key, and the hooks through which a
 * dialog, a popup, a field, or a page says "Escape closes this while it is
 * open". Nothing else in the pages listens for Escape (the linter refuses
 * the key's name anywhere else), so one press never does two things.
 *
 * A component never asks whether it is the one on top. It names what it
 * has open, and the listener picks the one level a press acts on.
 */
import { useEffect, useRef, type RefObject } from 'react'
import { nextEscapeStep, closeKeyMayAct, type EscapeRank } from '../../../shared/escapeLevels'

interface Level {
  id: number
  rank: EscapeRank
  order: number
  opened: number
  act: () => void
  /** The element the level belongs to, where it named one. */
  within?: RefObject<HTMLElement | null>
}

const levels = new Map<number, Level>()
const closers = new Map<number, { opened: number; close: () => void }>()
let nextId = 1
let clock = 0

function useLevel(active: boolean, rank: EscapeRank, order: number, act: () => void, within?: RefObject<HTMLElement | null>): void {
  // The newest `act` is the one that runs: a level stays the same level
  // while what it does is made anew with each render.
  const actRef = useRef(act)
  actRef.current = act
  useEffect(() => {
    if (!active) return
    const id = nextId++
    levels.set(id, { id, rank, order, opened: ++clock, act: () => actRef.current(), within })
    return () => { levels.delete(id) }
  }, [active, rank, order, within])
}

/** The levels that count for a press: all of them, but for a page level
 *  whose element is not in view. Every page stays in place while another
 *  one is shown, so a level of a hidden page must not take the key. */
function openLevels(): Level[] {
  return [...levels.values()].filter(level => !level.within || level.within.current?.checkVisibility() === true)
}

/** Escape closes this while it is open: a popup that was opened on purpose
 *  (a calendar, a color picker, the list of a select, a menu), an AI
 *  suggestion on offer, or a field that was opened to change a value in
 *  place, which `close` cancels. It goes before a dialog it is in.
 *  Not for a list of suggestions that shows only while its field is typed
 *  in: that one goes with the press that leaves the field. */
export function useEscapeCloses(open: boolean, close: () => void): void {
  useLevel(open, 'inner', 0, close)
}

/** A dialog, or anything that covers the page like one: Escape closes it at
 *  once, whatever has the focus in it. Pass `null` for a dialog that needs
 *  an answer: it holds the key, and nothing under it acts. */
export function useEscapeClosesDialog(open: boolean, close: (() => void) | null): void {
  useLevel(open, 'dialog', 0, close ?? holdTheKey)
}
const holdTheKey = (): void => {}

/** A level of a page's own, after everything that is open on it and after
 *  whatever shows the focus. Of a page's levels the lower `order` goes
 *  first. `active` is true only while the page is the one in view and the
 *  level has something to go back from. A part of a page that does not
 *  know whether its page is in view names its own element as `within`. */
export function usePageEscapeLevel(active: boolean, order: number, back: () => void, within?: RefObject<HTMLElement | null>): void {
  useLevel(active, 'page', order, back, within)
}

/** Ctrl+W closes this: what a page has open (a sidebar, the Player's video,
 *  the Thumbnail editor's session). `active` is true only while the page is
 *  the one in view and has it open. With nothing open the key does nothing,
 *  and it never closes the window (the main process takes the key and sends
 *  it here, src/main/index.ts). */
export function useCloseKey(active: boolean, close: () => void): void {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!active) return
    const id = nextId++
    closers.set(id, { opened: ++clock, close: () => closeRef.current() })
    return () => { closers.delete(id) }
  }, [active])
}

/** The focused element, where it shows its focus: a text field always, a
 *  button only when the keyboard put the focus on it. A button that a click
 *  focused shows nothing, and a press that "left" it would seem to do
 *  nothing. */
function shownFocus(): HTMLElement | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) return null
  return el.matches(':focus-visible') ? el : null
}

// Whether the focus showed BEFORE the press that is being handled. The
// browser starts to show the focus of a clicked button on any key press,
// Escape included, and has done so by the time the key arrives here
// (measured 2026-12-31: a clicked button matched `:focus-visible` inside the
// Escape handler). So what the user saw is noted when the focus moves and
// after every key, and a press of Escape goes by that note.
let focusShowed = false
const noteFocus = (): void => { focusShowed = shownFocus() !== null }

function onKeyDown(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) {
    // Any other key: what shows the focus from here on is what the browser
    // shows now.
    noteFocus()
    return
  }
  const showed = focusShowed
  const focused = shownFocus()
  // From the next press on, the focus shows as the browser has it now.
  queueMicrotask(noteFocus)
  const step = nextEscapeStep(openLevels(), showed && focused !== null)
  if (step.take === 'nothing') return
  // One press, one level: nothing else gets the key.
  e.preventDefault()
  e.stopPropagation()
  // A held key does not run through the levels.
  if (e.repeat) return
  if (step.take === 'focus') leave(focused)
  else levels.get(step.id)?.act()
}

/** Leaves the focused element. Text that is highlighted in it is let go of
 *  as well: a text area and an editable box keep showing their highlight
 *  when they lose the focus this way (seen on the description of a
 *  stream), where a click elsewhere would have moved it. */
function leave(el: HTMLElement | null): void {
  if (!el) return
  el.blur()
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    // The caret stays where the highlight ended. A kind of input that has
    // no text to highlight (a date, a checkbox) refuses this, and has
    // nothing to let go of.
    try { const end = el.selectionEnd; if (end !== null) el.setSelectionRange(end, end) } catch { /* nothing highlighted */ }
  }
  // The page's own selection, where it is in the element or is the element
  // (a text area's highlight is a selection around it).
  const selection = window.getSelection()
  const node = selection?.anchorNode
  if (selection && node && selection.rangeCount > 0 && (el.contains(node) || node.contains(el))) selection.removeAllRanges()
}

function onCloseKey(): void {
  if (!closeKeyMayAct(openLevels())) return
  const top = [...closers.values()].sort((a, b) => b.opened - a.opened)[0]
  if (!top) return
  // A field that is being typed in saves as it does when it is left, before
  // what holds it goes away.
  const el = document.activeElement
  if (el instanceof HTMLElement && el !== document.body) el.blur()
  top.close()
}

// One listener per window, also when the dev server loads this file again.
// It listens in the capture phase, so it has the key before any element.
const holder = window as unknown as { __escapeKey?: { key: (e: KeyboardEvent) => void; focus: () => void; off?: () => void } }
if (holder.__escapeKey) {
  window.removeEventListener('keydown', holder.__escapeKey.key, true)
  window.removeEventListener('focusin', holder.__escapeKey.focus, true)
  holder.__escapeKey.off?.()
}
window.addEventListener('keydown', onKeyDown, true)
window.addEventListener('focusin', noteFocus, true)
// The log window and the pop-out video have no `api`, and no page to close
// anything on.
const api = (window as { api?: Window['api'] }).api
holder.__escapeKey = { key: onKeyDown, focus: noteFocus, off: api?.onCloseOpenKey?.(onCloseKey) }
