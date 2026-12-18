import React, { useState, useEffect, useLayoutEffect, useRef, useContext, createContext } from 'react'
import { createPortal } from 'react-dom'
import { Palette } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { fieldClass } from './field'
import { NumberInput } from './Input'
import { ColorCube } from './ColorCube'
import { placeBeside } from '../../../../shared/popupPlacement'
import { cssGradientOfKind } from '../../lib/gradient'
import type { GradientGeometry } from '../../lib/gradient'
import type { PaletteSwatch, GradientSwatchData } from '../../types'

/** The geometry a swatch carries, defaults filled in (older swatches are
 *  linear with no center or radius). */
export function swatchGeometry(g: GradientSwatchData): GradientGeometry {
  return {
    kind: g.kind ?? 'linear',
    angle: g.angle,
    centerX: g.centerX ?? 0.5,
    centerY: g.centerY ?? 0.5,
    radius: g.radius ?? 1,
  }
}

/** Split #rrggbb / #rrggbbaa into the 6-digit part (what the color picker
 *  takes) and a 0–1 alpha. Malformed input reads as the fallback at full
 *  alpha. */
/** Parse any hex form a user might type or paste — `#rgb`, `#rgba`,
 *  `#rrggbb`, `#rrggbbaa`, with or without the leading `#` — into the
 *  canonical 6-digit rgb plus an alpha. `alpha: null` means the entry
 *  didn't specify one, so the caller should keep whatever it already has
 *  (typing a new color must not reset the opacity). Returns null when the
 *  text isn't a color, including the incomplete 5- and 7-digit lengths.
 *
 *  Shorthand is expanded HERE rather than stored as typed: canvas would
 *  render `#000` correctly, but the app's own color plumbing (this
 *  function, lib/gradient's sampler) expects the canonical form, so
 *  storing shorthand makes the swatch and the canvas disagree. */
export function parseHexEntry(raw: string): { rgb: string; alpha: number | null } | null {
  const m = /^#?([0-9a-fA-F]+)$/.exec(raw.trim())
  if (!m) return null
  const d = m[1].toLowerCase()
  const dup = (c: string): string => c + c
  if (d.length === 3 || d.length === 4) {
    return {
      rgb: `#${dup(d[0])}${dup(d[1])}${dup(d[2])}`,
      alpha: d.length === 4 ? parseInt(dup(d[3]), 16) / 255 : null,
    }
  }
  if (d.length === 6 || d.length === 8) {
    return {
      rgb: `#${d.slice(0, 6)}`,
      alpha: d.length === 8 ? parseInt(d.slice(6, 8), 16) / 255 : null,
    }
  }
  return null
}

export function splitColorAlpha(v: string | undefined, fallback: string): { rgb: string; alpha: number } {
  // Delegates so anything the fields accept is also readable back —
  // including shorthand that reached a canvas.json by hand-editing or an
  // externally-authored template.
  const parsed = parseHexEntry(v ?? '')
  if (!parsed) return { rgb: fallback, alpha: 1 }
  return { rgb: parsed.rgb, alpha: parsed.alpha ?? 1 }
}

/** Join back to #rrggbb (full alpha) or #rrggbbaa — canvas, Konva, and the
 *  outline filter all accept both forms. */
export function joinColorAlpha(rgb: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
  return a >= 255 ? rgb : `${rgb}${a.toString(16).padStart(2, '0')}`
}

// ── Color + alpha field ───────────────────────────────────────────────────────

/** Color swatch + optional hex text + opacity % + clear-to-transparent.
 *  Values are #rrggbb or #rrggbbaa strings — canvas, Konva, and the outline
 *  filter all accept both. The swatch opens the color picker (ColorCube) as
 *  a popup beside the field; until 2026-12-14 it was the system's color
 *  dialog. Alpha rides in the % field beside the hex and in the picker's
 *  Opacity bar; Esc in the % field sets it to 0. */
/** Palette + recent colors, provided by the editor around PropertiesPanel.
 *  Context (not props): ColorAlphaField has a dozen call sites deep inside
 *  the panel, and every one of them gets drag-apply, the palette popover,
 *  and recents recording for free this way. */
