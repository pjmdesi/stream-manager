import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { GripHorizontal, Loader2, AlertTriangle } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { fieldClass, type FieldSize } from './field'
import { TruncatedText } from './TruncatedText'
import { cleanIpcError } from '../../lib/ipcError'

// ─── Chip styling (shared between in-editor chips + picker buttons) ─────────

/** Shared chip class — applied both to in-editor token chips and to
 *  the picker buttons below the field so the two render identically.
 *  Uses palette colors (no arbitrary hex values) so Tailwind's JIT
 *  scanner picks them up regardless of whether the class is set in
 *  JSX or imperatively on a DOM element. `box-border` + `leading-none`
 *  pin the chip's box to its content so neither line-height nor
 *  border-box mode causes drift between the two contexts. */
export const MERGE_FIELD_CHIP_CLASS = 'inline-flex items-center box-border leading-none text-[10px] text-accent-300 bg-accent-900/50 border border-accent-800 rounded px-1.5 py-0.5'
/** Red variant — applied to tokens that exist in the body but don't
 *  apply to the current target (e.g. {episode} on a standalone stream).
 *  Caller decides which keys are inapplicable; the chip still serializes
 *  back as its original `{key}` so flipping the set returns it to the
 *  normal style without losing the token. */
export const MERGE_FIELD_CHIP_CLASS_INAPPLICABLE = 'inline-flex items-center box-border leading-none text-[10px] text-danger-300 bg-danger-950 border border-danger-800 rounded px-1.5 py-0.5'
/** Value-rendering chip — stacks a tiny merge-field name label over the
 *  field's resolved value (which may span multiple lines). Used when the
 *  editor is given a `resolvedValues` map so the user sees what each token
 *  actually renders to, inline. `align-bottom` keeps it sitting on the text
 *  baseline; the column grows to whatever the value needs. */
export const MERGE_FIELD_VALUE_CHIP_CLASS = 'inline-flex flex-col align-bottom box-border mx-px my-0.5 rounded border border-accent-800 bg-accent-900/30 px-1.5 py-0.5'

/** Read-only chip-ified rendering of a template body: `{key}` tokens
 *  render as the editor's merge chips, everything else as plain text.
 *  For previews (template-list items) — chips ALL `{word}` tokens with
 *  no knownKeys check, since saved templates only carry keys the
 *  pickers inserted. Wrap in a truncating/clamping container as needed. */
export function TemplateBodyPreview({ body }: { body: string }) {
  return (
    <>
      {body.split(/(\{\w+\})/g).map((part, i) => {
        const m = /^\{(\w+)\}$/.exec(part)
        if (m) return <span key={i} className={`${MERGE_FIELD_CHIP_CLASS} mx-px align-middle`}>{m[1]}</span>
        return part ? <span key={i}>{part}</span> : null
      })}
    </>
  )
}

// ─── Source <-> DOM helpers ─────────────────────────────────────────────────

/** Read a contenteditable token editor back as its source string.
 *  Chip spans carry their original `{key}` token in `data-token`; plain
 *  text nodes contribute their content verbatim. `<br>` elements
 *  serialize to a single newline (browsers may insert these on Enter
 *  in some environments even when we try to redirect Enter through
 *  execCommand('insertText', '\n')). */
function serialize(el: HTMLElement): string {
  let result = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      result += node.textContent ?? ''
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const elem = node as HTMLElement
    const tok = elem.dataset.token
    if (tok) { result += tok; return }
    if (elem.tagName === 'BR') { result += '\n'; return }
    // Block-level wrappers (`<div>` from default Enter behavior in
    // some browsers, `<p>` from rich paste). Treat each as a line
    // separator at the source level.
    const isBlock = elem.tagName === 'DIV' || elem.tagName === 'P'
    if (isBlock && result.length > 0 && !result.endsWith('\n')) result += '\n'
    for (const child of Array.from(node.childNodes)) walk(child)
  }
  for (const child of Array.from(el.childNodes)) walk(child)
  return result
}

/** Rebuild the contenteditable's DOM to match the given source string.
 *  `{key}` sequences for keys in `knownKeys` become non-editable chip
 *  spans showing just the key name; everything else stays as plain
 *  text nodes (newlines included — `white-space: pre-wrap` on the
 *  editor takes care of rendering them).
 *
 *  Tokens whose key is in `inapplicableKeys` render with the red chip
 *  class plus a `data-inapplicable` attribute that the editor uses to
 *  route hover events to a shared Tooltip. */
