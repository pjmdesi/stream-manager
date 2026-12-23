import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import ReactDOM from 'react-dom'
import { Palette, X, RotateCcw, Copy, Check, ChevronRight, Info, LayoutGrid, Undo2, ArrowUpToLine, ArrowRightToLine, ArrowDownToLine, ArrowLeftToLine, AlertTriangle } from 'lucide-react'
import { useStore } from '../hooks/useStore'
import { THEMES, resolveThemeId, isBuiltInTheme, useCustomThemes } from '../themes'
import { saveTheme, saveThemeAs, RESERVED_THEME_NAMES } from '../themes/custom'
import {
  EDITOR_TOKENS, TOKEN_USES, RAMP_USES, OVERLAY_USES, OVERLAY_KEYS, OVERLAY_PARTS, OVERLAY_MAX, surfaceMax, type OverlayPartName, overlayValue, setOverlay, resetOverlay, type ThemeToken, type Draft, tokenTitle, tokenValue, rampShades, setToken, resetToken, resetDraft, useDraft, draftSize,
  exportThemeFile, setThemeEditorOpen, useThemeEditorOpen, shadeHex, PICK_RAMPS, namesDrawnFrom, themesWithDrafts, clearAllDrafts,
  SURFACE_TAB_NAMES, CHIP, TEXT_NAMES, SURFACE_KEYS, SEE_THROUGH, surfaceValue, setSurface, resetSurface,
  BUTTON_USES, BUTTON_KEYS, buttonValue, setButton, resetButton, buttonKindsUsing,
  cornersValue, setCorner, joinCorners, resetShape, resetCorner,
  borderValue, setBorder, joinSides, resetBorder, markValue, setMark, resetMark, gridValue, setGrid, resetGrid, fontValue, setFont, setFontNumber, setFontAxis, resetFont,
  contrastTheme, applyRampFix, rampHandles,
} from '../themes/editor'
import { Button } from './ui/Button'
import { ColorAlphaField, joinColorAlpha, splitColorAlpha } from './ui/ColorField'
import { GradientSpine } from './ui/GradientSpine'
import { ValueBar } from './ui/ValueBar'
import { cssGradientPreview } from '../lib/gradient'
import { RAMP_POSITIONS } from '../../../shared/themeRamp'
import { BUTTON_KINDS, BUTTON_SHADES, type ButtonKind } from '../../../shared/themeButtons'
import { STEPPED_SURFACES } from '../../../shared/themeSurfaces'
import { GRID_KEYS, GRID_OPACITY, GRID_SPACING, GRID_THICKNESS, thicknessMax, type GridPattern } from '../../../shared/themeGrid'
import { CONTRAST_TARGET, JUDGED_TEXT, themeContrast, shortRows, fallsShort, shownRatio, shadeFix, rampFix, type ContrastLayer, type ContrastRow, type ContrastRowId } from '../../../shared/themeContrast'
import { CORNERS, CORNER_SHAPES, CORNER_TITLES, SHAPED, radiusMax, SIDES, SIDE_TITLES, borderMax, borderMin, type CheckMark, type Corner, type CornerShape, type ShapedName, type SideKey } from '../../../shared/themeShapes'
import { SegmentedRadio } from './ui/SegmentedRadio'
import { THEME_NAME_MAX } from '../../../shared/themeFile'
import { Tooltip } from './ui/Tooltip'
import { TruncatedText } from './ui/TruncatedText'
import { SaveNameRow } from './ui/SaveNameRow'
import { Select } from './ui/Input'
import { useFontInfo, useInstalledFonts, type InstalledFonts } from '../hooks/useInstalledFonts'
import { nearestWeight, type FontAxis, type FontInfo } from '../lib/fontInfo'
import { APP_FONT, BUNDLED_FONTS, FONT_KINDS, FONT_SIZE, FONT_SPACING, FONT_WEIGHT, OWN_AXES, kindAxes, type FontKind } from '../../../shared/themeFonts'
import { FontPicker } from './ui/FontPicker'
import { BesidePopup, usePopupDismiss } from './ui/BesidePopup'

// The theme editor (Settings, Appearance): a floating panel that changes the
// current theme's colors while the app stays usable behind it. Every change
// lands in the theme's draft (themes/editor.ts), which recolors the app at
// once and is the theme's unsaved changes. Save writes them into the file of
// a theme of the user's own, and Save as keeps them as a new theme under a
// name, which is the only way to keep changes to a built-in theme: those
// cannot be changed (themes/custom.ts). Closing the editor clears what was
// not saved, after asking, and so does closing the app, without asking.
// The Copy button gives the theme's JSON as it stands.

const POS_KEY = 'sm.themeEditor.pos'
const PANEL_W = 340
/** The least the panel is high, and the room it leaves below itself and at
 *  its sides. The height is what it had in the smallest window (700 px). */
const PANEL_MIN_H = 560
const PANEL_EDGE = 8

// Ramps in the theme file's order, one group per family.
const FAMILIES: { name: string; tokens: ThemeToken[] }[] = []
for (const t of EDITOR_TOKENS) {
  // A token's group is its family's name, apart from the two kinds that
  // are not ramps: a surface with a color of its own, and a tag color.
  if (t.group === 'surfaces' || t.group === 'tags') continue
  const last = FAMILIES[FAMILIES.length - 1]
  if (last && last.name === t.group) last.tokens.push(t)
  else FAMILIES.push({ name: t.group, tokens: [t] })
}
// The families the first part of the Color ramps section lists, in its order.
const BASE_FAMILIES = ['surface', 'text', 'accent']
// The tag palette: one color per tag color, in a section of its own.
const TAGS = EDITOR_TOKENS.filter(t => t.group === 'tags')
const OPEN_KEY = 'sm.themeEditor.open'

function loadPos(): { x: number; y: number } {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null')
    if (p && typeof p === 'object' && typeof (p as { x: unknown }).x === 'number' && typeof (p as { y: unknown }).y === 'number') return p as { x: number; y: number }
  } catch { /* fall through to the default spot */ }
  return { x: Math.max(8, window.innerWidth - PANEL_W - 24), y: 56 }
}

// How far down the panel goes: where it still has its least height inside
// the window.
const fitY = (y: number): number => Math.max(44, Math.min(y, window.innerHeight - PANEL_MIN_H - PANEL_EDGE))

// How high the panel can be where it is: four fifths of the window, and less
// when it sits low, so that its end is always in the window and everything
// in it can be scrolled to. Where the window has no room for the least
// height (zoomed in far), the panel takes what there is.
const heightsAt = (y: number): { minHeight: number; maxHeight: number } => {
  const room = window.innerHeight - y - PANEL_EDGE
  return { minHeight: Math.min(PANEL_MIN_H, room), maxHeight: Math.min(Math.max(PANEL_MIN_H, window.innerHeight * 0.8), room) }
}

// The spot nearest to the one asked for where all of the panel is inside the
// window, with the same room at the sides as below. It holds for a drag, for
// a window that gets smaller, and for the spot kept from the last time: the
// window can have another size by then, and a panel opened outside it made
// the button that opens it seem to do nothing (found 2026-12-14).
const fitPos = (p: { x: number; y: number }): { x: number; y: number } => ({
  x: Math.max(PANEL_EDGE, Math.min(p.x, window.innerWidth - PANEL_W - PANEL_EDGE)),
  y: fitY(p.y),
})

const HIGHLIGHT = 'data-theme-highlight'
/** Set beside the mark on an element too thin to hold an outline inside it. */
const THIN = 'data-theme-highlight-thin'
/** The hover tint painted in place: the tint's name, or `layer` for an
 *  element that takes the tint on top of its own color (`hover-layer`). */
const TINT = 'data-theme-tint'

function clearMarks(): void {
  for (const el of document.querySelectorAll(`[${HIGHLIGHT}], [${TINT}]`)) {
    el.removeAttribute(HIGHLIGHT)
    el.removeAttribute(THIN)
    el.removeAttribute(TINT)
  }
}

/** Marks the elements found (the outline and the tint are in index.css).
 *  An outline drawn inside needs room, twice its width each way; a thinner
 *  element (a one-pixel divider) is marked as thin and gets it outside.
 *  Every size is read before anything is marked, so the page is laid out
 *  once. */
function setMarks(found: { el: Element; tint?: string | null }[], outline: boolean): void {
  const thin = outline ? found.map(({ el }) => { const r = el.getBoundingClientRect(); return r.width < 4 || r.height < 4 }) : []
  found.forEach(({ el, tint }, i) => {
    if (outline) {
      el.setAttribute(HIGHLIGHT, '')
      if (thin[i]) el.setAttribute(THIN, '')
    }
    if (tint) el.setAttribute(TINT, tint)
  })
}

/** The part of a class name a named color goes by. Fill and Line stand
 *  for their fainter and stronger steps too, and Card, Field and Well for
 *  their soft and faint ones. */
const classPart = (name: string): string =>
  name === 'fill' || name === 'line' ? `${name}(-soft|-strong)?`
    : (STEPPED_SURFACES as readonly string[]).includes(name) ? `${name}(-soft|-faint)?`
      : name

/** The elements on screen whose classes use one of the given colors
 *  (`parts` are the names as they appear in a class, as patterns). It goes
 *  by class names, so it finds a color that only shows under the pointer
 *  too, on any page and in an open dialog or menu. The editor's own panel
 *  is left out. A color set in the stylesheet (scrollbars, slider tracks)
 *  or drawn on a canvas has no class to find. `hints` are plain pieces of
 *  those names: the browser narrows the search to the classes that hold
 *  one at all, which keeps a page of many thousand elements quick. */
/** Whether one class draws with a color that can be seen: at rest, or under
 *  the pointer. A color that only shows while the element has the focus (its
 *  ring, a field's border) does not count: every button and every field has
 *  the accent there, and the ramp's row then outlined all of them, also the
 *  buttons that had been given another ramp (found 2026-12-17). */
function drawsWith(name: string, uses: RegExp): boolean {
  const parts = name.split(':')
  if (!uses.test(parts[parts.length - 1])) return false
  return !parts.slice(0, -1).some(state => /^(focus|focus-visible|focus-within|active)$/.test(state))
}

function findUses(parts: string[], hints: string[]): Element[] {
  // "field" is used as bg-field, bg-field-soft, focus:bg-field, ring-offset-field ...
  const uses = new RegExp(`^!?(bg|text|border(-[trblxyse])?|ring|ring-offset|from|via|to|fill|stroke|divide|outline|placeholder|caret|decoration|shadow|accent)-(${parts.join('|')})(/|$)`)
  const found: Element[] = []
  for (const el of document.querySelectorAll(hints.map(hint => `[class*="-${hint}"]`).join(', '))) {
    if (el.closest('[data-theme-editor]')) continue
    const cls = el.getAttribute('class')
    if (cls && cls.split(/\s+/).some(name => drawsWith(name, uses))) found.push(el)
  }
  return found
}

/** Marks every element on screen that uses a color, while that color's
 *  name is hovered here. One of a ramp's three colors stands for every
 *  shade of its family. A ramp is also what the surfaces, the lines and the
 *  buttons draw with: those carry no class of the ramp, so they are found
 *  by their own names and kinds.
 */
function highlightUses(token: ThemeToken | null, themeId?: string): void {
  clearMarks()
  if (!token) return
  // A ramp's classes name a shade, its dot or a neutral tag's chip (`bg-success-400`,
  // `bg-success-dot`, `bg-tag-gray-chip`).
  const parts = [token.ramp ? `${token.ramp}-(?:\\d{2,3}|dot|chip|name)` : token.varName.slice('--c-'.length)]
  const hints = [token.ramp ?? token.varName.slice('--c-'.length)]
  const buttons: Element[] = []
  const [section, family] = token.path
  if (themeId && section === 'colors') {
    for (const name of namesDrawnFrom(themeId, family)) {
      if (name === CHIP) { buttons.push(...plainTags()); continue }
      if (name === 'grid') { buttons.push(...canvasGrids()); continue }
      parts.push(classPart(name)); hints.push(name)
    }
    for (const kind of buttonKindsUsing(themeId, family)) buttons.push(...buttonsOf(kind))
  }
  const found = findUses(parts, hints)
  for (const el of buttons) if (!found.includes(el)) found.push(el)
  setMarks(found.map(el => ({ el })), true)
}