type PaletteContextValue = {
  palette: PaletteSwatch[]
  /** Palette-filtered recents, newest first. The id is EPHEMERAL (per app
   *  session) — it's what a session tie points at so tweaks update one
   *  entry in place instead of spawning siblings. */
  recents: { id: number; value: SwatchValue }[]
  /** Record a committed swatch value (picker close, hex entry, opacity
   *  change, swatch apply, gradient edit). `tieKey` scopes the session
   *  tie — same key while the same layer stays selected updates the same
   *  recents entry. */
  recordRecent: (value: SwatchValue, tieKey?: string) => void
  /** Break one session tie early (e.g. toggling a fill back to Solid ends
   *  the gradient editing session even though the layer stays selected). */
  breakRecentTie: (tieKey: string) => void
}

/** What a color field gets when nothing around it provides a palette (any
 *  use outside the thumbnail editor): no swatches, and nothing is recorded.
 *  The field hides its palette button in that case. */
const NO_PALETTE: PaletteContextValue = { palette: [], recents: [], recordRecent: () => {}, breakRecentTie: () => {} }

export const PaletteContext = createContext<PaletteContextValue>(NO_PALETTE)

/** Drag payload type for palette swatches → color fields. */
export const COLOR_DRAG_MIME = 'application/x-sm-color'

/** Runtime swatch value: a solid (full hex — alpha allowed; swatches are
 *  FULL field snapshots, so applying one applies its opacity too) or a
 *  gradient snapshot (stops + angle + blend space). */
export type SwatchValue = { color: string } | { gradient: GradientSwatchData }

/** Canonical identity for dedup and session-tie bookkeeping: solids
 *  normalize to 8 lowercase digits, gradients serialize their sorted
 *  stops + angle + space. */
export function swatchKey(v: SwatchValue): string {
  if ('color' in v) {
    const p = parseHexEntry(v.color)
    if (!p) return `s:${v.color.toLowerCase()}`
    const a = Math.round((p.alpha ?? 1) * 255).toString(16).padStart(2, '0')
    return `s:${p.rgb}${a}`
  }
  const g = v.gradient
  const stops = [...g.stops].sort((x, y) => x.pos - y.pos).map(st => `${st.color.toLowerCase()}@${st.pos}`).join(',')
  return `g:${g.colorSpace}:${Math.round(g.angle)}:${stops}`
}

/** Tile background for any swatch: content layered over the transparency
 *  checker. Gradient tiles render at their TRUE angle — the tile is the
 *  one surface where a swatch's direction shows (the editor's spine bar
 *  deliberately does not). */
export function swatchTileStyle(v: SwatchValue): React.CSSProperties {
  const top = 'color' in v
    ? `linear-gradient(${v.color}, ${v.color})`
    // The swatch's real geometry: a radial or conic swatch reads as one
    // (cssGradientOfKind handles the app-to-CSS angle conversion).
    : cssGradientOfKind(v.gradient.stops, v.gradient.colorSpace, v.gradient.style ?? 'smooth', swatchGeometry(v.gradient))
  return {
    backgroundImage: `${top}, ${CHECKER_IMAGE}`,
    backgroundSize: 'auto, 6px 6px',
    backgroundRepeat: 'no-repeat, repeat',
  }
}

/** Descriptive tooltip line(s) for a swatch — call sites append their own
 *  interaction hints. Solids show bare hex (+opacity when not 100%);
 *  gradients show the stop run, angle, and blend space. */
export function swatchDescription(v: SwatchValue): React.ReactNode {
  if ('color' in v) {
    const p = parseHexEntry(v.color)
    const pct = Math.round((p?.alpha ?? 1) * 100)
    return <div className="tabular-nums">{(p?.rgb ?? v.color).replace('#', '').toUpperCase()}{pct < 100 ? ` · ${pct}%` : ''}</div>
  }
  const g = v.gradient
  const stops = [...g.stops].sort((x, y) => x.pos - y.pos)
  return (
    <>
      <div className="tabular-nums">{stops.map(st => st.color.replace('#', '').toUpperCase()).join(' → ')}</div>
      <div>{Math.round(g.angle)}° · {g.colorSpace === 'srgb' ? 'sRGB' : 'OKLCH'}</div>
    </>
  )
}