function render(
  el: HTMLElement,
  text: string,
  knownKeys: ReadonlySet<string>,
  inapplicableKeys?: ReadonlySet<string>,
  resolvedValues?: ReadonlyMap<string, string>,
): void {
  while (el.firstChild) el.removeChild(el.firstChild)
  const re = /\{(\w+)\}/g
  let lastIdx = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIdx) {
      el.appendChild(document.createTextNode(text.slice(lastIdx, m.index)))
    }
    const tok = m[0]
    const key = m[1]
    if (knownKeys.has(key)) {
      const chip = document.createElement('span')
      chip.contentEditable = 'false'
      chip.dataset.token = tok
      const inapplicable = inapplicableKeys?.has(key) ?? false
      if (inapplicable) chip.dataset.inapplicable = key
      // When a resolved-values map is supplied and the (applicable) token has
      // an entry, render the live value inside the chip (name label on top,
      // value — possibly multi-line — below). Otherwise fall back to the
      // compact name-only chip.
      if (!inapplicable && resolvedValues?.has(key)) {
        chip.className = MERGE_FIELD_VALUE_CHIP_CLASS
        const nameEl = document.createElement('span')
        nameEl.className = 'block text-[8px] uppercase tracking-wider text-accent-400 leading-none mb-0.5'
        nameEl.textContent = key
        const valEl = document.createElement('span')
        const value = resolvedValues.get(key) ?? ''
        if (value) {
          valEl.className = 'block text-xs text-accent-100 leading-snug whitespace-pre-wrap'
          valEl.textContent = value
        } else {
          valEl.className = 'block text-xs italic text-accent-300/60 leading-snug'
          valEl.textContent = '(empty)'
        }
        chip.appendChild(nameEl)
        chip.appendChild(valEl)
      } else {
        // No `select-none` here: chips must participate in text selection so
        // a drag-select highlights them and copy/cut can include them (the
        // editor's copy handler serializes selected chips back to their
        // `{key}` tokens — todo streams #11).
        const baseCls = inapplicable ? MERGE_FIELD_CHIP_CLASS_INAPPLICABLE : MERGE_FIELD_CHIP_CLASS
        // One pixel over the text's baseline: the chip's own text is smaller,
        // so on the same baseline both it and its box sat a pixel low.
        chip.className = baseCls + ' mx-px align-[1px]'
        chip.textContent = key
      }
      el.appendChild(chip)
    } else {
      el.appendChild(document.createTextNode(tok))
    }
    lastIdx = m.index + tok.length
  }
  if (lastIdx < text.length) {
    el.appendChild(document.createTextNode(text.slice(lastIdx)))
  }
}

function sourceLengthOf(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent?.length ?? 0
  if (node.nodeType !== Node.ELEMENT_NODE) return 0
  const el = node as HTMLElement
  const tok = el.dataset.token
  if (tok) return tok.length
  if (el.tagName === 'BR') return 1
  let n = 0
  if (el.tagName === 'DIV' || el.tagName === 'P') n += 1  // implicit leading newline
  for (const child of Array.from(node.childNodes)) n += sourceLengthOf(child)
  return n
}

/** Map an arbitrary DOM point (container + in-container offset, as found on
 *  a selection Range endpoint) to an offset into the serialized source.
 *  Chips are atomic: a point that lands INSIDE a chip's subtree snaps to the
 *  chip's source start (`snap: 'start'`) or past its token (`snap: 'end'`),
 *  so a mouse selection whose endpoint the browser anchored mid-chip still
 *  includes or excludes the whole `{key}` token, never a fragment of it. */
function sourceOffsetAt(
  root: HTMLElement,
  container: Node,
  offsetInContainer: number,
  snap: 'start' | 'end',
): number {
  let offset = 0
  if (container === root) {
    // Endpoint expressed as a child index of the editor root (select-all,
    // triple-click).
    for (let i = 0; i < offsetInContainer; i++) {
      const child = root.childNodes[i]
      if (child) offset += sourceLengthOf(child)
    }
    return offset
  }
  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      const tok = el.dataset.token
      if (tok) {
        if (el === container || el.contains(container)) {
          if (snap === 'end') offset += tok.length
          return true
        }
        offset += tok.length
        return false
      }
    }
    if (node === container) {
      if (node.nodeType === Node.TEXT_NODE) {
        offset += offsetInContainer
        return true
      }
      for (let i = 0; i < offsetInContainer; i++) {
        const child = node.childNodes[i]
        if (child) offset += sourceLengthOf(child)
      }
      return true
    }
    if (node.nodeType === Node.TEXT_NODE) {
      offset += node.textContent?.length ?? 0
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      if (el.tagName === 'BR') { offset += 1; return false }
      for (const child of Array.from(node.childNodes)) {
        if (walk(child)) return true
      }
    }
    return false
  }
  for (const child of Array.from(root.childNodes)) {
    if (walk(child)) return offset
  }
  return offset
}

/** Cursor's start position as an offset into the serialized source. */
function getCursorOffset(root: HTMLElement): number {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return -1
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer)) return -1
  return sourceOffsetAt(root, range.startContainer, range.startOffset, 'start')
}

/** The current selection as a source-offset range inside the editor, or null
 *  when there's no usable selection (collapsed, or reaching outside the
 *  editor). Drives copy/cut serialization. */