/** Marks every element drawn in one surface, while its name is hovered here. */
function highlightSurface(name: string | null): void {
  clearMarks()
  if (name) setMarks((name === CHIP ? plainTags() : findUses([classPart(name)], [name])).map(el => ({ el })), true)
}

/** Every plain tag on screen. Their color is worked out from the one the
 *  theme picks, so no class of theirs carries its name. */
function plainTags(): Element[] {
  return [...document.querySelectorAll('.chip-look')]
}

/** Every button of one kind on screen, the editor's own left out. */
function buttonsOf(kind: ButtonKind): Element[] {
  return [...document.querySelectorAll(`.btn-${kind}`)].filter(el => !el.closest('[data-theme-editor]'))
}

/** Marks every button of one kind, while its name is hovered here. */
function highlightButtons(kind: ButtonKind | null): void {
  clearMarks()
  if (kind) setMarks(buttonsOf(kind).map(el => ({ el })), true)
}

/** The class everything of one shaped kind carries (index.css, and for the
 *  plain boxes tailwind.config.js). */
const SHAPED_CLASS: Record<ShapedName, string> = {
  button: 'btn-shape', input: 'input-shape', checkbox: 'checkbox-shape', tag: 'tag-chip', chip: 'chip-shape', card: 'card-shape', note: 'note-shape', dialog: 'dialog-shape', menu: 'menu-shape',
}

/** Marks everything that takes one shape, while a row of that shape's
 *  group is hovered here: every button of any kind, or every tag, card and
 *  so on. */
function highlightShaped(name: ShapedName | null): void {
  clearMarks()
  if (name) setMarks([...document.querySelectorAll(`.${SHAPED_CLASS[name]}`)].filter(el => !el.closest('[data-theme-editor]')).map(el => ({ el })), true)
}

/** Marks the text of one kind on screen, while that kind's name is hovered
 *  here: every element that holds text of its own, and every field, that is
 *  drawn as that kind. Which kind an element is drawn as is read from the
 *  element, where the stylesheet notes it (`--font-kind`, index.css), so it
 *  is what the page really does and not a second copy of the rules. */
function highlightFont(kind: FontKind | null): void {
  clearMarks()
  if (!kind) return
  const holders = new Set<Element>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent && parent.tagName !== 'OPTION' && node.nodeValue?.trim()) holders.add(parent)
  }
  for (const field of document.querySelectorAll('textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=hidden])')) holders.add(field)
  const found = [...holders].filter(el => !el.closest('[data-theme-editor]') && el.checkVisibility() && getComputedStyle(el).getPropertyValue('--font-kind').trim() === kind)
  setMarks(found.map(el => ({ el })), true)
}

/** The color names each control of the overlay stands behind. */
const OVERLAY_CLASSES: Record<OverlayPartName, string[]> = {
  line: ['line-soft', 'line', 'line-strong'],
  hover: ['hover'],
}
/** The canvas grid has one class of its own, found by that name. */
const CANVAS_GRID = '.canvas-grid'
const canvasGrids = (): Element[] => [...document.querySelectorAll(CANVAS_GRID)].filter(el => !el.closest('[data-theme-editor]'))

/** The names that only show under the pointer or in focus. index.css has a
 *  rule for each, which paints it on an element marked with its name. */
const POINTER_TINTS = ['hover']

/** The classes of the hover layer: the tint drawn on top of an element's
 *  own color, under its own pointer or when another class says so (the
 *  line around the platform buttons lights up with Push to all). */
const LAYER = '.hover-layer, .push-wall'

/** The pointer tint an element would show under the pointer, if any: it
 *  takes one as a background in some state (`group-hover/nav:bg-hover`,
 *  `focus:bg-hover`; a plain pointer hover is the layer above), and
 *  that state is one it can be in (`enabled:hover:` asks for a control that
 *  is not disabled, `disabled:hover:` for one that is). */
function pointerTint(el: Element, cls: string): string | null {
  const use = new RegExp(`(?:^|\\s)((?:[^\\s:]+:)+)!?bg-(${POINTER_TINTS.join('|')})(?=$|\\s)`).exec(cls)
  if (!use) return null
  const states = use[1].split(':')
  const disabled = el.matches(':disabled')
  if (states.includes('enabled') && disabled) return null
  if (states.includes('disabled') && !disabled) return null
  return use[2]
}

/** Marks every element on screen that one control of the overlay reaches,
 *  while its name is hovered. A hover tint only shows under the pointer, and
 *  the pointer is here: so for Hover each element is also given the tint it
 *  would show, and index.css paints it as if the pointer were on it.
 *  `outline` false gives the tint alone, which is what the Hover slider
 *  shows while it is being set. */
function highlightOverlay(key: OverlayPartName | null, outline = true): void {
  clearMarks()
  if (!key) return
  const names = OVERLAY_CLASSES[key]
  const uses = new RegExp(`(^|[\\s:])!?(bg|text|border(-[trblxyse])?|ring|ring-offset|from|via|to|fill|stroke|divide|outline|shadow)-(${names.join('|')})(?=$|[\\s/])`)
  const found: { el: Element; tint?: string | null }[] = []
  for (const el of document.querySelectorAll(`[class*="-line"], [class*="-hover"], ${LAYER}`)) {
    if (el.closest('[data-theme-editor]')) continue
    // A thing with a color of its own takes the hover on top of it.
    if (key === 'hover' && el.matches(LAYER)) { found.push({ el, tint: el.matches(':disabled') ? null : 'layer' }); continue }
    const cls = el.getAttribute('class')
    if (cls && uses.test(cls)) found.push({ el, tint: key === 'hover' ? pointerTint(el, cls) : null })
  }
  setMarks(found, outline)
}

/** The tooltip of every reset button. */
const RESET_TIP = 'Reset to the saved value.'

/** One color of the theme: its name, the shared color field, and a reset.
 *  A token with an opacity of its own shows the field's opacity part. */
function TokenRow({ themeId, token, label, draft }: { themeId: string; token: ThemeToken; label: string; draft: Draft }) {
  const v = tokenValue(themeId, token, draft)
  const hasAlpha = !!token.alphaVar
  const uses = TOKEN_USES[token.label]
  // The name outlines what uses the color. The field leaves the app as it
  // is, so a change can be watched on the real thing.
  const name = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightUses(token, themeId)} onMouseLeave={() => highlightUses(null)}>
      {tokenTitle(label)}
      {v.changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  return (
    <div className="flex items-center gap-2 h-7">
      {uses
        ? <Tooltip content={uses} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{name}</Tooltip>
        : name}
      <div className="flex-1 min-w-0 flex">
        <ColorAlphaField
          value={hasAlpha ? joinColorAlpha(v.hex, v.alpha) : v.hex}
          fallback={v.hex}
          showHex
          showAlpha={hasAlpha}
          onChange={next => {
            const { rgb, alpha } = splitColorAlpha(next, v.hex)
            // The field speaks in whole percent, and so does the theme file.
            setToken(themeId, token, hasAlpha ? { hex: rgb, alpha: Math.round(alpha * 100) / 100 } : { hex: rgb })
          }}
        />
      </div>
      <Tooltip content={RESET_TIP} side="left">
        <button
          type="button"
          disabled={!v.changed}
          onClick={() => resetToken(themeId, token)}
          aria-label={`Reset ${tokenTitle(label)}`}
          className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
        >
          <RotateCcw size={11} />
        </button>
      </Tooltip>
    </div>
  )
}

const LOOK_OPTIONS = [{ value: 'solid', label: 'Solid' }, { value: 'glass', label: 'Glass' }]
const RAMP_OPTIONS = PICK_RAMPS.map(family => ({ value: family, label: tokenTitle(family) }))

/** A color picked from a ramp: the ramp, then one of its eleven shades, and
 *  a number where the thing has one. A number that ends at 1 is an opacity
 *  and shows in percent, as "Opacity %", like the app's other opacity bars.
 *  A number that may pass 1 (a surface with fainter steps, the lines) is
 *  no opacity any more past that point: it is called "Intensity" and keeps
 *  its own scale. A
 *  surface, the lines and a button are all set this way; a button's rows
 *  start with its style. A number that does not apply (a Solid button's
 *  opacity) stays in its place, switched off, so the rows do not move.
 *  The name is one column and the controls the next: the dropdowns, under
 *  them the shades spread to the same left and right edge, then the
 *  number as a value bar (the bar the thumbnail editor sets its numbers
 *  with: label inside, field joined to it). The reset sits beside the
 *  dropdowns. The lines are low, and an item has a little room above and
 *  below it for the divider between items (PickList). */
function PickRows({ themeId, draft, title, what, uses, changed, onName, lead, ramp, shade, onRamp, onShade, onReset, amount, controls, warning }: {
  themeId: string
  draft: Draft
  /** The name on the row, and what is being set, for the labels a screen
   *  reader gets ("Primary" and "Primary button"). */
  title: string
  what: string
  /** Where it is used, as the name's tooltip. */
  uses?: string
  changed: boolean
  /** The pointer came onto the name, or left it. */
  onName: (over: boolean) => void
  /** A control before the ramp: a button's style. */
  lead?: ReactNode
  ramp: string
  shade: string
  onRamp: (ramp: string) => void
  onShade: (shade: string) => void
  onReset: () => void
  /** A number from 0 to 1. `max` above 1 makes it an intensity, which may
   *  go past 1, into overdrive (ValueBar). */
  amount?: { value: number; onChange: (value: number) => void; tooltip: string; off?: boolean; max?: number }
  /** Pointer handlers for the column of controls (the Hover row shows its
   *  tint in place while the pointer is on them). */
  controls?: Pick<React.HTMLAttributes<HTMLDivElement>, 'onMouseEnter' | 'onMouseLeave' | 'onMouseDown'>
  /** What says the color is hard to read (ContrastWarning). It sits under
   *  the reset, at the end of the line of shades, where nothing was: so it
   *  takes no room from the controls and moves none of them when it comes
   *  or goes. */
  warning?: ReactNode
}) {
  const name = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => onName(true)} onMouseLeave={() => onName(false)}>
      {title}
      {changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  const setAmount = (n: number): void => amount?.onChange(Math.round(n * 100) / 100)
  const amountMax = amount?.max ?? 1
  const intensity = amountMax > 1
  return (
    <div className="flex gap-2 py-1">
      <div className="flex items-center h-6 shrink-0">
        {uses
          ? <Tooltip content={uses} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{name}</Tooltip>
          : name}
      </div>
      <div className="flex-1 min-w-0 flex flex-col" {...controls}>
        <div className="flex items-center gap-2 h-6">
          {lead}
          <Select size="dense" value={ramp} onChange={e => onRamp(e.target.value)} options={RAMP_OPTIONS} aria-label={`${what}, color ramp`} wrapperClassName="flex-1 min-w-0" />
        </div>
        {/* The shades of the chosen ramp, lightest first; the one in use is ringed. */}
        <div className="flex items-center justify-between h-5">
          {BUTTON_SHADES.map(s => {
            const hex = shadeHex(themeId, ramp, s, draft)
            const on = s === shade
            return (
              <Tooltip key={s} side="top" content={<span>{tokenTitle(ramp)} {s}{hex && <> <span className="font-mono">{hex}</span></>}</span>}>
                <button
                  type="button"
                  aria-label={`${what}, shade ${s}`}
                  aria-pressed={on}
                  onClick={() => onShade(s)}
                  // The shade in use: a ring in the strongest text color with a gap in
                  // the page color, so it shows on the lightest swatch and on the darkest.
                  className={`block w-[14px] h-[14px] rounded-sm border ${on ? 'border-page ring-2 ring-strong' : 'border-line-strong'}`}
                  style={{ backgroundColor: hex }}
                />
              </Tooltip>
            )
          })}
        </div>
        {amount && (
          // Dragged, typed, or stepped by one hundredth (by a tenth with
          // Shift). An intensity's overdrive shows once it is used.
          <div className="mt-0.5" aria-disabled={!!amount.off}>
            {intensity
              ? <ValueBar label="Intensity" min={0} max={1} step={0.01} value={amount.value} onChange={setAmount} disabled={amount.off} overdriveMax={amountMax} tooltip={amount.tooltip} />
              : <ValueBar label="Opacity %" min={0} max={100} step={1} value={Math.round(amount.value * 100)} onChange={n => setAmount(n / 100)} disabled={amount.off} tooltip={amount.tooltip} />}
          </div>
        )}
      </div>
      <div className="flex flex-col shrink-0">
        <div className="flex items-center h-6">
          <Tooltip content={RESET_TIP} side="left">
            <button
              type="button"
              disabled={!changed}
              onClick={onReset}
              aria-label={`Reset ${what}`}
              className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
            >
              <RotateCcw size={11} />
            </button>
          </Tooltip>
        </div>
        {warning && <div className="flex items-center h-5">{warning}</div>}
      </div>
    </div>
  )
}

