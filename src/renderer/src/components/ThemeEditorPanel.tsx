import { useEffect, useRef, useState, type ReactNode } from 'react'
import ReactDOM from 'react-dom'
import { Palette, X, RotateCcw, Copy, Check, ChevronRight, LayoutGrid } from 'lucide-react'
import { useStore } from '../hooks/useStore'
import { useIsDevBuild } from '../hooks/useIsDevBuild'
import { THEMES, resolveThemeId } from '../themes'
import {
  EDITOR_TOKENS, TOKEN_USES, RAMP_USES, OVERLAY_USES, OVERLAY_KEYS, type OverlayKey, overlayValue, setOverlay, resetOverlay, type ThemeToken, type Draft, tokenTitle, tokenValue, rampShades, setToken, resetToken, resetDraft, useDraft, draftSize,
  exportThemeFile, setThemeEditorOpen, useThemeEditorOpen, shadeHex,
  BUTTON_USES, BUTTON_KEYS, BUTTON_RAMPS, buttonValue, setButton, resetButton, buttonKindsUsing,
} from '../themes/editor'
import { Button } from './ui/Button'
import { ColorAlphaField, joinColorAlpha, splitColorAlpha } from './ui/ColorField'
import { GradientSpine } from './ui/GradientSpine'
import { Slider } from './ui/Slider'
import { cssGradientPreview } from '../lib/gradient'
import { RAMP_POSITIONS } from '../../../shared/themeRamp'
import { BUTTON_KINDS, BUTTON_SHADES, type ButtonKind } from '../../../shared/themeButtons'
import { Tooltip } from './ui/Tooltip'
import { TAG_COLORS } from '../constants/tagColors'

// The theme editor (Dev Tools): a floating panel that changes the current
// theme's colors while the app stays usable behind it. Every change lands in
// the theme's draft (themes/editor.ts), which recolors the app at once and
// survives a restart. "Copy theme file" gives the text to paste over the
// theme's file once a draft is worth keeping.

const POS_KEY = 'sm.themeEditor.pos'
const PANEL_W = 340

const SURFACES = EDITOR_TOKENS.filter(t => t.group === 'surfaces')
// The default text color first, then the stronger one.
const TEXT = EDITOR_TOKENS.filter(t => t.group === 'text').sort((a, b) => Number(b.varName === '--c-base-text') - Number(a.varName === '--c-base-text'))
// Ramps in the theme file's order, one group per family.
const FAMILIES: { name: string; tokens: ThemeToken[] }[] = []
for (const t of EDITOR_TOKENS) {
  if (t.group === 'surfaces' || t.group === 'lines' || t.group === 'tints' || t.group === 'text' || t.group === 'tags') continue
  const last = FAMILIES[FAMILIES.length - 1]
  if (last && last.name === t.group) last.tokens.push(t)
  else FAMILIES.push({ name: t.group, tokens: [t] })
}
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

// Keeps the panel's header reachable when the window shrinks.
const clampPos = (p: { x: number; y: number }): { x: number; y: number } => ({
  x: Math.min(Math.max(8 - PANEL_W + 80, p.x), window.innerWidth - 80),
  y: Math.min(Math.max(44, p.y), window.innerHeight - 60),
})

/** The tag palette as the row shows it: each tag color with the family and
 *  shade its picker swatch is drawn in (`bg-tag-red-500` is red, 500). */