function getSelectedSourceRange(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (range.collapsed) return null
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
  const start = sourceOffsetAt(root, range.startContainer, range.startOffset, 'start')
  const end = sourceOffsetAt(root, range.endContainer, range.endOffset, 'end')
  return end > start ? { start, end } : null
}

/** Count the known-key `{key}` tokens in a source string — i.e. how many
 *  chips a canonical render of it would contain. Used to detect a body
 *  whose DOM reads back identically to the source but shows a token as
 *  plain text (the just-pasted-token case) and needs a chip rebuild. */
function countKnownTokens(text: string, knownKeys: ReadonlySet<string>): number {
  const re = /\{(\w+)\}/g
  let n = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) if (knownKeys.has(m[1])) n++
  return n
}

function setCursorOffset(root: HTMLElement, target: number): void {
  let remaining = target
  const placeText = (node: Text, off: number) => {
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()
    range.setStart(node, off)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }
  const placeAfter = (node: Node) => {
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()
    range.setStartAfter(node)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }
  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0
      if (remaining <= len) { placeText(node as Text, remaining); return true }
      remaining -= len
      return false
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return false
    const el = node as HTMLElement
    const tok = el.dataset.token
    if (tok) {
      if (remaining < tok.length) { placeAfter(el); return true }
      remaining -= tok.length
      return false
    }
    if (el.tagName === 'BR') {
      if (remaining < 1) { placeAfter(el); return true }
      remaining -= 1
      return false
    }
    for (const child of Array.from(node.childNodes)) {
      if (walk(child)) return true
    }
    return false
  }
  for (const child of Array.from(root.childNodes)) {
    if (walk(child)) return
  }
  const sel = window.getSelection()
  if (sel) {
    const range = document.createRange()
    range.selectNodeContents(root)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

/** Resolve a source offset to a concrete DOM point. Returns the text node +
 *  in-node offset when the position lands inside plain text; for a position
 *  at a chip/`<br>` boundary it returns the element with `after: true` so the
 *  caller can use setStartAfter/setEndAfter. Used to paint a selection over
 *  an AI suggestion that was just spliced into the source. */
function domPointAtOffset(root: HTMLElement, target: number): { node: Node; offset?: number; after?: boolean } | null {
  let remaining = target
  let found: { node: Node; offset?: number; after?: boolean } | null = null
  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0
      if (remaining <= len) { found = { node, offset: remaining }; return true }
      remaining -= len
      return false
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return false
    const el = node as HTMLElement
    const tok = el.dataset.token
    if (tok) {
      if (remaining < tok.length) { found = { node: el, after: true }; return true }
      remaining -= tok.length
      return false
    }
    if (el.tagName === 'BR') {
      if (remaining < 1) { found = { node: el, after: true }; return true }
      remaining -= 1
      return false
    }
    for (const child of Array.from(node.childNodes)) {
      if (walk(child)) return true
    }
    return false
  }
  for (const child of Array.from(root.childNodes)) {
    if (walk(child)) break
  }
  return found
}

/** Paint a selection across the source range [start, end). Returns false if
 *  either endpoint couldn't be resolved (caller falls back to a collapsed
 *  caret). */
function selectSourceRange(root: HTMLElement, start: number, end: number): boolean {
  const a = domPointAtOffset(root, start)
  const b = domPointAtOffset(root, end)
  const sel = window.getSelection()
  if (!a || !b || !sel) return false
  const range = document.createRange()
  if (a.after) range.setStartAfter(a.node); else range.setStart(a.node, a.offset ?? 0)
  if (b.after) range.setEndAfter(b.node); else range.setEnd(b.node, b.offset ?? 0)
  sel.removeAllRanges()
  sel.addRange(range)
  return true
}

// ─── Source-level undo history ──────────────────────────────────────────────
// The chip rebuild replaces the editor's DOM imperatively, outside the
// browser's native undo stack, so native undo is permanently broken here:
// after a chip-ifying paste, the first Ctrl+Z targeted DOM that no longer
// existed (nothing happened) and further ones replayed stale states (the
// paste re-appeared). The editor owns history instead — source snapshots
// plus caret, coalesced per typing burst — and routes Ctrl+Z / Ctrl+Shift+Z /
// Ctrl+Y and the native historyUndo/historyRedo beforeinput events to it.
const HIST_LIMIT = 200
const HIST_COALESCE_MS = 600

// ─── TemplateBodyEditor ─────────────────────────────────────────────────────

/**
 * TemplateBodyEditor — contenteditable input that renders known
 * `{key}` merge-field tokens as atomic non-editable chips. Single-line
 * by default; pass `multiline` for description-style bodies that allow
 * newlines.
 *
 * The chip rendering is imperative (React + contenteditable don't
 * compose cleanly for the inner content), so a layout effect tracks
 * source-text changes and rebuilds the DOM while preserving the
 * cursor via offset helpers.
 */
/** Same members. The page hands the editor a freshly built set and map on
 *  every render of its own, so their identity says nothing (STR-56). */