/** PaletteSwatch (storage shape) → runtime SwatchValue; null for malformed
 *  entries (neither color nor gradient). */
export function paletteSwatchValue(s: PaletteSwatch): SwatchValue | null {
  if (s.gradient) return { gradient: s.gradient }
  if (typeof s.color === 'string') return { color: s.color }
  return null
}

/** CSS checkerboard used as the transparency backdrop wherever a color
 *  can be see-through (color-field swatches, the gradient preview bar).
 *  Pair with a `backgroundSize` — 6px for swatch-sized boxes, 8px for
 *  larger surfaces. Its two colors are a dark pair on a dark page and a
 *  light pair on a light one (`--checker-a`, `--checker-b` in index.css). */
export const CHECKER_IMAGE = 'conic-gradient(var(--checker-a) 90deg, var(--checker-b) 90deg 180deg, var(--checker-a) 180deg 270deg, var(--checker-b) 270deg)'

/** Recents tile — dashed OUTER border with the color fill inset inside it,
 *  so the border only ever contrasts against the panel background (a border
 *  drawn over the color itself was invisible on bright swatches). Shared by
 *  the palette panel and the per-field popover so the two can't drift. */
export const RECENT_TILE_CLS = 'w-5 h-5'

export const RECENT_FILL_CLS = 'block w-full h-full rounded-[5px] border border-dashed border-white/50'

/** Popover CONTENT shared by the per-field popover and the gradient
 *  control's header popover: palette grid first, recents below, mirroring
 *  the palette panel's order so muscle memory transfers. Which swatches
 *  appear follows which apply handlers exist — a solid-only field never
 *  shows gradient tiles it couldn't apply, and the gradient header
 *  popover never shows solids. Picks keep the popover open (the caller
 *  closes it where applying reshapes the UI). */
export function SwatchPopoverBody({ onApplySolid, onApplyGradient }: {
  onApplySolid?: (color: string) => void
  onApplyGradient?: (g: GradientSwatchData) => void
}) {
  const { palette, recents } = useContext(PaletteContext)
  const keep = (v: SwatchValue) => ('color' in v ? !!onApplySolid : !!onApplyGradient)
  const pal = palette.flatMap(s => {
    const v = paletteSwatchValue(s)
    return v && keep(v) ? [v] : []
  })
  const rec = recents.filter(e => keep(e.value))
  const apply = (v: SwatchValue) => {
    if ('color' in v) onApplySolid?.(v.color)
    else onApplyGradient?.(v.gradient)
  }
  return (
    <>
      {pal.length === 0 ? (
        <p className="text-[10px] text-secondary px-1">
          {onApplySolid
            ? 'Palette is empty — add colors in the Palette panel.'
            : 'No gradients in the palette yet — edit a gradient, then save it from the Recent row.'}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {pal.map((v, i) => (
            <Tooltip key={`${swatchKey(v)}-${i}`} content={swatchDescription(v)}>
              <button type="button" onClick={() => apply(v)} className="w-5 h-5 rounded-md border border-white/50" style={swatchTileStyle(v)} />
            </Tooltip>
          ))}
        </div>
      )}
      {rec.length > 0 && (
        <>
          <div className="border-t border-line-strong" />
          <p className="text-[9px] uppercase tracking-wider text-secondary">Recent</p>
          <div className="flex flex-wrap gap-1.5">
            {rec.map(e => (
              <Tooltip key={e.id} content={swatchDescription(e.value)}>
                <button type="button" onClick={() => apply(e.value)} className={RECENT_TILE_CLS}>
                  <span className={RECENT_FILL_CLS} style={swatchTileStyle(e.value)} />
                </button>
              </Tooltip>
            ))}
          </div>
        </>
      )}
    </>
  )
}

/** The color picker as the field's popup. It sits beside the field and never
 *  on it (src/shared/popupPlacement.ts): the field's swatch is where the
 *  picked color and its opacity show. A field inside an element marked
 *  `data-popup-avoid` (the theme editor's panel) gets its popup beside that
 *  whole element, so the rows around the field stay in reach. The field can
 *  move under it (a panel
 *  that scrolls or is dragged, a window that is resized), so the popup
 *  looks where the field is on every frame and follows; if the field is no
 *  longer in sight, it closes. It is drawn above everything but tooltips,
 *  since the theme editor's own panel floats high. */