/** What a pile of surfaces is called: its top surface and the one under
 *  it, by the names the Surfaces tab has ("Fill on Well"). A fainter step
 *  goes by its surface's name, since it has no opacity of its own to set.
 *  An empty pile is a Solid button's own fill. */
function stackTitle(stack: readonly ContrastLayer[]): string {
  if (stack.length === 0) return 'Its own fill'
  const name = (layer: ContrastLayer): string => tokenTitle(layer.replace(/-soft$/, ''))
  const top = name(stack[stack.length - 1])
  return stack.length === 1 ? top : `${top} on ${name(stack[stack.length - 2])}`
}

/** The key the panel keeps an open contrast note under. */
const warnKey = (id: ContrastRowId): string => `${id.kind}-${id.name}`

/** How many piles a contrast note lists before it counts the rest. */
const NOTE_ROWS = 4

/** What one row's contrast note needs from the panel: the row's readings,
 *  and whether its note is open (one is at a time). `jump` is set when the
 *  footer opened it, and brings the row into view first. */
interface RowWarning {
  row: ContrastRow
  open: boolean
  jump: boolean
  onOpen: (open: boolean) => void
}

/** The mark on a text or a button whose contrast falls short of what the
 *  accessibility guidelines recommend (src/shared/themeContrast.ts), and
 *  the note it opens: where it falls short and by how much, and two ways
 *  to mend it. The next shade of the ramp that passes changes this one
 *  color; a change of one of the ramp's three colors lets it pass where it
 *  is, and moves the shades around it too. Both are ordinary changes: the
 *  row's reset, or the ramp's, takes them back.
 *  It is advice. Nothing stops a theme that falls short from being saved. */