function sameKeySet(a: ReadonlySet<string> | undefined, b: ReadonlySet<string> | undefined): boolean {
  if (a === b) return true
  if (!a || !b || a.size !== b.size) return false
  for (const k of a) if (!b.has(k)) return false
  return true
}
function sameValueMap(a: ReadonlyMap<string, string> | undefined, b: ReadonlyMap<string, string> | undefined): boolean {
  if (a === b) return true
  if (!a || !b || a.size !== b.size) return false
  for (const [k, v] of a) if (b.get(k) !== v) return false
  return true
}

export function TemplateBodyEditor({
  value, onSave, size = 'sm', quiet = true, placeholder, knownKeys, inapplicableKeys, resolvedValues, tabAttached, tabActive, multiline, minHeight, insertRef, autoFocus, height, onHeightChange, aiFetcher, onAiReject, attachLeft,
}: {
  value: string
  onSave: (v: string) => Promise<void> | void
  placeholder?: string
  knownKeys: ReadonlySet<string>
  inapplicableKeys?: ReadonlySet<string>
  /** When provided, known tokens render as chips showing their resolved value
   *  (name label + value) instead of just the token name. Pass a stable
   *  (memoized) map so the editor only rebuilds chips when values change. */
  resolvedValues?: ReadonlyMap<string, string>
  /** Controlled manual-resize height (px) for the multiline drag handle.
   *  `null`/undefined = auto-grow to content. Pair with `onHeightChange` to
   *  persist the dragged height (e.g. to keep it across an edit⇄preview
   *  toggle). */
  height?: number | null
  onHeightChange?: (h: number | null) => void
  tabAttached?: boolean
  /** How high one line is (ui/field.ts). */
  size?: FieldSize
  /** The quieter fill of the stream sidebar until it has the focus. */
  quiet?: boolean
  tabActive?: boolean
  /** When true, the editor accepts newlines (Enter inserts '\n', paste
   *  preserves line breaks, body wraps via white-space: pre-wrap).
   *  Default false — Enter blurs (saves) and content stays one line. */
  multiline?: boolean
  /** Minimum visible height in px when `multiline` is true. Defaults
   *  to ~6 lines for the description-template form. Ignored when
   *  single-line. */
  minHeight?: number
  insertRef?: React.MutableRefObject<((text: string) => void) | null>
  /** Focus the editor on mount. Useful when the form pops open and
   *  the body field is the primary edit target. */
  autoFocus?: boolean
  /** When provided, Ctrl+Space requests a Claude suggestion at the caret.
   *  The returned text is spliced in and selected; Tab accepts, Esc removes
   *  it, and typing replaces it (same UX as the plain-textarea fields).
   *  `prefix`/`suffix` are the source text on either side of the caret. */
  aiFetcher?: (prefix: string, suffix: string) => Promise<string | null>
  /** Called with the suggestion text when the user dismisses it with Esc
   *  (and only Esc — blur-accept and typing-over stay silent). Feeds the
   *  rejected-suggestions memory. */
  onAiReject?: (text: string) => void
  /** Square the LEFT corners (keeping the full border as the seam) so a
   *  control can attach flush to the editor's left edge — the Twitch
   *  title override pill. Composable with tabAttached (top-right). */
  attachLeft?: boolean
}) {
  const [local, setLocal] = useState(value)
  const [saving, setSaving] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)
  const lastInapplicableRef = useRef<ReadonlySet<string> | undefined>(undefined)
  const lastResolvedRef = useRef<ReadonlyMap<string, string> | undefined>(undefined)

  // ── AI suggestion state ───────────────────────────────────────────────────
  // `aiPending` tracks an inserted-but-unaccepted suggestion as a source
  // [start, start+length) span so Tab (accept) / Esc (remove) / typing
  // (replace) can act on it. Refs mirror the latest values for the keydown
  // and async-completion closures.
  const [aiLoading, setAiLoading] = useState(false)
  const [aiPending, setAiPending] = useState<{ start: number; length: number } | null>(null)
  // Last generation error, surfaced inline (no toast system) and auto-cleared.
  const [aiError, setAiError] = useState<string | null>(null)
  const localRef = useRef(local)
  localRef.current = local
  const aiPendingRef = useRef(aiPending)
  aiPendingRef.current = aiPending
  const aiLoadingRef = useRef(aiLoading)
  aiLoadingRef.current = aiLoading
  const aiFetcherRef = useRef(aiFetcher)
  aiFetcherRef.current = aiFetcher
  const onAiRejectRef = useRef(onAiReject)
  onAiRejectRef.current = onAiReject

  // ── Undo/redo history (see the module-level comment above HIST_LIMIT) ─────
  const histRef = useRef<{ text: string; cursor: number }[]>([])
  const histIdxRef = useRef(-1)
  // Set while applyHistory writes `local` so the recording effect doesn't
  // push the restored state as a new entry.
  const histSuppressRef = useRef(false)
  // Set when the props-sync below replaces the text wholesale — the history
  // re-baselines instead of recording the external value as an edit.
  const histResetRef = useRef(false)
  const histLastPushRef = useRef(0)
  /** Force the NEXT change into its own history entry (no coalescing) —
   *  called before discrete operations: paste, cut, chip insert, AI splice. */
  const histBreak = () => { histLastPushRef.current = 0 }

  // Focus-aware refresh — only sync from props when the user isn't
  // mid-edit. Same pattern as EditableTextField. An external value is a
  // fresh baseline, not an undoable edit.
  useEffect(() => {
    if (document.activeElement !== editorRef.current && value !== localRef.current) {
      histResetRef.current = true
      setLocal(value)
    }
  }, [value])

  // Record history on every source change. Runs after the chip-render
  // layout effect, so the caret read here reflects the restored cursor.
  useEffect(() => {
    if (histSuppressRef.current) { histSuppressRef.current = false; return }
    if (histResetRef.current || histRef.current.length === 0) {
      histResetRef.current = false
      histRef.current = [{ text: local, cursor: local.length }]
      histIdxRef.current = 0
      histLastPushRef.current = 0
      return
    }
    if (histRef.current[histIdxRef.current]?.text === local) return
    const el = editorRef.current
    const caret = el && document.activeElement === el ? getCursorOffset(el) : -1
    const entry = { text: local, cursor: caret >= 0 ? caret : local.length }
    const now = Date.now()
    // A new edit invalidates any redo tail; when the tail was cut, the new
    // entry must NOT coalesce into the state it branched from.
    const wasAtEnd = histIdxRef.current === histRef.current.length - 1
    histRef.current = histRef.current.slice(0, histIdxRef.current + 1)
    const coalesce = wasAtEnd
      && now - histLastPushRef.current < HIST_COALESCE_MS
      && histRef.current.length > 1  // never merge into the baseline entry
    if (coalesce) histRef.current[histRef.current.length - 1] = entry
    else histRef.current.push(entry)
    if (histRef.current.length > HIST_LIMIT) histRef.current.shift()
    histIdxRef.current = histRef.current.length - 1
    histLastPushRef.current = now
  }, [local])

  const applyHistory = useCallback((idx: number) => {
    const entry = histRef.current[idx]
    if (!entry) return
    histIdxRef.current = idx
    if (aiPendingRef.current) setAiPending(null)
    if (entry.text !== localRef.current) {
      histSuppressRef.current = true
      setLocal(entry.text)
    }
    requestAnimationFrame(() => {
      const el = editorRef.current
      if (el) { el.focus(); setCursorOffset(el, entry.cursor) }
    })
  }, [])
  const histUndo = useCallback(() => {
    if (histIdxRef.current > 0) applyHistory(histIdxRef.current - 1)
  }, [applyHistory])
  const histRedo = useCallback(() => {
    if (histIdxRef.current < histRef.current.length - 1) applyHistory(histIdxRef.current + 1)
  }, [applyHistory])

  // Re-render the editor whenever local diverges from what the DOM
  // currently shows OR when the inapplicable set or the resolved values
  // change (chip colors and chip values need to refresh). The two are
  // compared by what they hold: the page builds them afresh whenever it
  // re-renders, and comparing them by identity rebuilt the editor under
  // the cursor on every reload of the stream list, which collapsed a text
  // selection to a caret (STR-56). A rebuild that is due keeps the
  // selection, or the caret when nothing is selected.
  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    const inapplicableChanged = !sameKeySet(lastInapplicableRef.current, inapplicableKeys)
    const resolvedChanged = !sameValueMap(lastResolvedRef.current, resolvedValues)
    // The serialize comparison alone can't spot a known `{key}` token
    // sitting in the DOM as plain text (e.g. one just pasted): the text
    // reads back identical to the source. Also require the DOM's chip
    // count to match what a canonical render would produce, so pasted
    // tokens chip-ify immediately (todo streams #11).
    const domIsCanonical = el.querySelectorAll('[data-token]').length === countKnownTokens(local, knownKeys)
    if (!inapplicableChanged && !resolvedChanged && domIsCanonical && serialize(el) === local) return
    const owns = document.activeElement === el
    const selected = owns ? getSelectedSourceRange(el) : null
    const offset = owns ? getCursorOffset(el) : -1
    render(el, local, knownKeys, inapplicableKeys, resolvedValues)
    lastInapplicableRef.current = inapplicableKeys
    lastResolvedRef.current = resolvedValues
    if (selected && selectSourceRange(el, selected.start, selected.end)) return
    if (offset >= 0) setCursorOffset(el, offset)
  }, [local, knownKeys, inapplicableKeys, resolvedValues])

  useEffect(() => {
    if (!autoFocus) return
    editorRef.current?.focus()
  }, [autoFocus])

  const handleInput = () => {
    const el = editorRef.current
    if (!el) return
    setLocal(serialize(el))
    // Any real keystroke replaces/edits the pending suggestion — drop the
    // tracking so Tab/Esc no longer act on the now-stale span.
    if (aiPendingRef.current) setAiPending(null)
  }

  // Ctrl+Space → fetch a suggestion at the caret, splice it into the source,
  // and mark it pending. Best-effort: errors are swallowed (no toast system),
  // matching the plain-textarea fields.
  const requestAi = useCallback(async () => {
    const el = editorRef.current
    const fetcher = aiFetcherRef.current
    if (!el || !fetcher || aiPendingRef.current || aiLoadingRef.current) return
    const offset = getCursorOffset(el)
    const base = localRef.current
    const safeOffset = offset < 0 ? base.length : offset
    const prefix = base.slice(0, safeOffset)
    const suffix = base.slice(safeOffset)
    setAiError(null)
    setAiLoading(true)
    try {
      const result = await fetcher(prefix, suffix)
      // Bail if the field changed underneath us or a suggestion is already
      // showing — avoids clobbering edits made during the request.
      if (result && localRef.current === base && !aiPendingRef.current) {
        histBreak()  // the spliced suggestion is its own undo step
        setLocal(base.slice(0, safeOffset) + result + base.slice(safeOffset))
        setAiPending({ start: safeOffset, length: result.length })
      }
    } catch (e) {
      setAiError(cleanIpcError(e))
    } finally {
      setAiLoading(false)
    }
  }, [])

  // Auto-dismiss the inline error after a few seconds.
  useEffect(() => {
    if (!aiError) return
    const id = setTimeout(() => setAiError(null), 6000)
    return () => clearTimeout(id)
  }, [aiError])

  // After the chip-render layout effect rebuilds the DOM for a freshly
  // inserted suggestion, paint the selection over its span so the user can
  // see what will be accepted. Runs after the render effect (declared
  // earlier) in the same commit.
  useLayoutEffect(() => {
    if (!aiPending) return
    const el = editorRef.current
    if (!el) return
    el.focus()
    if (!selectSourceRange(el, aiPending.start, aiPending.start + aiPending.length)) {
      setCursorOffset(el, aiPending.start + aiPending.length)
    }
  }, [aiPending])

  // Expose an insert() handle so the picker below the editor can
  // splice tokens in at the cursor position without juggling refs.
  useEffect(() => {
    if (!insertRef) return
    insertRef.current = (text: string) => {
      const el = editorRef.current
      if (!el) return
      const owns = document.activeElement === el
      const offset = owns ? getCursorOffset(el) : local.length
      const safeOffset = offset < 0 ? local.length : offset
      const next = local.slice(0, safeOffset) + text + local.slice(safeOffset)
      histBreak()  // a picker insert is its own undo step
      setLocal(next)
      requestAnimationFrame(() => {
        const e2 = editorRef.current
        if (!e2) return
        e2.focus()
        setCursorOffset(e2, safeOffset + text.length)
      })
    }
    return () => { if (insertRef) insertRef.current = null }
  }, [insertRef, local])

  const handleBlur = async () => {
    // Leaving the field accepts whatever's currently shown (keeps the text).
    if (aiPendingRef.current) setAiPending(null)
    if (local === value) return
    setSaving(true)
    try { await onSave(local) }
    catch (err) {
      console.error('Autosave failed', err)
      setLocal(value)
    }
    finally { setSaving(false) }
  }

  // Drag-to-resize via the handle strip below the editor (multiline only).
  // Sets an explicit height on the editor (which switches off auto-grow until
  // double-clicked), and reports it up via onHeightChange so callers can keep
  // the height across remounts / a sibling preview. Mirrors EditableTextField.
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    if (!multiline) return
    e.preventDefault()
    const el = editorRef.current
    if (!el) return
    const startY = e.clientY
    const startHeight = el.offsetHeight
    const onMove = (me: MouseEvent) => {
      const next = Math.max(40, startHeight + me.clientY - startY)
      el.style.height = `${next}px`
      onHeightChange?.(next)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [multiline, onHeightChange])

  // Double-click the handle → back to content-fitting auto-grow.
  const handleResizeReset = useCallback(() => {
    if (!multiline) return
    const el = editorRef.current
    if (el) el.style.height = ''
    onHeightChange?.(null)
  }, [multiline, onHeightChange])

  // Enter:
  //   single-line → preventDefault + blur (commits the save flow);
  //   multiline   → preventDefault + execCommand('insertText', '\n')
  //                 so the line break lands as an actual '\n' character
  //                 in the underlying text node instead of the browser-
  //                 default <div>/<br>. Our serializer handles all three
  //                 just in case.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // ── Undo/redo → the editor's own history (native undo can't survive
    // the imperative chip rebuilds — see the history block). stopPropagation
    // keeps App.tsx's global Ctrl+Shift+Z handler (native webContents redo)
    // from double-firing on the same keystroke.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) histRedo(); else histUndo()
      return
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      e.stopPropagation()
      histRedo()
      return
    }
    // ── AI suggestion controls ──
    if ((e.ctrlKey || e.metaKey) && e.key === ' ') {
      e.preventDefault()
      if (aiFetcherRef.current && !aiPendingRef.current) requestAi()
      return
    }
    if (aiPendingRef.current) {
      if (e.key === 'Tab') {
        // Accept — keep the text, collapse the caret to its end.
        e.preventDefault()
        const p = aiPendingRef.current
        setAiPending(null)
        requestAnimationFrame(() => {
          const el = editorRef.current
          if (el) { el.focus(); setCursorOffset(el, p.start + p.length) }
        })
        return
      }
      if (e.key === 'Escape') {
        // Dismiss — splice the suggestion back out, caret to where it was.
        // Esc is the one path that counts as a rejection (feeds the
        // rejected-suggestions memory); blur-accept and typing-over don't.
        e.preventDefault()
        const p = aiPendingRef.current
        const base = localRef.current
        onAiRejectRef.current?.(base.slice(p.start, p.start + p.length))
        histBreak()
        setLocal(base.slice(0, p.start) + base.slice(p.start + p.length))
        setAiPending(null)
        requestAnimationFrame(() => {
          const el = editorRef.current
          if (el) { el.focus(); setCursorOffset(el, p.start) }
        })
        return
      }
    }
    if (e.key === 'Enter') {
      if (!multiline) {
        e.preventDefault()
        ;(e.currentTarget as HTMLDivElement).blur()
        return
      }
      // Multiline: insert a newline character at the caret.
      e.preventDefault()
      document.execCommand('insertText', false, '\n')
    }
  }

  // Paste as plain text. Single-line: strip newlines to spaces.
  // Multiline: keep newlines so paragraphs survive the paste.
  // Pasted `{key}` tokens chip-ify via the canonical-DOM check in the
  // render effect above.
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    histBreak()  // a paste is its own undo step
    const raw = e.clipboardData.getData('text/plain')
    const text = multiline ? raw.replace(/\r\n/g, '\n') : raw.replace(/\r?\n/g, ' ')
    document.execCommand('insertText', false, text)
  }

  // Copy/cut serialize the selected range from the SOURCE string, so chips
  // leave the editor as their `{key}` tokens instead of their display text.
  // The browser's default copy reads the chip's visible label ("game", or a
  // resolved value) — pasting that anywhere would lose the merge field.
  // Slicing the serialized source at the selection's source offsets keeps
  // tokens intact for any destination: another merge-field editor re-chips
  // them, a plain text field gets the raw template text (todo streams #11).
  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const el = editorRef.current
    if (!el) return
    const range = getSelectedSourceRange(el)
    if (!range) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', serialize(el).slice(range.start, range.end))
  }
  const handleCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    handleCopy(e)
    // Only delete when our serialization actually claimed the event —
    // otherwise let the browser's default cut run.
    if (e.defaultPrevented) {
      histBreak()  // a cut is its own undo step
      document.execCommand('delete')
    }
  }

  // Context-menu / menu-role undo arrives as a beforeinput instead of a
  // keystroke — route it into the editor's history and block the native
  // stack (which the chip rebuilds have already invalidated).
  const handleBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent).inputType
    if (inputType === 'historyUndo') { e.preventDefault(); histUndo() }
    else if (inputType === 'historyRedo') { e.preventDefault(); histRedo() }
  }

  // Mirror the live selection onto the chips. Chips paint opaque
  // backgrounds, so the native selection tint is invisible on them even
  // though they ARE part of the range — toggle a data-selected attribute
  // that the .template-body-editor CSS keys off (index.css) so inclusion
  // is visually obvious.
  useEffect(() => {
    const onSelectionChange = () => {
      const el = editorRef.current
      if (!el) return
      const sel = window.getSelection()
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
      const active = range && !range.collapsed
        && el.contains(range.startContainer) && el.contains(range.endContainer)
        ? range : null
      el.querySelectorAll<HTMLElement>('[data-token]').forEach(chip => {
        if (active && active.intersectsNode(chip)) chip.setAttribute('data-selected', '')
        else chip.removeAttribute('data-selected')
      })
    }
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [])

  // Inapplicable-chip hover state. The chip is created imperatively
  // (so the shared Tooltip can't wrap it directly), so we delegate
  // hover detection at the editor level and feed the shared Tooltip
  // an externally-controlled `open` flag + a virtual trigger that
  // positions itself over the hovered chip.
  const [hoveredInapplicable, setHoveredInapplicable] = useState<{
    key: string
    rect: { top: number; left: number; width: number; height: number }
  } | null>(null)
  const handleEditorMouseOver = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    const key = target?.dataset?.inapplicable
    if (!key) return
    const r = target.getBoundingClientRect()
    setHoveredInapplicable({ key, rect: { top: r.top, left: r.left, width: r.width, height: r.height } })
  }
  const handleEditorMouseOut = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (target?.dataset?.inapplicable) setHoveredInapplicable(null)
  }

  // Joined to something at its left, the line between the two is one pixel
  // whatever the theme's border is.
  const cornerCls = `${tabAttached ? 'rounded-tr-none' : ''} ${attachLeft ? 'rounded-l-none border-l' : ''}`
  // overflow-y-auto lets content scroll once the user drags a height shorter
  // than the content; with no explicit height it just grows. The drag handle
  // below provides the resize (custom strip, larger hit target than the native
  // corner) — same pattern as the sidebar's EditableTextField.
  // Single-line: overflow-x-HIDDEN, not auto — a one-line field must never
  // grow a horizontal scrollbar. Chromium still auto-scrolls the hidden
  // overflow to keep the caret visible while typing/arrowing through, so
  // long content behaves like a normal text input (clipped, revealed by
  // cursor movement). A chip is a little higher than a line of small text,
  // so there the line takes some of the padding: the field would scroll by
  // a pixel otherwise.
  const wrapCls = multiline ? 'whitespace-pre-wrap leading-relaxed overflow-y-auto resize-none' : `whitespace-nowrap overflow-x-hidden ${size === 'sm' ? '[--input-py:0.25rem] leading-5' : ''}`
  const cls = `template-body-editor w-full ${fieldClass({ size, form: multiline ? 'lines' : 'line', quiet, strong: tabActive })} ${cornerCls} ${saving ? 'opacity-60' : ''} ${wrapCls}`

  const editor = (
    <div
      ref={editorRef}
      role="textbox"
      contentEditable={!saving}
      suppressContentEditableWarning
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onBeforeInput={handleBeforeInput}
      onPaste={handlePaste}
      onCopy={handleCopy}
      onCut={handleCut}
      onBlur={handleBlur}
      onMouseOver={handleEditorMouseOver}
      onMouseOut={handleEditorMouseOut}
      data-placeholder={placeholder}
      className={`${cls}${multiline ? ' relative z-10' : ''}`}
      style={multiline ? { minHeight: minHeight ?? 96, height: height ?? undefined } : undefined}
    />
  )

  return (
    <>
      {multiline ? (
        // Wrap with the custom drag-to-resize strip below (full-width hit
        // target tucked behind the editor's rounded bottom corners).
        <div className="w-full flex flex-col">
          {editor}
          <div
            onMouseDown={handleResizeStart}
            onDoubleClick={handleResizeReset}
            className="group relative z-0 cursor-ns-resize flex items-center justify-center h-4 rounded-b-lg hover:bg-hover transition-colors pt-[8px] mt-[-8px]"
          >
            <Tooltip content="Drag to resize · double-click to reset" side="bottom">
              <GripHorizontal size={10} className="text-muted group-hover:text-label" />
            </Tooltip>
          </div>
        </div>
      ) : editor}
      {aiFetcher && (
        <p className="flex items-center gap-1 text-[10px] text-secondary mt-0.5 min-h-[14px] min-w-0">
          {aiError
            ? <span className="flex items-center gap-1 text-danger-400 min-w-0">
                <AlertTriangle size={9} className="shrink-0" /><TruncatedText text={aiError} className="truncate" />
              </span>
            : aiLoading
              ? <><Loader2 size={9} className="animate-spin" />Generating…</>
              : aiPending
                ? <>Tab to accept · Esc to dismiss</>
                : <span>Ctrl+Space for AI suggestion</span>}
        </p>
      )}
      {hoveredInapplicable && (
        <Tooltip
          open
          side="top"
          triggerClassName="fixed pointer-events-none"
          triggerStyle={{
            top: hoveredInapplicable.rect.top,
            left: hoveredInapplicable.rect.left,
            width: hoveredInapplicable.rect.width,
            height: hoveredInapplicable.rect.height,
          }}
          content={<>
            <span className="font-mono text-danger-300">{`{${hoveredInapplicable.key}}`}</span>{' '}
            doesn't apply to standalone streams — turn on{' '}
            <span className="font-medium text-primary">Series</span> to use it.
          </>}
        >
          {null}
        </Tooltip>
      )}
    </>
  )
}

/**
 * MergeFieldPicker — small click-to-insert button strip rendered under
 * the TemplateBodyEditor. Each button inserts its `{key}` token at the
 * current cursor position via the parent's insertion callback.
 */
export function MergeFieldPicker({
  keys, onInsert,
}: {
  keys: readonly string[]
  onInsert: (key: string) => void
}) {
  return (
    <div className="mt-1 flex items-center flex-wrap gap-1">
      <span className="text-[10px] uppercase tracking-wide text-muted mr-1">Insert</span>
      {keys.map(k => (
        <button
          key={k}
          type="button"
          // onMouseDown over onClick + preventDefault so the editor
          // doesn't lose focus before we insert.
          onMouseDown={e => { e.preventDefault(); onInsert(k) }}
          className={`${MERGE_FIELD_CHIP_CLASS} hover-layer hover:border-accent-700 transition-colors`}
        >
          {k}
        </button>
      ))}
    </div>
  )
}