function PickerPopup({ anchorRef, popRef, rgb, alpha, onRgb, onAlpha, onClose }: {
  anchorRef: React.RefObject<HTMLDivElement>
  popRef: React.RefObject<HTMLDivElement>
  rgb: string
  /** Left out for a color that has no opacity of its own. */
  alpha?: number
  onRgb: (hex: string) => void
  onAlpha?: (alpha: number) => void
  onClose: () => void
}) {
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
      const place = placeBeside(a, pop.offsetWidth, pop.offsetHeight, window.innerWidth, window.innerHeight, anchor.closest('[data-popup-avoid]')?.getBoundingClientRect())
      // Scrolled out of its panel or out of the window, or covered by
      // something that opened: whatever is at the field's middle is then
      // no part of the field, or nothing is. (The popup itself only ever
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
  }, [anchorRef, popRef])
  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      aria-label="Color picker"
      data-color-picker
      className="fixed z-[10000] bg-panel border-line-strong menu-shape shadow-2xl shadow-black/50 p-3"
      // Out of sight until it has been measured and placed.
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      // The popup is drawn elsewhere in the page but is a child of the
      // field for React, whose click handler below is not meant for it.
      onClick={e => e.stopPropagation()}
    >
      <ColorCube value={rgb} onChange={onRgb} alpha={alpha} onAlphaChange={onAlpha} />
    </div>,
    document.body,
  )
}