const TAG_SWATCHES = TAG_COLORS.map(c => {
  const use = /(?:^|\s)bg-tag-([a-z]+)-(\d{2,3})(?=$|\s)/.exec(c.swatch)
  return { key: c.key, label: c.label, name: use?.[1], shade: use?.[2] }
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

/** Marks every element on screen that uses a color, while that color's
 *  name is hovered here. It goes by class names, so it finds a color that
 *  only shows under the pointer too, on any page and in an open dialog or
 *  menu. The editor's own panel is left out. A color set in the stylesheet
 *  (scrollbars, slider tracks) or drawn on a canvas has no class to find
 *  and is not marked. A themed button has no color class either, but its
 *  kind says which ramp it draws with, so buttons are found by kind.
 */
function highlightUses(token: ThemeToken | null, themeId?: string): void {
  clearMarks()
  if (!token) return
  // "--c-field" is used as bg-field, bg-field/70, focus:bg-field, ring-offset-field ...
  // ... and one of a ramp's three colors stands for every shade of its family.
  // Fill stands for its fainter and stronger steps too.
  const name = token.ramp ? `${token.ramp}-\\d{2,3}` : token.varName === '--c-fill' ? 'fill(-soft|-strong)?' : token.varName.slice('--c-'.length)
  const uses = new RegExp(`(^|[\\s:])!?(bg|text|border(-[trblxyse])?|ring|ring-offset|from|via|to|fill|stroke|divide|outline|placeholder|caret|decoration|shadow|accent)-${name}(?=$|[\\s/])`)
  // The browser narrows the search to the classes that hold the name at
  // all, which keeps a page of many thousand elements quick.
  const hint = token.ramp ?? token.varName.slice('--c-'.length)
  const found: { el: Element }[] = []
  for (const el of document.querySelectorAll(`[class*="-${hint}"]`)) {
    if (el.closest('[data-theme-editor]')) continue
    const cls = el.getAttribute('class')
    if (cls && uses.test(cls)) found.push({ el })
  }
  // One of a ramp's three colors stands for every shade; a listed shade
  // for itself.
  const [section, family, shade] = token.path
  if (themeId && section === 'colors') {
    for (const kind of buttonKindsUsing(themeId, family, token.ramp ? undefined : shade)) {
      for (const el of buttonsOf(kind)) if (!found.some(f => f.el === el)) found.push({ el })
    }
  }
  setMarks(found, true)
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

/** The color names each control of the overlay stands behind. */
const OVERLAY_CLASSES: Record<OverlayKey, string[]> = {
  color: ['line-soft', 'line', 'line-strong'],
  line: ['line-soft', 'line', 'line-strong'],
  hover: ['hover'],
}

/** The names that only show under the pointer or in focus. index.css has a
 *  rule for each, which paints it on an element marked with its name. */
const POINTER_TINTS = ['hover']

/** The classes of the hover layer: the tint drawn on top of an element's
 *  own color, under its own pointer or when another class says so. */
const LAYER = '.hover-layer, .hover-layer-idle'

/** The pointer tint an element would show under the pointer, if any: it
 *  takes one as a background in some state (`hover:bg-hover`,
 *  `group-hover/nav:bg-hover`, `focus:bg-hover`), and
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
function highlightOverlay(key: OverlayKey | null, outline = true): void {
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

/** One control of the overlay: its color, or a number set with a slider
 *  (an intensity from 0 to 1 for lines, an offset from -1 to 1 for the
 *  hover). */
function OverlayRow({ themeId, id, draft }: { themeId: string; id: OverlayKey; draft: Draft }) {
  const v = overlayValue(themeId, draft)
  const title = tokenTitle(id)
  const set = (n: number): void => setOverlay(themeId, id, Math.round(n * 100) / 100)
  // The name outlines what the control reaches. The control itself leaves
  // the app as it is, so a change can be watched on the real thing. Hover
  // is the exception: its tint only shows under the pointer, and the
  // pointer is on the slider, so the slider shows the tint in place (with
  // no outline) while the pointer is on it or it is being dragged.
  const over = useRef({ name: false, slider: false, drag: false })
  const mark = (change: Partial<{ name: boolean; slider: boolean; drag: boolean }>): void => {
    Object.assign(over.current, change)
    const o = over.current
    if (o.name) highlightOverlay(id)
    else if (id === 'hover' && (o.slider || o.drag)) highlightOverlay('hover', false)
    else highlightOverlay(null)
  }
  const tintWhileSet = id === 'hover' ? {
    onMouseEnter: () => mark({ slider: true }),
    onMouseLeave: () => mark({ slider: false }),
    onMouseDown: () => { mark({ drag: true }); window.addEventListener('mouseup', () => mark({ drag: false }), { once: true }) },
  } : {}
  return (
    <div className="flex items-center gap-2 h-7">
      <Tooltip content={OVERLAY_USES[id]} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">
        <span className="w-[84px] shrink-0 truncate text-xs text-gray-200" onMouseEnter={() => mark({ name: true })} onMouseLeave={() => mark({ name: false })}>
          {title}
          {v.changed[id] && <span className="inline-block w-1.5 h-1.5 rounded-full bg-info-400 ml-1.5 align-middle" />}
        </span>
      </Tooltip>
      {id === 'color' ? (
        <div className="flex-1 min-w-0 flex">
          <ColorAlphaField
            value={v.color}
            fallback={v.color}
            showHex
            showAlpha={false}
            onChange={next => setOverlay(themeId, 'color', splitColorAlpha(next, v.color).rgb)}
          />
        </div>
      ) : (
        <div className="flex-1 min-w-0 flex items-center gap-2" {...tintWhileSet}>
          <Slider className="flex-1" value={v[id]} min={id === 'hover' ? -1 : 0} max={1} step={0.01} onChange={set} onDrag={set} />
          <span className="w-10 shrink-0 text-right text-xs font-mono tabular-nums text-gray-300">{v[id].toFixed(2)}</span>
        </div>
      )}
      <Tooltip content="Back to the theme's own value" side="left">
        <button
          type="button"
          disabled={!v.changed[id]}
          onClick={() => resetOverlay(themeId, id)}
          aria-label={`Reset ${title}`}
          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-hover transition-colors disabled:opacity-25 disabled:hover:text-gray-400 disabled:hover:bg-transparent"
        >
          <RotateCcw size={11} />
        </button>
      </Tooltip>
    </div>
  )
}

/** One color of the theme: its name, the shared color field, and a reset.
 *  A token with an opacity of its own shows the field's opacity part. */
function TokenRow({ themeId, token, label, draft }: { themeId: string; token: ThemeToken; label: string; draft: Draft }) {
  const v = tokenValue(themeId, token, draft)
  const hasAlpha = !!token.alphaVar
  const uses = TOKEN_USES[token.label]
  // The name outlines what uses the color. The field leaves the app as it
  // is, so a change can be watched on the real thing.
  const name = (
    <span className="w-[84px] shrink-0 truncate text-xs text-gray-200" onMouseEnter={() => highlightUses(token, themeId)} onMouseLeave={() => highlightUses(null)}>
      {tokenTitle(label)}
      {v.changed && <span className="inline-block w-1.5 h-1.5 rounded-full bg-info-400 ml-1.5 align-middle" />}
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
      <Tooltip content="Back to the theme's own value" side="left">
        <button
          type="button"
          disabled={!v.changed}
          onClick={() => resetToken(themeId, token)}
          aria-label={`Reset ${tokenTitle(label)}`}
          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-hover transition-colors disabled:opacity-25 disabled:hover:text-gray-400 disabled:hover:bg-transparent"
        >
          <RotateCcw size={11} />
        </button>
      </Tooltip>
    </div>
  )
}

/** The panel's small dropdown: the theme picker in its header and the
 *  choices of a button. */
function PanelSelect({ value, onChange, options, label, className = '' }: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  /** What the dropdown chooses, for screen readers. */
  label: string
  className?: string
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      aria-label={label}
      className={`select-themed bg-field border border-line text-gray-200 text-xs rounded-lg pl-2 pr-7 py-1 focus:outline-none focus:ring-1 focus:ring-accent-500/50 ${className}`}
    >
      {options.map(o => <option key={o.value} value={o.value} className="bg-field">{o.label}</option>)}
    </select>
  )
}

const LOOK_OPTIONS = [{ value: 'solid', label: 'Solid' }, { value: 'glass', label: 'Glass' }]
const RAMP_OPTIONS = BUTTON_RAMPS.map(family => ({ value: family, label: tokenTitle(family) }))

/** One kind of button: Solid or Glass, the ramp its color comes from, the
 *  shade of that ramp, and for Glass the opacity of its fill. The opacity
 *  stays in its place on a Solid button, switched off, so the rows do not
 *  move when the style changes. */
function ButtonRows({ themeId, kind, draft }: { themeId: string; kind: ButtonKind; draft: Draft }) {
  const v = buttonValue(themeId, kind, draft)
  const changed = BUTTON_KEYS.some(key => v.changed[key])
  const title = tokenTitle(kind)
  const glass = v.look === 'glass'
  const setOpacity = (n: number): void => setButton(themeId, kind, 'opacity', Math.round(n * 100) / 100)
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 h-7">
        <Tooltip content={BUTTON_USES[kind]} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">
          <span className="w-[84px] shrink-0 truncate text-xs text-gray-200" onMouseEnter={() => highlightButtons(kind)} onMouseLeave={() => highlightButtons(null)}>
            {title}
            {changed && <span className="inline-block w-1.5 h-1.5 rounded-full bg-info-400 ml-1.5 align-middle" />}
          </span>
        </Tooltip>
        <PanelSelect value={v.look} onChange={look => setButton(themeId, kind, 'look', look)} options={LOOK_OPTIONS} label={`${title} button, style`} className="w-[74px] shrink-0" />
        <PanelSelect value={v.ramp} onChange={ramp => setButton(themeId, kind, 'ramp', ramp)} options={RAMP_OPTIONS} label={`${title} button, color ramp`} className="flex-1 min-w-0" />
        <Tooltip content="Back to the theme's own values" side="left">
          <button
            type="button"
            disabled={!changed}
            onClick={() => resetButton(themeId, kind)}
            aria-label={`Reset the ${title} button`}
            className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-hover transition-colors disabled:opacity-25 disabled:hover:text-gray-400 disabled:hover:bg-transparent"
          >
            <RotateCcw size={11} />
          </button>
        </Tooltip>
      </div>
      {/* The shades of the chosen ramp, lightest first; the one in use is ringed. */}
      <div className="flex items-center gap-[3px] h-6 pl-[92px]">
        {BUTTON_SHADES.map(shade => {
          const hex = shadeHex(themeId, v.ramp, shade, draft)
          const on = shade === v.shade
          return (
            <Tooltip key={shade} side="top" content={<span>{tokenTitle(v.ramp)} {shade}{hex && <> <span className="font-mono">{hex}</span></>}</span>}>
              <button
                type="button"
                aria-label={`${title} button, shade ${shade}`}
                aria-pressed={on}
                onClick={() => setButton(themeId, kind, 'shade', shade)}
                className={`block w-[14px] h-[14px] rounded-sm border ${on ? 'border-strong ring-1 ring-strong' : 'border-line-strong'}`}
                style={{ backgroundColor: hex }}
              />
            </Tooltip>
          )
        })}
      </div>
      <div className={`flex items-center gap-2 h-7 pl-[92px] ${glass ? '' : 'opacity-40 pointer-events-none'}`} aria-disabled={!glass}>
        <Tooltip content="How much of the color a Glass button's fill has. Its outline is always another shade and a little stronger, so a Glass button never turns into a Solid one." side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">
          <span className="w-[46px] shrink-0 text-[11px] text-gray-400">Opacity</span>
        </Tooltip>
        <Slider className="flex-1" value={v.opacity} min={0} max={1} step={0.01} onChange={setOpacity} onDrag={setOpacity} />
        <span className="w-10 shrink-0 text-right text-xs font-mono tabular-nums text-gray-300">{v.opacity.toFixed(2)}</span>
      </div>
    </div>
  )
}

/** What a ramp's three colors are called in the editor. */
const RAMP_LABELS: Record<string, string> = { from: 'lightest', mid: 'middle', to: 'darkest' }

/** A color family: a strip of its shades that unfolds into its colors. A
 *  ramp built from three colors shows those three; a listed ramp shows one
 *  row per shade. */
function Family({ themeId, name, tokens, draft }: { themeId: string; name: string; tokens: ThemeToken[]; draft: Draft }) {
  const [open, setOpen] = useState(false)
  const values = tokens.map(t => tokenValue(themeId, t, draft))
  const changed = values.filter(v => v.changed).length
  // A ramp built from three colors shows the shades those three produce.
  const generated = !!tokens[0]?.ramp
  // The strip: every shade with its name, for the preview and its tooltips.
  const strip: { shade: string; hex: string }[] = generated
    ? Object.entries(rampShades(themeId, name, draft)).map(([shade, hex]) => ({ shade, hex }))
    : values.map((v, i) => ({ shade: tokens.length > 1 ? tokens[i].label : '', hex: v.hex }))
  const toggle = (
    <button type="button" aria-expanded={open} className="flex items-center gap-2 text-left">
      <ChevronRight size={11} className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`} />
      <span className="w-[70px] shrink-0 truncate text-[11px] text-gray-300">
        {tokenTitle(name)}
        {changed > 0 && <span className="inline-block w-1.5 h-1.5 rounded-full bg-info-400 ml-1.5 align-middle" />}
      </span>
    </button>
  )
  return (
    <div className="flex flex-col">
      {/* The whole row opens the family. The swatches sit beside the toggle
          button, since each carries a tooltip of its own. */}
      <div
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 h-6 rounded hover:bg-hover transition-colors cursor-pointer"
      >
        {RAMP_USES[name]
          ? <Tooltip content={RAMP_USES[name]} side="left" maxWidth="max-w-[240px]" triggerClassName="flex shrink-0">{toggle}</Tooltip>
          : toggle}
        <span className="flex items-center gap-[3px]">
          {strip.map(({ shade, hex }, i) => (
            <Tooltip key={i} side="top" content={<span>{tokenTitle(name)}{shade ? ` ${shade}` : ''} <span className="font-mono">{hex}</span></span>}>
              <span className="block w-[14px] h-[14px] rounded-sm border border-line-strong" style={{ backgroundColor: hex }} />
            </Tooltip>
          ))}
        </span>
      </div>
      {open && !generated && (
        <div className="pl-[19px] pb-1 flex flex-col">
          {tokens.map(t => <TokenRow key={t.varName} themeId={themeId} token={t} label={tokens.length > 1 ? t.label : name} draft={draft} />)}
        </div>
      )}
      {open && generated && (
        // The ramp as a gradient, lightest at the top: an arrow for each of
        // the three colors, pointing at its row, and a tick for every shade
        // the three produce. The bar runs through those shades exactly.
        // As in the thumbnail editor, the bar sits at the panel's edge and
        // the arrow track fills the margin beside it: the -ms-3 takes back
        // the panel body's px-3. Update it if that padding changes.
        <div className="pb-1 flex">
          <GradientSpine
            tooltip="The ramp from its lightest to its darkest shade. The ticks mark its eleven shades."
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

/** One section of the editor: a title that opens and closes what is under
 *  it. `aside` sits at the right of the title row (the tag palette's
 *  swatches). `divided` draws a line above a section that holds another
 *  kind of thing than the one before it. */
function Section({ id, title, defaultOpen, divided, tooltip, aside, children }: {
  id: string
  title: string
  defaultOpen: boolean
  divided?: boolean
  tooltip?: string
  aside?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(() => loadOpen()[id] ?? defaultOpen)
  const toggle = (): void => {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(OPEN_KEY, JSON.stringify({ ...loadOpen(), [id]: next })) } catch { /* the choice then lasts for this session only */ }
  }
  const heading = (
    <button type="button" aria-expanded={open} className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 group-hover/section:text-gray-200 transition-colors">
      <ChevronRight size={11} className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
      {title}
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

/** The tag palette at a glance: every tag color as a small round swatch,
 *  with its name and hex on hover. */
function TagSwatches({ themeId, draft }: { themeId: string; draft: Draft }) {
  return (
    <span className="flex items-center gap-[2px]">
      {TAG_SWATCHES.map(s => {
        const hex = s.name && s.shade ? shadeHex(themeId, `tag-${s.name}`, s.shade, draft) : undefined
        return (
          <Tooltip key={s.key} side="top" content={<span>{s.label}{hex && <> <span className="font-mono">{hex}</span></>}</span>}>
            <span className="block w-[11px] h-[11px] rounded-full border border-line-strong" style={{ backgroundColor: hex }} />
          </Tooltip>
        )
      })}
    </span>
  )
}

export function ThemeEditorPanel({ onOpenElements }: {
  /** Goes to the Elements page, where every color can be seen in use. */
  onOpenElements: () => void
}) {
  const open = useThemeEditorOpen()
  // The color ramps are the raw values under the named colors. They are for
  // development; a release build shows the named colors only.
  const isDev = useIsDevBuild()
  const { config, updateConfig } = useStore()
  const themeId = resolveThemeId(config.theme)
  const draft = useDraft(themeId)
  const changes = draftSize(themeId, draft)

  const [pos, setPos] = useState(loadPos)
  const [copied, setCopied] = useState(false)
  // Reset asks once more before it throws a draft away.
  const [confirmReset, setConfirmReset] = useState(false)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => { if (!confirmReset) return; const t = setTimeout(() => setConfirmReset(false), 3000); return () => clearTimeout(t) }, [confirmReset])
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t) }, [copied])
  useEffect(() => { if (!open) highlightUses(null) }, [open])
  useEffect(() => {
    if (!open) return
    const onResize = (): void => setPos(p => clampPos(p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  if (!open) return null

  const onHeaderDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('button, select')) return
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onHeaderMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return
    setPos(clampPos({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }))
  }
  const onHeaderUp = (): void => {
    if (!drag.current) return
    drag.current = null
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)) } catch { /* the spot is only a convenience */ }
  }

  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(exportThemeFile(themeId)); setCopied(true) } catch { /* nothing to show: the button stays as it is */ }
  }

  return ReactDOM.createPortal(
    <div
      data-theme-editor
      style={{ position: 'fixed', left: pos.x, top: pos.y, width: PANEL_W, zIndex: 9000 }}
      className="max-h-[80vh] flex flex-col bg-panel border border-line-strong rounded-xl shadow-2xl shadow-black/50 text-gray-200"
    >
      <div
        onPointerDown={onHeaderDown}
        onPointerMove={onHeaderMove}
        onPointerUp={onHeaderUp}
        className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 border-b border-line cursor-move select-none"
      >
        <Palette size={14} className="text-strong shrink-0" />
        <span className="text-sm font-semibold">Theme editor</span>
        <PanelSelect value={themeId} onChange={id => { void updateConfig({ theme: id }) }} options={THEMES.map(th => ({ value: th.id, label: th.name }))} label="Theme to edit" className="ml-auto" />
        <Tooltip content="Go to the Elements page" side="bottom">
          <button
            type="button"
            onClick={onOpenElements}
            aria-label="Go to the Elements page"
            className="p-1.5 rounded text-gray-400 hover:text-gray-200 hover:bg-hover transition-colors"
          >
            <LayoutGrid size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Close. The draft stays applied." side="bottom">
          <button
            type="button"
            onClick={() => setThemeEditorOpen(false)}
            aria-label="Close the theme editor"
            className="p-1.5 rounded text-gray-400 hover:text-gray-200 hover:bg-hover transition-colors"
          >
            <X size={14} />
          </button>
        </Tooltip>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-3">
        <Section id="surfaces" title="Surfaces" defaultOpen>
          {SURFACES.map(t => <TokenRow key={t.varName} themeId={themeId} token={t} label={t.label} draft={draft} />)}
        </Section>
        {/* One color draws every line; its strength and one hover offset do
            the rest (themeOverlay.ts). */}
        <Section
          id="overlay"
          title="Overlay"
          defaultOpen
          tooltip="One color draws every border and divider, and Line sets how strong they are. Hover says what happens under the pointer."
        >
          {OVERLAY_KEYS.map(k => <OverlayRow key={k} themeId={themeId} id={k} draft={draft} />)}
        </Section>
        <Section id="text" title="Text" defaultOpen>
          {TEXT.map(t => <TokenRow key={t.varName} themeId={themeId} token={t} label={t.label} draft={draft} />)}
        </Section>
        {/* A kind of button takes one shade of a ramp as its color; the text,
            the outline and the hover follow from that (themeButtons.ts). */}
        <Section
          id="buttons"
          title="Buttons"
          defaultOpen
          tooltip="How each kind of button looks: its style, Solid or Glass, its color as one shade of a ramp, and for Glass how much of that color its fill has. The text, the outline and the hover follow from those."
        >
          {BUTTON_KINDS.map(kind => <ButtonRows key={kind} themeId={themeId} kind={kind} draft={draft} />)}
        </Section>
        {/* The tag palette stands apart from the theme's other colors (its
            own section of the theme file), hence the lines above and below
            it. A tag color is one color: its lighter and darker shades are
            worked out from it, so a tag never gets a ramp of mixed colors. */}
        <Section
          id="tags"
          title="Tag palette"
          defaultOpen={false}
          divided
          tooltip="The colors a tag can have. Each is one color: its lighter and darker shades follow it. They are kept apart from the rest of the theme, so changing another color never recolors your tags. The file classes in a stream's files (Recording, Clip, Short, Combined, the selected thumbnail) and the Short and Clip badges of videos use these colors too."
          aside={<TagSwatches themeId={themeId} draft={draft} />}
        >
          {TAGS.map(t => <TokenRow key={t.varName} themeId={themeId} token={t} label={t.label} draft={draft} />)}
        </Section>
        {isDev && (
          <Section id="ramps" title="Color ramps" defaultOpen={false} divided>
            {FAMILIES.filter(f => !f.tokens[0]?.ramp).map(f => <Family key={f.name} themeId={themeId} name={f.name} tokens={f.tokens} draft={draft} />)}
            {/* Listed ramps above, ramps built from three colors below. */}
            <div className="border-t border-line my-1.5" />
            {FAMILIES.filter(f => f.tokens[0]?.ramp).map(f => <Family key={f.name} themeId={themeId} name={f.name} tokens={f.tokens} draft={draft} />)}
          </Section>
        )}
      </div>

      <div className="flex items-center gap-2 px-3 py-2 border-t border-line">
        <Tooltip content="Changes are kept as a draft on your PC, also after a restart, until they are reset" side="top" maxWidth="max-w-[240px]" triggerClassName="flex-1 min-w-0 flex">
          <span className="truncate text-[11px] text-gray-400">
            {changes === 0 ? 'No changes' : `${changes} changed`}
          </span>
        </Tooltip>
        <Button
          variant="ghost"
          size="sm"
          disabled={changes === 0}
          onClick={() => { if (confirmReset) { resetDraft(themeId); setConfirmReset(false) } else setConfirmReset(true) }}
          className={confirmReset ? 'text-danger-400 hover:text-danger-300' : ''}
        >
          {confirmReset ? 'Discard them?' : 'Reset'}
        </Button>
        <Tooltip content="The theme's file with these changes, to paste over the file in src/renderer/src/themes" side="top" maxWidth="max-w-[260px]">
          <Button variant="secondary" size="sm" icon={copied ? <Check size={12} /> : <Copy size={12} />} onClick={() => { void copy() }}>
            {copied ? 'Copied' : 'Copy theme file'}
          </Button>
        </Tooltip>
      </div>
    </div>,
    document.body,
  )
}