function ContrastWarning({ themeId, draft, id, title, what, warning }: { themeId: string; draft: Draft; id: ContrastRowId; title: string; what: string; warning: RowWarning }) {
  const { row, open, jump, onOpen } = warning
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const short = fallsShort(row.worst)
  usePopupDismiss(open && short, [buttonRef, popRef], () => onOpen(false), buttonRef)
  // A note whose color passes again is done with: it does not come back by
  // itself when the color falls short a second time.
  useEffect(() => { if (open && !short) onOpen(false) }, [open, short, onOpen])
  useLayoutEffect(() => { if (open && jump) buttonRef.current?.scrollIntoView({ block: 'center' }) }, [open, jump])
  // Worked out while the note is open only: the ramp's change is a search.
  const fixes = useMemo(() => {
    if (!open || !short) return null
    const theme = contrastTheme(themeId, draft)
    return { pick: id.kind === 'text' ? theme.text[id.name] : theme.buttons[id.name], shade: shadeFix(theme, id), ramp: rampFix(theme, id) }
    // The row's id is two plain values; the object is made anew each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, short, themeId, draft, id.kind, id.name])
  if (!short) return null
  // The piles it falls short on, weakest first. Two piles can go by one
  // name (a Fill and its fainter step): the weaker one stands for both.
  const failing = row.on.filter(on => fallsShort(on.ratio)).map(on => ({ title: stackTitle(on.stack), ratio: on.ratio })).filter((on, i, all) => all.findIndex(other => other.title === on.title) === i)
  const useShade = (): void => {
    if (!fixes?.shade) return
    if (id.kind === 'text') setSurface(themeId, id.name, 'shade', fixes.shade)
    else setButton(themeId, id.name, 'shade', fixes.shade)
  }
  const rampName = fixes ? tokenTitle(fixes.pick.ramp) : ''
  return (
    <>
      <Tooltip content={`The contrast is ${shownRatio(row.worst)} to 1 where it is weakest, short of the recommended ${shownRatio(CONTRAST_TARGET)} to 1. Click for recommended fixes.`} side="left" maxWidth="max-w-[240px]">
        <button
          ref={buttonRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${what} is hard to read`}
          onClick={() => onOpen(!open)}
          className="p-1 btn-shape text-caution-400 hover:text-caution-300 hover-layer transition-colors"
        >
          <AlertTriangle size={11} />
        </button>
      </Tooltip>
      {open && fixes && (
        // On the panel's right where it fits, since the mark that opens it
        // is at the panel's right edge; on the left where it does not.
        <BesidePopup anchorRef={buttonRef} popRef={popRef} label={`${what}: contrast`} onClose={() => onOpen(false)} prefer="right" className="w-[268px] p-3 flex flex-col gap-2.5 text-xs text-primary">
          <span className="font-heading text-sm font-semibold leading-snug">{id.kind === 'text' ? `${title} is hard to read` : `The label of the ${title} button is hard to read`}</span>
          <div className="flex flex-col gap-0.5">
            {failing.slice(0, NOTE_ROWS).map(on => (
              <div key={on.title} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-secondary">{on.title}</span>
                <span className="shrink-0 font-mono text-caution-400">{shownRatio(on.ratio)} to 1</span>
              </div>
            ))}
            {failing.length > NOTE_ROWS && <span className="text-secondary">and {failing.length - NOTE_ROWS} more</span>}
            <div className="flex items-baseline justify-between gap-3 mt-1 pt-1 border-t border-line">
              <span className="text-secondary">Recommended</span>
              <span className="shrink-0 font-mono">{shownRatio(CONTRAST_TARGET)} to 1</span>
            </div>
          </div>
          {/* Both stay where they are: one that has nothing to offer is
              switched off and says why. */}
          <div className="flex flex-col gap-1.5">
            <Tooltip
              content={fixes.shade
                ? <span>{id.kind === 'text' ? title : `The ${title} button`} takes {rampName} {fixes.shade} <span className="font-mono">{shadeHex(themeId, fixes.pick.ramp, fixes.shade, draft)}</span>. Nothing else changes.</span>
                : `No shade of ${rampName} passes everywhere. Try another ramp, or change the surface it falls short on.`}
              side="left"
              maxWidth="max-w-[240px]"
              triggerClassName="flex"
            >
              <Button variant="secondary" size="sm" disabled={!fixes.shade} onClick={useShade} className="flex-1 disabled:pointer-events-none">Use the next shade that passes</Button>
            </Tooltip>
            <Tooltip
              content={fixes.ramp
                ? <span>The {RAMP_LABELS[fixes.ramp.handle]} color of {tokenTitle(fixes.ramp.family)} goes from <span className="font-mono">{rampHandles(themeId, fixes.ramp.family, draft)[fixes.ramp.handle]}</span> to <span className="font-mono">{fixes.ramp.hex}</span>, just far enough. The shades around it follow, and so does everything drawn with them.</span>
                : `Changing one of ${rampName}'s three colors cannot make it pass without another text or button falling short.`}
              side="left"
              maxWidth="max-w-[240px]"
              triggerClassName="flex"
            >
              <Button variant="secondary" size="sm" disabled={!fixes.ramp} onClick={() => { if (fixes.ramp) applyRampFix(themeId, fixes.ramp) }} className="flex-1 disabled:pointer-events-none">
                {fixes.ramp ? `${fixes.ramp.lighter ? 'Lighten' : 'Darken'} the ramp's ${RAMP_LABELS[fixes.ramp.handle]} color` : 'Change the ramp'}
              </Button>
            </Tooltip>
          </div>
        </BesidePopup>
      )}
    </>
  )
}

/** The items of one tab, with a quiet line between them. */
function PickList({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-line-soft">{children}</div>
}

/** One named color, a surface or a strength of text: the ramp its color
 *  comes from and the shade of it, and for the surfaces that are
 *  see-through a number: an intensity where the surface has fainter steps,
 *  an opacity for the plain tags, which have none. */
function NamedRows({ themeId, name, draft, warning }: { themeId: string; name: string; draft: Draft; warning?: RowWarning }) {
  const v = surfaceValue(themeId, name, draft)
  const title = tokenTitle(name)
  return (
    <PickRows
      themeId={themeId}
      draft={draft}
      title={title}
      what={title}
      uses={TOKEN_USES[name]}
      changed={SURFACE_KEYS.some(key => v.changed[key])}
      onName={over => highlightSurface(over ? name : null)}
      ramp={v.ramp}
      shade={v.shade}
      onRamp={ramp => setSurface(themeId, name, 'ramp', ramp)}
      onShade={shade => setSurface(themeId, name, 'shade', shade)}
      onReset={() => resetSurface(themeId, name)}
      amount={SEE_THROUGH.has(name) ? { value: v.alpha, onChange: alpha => setSurface(themeId, name, 'alpha', alpha), tooltip: surfaceMax(name) > 1 ? 'How much of the color this surface has. The intensity is set dynamically based on an item\'s use.' : 'How much of the fill color these tags have', max: surfaceMax(name) } : undefined}
      warning={warning && <ContrastWarning themeId={themeId} draft={draft} id={{ kind: 'text', name }} title={title} what={`${title} text`} warning={warning} />}
    />
  )
}

/** One part of the overlay, the lines or the hover tint, set like a
 *  surface: the ramp and the shade it is drawn in, and its opacity. The
 *  name outlines what the part reaches. The hover tint only shows under
 *  the pointer, and the pointer is here: so while it is on the Hover row's
 *  controls, or one of them is being dragged, the tint is shown in place
 *  (with no outline) and a change can be watched on the real thing. */
function OverlayRows({ themeId, part, draft }: { themeId: string; part: OverlayPartName; draft: Draft }) {
  const v = overlayValue(themeId, part, draft)
  const title = tokenTitle(part)
  const over = useRef({ name: false, controls: false, drag: false })
  const mark = (change: Partial<{ name: boolean; controls: boolean; drag: boolean }>): void => {
    Object.assign(over.current, change)
    const o = over.current
    if (o.name) highlightOverlay(part)
    else if (part === 'hover' && (o.controls || o.drag)) highlightOverlay('hover', false)
    else highlightOverlay(null)
  }
  return (
    <PickRows
      themeId={themeId}
      draft={draft}
      title={title}
      what={title}
      uses={OVERLAY_USES[part].name}
      changed={OVERLAY_KEYS.some(key => v.changed[key])}
      onName={name => mark({ name })}
      ramp={v.ramp}
      shade={v.shade}
      onRamp={ramp => setOverlay(themeId, part, 'ramp', ramp)}
      onShade={shade => setOverlay(themeId, part, 'shade', shade)}
      onReset={() => resetOverlay(themeId, part)}
      amount={{ value: v.amount, onChange: amount => setOverlay(themeId, part, 'amount', amount), tooltip: OVERLAY_USES[part].amount, max: OVERLAY_MAX[part] }}
      controls={part === 'hover' ? {
        onMouseEnter: () => mark({ controls: true }),
        onMouseLeave: () => mark({ controls: false }),
        onMouseDown: () => { mark({ drag: true }); window.addEventListener('mouseup', () => mark({ drag: false }), { once: true }) },
      } : undefined}
    />
  )
}

// ── Shape: corners and borders ──────────────────────────────────────────────

/** Each kind of corner as a line: the top left corner of a box, from its
 *  left edge up and around to its top edge. Turned by quarters, the same
 *  drawing stands for the other three corners. */
const CORNER_PATHS: Record<CornerShape, string> = {
  round: 'M3 14V9a6 6 0 0 1 6-6h5',
  squircle: 'M3 14v-3.5C3 4.5 4.5 3 10.5 3H14',
  bevel: 'M3 14V9l6-6h5',
  scoop: 'M3 14V9a6 6 0 0 0 6-6h5',
  notch: 'M3 14V9h6V3h5',
}
const SHAPE_TITLES: Record<CornerShape, string> = { round: 'Round', squircle: 'Squircle', bevel: 'Bevel', scoop: 'Scoop', notch: 'Notch' }
const SHAPE_TIPS: Record<CornerShape, string> = {
  round: 'Round: the usual rounded corner',
  squircle: 'Squircle: a rounded corner that eases into the edges',
  bevel: 'Bevel: a straight cut across the corner',
  scoop: 'Scoop: a curve cut into the corner',
  notch: 'Notch: a square step cut into the corner',
}

function CornerIcon({ shape, turns }: { shape: CornerShape; turns: number }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${turns * 90}deg)` }} aria-hidden>
      <path d={CORNER_PATHS[shape]} />
    </svg>
  )
}

/** The two controls of a corner: the kind of corner, as a radio of icons
 *  that are drawn as that corner, and its size. `corner` is which of the
 *  four it sets, or all of them. */
function CornerControls({ themeId, name, corner, value, what }: { themeId: string; name: ShapedName; corner: number | 'all'; value: Corner; what: string }) {
  const key = corner === 'all' ? 'all' : CORNERS[corner]
  const turns = corner === 'all' ? 0 : corner
  // A corner of no size is square whatever its kind, so there is nothing
  // to choose until it has a radius.
  const square = value.radius === 0
  return (
    <div className="flex flex-col gap-0.5">
      <SegmentedRadio
        aria-label={`${what}, kind of corner`}
        iconOnly
        disabled={square}
        value={value.shape}
        onChange={shape => setCorner(themeId, name, key, 'shape', shape)}
        options={CORNER_SHAPES.map(shape => ({ value: shape, label: SHAPE_TITLES[shape], tooltip: square ? 'A corner of 0 px is square. Give it a radius to choose a shape.' : SHAPE_TIPS[shape], icon: <CornerIcon shape={shape} turns={turns} /> }))}
      />
      <ValueBar label="Radius px" min={0} max={radiusMax(name)} step={1} value={value.radius} onChange={radius => setCorner(themeId, name, key, 'radius', Math.round(radius))} tooltip="How large the corner is, in pixels" />
    </div>
  )
}

/** What is set corner by corner or side by side right now, by the theme and
 *  the item. Kept outside the rows, since folding a group or switching to
 *  Color takes them off the page. Emptied when the editor closes. */
const separated = new Set<string>()

/** Whether an item shows its four parts on their own: by choice, or because
 *  they differ. Once they have differed they stay separate until they are
 *  joined with the link, also when the four are set to the same value. */
function useSeparate(id: string, alike: boolean): [boolean, (on: boolean) => void] {
  const [, redraw] = useState(0)
  useEffect(() => { if (!alike) separated.add(id) }, [id, alike])
  const set = (on: boolean): void => {
    if (on) separated.add(id)
    else separated.delete(id)
    redraw(n => n + 1)
  }
  return [!alike || separated.has(id), set]
}

/** The kinds of text whose advanced options were unfolded or folded with
 *  their link, by the theme and the kind. Kept outside the rows and emptied
 *  when the editor closes, as `separated` is. */
const advancedShown = new Map<string, boolean>()

/** Whether a kind of text shows its advanced options: as its link was last
 *  left, and before that link has been used, when the theme has set one of
 *  them, so that nothing that is set starts out of sight. */
function useAdvanced(id: string, hasSome: boolean): [boolean, (on: boolean) => void] {
  const [, redraw] = useState(0)
  const set = (on: boolean): void => { advancedShown.set(id, on); redraw(n => n + 1) }
  return [advancedShown.get(id) ?? hasSome, set]
}

/** The shape of one thing, an item of its group in the Style half of the
 *  editor (STYLE_GROUPS). One
 *  set of controls for all four corners, and under "Separate corners" a set for
 *  each, in the order CSS lists corners (top left, top right, bottom right,
 *  bottom left), the icons turned to the corner they set. The link sits
 *  under the last set and puts the corners back together. Every set has a
 *  reset of its own: for the whole shape while the corners are one, for its
 *  corner while they are separate. A reset changes values only: separate
 *  corners stay separate. */
function ShapeRows({ themeId, name, title, uses, draft }: { themeId: string; name: ShapedName; title: string; uses: string; draft: Draft }) {
  const v = cornersValue(themeId, name, draft)
  const [separate, setSeparate] = useSeparate(`${themeId} ${name} corners`, v.alike)
  const label = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightShaped(name)} onMouseLeave={() => highlightShaped(null)}>
      {title}
      {v.changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  // One set with its reset at its right, where every row of the editor has
  // its reset.
  const set = (corner: number | 'all') => {
    const i = corner === 'all' ? 0 : corner
    const what = corner === 'all' ? title : `${title}, ${CORNER_TITLES[CORNERS[i]].toLowerCase()} corner`
    const changed = corner === 'all' ? v.changed : v.changedCorners[i]
    return (
      // Keyed by its place, so the first set is the same one whether it
      // stands for all four corners or for the top left one.
      <div key={i} className="flex gap-2">
        <div className="flex-1 min-w-0">
          <CornerControls themeId={themeId} name={name} corner={corner} value={v.corners[i]} what={what} />
        </div>
        <div className="flex items-center h-6 shrink-0">
          <Tooltip content={RESET_TIP} side="left">
            <button
              type="button"
              disabled={!changed}
              onClick={() => { if (corner === 'all') resetShape(themeId, name); else resetCorner(themeId, name, CORNERS[i]) }}
              aria-label={`Reset ${what}`}
              className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
            >
              <RotateCcw size={11} />
            </button>
          </Tooltip>
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-2 py-1">
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content={uses} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{label}</Tooltip>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {separate ? [0, 1, 2, 3].map(set) : set('all')}
        <div className="flex items-center h-5">
          <button
            type="button"
            aria-expanded={separate}
            onClick={() => { if (separate) joinCorners(themeId, name); setSeparate(!separate) }}
            className="text-xs text-secondary hover:text-primary transition-colors"
          >
            {separate ? 'Join corners' : 'Separate corners'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** A side as a line with an arrow pointing at it. */
const SIDE_ICONS: Record<SideKey, typeof ArrowUpToLine> = { t: ArrowUpToLine, r: ArrowRightToLine, b: ArrowDownToLine, l: ArrowLeftToLine }

/** The border of one thing, an item beside its shape: how thick it is. One
 *  bar for all four sides, and under "Separate sides" a bar for each, in
 *  the order CSS lists sides (top, right, bottom, left), each with the icon
 *  of its side. It works the way the corners do: the link sits under the
 *  last bar and puts the sides back together, every bar has a reset of its
 *  own, and a reset changes values only. */
function BorderRows({ themeId, name, title, uses, draft }: { themeId: string; name: ShapedName; title: string; uses: string; draft: Draft }) {
  const v = borderValue(themeId, name, draft)
  const [separate, setSeparate] = useSeparate(`${themeId} ${name} sides`, v.alike)
  const label = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightShaped(name)} onMouseLeave={() => highlightShaped(null)}>
      {title}
      {v.changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  const bar = (side: number | 'all') => {
    const i = side === 'all' ? 0 : side
    const key = side === 'all' ? 'all' : SIDES[i]
    const what = side === 'all' ? title : `${title}, ${SIDE_TITLES[SIDES[i]].toLowerCase()} side`
    const changed = side === 'all' ? v.changed : v.changedSides[i]
    const Icon = SIDE_ICONS[SIDES[i]]
    return (
      <div key={i} className="flex gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          {side !== 'all' && (
            <Tooltip content={SIDE_TITLES[SIDES[i]]} side="left" triggerClassName="flex shrink-0">
              <span className="w-4 flex justify-center text-secondary"><Icon size={13} /></span>
            </Tooltip>
          )}
          <div className="flex-1 min-w-0">
            <ValueBar label="Thickness px" min={borderMin(name)} max={borderMax(name)} step={1} value={v.sides[i]} onChange={n => setBorder(themeId, name, key, Math.round(n))} tooltip="How thick the outline is, in pixels" />
          </div>
        </div>
        <div className="flex items-center h-6 shrink-0">
          <Tooltip content={RESET_TIP} side="left">
            <button
              type="button"
              disabled={!changed}
              onClick={() => resetBorder(themeId, name, key)}
              aria-label={`Reset ${what}`}
              className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
            >
              <RotateCcw size={11} />
            </button>
          </Tooltip>
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-2 py-1">
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content={uses} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{label}</Tooltip>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {separate ? [0, 1, 2, 3].map(bar) : bar('all')}
        <div className="flex items-center h-5">
          <button
            type="button"
            aria-expanded={separate}
            onClick={() => { if (separate) joinSides(themeId, name); setSeparate(!separate) }}
            className="text-xs text-secondary hover:text-primary transition-colors"
          >
            {separate ? 'Join sides' : 'Separate sides'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Each mark of a checked box as a small drawing of that box. */
const MARK_ICONS: Record<CheckMark, ReactNode> = {
  check: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="2" width="12" height="12" rx="2.5" /><path d="m5.2 8.2 2 2 3.6-4.2" /></svg>,
  fill: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><rect x="2" y="2" width="12" height="12" rx="2.5" /><rect x="5" y="5" width="6" height="6" rx="1" fill="currentColor" stroke="none" /></svg>,
  cross: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden><rect x="2" y="2" width="12" height="12" rx="2.5" /><path d="m5.6 5.6 4.8 4.8M10.4 5.6l-4.8 4.8" /></svg>,
  dot: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><rect x="2" y="2" width="12" height="12" rx="2.5" /><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" /></svg>,
}
const MARK_OPTIONS: { value: CheckMark; label: string; tooltip: string; icon: ReactNode }[] = [
  { value: 'check', label: 'Check', tooltip: 'Check: a check mark on the filled box', icon: MARK_ICONS.check },
  { value: 'fill', label: 'Fill', tooltip: 'Fill: a block inside the empty box, with the same corners', icon: MARK_ICONS.fill },
  { value: 'cross', label: 'Cross', tooltip: 'Cross: an x on the filled box', icon: MARK_ICONS.cross },
  { value: 'dot', label: 'Dot', tooltip: 'Dot: a dot on the filled box', icon: MARK_ICONS.dot },
]

/** What each kind of text is, as its row's tooltip says it. A kind can have
 *  a `hint` under its name, which then has a tooltip of its own (`why`: one
 *  entry a paragraph). */
const FONT_ROWS: Record<FontKind, { title: string; uses: string; hint?: string; why?: string[] }> = {
  heading: { title: 'Headings', uses: 'Titles of pages, dialogs, and sections, and the small uppercase labels above a group of fields' },
  body: { title: 'Body', uses: 'All other text, such as labels, buttons, lists, and help' },
  data: {
    title: 'Data',
    uses: 'Items that show values, such as dates, timecodes, file names, and IDs',
    hint: 'Monospaced font recommended',
    why: [
      'In monospaced fonts, each character has the same width, so they are in line when shown across multiple lines, like a code editor.',
      'Numeric values across the app, like times, dates, and colors',
      'A variable font with a MONO axis picked for Data has that automatically applied.',
    ],
  },
  input: { title: 'Inputs', uses: 'Text typed into a field or picked from a list' },
  tag: { title: 'Tags', uses: 'The small labels in a box of their own, such as Type and topics tags, YouTube and Twitch tags, and badges' },
}

/** The fonts that come with the app, which lead the list of fonts. */
const APP_FONTS = BUNDLED_FONTS.map(family => ({ value: family, label: family === APP_FONT ? `${family} (default)` : family }))

/** The axes of a variable font that have a common name. One without is
 *  called by its tag, as the font has it. */
const AXIS_NAMES: Record<string, string> = { wdth: 'width', slnt: 'slant', ital: 'italic', opsz: 'optical size', MONO: 'monospace', CASL: 'casual', CRSV: 'cursive', GRAD: 'grade', SOFT: 'softness', WONK: 'wonky' }
const axisName = (tag: string): string => AXIS_NAMES[tag] ?? tag
const axisLabel = (tag: string): string => { const name = AXIS_NAMES[tag]; return name ? name[0].toUpperCase() + name.slice(1) : tag }

/** What an axis does, for the tooltip of its bar. */
const AXIS_TIPS: Record<string, string> = {
  wdth: 'How wide the letters are, in percent of the font\u2019s normal width. Adjust at your own risk; many items rely on typical sizes for proper layout.',
  opsz: 'The size the letter shapes are made for, in points: sturdier at a low value, finer at a high one',
  MONO: 'From letters of their own width (0) to every letter the same width (1)',
  CASL: 'From plain letter shapes (0) to casual ones (1)',
  CRSV: 'Cursive letter shapes: never at 0, always at 1, and at 0.5 only in italic text',
  GRAD: 'How heavy the letters are without changing how wide they are',
  SOFT: 'How soft the corners of the letters are',
  WONK: 'Whether the letters lean the old-fashioned way: 0 never, 1 always',
}

/** How finely an axis is set: by what its range allows. */
const axisStep = (axis: FontAxis): number => { const span = axis.max - axis.min; return span <= 2 ? 0.01 : span <= 20 ? 0.1 : span <= 200 ? 0.5 : 1 }

/** What is known about a font, as the lines of the note beside its picker:
 *  where it comes from, its weights or its weight range, the other things a
 *  variable font can vary, whether it has italics and whether it is
 *  monospaced. A family installed as fixed styles and as a variable font
 *  both is drawn as the fixed styles (src/shared/fontInfo.ts), and the note
 *  says so. All of it is read from the font's files (lib/fontInfo.ts);
 *  nothing can be said about a font that is not installed. */
function fontFacts(family: string, info: FontInfo | null, installed: InstalledFonts): string[] {
  const bundled = BUNDLED_FONTS.includes(family)
  if (!bundled && !installed.loaded) return ['The list of installed fonts has not loaded yet.']
  if (!bundled && !installed.faces[family]) return ['Not installed on this computer. Nothing more is known about it. The default font is drawn in its place.']
  const source = bundled ? 'Comes with the app.' : 'Installed on this computer.'
  if (!info) return [source, 'Its font files could not be read.']
  const lightest = info.weights[0], heaviest = info.weights[info.weights.length - 1]
  return [
    source,
    info.variable ? `Variable font: any weight from ${lightest} to ${heaviest}.`
      : info.weights.length > 1 ? `Weights: ${info.weights.join(', ')}.${info.mixed ? '' : ' Not a variable font.'}`
        : `One weight (${lightest}).${info.mixed ? '' : ' Not a variable font.'}`,
    ...(info.mixed ? ['A variable font of this name is installed too. It is not used while the fixed styles are installed.'] : []),
    ...(info.axes.length ? [`It can also vary in: ${info.axes.map(axis => axisName(axis.tag)).join(', ')}.`] : []),
    info.italic ? 'Has italic styles.' : 'No italic styles.',
    info.axes.some(axis => axis.tag === 'MONO') ? 'Has a monospaced form, which Data uses.' : info.monospace ? 'Monospaced: every letter is the same width.' : 'Not monospaced.',
  ]
}

/** One kind of text: its font (the ones installed on this computer, the
 *  app's own first), how large it is drawn, how heavy and how widely
 *  spaced. A font the theme names that is not installed here stays in the
 *  list, marked, and the app's font is drawn in its place.
 *
 *  The weight bar offers what the font has, read from its files: the
 *  weights of a static family, to which the bar snaps, or the range of a
 *  variable font. A font with one weight has nothing to choose. For a font
 *  that is not installed nothing is known, so every weight is offered and
 *  the browser draws the nearest.
 *
 *  The advanced options are the other axes a variable font has: a bar for
 *  each, from one end of the axis to the other, with its tick where the
 *  font stands by itself (for data, the even-width end of a font that has
 *  that axis). They unfold with a link under the last bar, as the corners
 *  and the sides of a shape do, and start unfolded for a kind whose theme
 *  has set one. A font with no other axis keeps the link, switched off, and
 *  its tooltip says why. */
function FontRow({ themeId, kind, draft }: { themeId: string; kind: FontKind; draft: Draft }) {
  const installed = useInstalledFonts()
  const v = fontValue(themeId, kind, draft)
  const info = useFontInfo(v.family)
  const own = kindAxes(kind, v.family)
  const axes = (info?.axes ?? []).filter(axis => !OWN_AXES.includes(axis.tag))
  const [advanced, setAdvanced] = useAdvanced(`${themeId} ${kind}`, Object.keys(v.axes).length > 0)
  const unfolded = advanced && axes.length > 0
  const { title, uses, hint, why } = FONT_ROWS[kind]
  const weights = info?.weights ?? [FONT_WEIGHT.min, FONT_WEIGHT.max]
  const lightest = Math.max(FONT_WEIGHT.min, weights[0]), heaviest = Math.min(FONT_WEIGHT.max, weights[weights.length - 1])
  const oneWeight = lightest >= heaviest
  const weightStep = info?.variable ? 10 : weights.every(w => w % 100 === 0) ? 100 : 10
  return (
    <div className="flex gap-2 py-1">
      <div className="w-[84px] shrink-0 flex flex-col">
        <div className="flex items-center h-6">
          <Tooltip content={uses} side="left">
            <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightFont(kind)} onMouseLeave={() => highlightFont(null)}>
              {title}
              {v.changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
            </span>
          </Tooltip>
        </div>
        {hint && (
          <Tooltip side="left" maxWidth="max-w-[260px]" content={<span className="flex flex-col gap-1.5">{why?.map(line => <span key={line}>{line}</span>)}</span>}>
            <p className="text-[10px] leading-tight text-secondary cursor-default">{hint}</p>
          </Tooltip>
        )}
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <FontPicker aria-label={`${title} font family`} value={v.family} onChange={family => setFont(themeId, kind, family)} fonts={installed.families} known={installed.loaded} pinned={APP_FONTS} />
        <ValueBar
          label="Size %"
          min={FONT_SIZE.min}
          max={FONT_SIZE.max}
          step={1}
          value={v.size}
          defaultValue={FONT_SIZE.default}
          onChange={size => setFontNumber(themeId, kind, 'size', size)}
          tooltip="How large this text is drawn, in percent. At 100 it matches the size of the default font, whichever font is picked."
        />
        <ValueBar
          label="Weight"
          min={oneWeight ? FONT_WEIGHT.min : lightest}
          max={oneWeight ? FONT_WEIGHT.max : heaviest}
          step={weightStep}
          value={v.weight}
          defaultValue={FONT_WEIGHT.default}
          disabled={oneWeight}
          onChange={weight => setFontNumber(themeId, kind, 'weight', nearestWeight(info, weight))}
          tooltip={oneWeight
            ? 'This font has one weight.'
            : `How heavy the regular text of this kind is. ${info?.variable ? `This font's weight ranges from ${lightest} to ${heaviest}.` : info ? `This font has the weights ${weights.join(', ')}.` : ''}`}
        />
        <ValueBar
          label="Spacing px"
          min={FONT_SPACING.min}
          max={FONT_SPACING.max}
          step={FONT_SPACING.step}
          value={v.spacing}
          defaultValue={FONT_SPACING.default}
          onChange={spacing => setFontNumber(themeId, kind, 'spacing', spacing)}
          tooltip="Space added between the letters, in pixels. Adjust at your own risk; many items rely on typical sizes for proper layout."
        />
        {unfolded && axes.map(axis => {
          const plain = own[axis.tag] ?? axis.default
          return (
            <ValueBar
              key={axis.tag}
              label={axisLabel(axis.tag)}
              min={axis.min}
              max={axis.max}
              step={axisStep(axis)}
              value={Math.min(axis.max, Math.max(axis.min, v.axes[axis.tag] ?? plain))}
              defaultValue={plain}
              onChange={value => setFontAxis(themeId, kind, axis.tag, value, plain)}
              tooltip={AXIS_TIPS[axis.tag] ?? `The font\u2019s own setting \u201c${axis.tag}\u201d`}
            />
          )
        })}
        <div className="flex items-center h-5">
          <Tooltip
            side="left"
            maxWidth="max-w-[240px]"
            content={axes.length
              ? 'More settings of this font, such as its width or how casual it is. Each font has its own.'
              : info || BUNDLED_FONTS.includes(v.family) ? 'This font has nothing more to set.' : 'Nothing more is known about this font.'}
          >
            <button
              type="button"
              disabled={!axes.length}
              aria-expanded={unfolded}
              onClick={() => setAdvanced(!advanced)}
              className="text-xs text-secondary hover:text-primary transition-colors disabled:dim-25 disabled:pointer-events-none"
            >
              {unfolded ? 'Hide advanced options' : 'Advanced options'}
            </button>
          </Tooltip>
        </div>
      </div>
      <div className="flex items-center gap-0.5 h-6 shrink-0">
        <Tooltip
          maxWidth="max-w-[250px]"
          content={
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-primary">{v.family}</span>
              {fontFacts(v.family, info, installed).map(line => <span key={line}>{line}</span>)}
            </span>
          }
        >
          <span className="p-1 text-secondary cursor-default" role="img" aria-label={`About ${v.family}`}><Info size={11} /></span>
        </Tooltip>
        <Tooltip content={RESET_TIP}>
          <button
            type="button"
            disabled={!v.changed}
            onClick={() => resetFont(themeId, kind)}
            aria-label={`Reset the ${title} font`}
            className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
          >
            <RotateCcw size={11} />
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

/** The fonts of a theme: a row for each kind of text. */
function FontRows({ themeId, draft }: { themeId: string; draft: Draft }) {
  return <>{FONT_KINDS.map(kind => <FontRow key={kind} themeId={themeId} kind={kind} draft={draft} />)}</>
}

/** The mark of a checked box, an item of the Checkboxes group beside its
 *  shape and its border: a radio of the four marks, with its reset. */
function MarkRows({ themeId, draft }: { themeId: string; draft: Draft }) {
  const v = markValue(themeId, draft)
  const label = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightShaped('checkbox')} onMouseLeave={() => highlightShaped(null)}>
      Check mark
      {v.changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  return (
    <div className="flex gap-2 py-1">
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content="The mark shown in a checked box" side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{label}</Tooltip>
      </div>
      <div className="flex-1 min-w-0">
        <SegmentedRadio aria-label="Check mark" iconOnly value={v.mark} onChange={mark => setMark(themeId, mark)} options={MARK_OPTIONS} />
      </div>
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content={RESET_TIP} side="left">
          <button
            type="button"
            disabled={!v.changed}
            onClick={() => resetMark(themeId)}
            aria-label="Reset Check mark"
            className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
          >
            <RotateCcw size={11} />
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

/** One kind of button: Solid or Glass, then its color, and for Glass the
 *  opacity of its fill. */
function ButtonRows({ themeId, kind, draft, warning }: { themeId: string; kind: ButtonKind; draft: Draft; warning: RowWarning }) {
  const v = buttonValue(themeId, kind, draft)
  const title = tokenTitle(kind)
  const what = `${title} button`
  return (
    <PickRows
      themeId={themeId}
      draft={draft}
      title={title}
      what={what}
      uses={BUTTON_USES[kind]}
      changed={BUTTON_KEYS.some(key => v.changed[key])}
      onName={over => highlightButtons(over ? kind : null)}
      lead={<Select size="dense" value={v.look} onChange={e => setButton(themeId, kind, 'look', e.target.value)} options={LOOK_OPTIONS} aria-label={`${what}, style`} wrapperClassName="w-[74px] shrink-0" />}
      ramp={v.ramp}
      shade={v.shade}
      onRamp={ramp => setButton(themeId, kind, 'ramp', ramp)}
      onShade={shade => setButton(themeId, kind, 'shade', shade)}
      onReset={() => resetButton(themeId, kind)}
      amount={{ value: v.opacity, onChange: opacity => setButton(themeId, kind, 'opacity', opacity), tooltip: "How much of the fill color a Glass button has", off: v.look !== 'glass' }}
      warning={<ContrastWarning themeId={themeId} draft={draft} id={{ kind: 'button', name: kind }} title={title} what={`The label of the ${what}`} warning={warning} />}
    />
  )
}

/** Marks every canvas grid on screen while the grid's name is hovered. */
function highlightGrid(on: boolean): void {
  clearMarks()
  if (on) setMarks(canvasGrids().map(el => ({ el })), true)
}

/** Each pattern of the canvas grid as a small drawing of it. */
const PATTERN_ICONS: Record<GridPattern, ReactNode> = {
  none: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden><circle cx="8" cy="8" r="5.5" /><path d="M4.2 11.8 11.8 4.2" /></svg>,
  lines: <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden><path d="M5.5 2v12M10.5 2v12M2 5.5h12M2 10.5h12" /></svg>,
  dots: <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>{[3, 8, 13].flatMap(y => [3, 8, 13].map(x => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.3" />))}</svg>,
  hex: <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>{[[3, 3.7], [8, 3.7], [13, 3.7], [5.5, 8], [10.5, 8], [3, 12.3], [8, 12.3], [13, 12.3]].map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.3" />)}</svg>,
}
const PATTERN_OPTIONS: { value: GridPattern; label: string; tooltip: string; icon: ReactNode }[] = [
  { value: 'none', label: 'No grid', tooltip: 'No grid', icon: PATTERN_ICONS.none },
  { value: 'lines', label: 'Grid lines', tooltip: 'Grid lines', icon: PATTERN_ICONS.lines },
  { value: 'dots', label: 'Dots in a grid', tooltip: 'Dots in a grid', icon: PATTERN_ICONS.dots },
  { value: 'hex', label: 'Dots in a hex pattern', tooltip: 'Dots in a hex pattern', icon: PATTERN_ICONS.hex },
]
/** The canvas grid, the one item of its group in the Style half: which
 *  pattern it is, or none, how far apart its parts are, how thick they
 *  are, and how strong it is. It has no color of its own: it is drawn in
 *  the color of the lines, set with the overlay in the Color half. With
 *  no pattern there is nothing to set, and the three bars stay in their
 *  place, switched off, under the switch that turns the grid on.
 *
 *  The thickness bar ends at half of the spacing and shows the value that
 *  was set held to that (themeGrid.ts): it follows a spacing that is
 *  dragged down, and comes back up with it as far as the set value. At a
 *  spacing of 2 px there is nothing to choose, and the bar is off. */
function GridRows({ themeId, draft }: { themeId: string; draft: Draft }) {
  const v = gridValue(themeId, draft)
  const off = v.pattern === 'none'
  const changed = GRID_KEYS.some(key => v.changed[key])
  const thickest = thicknessMax(v.spacing)
  const label = (
    <span className="w-[84px] shrink-0 truncate text-xs text-primary" onMouseEnter={() => highlightGrid(true)} onMouseLeave={() => highlightGrid(false)}>
      Pattern
      {changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
    </span>
  )
  return (
    <div className="flex gap-2 py-1">
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content="The pattern on the background of the thumbnail editor and the Player. Its color is the Line color, in Color, under Overlays." side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{label}</Tooltip>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <SegmentedRadio
          aria-label="Canvas grid pattern"
          iconOnly
          value={v.pattern}
          onChange={pattern => setGrid(themeId, 'pattern', pattern)}
          options={PATTERN_OPTIONS}
        />
        <ValueBar
          label="Spacing px"
          min={GRID_SPACING.min}
          max={GRID_SPACING.max}
          step={GRID_SPACING.step}
          value={v.spacing}
          onChange={spacing => setGrid(themeId, 'spacing', spacing)}
          disabled={off}
          tooltip="The distance between lines, or between the centers of dots, in pixels"
        />
        {/* A bar needs two ends, so at a spacing of 2 px it keeps a second
            one. A step that changes nothing on the bar (a key press at its
            end) leaves the value that was set alone. */}
        <ValueBar
          label="Thickness px"
          min={GRID_THICKNESS.min}
          max={Math.max(GRID_THICKNESS.min + 1, thickest)}
          step={1}
          value={v.held}
          onChange={thickness => { if (thickness !== v.held) setGrid(themeId, 'thickness', thickness) }}
          disabled={off || thickest <= GRID_THICKNESS.min}
          tooltip="How thick the lines are, or how large the dots, in pixels"
        />
        <ValueBar
          label="Opacity %"
          min={GRID_OPACITY.min * 100}
          max={GRID_OPACITY.max * 100}
          step={1}
          value={Math.round(v.opacity * 100)}
          onChange={percent => setGrid(themeId, 'opacity', percent / 100)}
          disabled={off}
          tooltip="How strong the grid pattern is"
        />
      </div>
      <div className="flex items-center h-6 shrink-0">
        <Tooltip content={RESET_TIP} side="left">
          <button
            type="button"
            disabled={!changed}
            onClick={() => resetGrid(themeId)}
            aria-label="Reset the canvas grid"
            className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors disabled:dim-25 disabled:hover:text-secondary"
          >
            <RotateCcw size={11} />
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

/** The groups of the Style half, one per thing a theme gives a shape, in
 *  the order of SHAPED: its name, and what its Shape and its Border reach. */
const STYLE_GROUPS: Record<ShapedName, { title: string; shape: string; border: string }> = {
  button: {
    title: 'Buttons',
    shape: 'The corners of buttons and toggle buttons. A switch (radio buttons) takes them at its ends.',
    border: 'The outline of Glass buttons and of toggled-off buttons',
  },
  input: {
    title: 'Inputs',
    shape: 'The corners of input-type controls, such as text fields, dropdowns, number fields, and value bars',
    border: 'The outline of input-type controls. A thicker border takes its room from the padding, so an input keeps its size.',
  },
  checkbox: {
    title: 'Checkboxes',
    shape: 'The corners of checkboxes',
    border: 'The outline of checkboxes',
  },
  tag: {
    title: 'Tags',
    shape: 'The corners of Type and topic tags',
    border: 'The outline of Type and topic tags',
  },
  chip: {
    title: 'Other tags',
    shape: 'The corners of tags other than Type and topic tags, such as YouTube and Twitch tags, the fields of a template, and badges',
    border: 'The outline of tags other than Type and topic tags, such as YouTube and Twitch tags, the fields of a template, and badges',
  },
  card: {
    title: 'Cards',
    shape: "The corners of boxes that sit on a page, usually containing other components",
    border: 'The outline of boxes that sit on a page, usually containing other components',
  },
  note: {
    title: 'Status notes',
    shape: 'The corners of status notes, such as a warning, an error, or a tip',
    border: 'The outline of status notes, such as a warning, an error, or a tip',
  },
  dialog: {
    title: 'Dialogs',
    shape: 'The corners of dialogs',
    border: 'The outline of dialogs',
  },
  menu: {
    title: 'Menus and tooltips',
    shape: 'The corners of menus, dropdown lists, popovers, and tooltips',
    border: 'The outline of menus, dropdown lists, popovers, and tooltips',
  },
}

/** What a ramp's three colors are called in the editor. */
const RAMP_LABELS: Record<string, string> = { from: 'lightest', mid: 'middle', to: 'darkest' }

/** A color ramp: a strip of its eleven shades that unfolds into the three
 *  colors they are worked out from. */
function Family({ themeId, name, tokens, draft }: { themeId: string; name: string; tokens: ThemeToken[]; draft: Draft }) {
  const [open, setOpen] = useState(false)
  const changed = tokens.some(t => tokenValue(themeId, t, draft).changed)
  // The strip: every shade with its name, for the preview and its tooltips.
  const strip = Object.entries(rampShades(themeId, name, draft)).map(([shade, hex]) => ({ shade, hex }))
  const toggle = (
    <button type="button" aria-expanded={open} className="flex items-center gap-2 text-left">
      <ChevronRight size={11} className={`shrink-0 text-secondary transition-transform ${open ? 'rotate-90' : ''}`} />
      <span className="w-[70px] shrink-0 truncate text-[11px] text-label">
        {tokenTitle(name)}
        {changed && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-1.5 align-middle" />}
      </span>
    </button>
  )
  return (
    <div className="flex flex-col">
      {/* The whole row opens the family, and outlines what is drawn with any
          shade of it while the pointer is on it. The swatches sit beside the
          toggle button, since each carries a tooltip of its own. */}
      <div
        onClick={() => setOpen(o => !o)}
        onMouseEnter={() => highlightUses(tokens[0], themeId)}
        onMouseLeave={() => highlightUses(null)}
        className="flex items-center gap-2 h-6 btn-shape hover-layer transition-colors cursor-pointer"
      >
        {RAMP_USES[name]
          ? <Tooltip content={RAMP_USES[name]} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{toggle}</Tooltip>
          : toggle}
        <span className="flex items-center gap-[3px]">
          {strip.map(({ shade, hex }) => (
            <Tooltip key={shade} side="top" content={<span>{tokenTitle(name)} {shade} <span className="font-mono">{hex}</span></span>}>
              <span className="block w-[14px] h-[14px] rounded-sm border border-line-strong" style={{ backgroundColor: hex }} />
            </Tooltip>
          ))}
        </span>
      </div>
      {open && (
        // The ramp as a gradient, lightest at the top: an arrow for each of
        // the three colors, pointing at its row, and a tick for every shade
        // the three produce. The bar runs through those shades exactly.
        // As in the thumbnail editor, the bar sits at the panel's edge and
        // the arrow track fills the margin beside it: the -ms-3 takes back
        // the panel body's px-3. Update it if that padding changes.
        <div className="pb-1 flex">
          <GradientSpine
            tooltip="The ramp's shades, from 50 to 950. Dark theme: 50 = lightest | 950 = darkest. Light theme: 50 = darkest | 950 = lightest."
            triggerClassName="w-2 -ms-3 shrink-0 self-stretch flex"
            barClassName="w-full border border-line-strong border-s-0"
            barStyle={{ backgroundImage: cssGradientPreview(strip.map(({ hex }, i) => ({ color: hex, pos: RAMP_POSITIONS[i] })), 'oklch', 180) }}
            stops={[{ key: 'from', pos: 0, row: 0 }, { key: 'mid', pos: 0.5, row: 1 }, { key: 'to', pos: 1, row: 2 }]}
            rowHeight={28}
            rowGap={0}
            marks={RAMP_POSITIONS.filter(p => p !== 0 && p !== 0.5 && p !== 1)}
          />
          <div className="flex-1 min-w-0 flex flex-col ps-1.5">
            {tokens.map(t => <TokenRow key={t.varName} themeId={themeId} token={t} label={RAMP_LABELS[t.label] ?? t.label} draft={draft} />)}
          </div>
        </div>
      )}
    </div>
  )
}

/** Which sections of the editor are open, kept between sessions. */
function loadOpen(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') ?? {} } catch { return {} }
}
/** Whether one of them is open, and the click that turns it over. */
function useOpen(id: string, defaultOpen: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(() => loadOpen()[id] ?? defaultOpen)
  const toggle = (): void => {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(OPEN_KEY, JSON.stringify({ ...loadOpen(), [id]: next })) } catch { /* the choice then lasts for this session only */ }
  }
  return [open, toggle]
}

/** The tag palette as one item of its tab: a row with all its colors that
 *  unfolds into a field for each. The row reads like a color ramp's. The
 *  palette stands apart from the theme's other colors (its own section of
 *  the theme file). A tag color is one color: its lighter and darker shades
 *  are worked out from it, so a tag never gets a ramp of mixed colors. */
function TagColors({ themeId, draft }: { themeId: string; draft: Draft }) {
  const [open, toggle] = useOpen('tag-colors', false)
  const colors = TAGS.map(token => ({ token, ...tokenValue(themeId, token, draft) }))
  return (
    <div className="flex flex-col py-1">
      <div onClick={toggle} className="flex items-center justify-between gap-2 h-6 btn-shape hover-layer transition-colors cursor-pointer">
        <Tooltip content="The colors Type tags can have, also the Player's markers and audio tracks (when in multi-track mode)" side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">
          <button type="button" aria-expanded={open} className="flex items-center gap-1.5 text-left text-xs text-primary whitespace-nowrap">
            <ChevronRight size={11} className={`shrink-0 text-secondary transition-transform ${open ? 'rotate-90' : ''}`} />
            Tags/Markers
            {colors.some(color => color.changed) && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot" />}
          </button>
        </Tooltip>
        <span className="flex items-center gap-[3px]">
          {colors.map(({ token, hex }) => (
            <Tooltip key={token.varName} side="top" content={<span>{tokenTitle(token.label)} <span className="font-mono">{hex}</span></span>}>
              <span className="block w-[9px] h-[14px] rounded-sm border border-line-strong" style={{ backgroundColor: hex }} />
            </Tooltip>
          ))}
        </span>
      </div>
      {open && colors.map(({ token }) => <TokenRow key={token.varName} themeId={themeId} token={token} label={token.label} draft={draft} />)}
    </div>
  )
}

/** One section of the editor: a title that opens and closes what is under
 *  it. `aside` sits at the right of the title row (the tag palette's
 *  swatches). `divided` draws a line above a section that holds another
 *  kind of thing than the one before it. `mark` puts the dot of something
 *  changed after the title, which is how a closed section shows it. */
function Section({ id, title, defaultOpen, divided, mark, tooltip, aside, children }: {
  id: string
  title: string
  defaultOpen: boolean
  divided?: boolean
  mark?: boolean
  tooltip?: string
  aside?: ReactNode
  children: ReactNode
}) {
  const [open, toggle] = useOpen(id, defaultOpen)
  const heading = (
    <button type="button" aria-expanded={open} className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-secondary group-hover/section:text-primary transition-colors">
      <ChevronRight size={11} className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
      {title}
      {mark && <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot ml-0.5" />}
    </button>
  )
  return (
    <section className={`flex flex-col gap-0.5 ${divided ? 'border-t border-line pt-2' : ''}`}>
      {/* The whole title row opens the section. What sits beside the title
          is outside the button, since it carries tooltips of its own. */}
      <div onClick={toggle} className="group/section flex items-center gap-2 pb-1 cursor-pointer">
        {tooltip
          ? <Tooltip content={tooltip} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{heading}</Tooltip>
          : heading}
        {aside && <span className="flex-1 min-w-0 flex items-center justify-end">{aside}</span>}
      </div>
      {open && children}
    </section>
  )
}

/** What draws with the ramps, one kind per tab. The tabs are equal in
 *  width, which is why the tag palette's is called Tags. */
const TABS = [
  { id: 'surfaces', title: 'Surfaces' },
  { id: 'overlays', title: 'Overlays' },
  { id: 'text', title: 'Text' },
  { id: 'buttons', title: 'Buttons' },
  { id: 'tags', title: 'Tags' },
] as const
type TabId = (typeof TABS)[number]['id']
const TAB_KEY = 'sm.themeEditor.tab'
/** The two halves of the editor: everything that is a color, and everything
 *  else a theme sets: the corners and the border of buttons, cards and so on. */
type SectionId = 'color' | 'style'
const SECTION_KEY = 'sm.themeEditor.section'
function loadSection(): SectionId {
  // 'shapes' is what the second half was kept as for a few hours of 2026-12-14.
  try { const kept = localStorage.getItem(SECTION_KEY); if (kept === 'style' || kept === 'shapes') return 'style' } catch { /* the colors then */ }
  return 'color'
}
/** Set once the button to the Elements page has been used: it then stops
 *  drawing attention to itself. */
const ELEMENTS_SEEN_KEY = 'sm.themeEditor.elementsSeen'

function loadTab(): TabId {
  try { const id = localStorage.getItem(TAB_KEY); if (TABS.some(tab => tab.id === id)) return id as TabId } catch { /* the first tab then */ }
  return 'surfaces'
}

export function ThemeEditorPanel({ onOpenElements }: {
  /** Goes to the Elements page, where every color can be seen in use. */
  onOpenElements: () => void
}) {
  const open = useThemeEditorOpen()
  const { config, updateConfig } = useStore()
  // The user's own themes are read here so the panel redraws when one is
  // saved, and for the list of themes to edit.
  const customThemes = useCustomThemes()
  const themeId = resolveThemeId(config.theme)
  const builtIn = isBuiltInTheme(themeId)
  const themeName = [...THEMES, ...customThemes].find(th => th.id === themeId)?.name ?? ''
  const draft = useDraft(themeId)
  const changes = draftSize(themeId, draft)

  const [pos, setPos] = useState(loadPos)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState(loadTab)
  const [section, setSection] = useState(loadSection)
  // The one contrast note that is open, by its row's key. It closes with
  // its tab: left open, it would come back by itself with the tab.
  const [warnOpen, setWarnOpen] = useState<{ key: string; jump: boolean } | null>(null)
  const showSection = (id: SectionId): void => {
    setWarnOpen(null)
    setSection(id)
    try { localStorage.setItem(SECTION_KEY, id) } catch { /* the choice then lasts for this session only */ }
  }
  const [elementsSeen, setElementsSeen] = useState(() => { try { return localStorage.getItem(ELEMENTS_SEEN_KEY) === '1' } catch { return true } })
  const openElements = (): void => {
    if (!elementsSeen) {
      setElementsSeen(true)
      try { localStorage.setItem(ELEMENTS_SEEN_KEY, '1') } catch { /* it then pulses again next time */ }
    }
    onOpenElements()
  }
  const showTab = (id: TabId): void => {
    setWarnOpen(null)
    setTab(id)
    try { localStorage.setItem(TAB_KEY, id) } catch { /* the choice then lasts for this session only */ }
  }
  // Reset asks first, the way Close does: the footer row is the question
  // meanwhile.
  const [confirmReset, setConfirmReset] = useState(false)
  // Saving under a name: the footer row is the name field meanwhile.
  const [naming, setNaming] = useState(false)
  // Closing with unsaved changes asks first: the header row is the question
  // meanwhile. Holds the ids of the themes that have unsaved changes.
  const [closeAsk, setCloseAsk] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  // How well the theme's text reads as it stands, for the marks on what
  // falls short (src/shared/themeContrast.ts). The saved themes are named
  // so that a save, which empties the draft into the file, counts as a
  // change too.
  const contrast = useMemo(() => (open ? themeContrast(contrastTheme(themeId, draft)) : null), [open, themeId, draft, customThemes])

  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t) }, [copied])
  useEffect(() => { if (!saved) return; const t = setTimeout(() => setSaved(false), 1500); return () => clearTimeout(t) }, [saved])
  // A question or a name field left open does not wait for the next time
  // the editor opens, or outlast the theme or the changes it was about.
  useEffect(() => { setNaming(false); setCloseAsk(null); setConfirmReset(false); setSaveError(null); setWarnOpen(null) }, [open, themeId])
  useEffect(() => { setCloseAsk(ask => (ask && themesWithDrafts().length === 0 ? null : ask)); setSaveError(null) }, [draft])
  useEffect(() => { if (!open) { highlightUses(null); separated.clear(); advancedShown.clear() } }, [open])
  useEffect(() => {
    if (!open) return
    // Brought into the window each time it opens: see fitPos.
    // A new size of the window also changes how high the panel can be, so
    // it is placed anew each time.
    const fit = (): void => setPos(p => fitPos(p))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open])

  if (!open || !contrast) return null

  // What falls short, text first, and what each row's mark needs.
  const short = shortRows(contrast)
  const rowWarning = (id: ContrastRowId): RowWarning => {
    const key = warnKey(id)
    return {
      row: id.kind === 'text' ? contrast.text[id.name] : contrast.buttons[id.name],
      open: warnOpen?.key === key,
      jump: warnOpen?.key === key && warnOpen.jump,
      onOpen: next => setWarnOpen(now => (next ? { key, jump: false } : now?.key === key ? null : now)),
    }
  }
  // The footer's count goes to the first of them: its half, its tab, and
  // its note, opened.
  const showFirstShort = (): void => {
    const first = short[0]
    if (!first) return
    showSection('color')
    showTab(first.kind === 'text' ? 'text' : 'buttons')
    setWarnOpen({ key: warnKey(first), jump: true })
  }
  const tabShort: Partial<Record<TabId, boolean>> = { text: short.some(id => id.kind === 'text'), buttons: short.some(id => id.kind === 'button') }

  // Which tabs hold a change of the draft, for the mark on the tab.
  const pickChanged = (name: string): boolean => { const changed = surfaceValue(themeId, name, draft).changed; return SURFACE_KEYS.some(key => changed[key]) }
  const tabChanged: Record<TabId, boolean> = {
    surfaces: SURFACE_TAB_NAMES.some(pickChanged),
    overlays: OVERLAY_PARTS.some(part => { const changed = overlayValue(themeId, part, draft).changed; return OVERLAY_KEYS.some(key => changed[key]) }),
    text: TEXT_NAMES.some(pickChanged),
    buttons: BUTTON_KINDS.some(kind => { const changed = buttonValue(themeId, kind, draft).changed; return BUTTON_KEYS.some(key => changed[key]) }),
    tags: pickChanged(CHIP) || TAGS.some(token => tokenValue(themeId, token, draft).changed),
  }

  // Which half holds a change of the draft, for the mark on its segment. A
  // shape's values are kept under names of their own (`--h-`, editor.ts).
  const styleChanged = Object.keys(draft).some(key => key.startsWith('--h-'))
  const colorsChanged = Object.keys(draft).some(key => !key.startsWith('--h-'))

  const onHeaderDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('button, select')) return
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onHeaderMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return
    setPos(fitPos({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }))
  }
  const onHeaderUp = (): void => {
    if (!drag.current) return
    drag.current = null
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)) } catch { /* the spot is only a convenience */ }
  }

  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(exportThemeFile(themeId)); setCopied(true) } catch { /* nothing to show: the button stays as it is */ }
  }

  // Closing clears every theme's unsaved changes, so it asks when there
  // are any. A theme switched away from in the editor keeps its changes
  // until then, which is why another theme than the one shown can have some.
  const requestClose = (): void => {
    const pending = themesWithDrafts()
    if (pending.length === 0) setThemeEditorOpen(false)
    else setCloseAsk(pending)
  }
  const closeAndClear = (): void => {
    clearAllDrafts()
    setCloseAsk(null)
    setThemeEditorOpen(false)
  }
  const elsewhere = (closeAsk ?? []).filter(id => id !== themeId).map(id => [...THEMES, ...customThemes].find(th => th.id === id)?.name ?? id)
  const closeQuestion = closeAsk && !closeAsk.includes(themeId) && elsewhere.length ? `Unsaved changes in ${elsewhere.join(', ')}` : 'Unsaved changes'

  // Save writes a theme of the user's own into its file. Save as asks for a
  // name and makes a new theme, and is the only one of the two that works
  // on a built-in theme, which cannot be changed.
  const saveHere = async (): Promise<void> => {
    setSaveError(null)
    const result = await saveTheme(themeId)
    if (result.ok) setSaved(true)
    else setSaveError(result.error)
  }
  const saveUnderName = async (name: string): Promise<string | void> => {
    const result = await saveThemeAs(themeId, name)
    if (!result.ok) return result.error
    // The new theme is the app's theme from here on, which also moves the
    // list above and the picker in Settings to it.
    await updateConfig({ theme: result.id })
  }
  // The name a copy is offered: the theme's name and "Copy", with a number
  // once that is taken, so the field never opens on a name that would
  // save over another theme.
  const taken = new Set([...RESERVED_THEME_NAMES, ...customThemes.map(th => th.name)].map(n => n.toLowerCase()))
  let copyName = `${themeName} - Copy`
  for (let n = 2; taken.has(copyName.toLowerCase()); n++) copyName = `${themeName} - Copy ${n}`

  return ReactDOM.createPortal(
    <div
      data-theme-editor
      // A color field's picker opens beside this panel, not on it: a
      // ramp's other colors are the next thing to pick (ui/ColorField).
      data-popup-avoid
      style={{ position: 'fixed', left: pos.x, top: pos.y, width: PANEL_W, ...heightsAt(pos.y), zIndex: 9000 }}
      className="flex flex-col bg-panel border-line-strong dialog-shape shadow-2xl shadow-black/50 text-primary"
    >
      <div
        onPointerDown={onHeaderDown}
        onPointerMove={onHeaderMove}
        onPointerUp={onHeaderUp}
        className="flex flex-col gap-1.5 pl-3 pr-1.5 pt-1.5 pb-2.5 border-b border-line cursor-move select-none"
      >
        <div className="flex items-center gap-2">
          <Palette size={14} className="text-strong shrink-0" />
          {closeAsk ? (
            <>
              {/* Closing with unsaved changes: the row asks, with the answer
                  that closes where the close button was. */}
              <TruncatedText text={closeQuestion} side="bottom" className="truncate font-heading text-sm font-semibold" triggerClassName="flex-1 min-w-0" />
              <Tooltip content="Never mind, don't close." side="bottom">
                <button
                  type="button"
                  onClick={() => setCloseAsk(null)}
                  aria-label="Never mind, don't close"
                  className="p-1.5 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
                >
                  <Undo2 size={14} />
                </button>
              </Tooltip>
              <Tooltip content="Yes, close and clear the changes." side="bottom">
                <button
                  type="button"
                  onClick={closeAndClear}
                  aria-label="Yes, close and clear the changes"
                  className="p-1.5 btn-shape text-danger-400 hover:text-danger-300 hover-layer transition-colors"
                >
                  <X size={14} />
                </button>
              </Tooltip>
            </>
          ) : (
            <>
              <span className="font-heading text-sm font-semibold mr-auto">Theme editor</span>
              {/* The Elements page shows every piece of the UI at once, which is
                  where a theme is best judged. Until the button has been used once
                  it pulses three times each time the editor opens (index.css). */}
              <Tooltip content="Go to the Elements page, which shows a variety of elements for reference." side="bottom">
                <button
                  type="button"
                  onClick={openElements}
                  aria-label="Go to the Elements page"
                  className={`p-1.5 btn-shape text-secondary hover:text-primary hover-layer transition-colors ${elementsSeen ? '' : 'elements-attention'}`}
                >
                  <LayoutGrid size={14} />
                </button>
              </Tooltip>
              <Tooltip content="Close" side="bottom">
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="Close the theme editor"
                  className="p-1.5 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
                >
                  <X size={14} />
                </button>
              </Tooltip>
            </>
          )}
        </div>
        {/* The theme the editor works on, in a row of its own: a theme of
            the user's own can have a name as long as the panel is wide. The
            row stays while the row above asks its question. Its right edge
            lines up with the rows below (the header's own right padding is
            the smaller one its icon buttons need). */}
        <Select size="dense" value={themeId} onChange={e => { void updateConfig({ theme: e.target.value }) }} options={[...THEMES, ...customThemes].map(th => ({ value: th.id, label: th.name }))} aria-label="Theme to edit" wrapperClassName="mr-1.5 min-w-0" />
      </div>

      {/* The editor has two halves: what is a color, and everything else a
          theme sets. The switch stays put above the list while it scrolls;
          a half with a change in the draft carries the mark. */}
      <div className="px-3 pt-2">
        <SegmentedRadio
          aria-label="What to edit"
          value={section}
          onChange={showSection}
          options={[
            { value: 'color', label: 'Color', tooltip: 'The theme\'s colors', mark: colorsChanged, warn: short.length > 0 },
            { value: 'style', label: 'Style', tooltip: 'The theme\'s shapes and designs', mark: styleChanged },
          ]}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-3">
        {/* One group per thing a theme gives a shape: its corners, and its
            border. The first is open, the rest show as a list of names. */}
        {section === 'style' && SHAPED.map((name, i) => {
          const { title, shape, border } = STYLE_GROUPS[name]
          return (
            <Section key={name} id={`style-${name}s`} title={title} defaultOpen={i === 0} divided={i > 0} mark={cornersValue(themeId, name, draft).changed || borderValue(themeId, name, draft).changed || (name === 'checkbox' && markValue(themeId, draft).changed)}>
              <PickList>
                <ShapeRows themeId={themeId} name={name} title="Shape" uses={shape} draft={draft} />
                <BorderRows themeId={themeId} name={name} title="Border" uses={border} draft={draft} />
                {name === 'checkbox' && <MarkRows themeId={themeId} draft={draft} />}
              </PickList>
            </Section>
          )
        })}
        {section === 'style' && (
          <Section id="style-fonts" title="Fonts" defaultOpen={false} divided mark={FONT_KINDS.some(kind => fontValue(themeId, kind, draft).changed)}>
            <PickList>
              <FontRows themeId={themeId} draft={draft} />
            </PickList>
          </Section>
        )}
        {/* The canvas grid's pattern. Its color and opacity are with the
            overlay, in the Color half. */}
        {section === 'style' && (
          <Section id="style-grid" title="Canvas grid" defaultOpen={false} divided mark={GRID_KEYS.some(key => gridValue(themeId, draft).changed[key])}>
            <PickList>
              <GridRows themeId={themeId} draft={draft} />
            </PickList>
          </Section>
        )}
        {section === 'color' && <>
          {/* The ramps first: they are the theme's colors, and what is most
              likely to be changed. Everything under them picks from them. The
              families most of the app is drawn in lead (the neutrals of the
              surfaces, the text shades, the accent), then the color ramps,
              which are named by what they are for. */}
          <Section id="ramps" title="Color ramps" defaultOpen>
            {FAMILIES.filter(f => BASE_FAMILIES.includes(f.name)).sort((a, b) => BASE_FAMILIES.indexOf(a.name) - BASE_FAMILIES.indexOf(b.name)).map(f => <Family key={f.name} themeId={themeId} name={f.name} tokens={f.tokens} draft={draft} />)}
            <div className="border-t border-line my-1.5" />
            {FAMILIES.filter(f => !BASE_FAMILIES.includes(f.name)).map(f => <Family key={f.name} themeId={themeId} name={f.name} tokens={f.tokens} draft={draft} />)}
          </Section>
          {/* What draws with the ramps, one kind per tab, so the ramps stay in
              reach above while a kind is being set. The tabs stay at the top
              of the list while it scrolls. A tab with a change in the draft
              carries the mark a changed row has. */}
          <div className="flex flex-col border-t border-line">
            <div className="sticky top-0 z-10 -mx-3 px-3 py-2 bg-panel">
              <SegmentedRadio
                tabs
                aria-label="What draws with the ramps"
                value={tab}
                onChange={showTab}
                options={TABS.map(({ id, title }) => ({ value: id, label: title, mark: tabChanged[id], warn: tabShort[id] }))}
              />
            </div>
            {tab === 'surfaces' && <PickList>{SURFACE_TAB_NAMES.map(name => <NamedRows key={name} themeId={themeId} name={name} draft={draft} />)}</PickList>}
            {/* The lines, the hover tint and the canvas grid, each a shade of
                a ramp and an opacity (themeOverlay.ts). */}
            {tab === 'overlays' && (
              <PickList>
                <OverlayRows themeId={themeId} part="line" draft={draft} />
                <OverlayRows themeId={themeId} part="hover" draft={draft} />
              </PickList>
            )}
            {/* A strength that is read carries a mark when it is hard to read;
                Faint is for marks and is not judged. */}
            {tab === 'text' && <PickList>{TEXT_NAMES.map(name => <NamedRows key={name} themeId={themeId} name={name} draft={draft} warning={(JUDGED_TEXT as readonly string[]).includes(name) ? rowWarning({ kind: 'text', name }) : undefined} />)}</PickList>}
            {/* A kind of button takes one shade of a ramp as its color; the text,
                the outline and the hover follow from that (themeButtons.ts). */}
            {tab === 'buttons' && <PickList>{BUTTON_KINDS.map(kind => <ButtonRows key={kind} themeId={themeId} kind={kind} draft={draft} warning={rowWarning({ kind: 'button', name: kind })} />)}</PickList>}
            {/* The user's own tags take any color of the palette; the other
                small tags share one, set like a surface. */}
            {tab === 'tags' && <PickList><TagColors themeId={themeId} draft={draft} /><NamedRows themeId={themeId} name={CHIP} draft={draft} /></PickList>}
          </div>
        </>}
      </div>

      <div className="flex items-center gap-2 px-3 py-2 min-h-[47px] border-t border-line">
        {naming ? (
          <SaveNameRow
            fill
            onSave={saveUnderName}
            onClose={() => setNaming(false)}
            suggestedName={copyName}
            existingNames={customThemes.map(th => th.name)}
            refusedNames={RESERVED_THEME_NAMES}
            refusedTooltip="A built-in theme already has this name."
            overwriteTooltip="A theme with this name already exists. Click to save over it."
            placeholder="Theme name…"
            maxLength={THEME_NAME_MAX}
          />
        ) : confirmReset && changes > 0 ? (
          <>
            {/* Reset with the question Close asks with: the row is the
                question, and the answer that resets is at its end. */}
            <span className="flex-1 min-w-0 truncate text-xs font-semibold">{changes === 1 ? 'Reset 1 change?' : `Reset ${changes} changes?`}</span>
            <Tooltip content="Never mind, don't reset." side="top">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                aria-label="Never mind, don't reset"
                className="p-1.5 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
              >
                <Undo2 size={14} />
              </button>
            </Tooltip>
            <Tooltip content="Yes, reset the changes." side="top">
              <button
                type="button"
                onClick={() => { resetDraft(themeId); setConfirmReset(false) }}
                aria-label="Yes, reset the changes"
                className="p-1.5 btn-shape text-danger-400 hover:text-danger-300 hover-layer transition-colors"
              >
                <RotateCcw size={14} />
              </button>
            </Tooltip>
          </>
        ) : (
          <>
            {/* What is hard to read is counted under the changes, in the
                same column, so the buttons beside it stay where they are.
                The column is narrow: the count is told by its color, with
                no icon, which would have cut its last word off. The two
                lines are set close, so that together they are lower than
                the buttons and the footer keeps its height. */}
            <div className="flex-1 min-w-0 flex flex-col leading-[14px]">
              <Tooltip content={saveError ?? 'Changes show right away. Click the editor\'s Save or Save as button to keep them.'} side="top" maxWidth="max-w-[240px]" triggerClassName="min-w-0 flex">
                <span className={`truncate text-[11px] ${saveError ? 'text-danger-400' : 'text-secondary'}`}>
                  {saveError ? `Could not save: ${saveError}` : saved ? 'Saved' : changes === 0 ? 'No changes' : `${changes} changed`}
                </span>
              </Tooltip>
              {short.length > 0 && (
                <Tooltip content={`Some colors fall short of the recommended contrast, ${shownRatio(CONTRAST_TARGET)} to 1. Text colors on a background measuring under 3 to 1 may be hard to read.`} side="top" maxWidth="max-w-[240px]" triggerClassName="min-w-0 flex">
                  <button type="button" onClick={showFirstShort} className="min-w-0 truncate text-left text-[11px] text-caution-400 hover:text-caution-300 transition-colors">
                    {short.length} hard to read
                  </button>
                </Tooltip>
              )}
            </div>
            <Button variant="ghost" size="sm" disabled={changes === 0} onClick={() => setConfirmReset(true)}>Reset</Button>
            <Tooltip content="Copy the JSON for this theme to the clipboard." side="top" maxWidth="max-w-[260px]">
              <Button variant="secondary" size="icon-sm" icon={copied ? <Check size={12} /> : <Copy size={12} />} onClick={() => { void copy() }} aria-label="Copy the JSON for this theme to the clipboard" />
            </Tooltip>
            {/* Save as and Save keep their places whatever the theme is.
                A built-in theme cannot be changed, so Save is switched off
                there and Save as is the way to keep changes. */}
            <Tooltip content={builtIn ? 'Save as a new theme. A built-in theme cannot be changed.' : 'Save as a new theme under another name.'} side="top" maxWidth="max-w-[240px]">
              <Button variant="secondary" size="sm" onClick={() => setNaming(true)}>Save as</Button>
            </Tooltip>
            <Tooltip content={builtIn ? 'A built-in theme cannot be changed. Click Save as to keep your changes as a new theme.' : changes === 0 ? 'No changes to save' : 'Save the changes to this theme.'} side="top" maxWidth="max-w-[240px]">
              <Button variant="primary" size="sm" disabled={builtIn || changes === 0} onClick={() => { void saveHere() }} className="disabled:pointer-events-none">Save</Button>
            </Tooltip>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