export function ColorAlphaField({ value, fallback, onChange, showHex = false, showAlpha = true, stopPos, onStopPosChange, recentKey, onCommitColor, onApplyGradient }: {
  value: string | undefined
  fallback: string
  onChange: (v: string) => void
  /** Show the free-text hex input (accepts #rrggbb / #rrggbbaa). */
  showHex?: boolean
  /** Show the opacity field. Off for a color that has no opacity of its
   *  own (a theme's text color or ramp shade); the value then stays #rrggbb. */
  showAlpha?: boolean
  /** Gradient-stop mode: the stop's height on the preview bar (1 = top,
   *  0 = bottom), rendered as a 0.0–1.0 field right of the swatch
   *  (fractional on purpose — visually distinct from the %-based
   *  opacity). This is the DISPLAY value; the caller converts to/from the
   *  stored gradient-line position. Provide both or neither. */
  stopPos?: number
  onStopPosChange?: (pos: number) => void
  /** Session-tie key for recents (`layerId:property`). While the same
   *  layer stays selected, commits from this field UPDATE its recents
   *  entry in place instead of spawning one per tweak. Omit to record
   *  untied (old behavior) — or to not record at all when onCommitColor
   *  redirects commits. */
  recentKey?: string
  /** Overrides recents recording entirely: gradient STOP fields report
   *  their commits to the gradient control (which records the whole
   *  gradient as one swatch) instead of dropping solids into recents. */
  onCommitColor?: (fullColor: string) => void
  /** Fill fields only: lets the popover offer gradient swatches too.
   *  Picking one hands the whole gradient to the fill control (which
   *  switches to gradient mode) — so the popover closes on pick, since
   *  this solid-mode field unmounts with the switch. */
  onApplyGradient?: (g: GradientSwatchData) => void
}) {
  const { rgb, alpha } = splitColorAlpha(value, fallback)
  const paletteCtx = useContext(PaletteContext)
  const { recordRecent, breakRecentTie } = paletteCtx
  const hasPalette = paletteCtx !== NO_PALETTE

  // A COMMIT — picker close, hex entry, opacity change, Esc-zero, swatch
  // apply/drop — records the FULL field snapshot (color incl. alpha).
  const commitRecent = (fullColor: string) => {
    if (onCommitColor) onCommitColor(fullColor)
    else recordRecent({ color: fullColor }, recentKey)
  }
  const wrapRef = useRef<HTMLDivElement>(null)
  const swatchRef = useRef<HTMLButtonElement>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  // The color picker's popup. While it is open every move in it changes the
  // color at once; the color it is closed on is the one worth remembering,
  // so that one is recorded, if it is another than the one it opened on.
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const current = joinColorAlpha(rgb, alpha)
  const currentRef = useRef(current)
  currentRef.current = current
  const openedOn = useRef(current)
  const openPicker = (): void => {
    openedOn.current = current
    setPaletteOpen(false)
    setPickerOpen(true)
  }
  const closePicker = (): void => {
    setPickerOpen(false)
    if (currentRef.current !== openedOn.current) commitRecent(currentRef.current)
  }
  const closePickerRef = useRef(closePicker)
  closePickerRef.current = closePicker
  const [dragHover, setDragHover] = useState(false)
  // In-progress hex text. While non-null it OWNS what the field shows, so
  // the two alpha digits of an 8-digit entry stay on screen and editable
  // instead of being swallowed into the opacity field the moment they're
  // typed. Each keystroke still commits when it parses (canvas + opacity
  // track live); blur clears the draft, handing display back to the
  // canonical color.
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  // Resting display drops the leading '#'. It's a constant prefix that
  // carries no information next to the swatch, costs a character in a
  // cramped monospace field, and matches how design tools (Figma,
  // Photoshop) present hex. Input still accepts it — parseHexEntry makes
  // it optional — and a typed '#' stays visible until blur via the draft.
  const restingHex = (
    value && /^#[0-9a-fA-F]{8}$/.test(value) ? value.slice(0, 7) : (value ?? fallback)
  ).replace(/^#/, '')

  // Flags text that can NEVER become a color: a stray non-hex character,
  // or more digits than the longest valid form holds. A clean-but-short
  // entry ("00") is unfinished typing, not a mistake, so it stays
  // unmarked.
  const hexInvalid = (() => {
    if (hexDraft === null) return false
    const t = hexDraft.trim()
    if (t === '') return false
    const m = /^#?([0-9a-fA-F]*)$/.exec(t)
    return !m || m[1].length > 8
  })()
  const popRef = useRef<HTMLDivElement>(null)
  // Anchor for the PORTALED popover: rendered inline it was clipped by the
  // sidebar's overflow-hidden (a 246px popover in a 256px sidebar).
  // Right-aligned to the field, flipping above when the field sits near the
  // bottom of the window.
  const [popPos, setPopPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null)
  const openPopover = () => {
    if (pickerOpen) closePicker()
    const r = wrapRef.current?.getBoundingClientRect()
    if (!r) return
    const estimatedHeight = 220
    setPopPos(r.bottom + estimatedHeight > window.innerHeight
      ? { bottom: window.innerHeight - r.top + 4, right: window.innerWidth - r.right }
      : { top: r.bottom + 4, right: window.innerWidth - r.right })
    setPaletteOpen(true)
  }

  // A click outside the field and the picker closes the picker, and so
  // does Escape, wherever the focus is. Escape is taken before anything
  // else hears it (innermost overlay wins): it must not also close a
  // dialog the field sits in, or zero the field's own inputs.
  useEffect(() => {
    if (!pickerOpen) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (wrapRef.current?.contains(t) || pickerRef.current?.contains(t)) return
      closePickerRef.current()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      closePickerRef.current()
      swatchRef.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [pickerOpen])

  // Outside-click closes the palette popover. The popover is portaled, so
  // both the field and the popover count as "inside".
  useEffect(() => {
    if (!paletteOpen) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (wrapRef.current?.contains(t) || popRef.current?.contains(t)) return
      setPaletteOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [paletteOpen])

  // Swatches are FULL snapshots — applying one applies its opacity too
  // (the old keep-target-alpha rule died with the rgb-only palette).
  // ADOPTING a swatch is not this field's own editing session: it records
  // UNTIED (the value just moves to the front of recents) and breaks the
  // field's live tie, so a later tweak starts a NEW entry instead of
  // mutating the swatch that was adopted.
  const applySwatch = (fullColor: string) => {
    onChange(fullColor)
    if (onCommitColor) {
      // Gradient stop fields: dropping a color on a stop IS gradient
      // editing — the gradient control records it under its own tie.
      onCommitColor(fullColor)
    } else {
      if (recentKey) breakRecentTie(recentKey)
      recordRecent({ color: fullColor })
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`relative flex items-center min-w-0 rounded-lg ${dragHover ? 'ring-1 ring-accent-300/60' : ''}`}
      // The whole field sits inside a <label>: clicks on our custom controls
      // would otherwise FORWARD to the label's first control, the swatch,
      // and open its picker (the phantom picker seen after closing the
      // palette popover, when the swatch still was the system's color
      // input). Only a direct click on the swatch itself may activate it.
      onClick={e => { if (e.target !== swatchRef.current) e.preventDefault() }}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes(COLOR_DRAG_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDragHover(true)
      }}
      onDragLeave={e => {
        const related = e.relatedTarget as Node | null
        if (related && e.currentTarget.contains(related)) return
        setDragHover(false)
      }}
      onDrop={e => {
        const color = e.dataTransfer.getData(COLOR_DRAG_MIME)
        setDragHover(false)
        if (!color) return
        e.preventDefault()
        applySwatch(color)
      }}
    >
      {/* Unified input: swatch | hex | opacity share ONE frame (single
          border/background, thin internal dividers) so the row reads as a
          single control instead of three boxes. */}
      <div className={`${fieldClass({ size: 'dense', form: 'frame' })} flex-1 min-w-0`}>
        {/* Checker sits BEHIND the swatch (opaque wrapper + alpha-faded
            swatch on top), so a transparent color reveals the pattern
            rather than the panel background. The swatch opens the color
            picker and closes it again. */}
        <div
          className="w-6 shrink-0 input-start overflow-hidden"
          style={{ backgroundImage: CHECKER_IMAGE, backgroundSize: '8px 8px' }}
        >
          <button
            ref={swatchRef}
            type="button"
            aria-label="Pick a color"
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            onClick={() => { if (pickerOpen) closePicker(); else openPicker() }}
            className="block h-full w-full input-start border border-white/50 cursor-pointer focus:outline-none"
            // Fade the swatch with the alpha so transparency is visible at a glance.
            style={{ backgroundColor: rgb, opacity: 0.35 + 0.65 * alpha }}
          />
        </div>
        {stopPos !== undefined && onStopPosChange && (
          <Tooltip content="Stop position on the bar" triggerClassName="flex w-12 shrink-0 border-l border-line">
            <NumberInput
              min={0}
              max={1}
              step={0.01}
              value={stopPos}
              onChange={onStopPosChange}
              className="w-full min-w-12"
              frameless
              merged
            />
          </Tooltip>
        )}
        {showHex && (
          <input
            type="text"
            // Resting display is the rgb digits only — opacity lives in the
            // % field beside it. While typing, the draft takes over.
            value={hexDraft ?? restingHex}
            onChange={e => {
              const raw = e.target.value
              setHexDraft(raw)
              // Commit only parseable entries: an in-progress or malformed
              // string never becomes the layer's color, so the canvas can't
              // be handed something it won't render. `alpha ?? current`
              // keeps the field's opacity unless the entry supplied one.
              const parsed = parseHexEntry(raw)
              if (parsed) onChange(joinColorAlpha(parsed.rgb, parsed.alpha ?? alpha))
            }}
            // Editing ends: drop the draft so the canonical value shows
            // again. Text that never parsed simply falls away — the last
            // committed color is already intact, nothing to revert. A
            // parsed entry commits the full snapshot (entry's own alpha
            // when it carried one, the field's otherwise).
            onBlur={() => {
              const parsed = hexDraft !== null ? parseHexEntry(hexDraft) : null
              if (parsed) commitRecent(joinColorAlpha(parsed.rgb, parsed.alpha ?? alpha))
              setHexDraft(null)
            }}
            // Escape zeroes the field (#000000 is the zero color, matching
            // the opacity field's Esc → 0) — the keyboard replacement for
            // the removed clear button. Alpha is untouched: this segment
            // owns rgb only. An open palette popover takes Escape first,
            // innermost-overlay-wins.
            onKeyDown={e => {
              if (e.key !== 'Escape') return
              e.preventDefault()
              e.stopPropagation()
              if (paletteOpen) { setPaletteOpen(false); return }
              // (An open color picker takes Escape before it gets here.)
              // Drop the draft too, or the zeroed color would stay hidden
              // behind whatever text was mid-edit.
              setHexDraft(null)
              const zeroed = joinColorAlpha('#000000', alpha)
              onChange(zeroed)
              commitRecent(zeroed)
            }}
            // 9 = '#' + 8 digits, the longest valid form. Deliberately NOT
            // narrowed to 8 for the now-bare display: the limit is applied
            // at paste time, when the draft doesn't yet contain the '#', so
            // an 8-cap would silently truncate a pasted '#rrggbbaa' to
            // seven digits. A 9th bare digit is caught by hexInvalid
            // instead, which shows the user what's wrong rather than
            // swallowing a keystroke.
            maxLength={9}
            className={`flex-1 min-w-0 bg-transparent border-l border-line px-1 text-xs text-primary focus:outline-none font-mono ${
              hexInvalid ? 'ring-1 ring-inset ring-danger-500' : ''
            }`}
          />
        )}
        {showAlpha && (
        <Tooltip content="Opacity % — Esc clears to 0" triggerClassName="flex w-11 shrink-0 border-l border-line">
          <NumberInput
            min={0}
            max={100}
            value={Math.round(alpha * 100)}
            // Opacity edits are commits too — alpha is part of the swatch
            // now, so tweaking it updates this field's tied recents entry.
            onChange={p => {
              const next = joinColorAlpha(rgb, p / 100)
              onChange(next)
              commitRecent(next)
            }}
            className="w-full"
            frameless
            merged
            // Replaces the old clear button: Esc here = fully transparent.
            onEscape={() => {
              if (paletteOpen) { setPaletteOpen(false); return }
              const next = joinColorAlpha(rgb, 0)
              onChange(next)
              commitRecent(next)
            }}
          />
        </Tooltip>
        )}
      </div>
      {hasPalette && (
      <Tooltip content="Apply a palette color">
        <button
          type="button"
          onClick={() => { if (paletteOpen) setPaletteOpen(false); else openPopover() }}
          aria-label="Apply a palette color"
          className={`p-1 rounded shrink-0 transition-colors ${paletteOpen ? 'text-primary bg-fill' : 'text-secondary hover:text-primary hover:bg-hover'}`}
        >
          <Palette size={12} />
        </button>
      </Tooltip>
      )}
      {/* Keyboard-friendly apply path (thumbnails #1): the popover mirrors
          the palette panel — palette grid first, recents below — at the
          same 9-across width so muscle memory from the panel transfers.
          Picks keep the popover OPEN (try several colors in a row; outside
          click / Esc / the toggle closes it). PORTALED to the body: inline
          it was clipped by the sidebar's overflow-hidden. Esc stays local
          (stopPropagation) so it can't bubble into editor shortcuts. */}
      {pickerOpen && (
        <PickerPopup
          anchorRef={wrapRef}
          popRef={pickerRef}
          rgb={rgb}
          alpha={showAlpha ? alpha : undefined}
          onRgb={hex => onChange(joinColorAlpha(hex, alpha))}
          onAlpha={showAlpha ? a => onChange(joinColorAlpha(rgb, a)) : undefined}
          onClose={closePicker}
        />
      )}
      {paletteOpen && popPos && createPortal(
        <div
          ref={popRef}
          className="fixed z-50 w-[246px] bg-surface-800 border-line menu-shape shadow-xl p-2 flex flex-col gap-2"
          style={{ top: popPos.top, bottom: popPos.bottom, right: popPos.right }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setPaletteOpen(false) } }}
        >
          <SwatchPopoverBody
            onApplySolid={applySwatch}
            // Fill fields also offer gradient swatches: picking one
            // switches the fill to gradient mode, which unmounts this
            // solid-mode field — close the popover with it.
            onApplyGradient={onApplyGradient
              ? g => { onApplyGradient(g); setPaletteOpen(false) }
              : undefined}
          />
        </div>,
        document.body,
      )}
    </div>
  )
}
