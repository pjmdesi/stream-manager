// The data side of the theme editor: the list of colors a theme
// can set, and drafts.
//
// A draft is a theme's unsaved changes: a set of changed colors for one
// theme. It is written on <html> as CSS variables, on top of the theme's own
// values, so the app recolors at once. It ends when it is saved (Save
// writes it into the file of a theme of the user's own; Save as makes a new
// theme of it, the only way to keep changes to a built-in theme, which
// cannot be changed), when it is reset, or when the editor closes, which
// asks first. It also ends with the app: it is kept for the app's run only
// (sessionStorage, per theme), so that reloading the page does not lose it.
import { useSyncExternalStore } from 'react'
import { dotShade, generateRamp, isLightColor, runsDarkToLight, tagRamp, type RampHandles } from '../../../shared/themeRamp'
import { overlayOpacities, fillOpacities, LINE_MAX, FILL_MAX } from '../../../shared/themeOverlay'
import { GRID_DEFAULT, GRID_KEYS, GRID_SPACING, GRID_THICKNESS, gridVariables, heldThickness, isGridPattern, readGrid, type GridKey, type GridPattern, type GridValue } from '../../../shared/themeGrid'
import { STEPPED_SURFACES, SURFACE_MAX } from '../../../shared/themeSurfaces'
import { buttonVariables, chipVariables, BUTTON_KINDS, BUTTON_LOOKS, BUTTON_SHADES, type ButtonKind, type ButtonLook, type ButtonSetting } from '../../../shared/themeButtons'
import { FONT_AXES, FONT_KINDS, FONT_SIZE, FONT_SPACING, FONT_WEIGHT, OWN_AXES, PLAIN_FONT, fontVariables, isAxisTag, isAxisValue, isFontName, isFontSize, isFontSpacing, isFontWeight, readFont, roundAxis, roundSpacing, type FontKind, type FontValue } from '../../../shared/themeFonts'
import { CORNERS, CORNER_SHAPES, SHAPED, radiusMax, resolveCorners, shapeVariables, shapeValueOf, cornersAlike, SIDES, borderMax, borderMin, heldBorder, resolveBorder, borderVariables, borderValueOf, sidesAlike, resolveMark, markVariables, isCheckMark, type CheckMark, type Corners, type CornerKey, type CornerShape, type ShapedName, type Sides, type SideKey } from '../../../shared/themeShapes'
import type { ContrastTheme, RampFix } from '../../../shared/themeContrast'
import { SLATE, themeFileOf, isRampPick, type RampPick, type SurfaceValue, type ThemeFile } from './files'
import { syncWindowBorder } from './windowBorder'
import { themeColorsChanged } from './liveColors'

export interface ThemeToken {
  /** CSS variable that holds the color as channels ("10 15 26"). For one
   *  of a ramp's three colors it is only the name the draft keeps it under:
   *  no such variable exists, the ramp's shades are worked out from it. */
  varName: string
  /** Set on a ramp's three colors (lightest, middle, darkest): the family
   *  whose shades they produce. */
  ramp?: string
  /** Set on a tag color, with `ramp`: the family's shades are worked out
   *  from this one color (tagRamp), where a color ramp takes three. */
  single?: boolean
  /** CSS variable that holds the opacity; surfaces only. */
  alphaVar?: string
  /** 'surfaces', 'tags' (a color of the tag palette), or a color family's
   *  name. */
  group: string
  label: string
  /** Where the value sits in a theme file. */
  path: ['surfaces', string] | ['colors', string, keyof RampHandles] | ['tags', string]
}

export interface TokenValue {
  hex: string
  alpha: number
}

/** Every color a theme can set, read off the default theme's file. */
export const TOKENS: ThemeToken[] = (() => {
  const out: ThemeToken[] = []
  for (const [name, value] of Object.entries(SLATE.surfaces ?? {})) {
    // A surface that takes its color from a ramp is not a color of its own:
    // it is edited as that pick (SURFACE_NAMES below).
    if (isRampPick(value)) continue
    out.push({ varName: `--c-${name}`, alphaVar: `--c-${name}-a`, group: 'surfaces', label: name, path: ['surfaces', name] })
  }
  // A ramp is edited through the three colors it is built from.
  for (const family of Object.keys(SLATE.colors ?? {})) {
    for (const key of ['from', 'mid', 'to'] as const) out.push({ varName: `--c-${family}-${key}`, group: family, label: key, path: ['colors', family, key], ramp: family })
  }
  // The tag palette is a section of its own in the theme file: one color
  // per tag color, from which the shades of `tag-<name>` are worked out.
  for (const name of Object.keys(SLATE.tags ?? {})) {
    out.push({ varName: `--c-tag-${name}`, ramp: `tag-${name}`, single: true, group: 'tags', label: name, path: ['tags', name] })
  }
  return out
})()

/** A token's name as the editor shows it: "texture-ink" reads "Texture Ink". */
export const tokenTitle = (label: string): string =>
  TITLES[label] ?? label.split('-').map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')

/** Names that read better than the token's own. */
const TITLES: Record<string, string> = { info: 'Tools/Info', surface: 'Surfaces', upcoming: 'Scheduling', chip: 'Other tags', grid: 'Canvas grid' }

/** Where a named color is used, for the editor's tooltips. Examples, not a
 *  full list. Keyed by the token's label. */
export const TOKEN_USES: Record<string, string> = {
  page: 'The main background on pages',
  sidebar: 'Bars and side panels, such as the navigation',
  panel: 'Things that float over main content, such as dialogs, menus, dropdown lists, and popovers',
  card: 'Boxes that sit on a page, usually containing other components',
  field: 'Input-type controls, such as text fields, dropdowns, number fields, and value bars',
  well: 'Inset areas, such as file lists and navigation widgets',
  fill: 'A see-through fill that sits on top of another surface, such as a chip, a quiet button, a slider\'s track, a button whose menu is open, and a file in a stream\'s files',
  chip: 'YouTube tags, Twitch tags, and the fields of a template, such as topic and tagline',
  strong: 'The strongest text, such as dialog titles and a label under the pointer',
  primary: 'Primary text, such as names, titles, and what you type into a field',
  label: 'The labels of fields',
  secondary: 'Secondary text and most icons, such as descriptions and details',
  muted: 'Muted text, such as placeholders and small captions',
  faint: 'The faintest text',
}

/** What the two parts of the overlay are, shown as a tooltip on each
 *  one's name, and what the opacity of each does. */
export const OVERLAY_USES: Record<'line' | 'hover' | 'grid', { name: string; amount: string }> = {
  line: {
    name: 'The color of every border and divider',
    amount: 'How strong borders are. The intensity is set dynamically based on a border\'s use.',
  },
  hover: {
    name: 'The tint under the pointer on rows, menu items, and quiet buttons',
    amount: 'How strong the tint is. Some buttons keep their own color and take this strength.',
  },
  grid: {
    name: 'The grid pattern on the background of the thumbnail editor and the Player. Its design is in Style, under Canvas grid.',
    amount: 'How strong the grid pattern is',
  },
}

/** What each color ramp is for, shown as a tooltip on its row. The ramps
 *  are named by use, so a theme can make any of them any color. */
export const RAMP_USES: Record<string, string> = {
  surface: 'The main color of the app\'s backgrounds and Secondary buttons',
  accent: 'The app\'s accents, such as primary buttons and the selected page in the navigation',
  text: 'Shades text is drawn in',
  danger: 'Errors and actions that cannot be undone, such as failed steps and Delete buttons',
  caution: 'Warnings and things that need attention, such as paused jobs, expired sign-ins, and updates waiting',
  success: 'Things that went well or are healthy, such as finished jobs, connected services, the running relay, and archived streams',
  info: 'Tools and notes, such as Clipping tools in the Player, values that are ready to push, and info notes',
  cloud: 'Cloud activity, such as a file downloading from the cloud',
  upcoming: 'Scheduled streams that have not aired yet, and a stream\'s Reschedule button under the pointer',
  changed: 'Items that changed outside of Stream Manager, such as YouTube details',
  defaults: 'Items marking a default or a favorite, such as the stars for a default template or the startup page',
  misc: 'Other items that need a different color, such as the selected merge field in a template, the mark of a sync conflict, and offload',
}

/** Tokens the editor does not list. A theme sets them once in its file.
 *  `texture-ink` only colors the six swatches of the tag texture picker. */
const NOT_IN_EDITOR = new Set(['--c-texture-ink'])
export const EDITOR_TOKENS: ThemeToken[] = TOKENS.filter(t => !NOT_IN_EDITOR.has(t.varName))

/** The draft name of each ramp color, to the family it belongs to. */
const RAMP_OF = new Map(TOKENS.filter(t => t.ramp).map(t => [t.varName, t.ramp as string]))

const themeFile = (themeId: string): ThemeFile => themeFileOf(themeId) ?? SLATE

function fileValue(file: ThemeFile, token: ThemeToken): TokenValue | undefined {
  const [section, a, b] = token.path
  if (section === 'surfaces') {
    const v: SurfaceValue | undefined = file.surfaces?.[a]
    if (v === undefined || isRampPick(v)) return undefined
    return typeof v === 'string' ? { hex: v, alpha: 1 } : { hex: v.color, alpha: v.alpha }
  }
  if (section === 'tags') { const hex = file.tags?.[a]; return hex ? { hex, alpha: 1 } : undefined }
  const hex = file.colors?.[a]?.[b]
  return hex ? { hex, alpha: 1 } : undefined
}

/** A token's value in a theme's file; what the theme does not set comes
 *  from the default theme. */
export function themeValue(themeId: string, token: ThemeToken): TokenValue {
  return fileValue(themeFile(themeId), token) ?? fileValue(SLATE, token) ?? { hex: '#000000', alpha: 1 }
}

// ── picks: a color named as one shade of a ramp ───────────────────────────

/** The families a color can be picked from, in the theme file's order. */
export const PICK_RAMPS: string[] = Object.keys(SLATE.colors ?? {})

const isShade = (shade: string): boolean => (BUTTON_SHADES as readonly string[]).includes(shade)

// ── the overlay ─────────────────────────────────────────────────────────────

/** The parts of the overlay: the lines, the hover tint and the grid of the
 *  thumbnail editor's canvas. Each is the shade of a ramp it is drawn in,
 *  and an amount, its opacity: that of the standard border for the lines,
 *  which may go past 1 (themeOverlay.ts), and from 0 to 1 for the hover and
 *  for the grid, which at 0 is not drawn. */
export type OverlayPartName = 'line' | 'hover' | 'grid'
export const OVERLAY_PARTS: OverlayPartName[] = ['line', 'hover', 'grid']
export interface OverlayPart extends RampPick {
  amount: number
}
export type OverlayKey = keyof OverlayPart
export const OVERLAY_KEYS: OverlayKey[] = ['ramp', 'shade', 'amount']
/** What a part's amount is called in a theme file and in a draft. */
const AMOUNT_NAME = 'opacity'
/** How far each part's amount can go. */
export const OVERLAY_MAX: Record<OverlayPartName, number> = { line: LINE_MAX, hover: 1, grid: 1 }
/** The name a draft keeps one value of the overlay under. They are not CSS
 *  variables: the variables the app reads are worked out from them. */
const overlayDraft = (part: OverlayPartName, key: OverlayKey): string => `--o-${part}-${key === 'amount' ? AMOUNT_NAME : key}`

/** A part of a theme's overlay as its file has it; what it leaves out is Slate's. */
function fileOverlay(themeId: string, part: OverlayPartName): OverlayPart {
  const file = themeFile(themeId).overlay
  const pick: Partial<RampPick> = { ...SLATE.overlay?.[part], ...file?.[part] }
  const amount = file?.[part]?.opacity ?? SLATE.overlay?.[part]?.opacity
  return { ramp: pick.ramp ?? 'surface', shade: pick.shade ?? '50', amount: amount ?? 0 }
}

/** A part of the overlay right now, draft included, and which of its values the draft changed. */
export function overlayValue(themeId: string, part: OverlayPartName, draft: Draft = getDraft(themeId)): OverlayPart & { changed: Record<OverlayKey, boolean> } {
  const base = fileOverlay(themeId, part)
  const raw = (key: OverlayKey): string | undefined => draft[overlayDraft(part, key)]
  const ramp = raw('ramp'), shade = raw('shade'), amount = Number(raw('amount'))
  return {
    ramp: ramp !== undefined && PICK_RAMPS.includes(ramp) ? ramp : base.ramp,
    shade: shade !== undefined && isShade(shade) ? shade : base.shade,
    amount: raw('amount') !== undefined && Number.isFinite(amount) ? Math.min(OVERLAY_MAX[part], Math.max(0, amount)) : base.amount,
    changed: { ramp: ramp !== undefined, shade: shade !== undefined, amount: raw('amount') !== undefined },
  }
}

/** Changes one value of a part of the overlay. A value equal to the theme
 *  file's takes the change back out of the draft. */
export function setOverlay(themeId: string, part: OverlayPartName, key: OverlayKey, value: string | number): void {
  const base = fileOverlay(themeId, part)
  changeDraft(themeId, draft => {
    if (String(value) === String(base[key])) delete draft[overlayDraft(part, key)]
    else draft[overlayDraft(part, key)] = String(value)
  })
}

export function resetOverlay(themeId: string, part: OverlayPartName): void {
  changeDraft(themeId, draft => { for (const key of OVERLAY_KEYS) delete draft[overlayDraft(part, key)] })
}

// ── the canvas grid's pattern ───────────────────────────────────────────────

/** The name a draft keeps one value of the grid's pattern under. The grid's
 *  color and opacity are a part of the overlay, above; its pattern, its
 *  spacing and its thickness belong to the Style half, so their names carry
 *  its mark (`--h-`). */
const gridDraft = (key: GridKey): string => `--h-grid-${key}`

/** The grid's pattern as a theme's file has it; what it leaves out is Slate's. */
function fileGrid(themeId: string): GridValue {
  const grid = readGrid({ ...SLATE.overlay?.grid, ...themeFile(themeId).overlay?.grid }, GRID_DEFAULT)
  return typeof grid === 'string' ? GRID_DEFAULT : grid
}

/** The grid's pattern right now, draft included, and which of its values
 *  the draft changed. `thickness` is the one that was set, and `held` what
 *  is drawn and shown: that value, held to half of the spacing. */
export function gridValue(themeId: string, draft: Draft = getDraft(themeId)): GridValue & { held: number; changed: Record<GridKey, boolean> } {
  const base = fileGrid(themeId)
  const raw = (key: GridKey): string | undefined => draft[gridDraft(key)]
  const number = (key: GridKey): number | undefined => (raw(key) === undefined ? undefined : Number(raw(key)))
  const made = readGrid({ pattern: raw('pattern'), spacing: number('spacing'), thickness: number('thickness') }, base)
  // A draft value that is not valid counts as none.
  const value = typeof made === 'string' ? base : made
  return { ...value, held: heldThickness(value), changed: { pattern: raw('pattern') !== undefined, spacing: raw('spacing') !== undefined, thickness: raw('thickness') !== undefined } }
}

/** Changes one value of the grid's pattern. A spacing lands on the nearest
 *  even value. A value equal to the theme file's takes the change back out
 *  of the draft. */
export function setGrid(themeId: string, key: GridKey, value: GridPattern | number): void {
  const base = fileGrid(themeId)
  const within = (n: number, range: { min: number; max: number }): number => Math.min(range.max, Math.max(range.min, n))
  const next = key === 'pattern' ? value
    : key === 'spacing' ? within(Math.round(Number(value) / GRID_SPACING.step) * GRID_SPACING.step, GRID_SPACING)
      : within(Math.round(Number(value)), GRID_THICKNESS)
  if (key === 'pattern' ? !isGridPattern(next) : !Number.isFinite(next)) return
  changeDraft(themeId, draft => {
    if (next === base[key]) delete draft[gridDraft(key)]
    else draft[gridDraft(key)] = String(next)
  })
}

export function resetGrid(themeId: string): void {
  changeDraft(themeId, draft => { for (const key of GRID_KEYS) delete draft[gridDraft(key)] })
}

/** The names the overlay's values had in a draft until 2026-12-13, when
 *  the hover was an offset, the lines' color sat beside both, and both
 *  numbers were intensities. A draft that still has them keeps its values
 *  under the names of today. */
const LEGACY_OVERLAY: Record<string, string> = { '--o-ramp': '--o-line-ramp', '--o-shade': '--o-line-shade', '--o-line': '--o-line-opacity', '--o-line-intensity': '--o-line-opacity', '--o-hover': '--o-hover-opacity', '--o-hover-intensity': '--o-hover-opacity' }

function withTodaysNames(draft: Draft): Draft {
  if (!Object.keys(LEGACY_OVERLAY).some(name => name in draft)) return draft
  const out: Draft = {}
  for (const [name, value] of Object.entries(draft)) {
    const today = LEGACY_OVERLAY[name]
    if (!today) { out[name] = value; continue }
    const n = Number(value) || 0
    // An intensity stood for its square as an opacity. (The hover's was an
    // offset from -1 to 1 before that; its size was the intensity.)
    out[today] = today.endsWith('-opacity') ? String(Math.round(n * n * 100) / 100) : value
  }
  return out
}

// ── named colors: surfaces and the strengths of text ───────────────────────

/** The surfaces that take their color from a ramp, in the theme file's order. */
export const SURFACE_NAMES: string[] = Object.entries(SLATE.surfaces ?? {}).filter(([, value]) => isRampPick(value)).map(([name]) => name)

/** The plain tags are kept as a surface, since they are set like one, and
 *  shown with the other tags. */
export const CHIP = 'chip'
/** What the Surfaces tab lists. */
export const SURFACE_TAB_NAMES: string[] = SURFACE_NAMES.filter(name => name !== CHIP)

/** The strengths of text, strongest first. Each takes its color from a ramp. */
export const TEXT_NAMES: string[] = Object.keys(SLATE.text ?? {})

/** Every color that has a name and is picked from a ramp. The names are
 *  the color classes' (`bg-page`, `text-secondary`), so no two are alike. */
const NAMED: string[] = [...SURFACE_NAMES, ...TEXT_NAMES]
const sectionOf = (name: string): 'surfaces' | 'text' => (TEXT_NAMES.includes(name) ? 'text' : 'surfaces')

/** The surfaces a theme gives an opacity of their own (the fill,
 *  the card, the field, the well and the plain tags). The editor shows an opacity for these. */
export const SEE_THROUGH = new Set(Object.entries(SLATE.surfaces ?? {}).filter(([, value]) => isRampPick(value) && value.alpha !== undefined).map(([name]) => name))

export type SurfaceKey = 'ramp' | 'shade' | 'alpha'
export const SURFACE_KEYS: SurfaceKey[] = ['ramp', 'shade', 'alpha']
export type SurfacePick = RampPick & { alpha: number }

/** How far a surface's opacity can go: past 1 where it has fainter steps,
 *  which then keep rising until they are full too. */
export const surfaceMax = (name: string): number =>
  name === 'fill' ? FILL_MAX : (STEPPED_SURFACES as readonly string[]).includes(name) ? SURFACE_MAX : 1

/** The name a draft keeps one value of a surface under. The opacity is the
 *  CSS variable the classes read; the ramp and the shade are not variables,
 *  the surface's color variable is worked out from them. */
const surfaceDraft = (name: string, key: SurfaceKey): string => (key === 'alpha' ? `--c-${name}-a` : `--s-${name}-${key}`)

/** A surface or a strength of text as a theme's file has it; what it
 *  leaves out is Slate's. Text has no opacity of its own. */
function fileSurface(themeId: string, name: string): SurfacePick {
  if (sectionOf(name) === 'text') {
    const merged = { ...SLATE.text?.[name], ...themeFile(themeId).text?.[name] }
    return { ramp: merged.ramp ?? 'text', shade: merged.shade ?? '500', alpha: 1 }
  }
  const base = SLATE.surfaces?.[name], own = themeFile(themeId).surfaces?.[name]
  const merged = { ...(isRampPick(base) ? base : {}), ...(isRampPick(own) ? own : {}) }
  return { ramp: merged.ramp ?? 'surface', shade: merged.shade ?? '500', alpha: merged.alpha ?? 1 }
}

/** A surface right now, draft included, and which of its values the draft changed. */
export function surfaceValue(themeId: string, name: string, draft: Draft = getDraft(themeId)): SurfacePick & { changed: Record<SurfaceKey, boolean> } {
  const base = fileSurface(themeId, name)
  const raw = (key: SurfaceKey): string | undefined => draft[surfaceDraft(name, key)]
  const ramp = raw('ramp'), shade = raw('shade'), alpha = Number(raw('alpha'))
  return {
    ramp: ramp !== undefined && PICK_RAMPS.includes(ramp) ? ramp : base.ramp,
    shade: shade !== undefined && isShade(shade) ? shade : base.shade,
    alpha: raw('alpha') !== undefined && Number.isFinite(alpha) ? Math.min(surfaceMax(name), Math.max(0, alpha)) : base.alpha,
    changed: { ramp: ramp !== undefined, shade: shade !== undefined, alpha: raw('alpha') !== undefined },
  }
}

/** Changes one value of a surface. A value equal to the theme file's takes
 *  the change back out of the draft. */
export function setSurface(themeId: string, name: string, key: SurfaceKey, value: string | number): void {
  const base = fileSurface(themeId, name)
  changeDraft(themeId, draft => {
    if (String(value) === String(base[key])) delete draft[surfaceDraft(name, key)]
    else draft[surfaceDraft(name, key)] = String(value)
  })
}

export function resetSurface(themeId: string, name: string): void {
  changeDraft(themeId, draft => { for (const key of SURFACE_KEYS) delete draft[surfaceDraft(name, key)] })
}

/** The named colors that draw with a ramp right now, as the names their
 *  classes carry (`page`, `secondary`, `line`, `hover`): every surface
 *  and strength of text on the family, and the overlay's lines and hover. */
export function namesDrawnFrom(themeId: string, family: string): string[] {
  const on = (pick: RampPick): boolean => pick.ramp === family
  const names = NAMED.filter(name => on(surfaceValue(themeId, name)))
  for (const part of OVERLAY_PARTS) {
    const value = overlayValue(themeId, part)
    // A grid at 0 is not drawn, so it draws with no ramp.
    if (on(value) && (part !== 'grid' || value.amount > 0)) names.push(part)
  }
  return names
}

// ── buttons ─────────────────────────────────────────────────────────────────

export type ButtonKey = keyof ButtonSetting
export const BUTTON_KEYS: ButtonKey[] = ['look', 'ramp', 'shade', 'opacity']

/** What each kind of button is for, shown as a tooltip on its row. */
export const BUTTON_USES: Record<ButtonKind, string> = {
  primary: 'The main action of an area, checked boxes, toggled-on buttons, and the active part of a switch (radio buttons)',
  secondary: 'Ordinary buttons, such as Browse and Copy',
  danger: 'Actions that delete something or cannot be undone, such as Delete and Disconnect, and the mute button in the Player\'s multi-track controls',
  success: 'A button saying something is done, such as Saved. This color is also applied to buttons that start a job, such as Start all in the Converter.',
  tools: 'Buttons for tools, such as Clipping tools in the Player',
  caution: 'Actions that may require extra attention, such as exporting a thumbnail with missing images. This color is also applied to the solo button in the Player\'s multi-track controls and to buttons that turn a mode off, such as Stop Clipping.',
}

/** The name a draft keeps one value of a button under. Like the overlay's,
 *  it is not a CSS variable: the button's variables are worked out from it. */
const buttonDraft = (kind: ButtonKind, key: ButtonKey): string => `--b-${kind}-${key}`

/** A kind of button as a theme's file has it; what it leaves out is Slate's. */
function fileButton(themeId: string, kind: ButtonKind): ButtonSetting {
  return { ...(SLATE.buttons?.[kind] as ButtonSetting), ...(themeFile(themeId).buttons?.[kind] as Partial<ButtonSetting> | undefined) }
}

/** A kind of button right now, draft included, and which of its values the draft changed. */
export function buttonValue(themeId: string, kind: ButtonKind, draft: Draft = getDraft(themeId)): ButtonSetting & { changed: Record<ButtonKey, boolean> } {
  const base = fileButton(themeId, kind)
  const raw = (key: ButtonKey): string | undefined => draft[buttonDraft(kind, key)]
  const look = raw('look'), ramp = raw('ramp'), shade = raw('shade'), opacity = Number(raw('opacity'))
  return {
    look: look !== undefined && (BUTTON_LOOKS as readonly string[]).includes(look) ? look as ButtonLook : base.look,
    ramp: ramp !== undefined && PICK_RAMPS.includes(ramp) ? ramp : base.ramp,
    shade: shade !== undefined && isShade(shade) ? shade : base.shade,
    opacity: raw('opacity') !== undefined && Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : base.opacity,
    changed: { look: raw('look') !== undefined, ramp: raw('ramp') !== undefined, shade: raw('shade') !== undefined, opacity: raw('opacity') !== undefined },
  }
}

/** Changes one value of a kind of button. A value equal to the theme
 *  file's takes the change back out of the draft. */
export function setButton(themeId: string, kind: ButtonKind, key: ButtonKey, value: string | number): void {
  const base = fileButton(themeId, kind)
  changeDraft(themeId, draft => {
    if (String(value) === String(base[key])) delete draft[buttonDraft(kind, key)]
    else draft[buttonDraft(kind, key)] = String(value)
  })
}

export function resetButton(themeId: string, kind: ButtonKind): void {
  changeDraft(themeId, draft => { for (const key of BUTTON_KEYS) delete draft[buttonDraft(kind, key)] })
}

/** The kinds of button that draw with a ramp right now. */
export function buttonKindsUsing(themeId: string, family: string): ButtonKind[] {
  return BUTTON_KINDS.filter(kind => buttonValue(themeId, kind).ramp === family)
}

// ── shapes ──────────────────────────────────────────────────────────────────

export type CornerProp = 'shape' | 'radius'
const CORNER_PROPS: CornerProp[] = ['shape', 'radius']

/** The name a draft keeps one value of one corner under. Like a button's,
 *  it is not a CSS variable: the shape's variables are worked out from it. */
const shapeDraft = (name: ShapedName, corner: CornerKey, prop: CornerProp): string => `--h-${name}-${corner}-${prop}`

/** The four corners of a shaped thing as a theme's file has them; what it
 *  leaves out is Slate's. */
function fileCorners(themeId: string, name: ShapedName): Corners {
  return resolveCorners(themeFile(themeId).shapes?.[name], resolveCorners(SLATE.shapes?.[name]))
}

/** The four corners right now, draft included; which of them the draft
 *  changed, whether it changed any, and whether the four are alike. */
export function cornersValue(themeId: string, name: ShapedName, draft: Draft = getDraft(themeId)): { corners: Corners; changed: boolean; changedCorners: boolean[]; alike: boolean } {
  const changedCorners = [false, false, false, false]
  const corners = fileCorners(themeId, name).map((corner, i) => {
    const shape = draft[shapeDraft(name, CORNERS[i], 'shape')], rawRadius = draft[shapeDraft(name, CORNERS[i], 'radius')]
    const radius = Number(rawRadius)
    changedCorners[i] = shape !== undefined || rawRadius !== undefined
    return {
      shape: shape !== undefined && (CORNER_SHAPES as readonly string[]).includes(shape) ? shape as CornerShape : corner.shape,
      radius: rawRadius !== undefined && Number.isFinite(radius) ? Math.min(radiusMax(name), Math.max(0, radius)) : corner.radius,
    }
  }) as Corners
  return { corners, changed: changedCorners.some(Boolean), changedCorners, alike: cornersAlike(corners) }
}

/** Changes one value of one corner, or of all four. A value equal to the
 *  theme file's takes the change back out of the draft. */
export function setCorner(themeId: string, name: ShapedName, corner: CornerKey | 'all', prop: CornerProp, value: string | number): void {
  const base = fileCorners(themeId, name)
  changeDraft(themeId, draft => {
    CORNERS.forEach((key, i) => {
      if (corner !== 'all' && corner !== key) return
      if (String(value) === String(base[i][prop])) delete draft[shapeDraft(name, key, prop)]
      else draft[shapeDraft(name, key, prop)] = String(value)
    })
  })
}

/** Makes all four corners what the top left one is. */
export function joinCorners(themeId: string, name: ShapedName): void {
  const first = cornersValue(themeId, name).corners[0]
  const base = fileCorners(themeId, name)
  changeDraft(themeId, draft => {
    CORNERS.forEach((key, i) => {
      for (const prop of CORNER_PROPS) {
        if (String(first[prop]) === String(base[i][prop])) delete draft[shapeDraft(name, key, prop)]
        else draft[shapeDraft(name, key, prop)] = String(first[prop])
      }
    })
  })
}

/** Puts one corner back to what the theme's file has. */
export function resetCorner(themeId: string, name: ShapedName, corner: CornerKey): void {
  changeDraft(themeId, draft => { for (const prop of CORNER_PROPS) delete draft[shapeDraft(name, corner, prop)] })
}

export function resetShape(themeId: string, name: ShapedName): void {
  changeDraft(themeId, draft => { for (const key of CORNERS) for (const prop of CORNER_PROPS) delete draft[shapeDraft(name, key, prop)] })
}

/** The name a draft keeps the border thickness of one side under. */
const borderDraft = (name: ShapedName, side: SideKey): string => `--h-${name}-border-${side}`

/** The border thickness of the four sides as a theme's file has them; what
 *  it leaves out is Slate's. */
function fileBorder(themeId: string, name: ShapedName): Sides {
  return heldBorder(name, resolveBorder(themeFile(themeId).shapes?.[name], resolveBorder(SLATE.shapes?.[name])))
}

/** The four border thicknesses right now, draft included; which sides the
 *  draft changed, whether it changed any, and whether the four are alike. */
export function borderValue(themeId: string, name: ShapedName, draft: Draft = getDraft(themeId)): { sides: Sides; changed: boolean; changedSides: boolean[]; alike: boolean } {
  const changedSides = [false, false, false, false]
  const sides = fileBorder(themeId, name).map((own, i) => {
    const raw = draft[borderDraft(name, SIDES[i])], n = Number(raw)
    changedSides[i] = raw !== undefined
    return raw !== undefined && Number.isFinite(n) ? Math.min(borderMax(name), Math.max(borderMin(name), n)) : own
  }) as Sides
  return { sides, changed: changedSides.some(Boolean), changedSides, alike: sidesAlike(sides) }
}

/** Changes the border thickness of one side, or of all four. A value equal
 *  to the theme file's takes the change back out of the draft. */
export function setBorder(themeId: string, name: ShapedName, side: SideKey | 'all', value: number): void {
  const base = fileBorder(themeId, name)
  changeDraft(themeId, draft => {
    SIDES.forEach((key, i) => {
      if (side !== 'all' && side !== key) return
      if (value === base[i]) delete draft[borderDraft(name, key)]
      else draft[borderDraft(name, key)] = String(value)
    })
  })
}

/** Makes all four sides as thick as the top one. */
export function joinSides(themeId: string, name: ShapedName): void {
  setBorder(themeId, name, 'all', borderValue(themeId, name).sides[0])
}

/** Puts one side's border, or all four, back to what the theme's file has. */
export function resetBorder(themeId: string, name: ShapedName, side: SideKey | 'all' = 'all'): void {
  changeDraft(themeId, draft => { for (const key of SIDES) if (side === 'all' || side === key) delete draft[borderDraft(name, key)] })
}

/** The name a draft keeps the mark of a checked box under. */
const MARK_DRAFT = '--h-checkbox-mark'

/** The mark of a checked box as a theme's file has it; what it leaves out
 *  is Slate's. */
function fileMark(themeId: string): CheckMark {
  const mark = resolveMark(themeFile(themeId).shapes?.checkbox, resolveMark(SLATE.shapes?.checkbox))
  return isCheckMark(mark) ? mark : 'check'
}

/** The mark right now, draft included, and whether the draft changed it. */
export function markValue(themeId: string, draft: Draft = getDraft(themeId)): { mark: CheckMark; changed: boolean } {
  const raw = draft[MARK_DRAFT]
  return { mark: isCheckMark(raw) ? raw : fileMark(themeId), changed: raw !== undefined }
}

/** Changes the mark. The theme file's own takes the change back out of the draft. */
export function setMark(themeId: string, mark: CheckMark): void {
  const base = fileMark(themeId)
  changeDraft(themeId, draft => { if (mark === base) delete draft[MARK_DRAFT]; else draft[MARK_DRAFT] = mark })
}

export function resetMark(themeId: string): void {
  changeDraft(themeId, draft => { delete draft[MARK_DRAFT] })
}

// The fonts (the theme file's `fonts`, src/shared/themeFonts.ts): for each
// kind of text a family name, a size, a weight and a spacing, and the other
// axes of a variable font. They belong to the Style half, so a draft keeps
// them under the Style half's prefix, the numbers as text; an axis has an
// entry of its own, by its tag.
type FontProp = Exclude<keyof FontValue, 'axes'>
const FONT_PROPS: FontProp[] = ['family', 'size', 'weight', 'spacing']
const fontDraft = (kind: FontKind, prop: FontProp = 'family'): string => (prop === 'family' ? `--h-font-${kind}` : `--h-font-${kind}-${prop}`)
const FONT_CHECKS: { [P in Exclude<FontProp, 'family'>]: (value: unknown) => value is number } = { size: isFontSize, weight: isFontWeight, spacing: isFontSpacing }
const axisPrefix = (kind: FontKind): string => `--h-font-${kind}-axis-`
const axisDraft = (kind: FontKind, tag: string): string => `${axisPrefix(kind)}${tag}`
const axisEntries = (kind: FontKind, draft: Draft): string[] => Object.keys(draft).filter(name => name.startsWith(axisPrefix(kind)))
const isOtherAxis = (tag: string): boolean => isAxisTag(tag) && !OWN_AXES.includes(tag)

/** One kind of text as a theme's file has it; what it leaves out is
 *  Slate's. */
function fileFont(themeId: string, kind: FontKind): FontValue {
  const slate = readFont(SLATE.fonts?.[kind], PLAIN_FONT)
  const base = typeof slate === 'string' ? PLAIN_FONT : slate
  const own = readFont(themeFile(themeId).fonts?.[kind], base)
  return typeof own === 'string' ? base : own
}

/** The font right now, draft included, and whether the draft changed any
 *  part of it. */
export function fontValue(themeId: string, kind: FontKind, draft: Draft = getDraft(themeId)): FontValue & { changed: boolean } {
  const file = fileFont(themeId, kind)
  const given = draft[fontDraft(kind)]
  const family = isFontName(given) ? given : file.family
  const number = (prop: Exclude<FontProp, 'family'>): number => { const raw = draft[fontDraft(kind, prop)]; return raw !== undefined && FONT_CHECKS[prop](Number(raw)) ? Number(raw) : file[prop] }
  // Axes belong to a font: the file's count while its family is the one on show.
  const axes: Record<string, number> = family === file.family ? { ...file.axes } : {}
  const entries = axisEntries(kind, draft)
  for (const name of entries) {
    const tag = name.slice(axisPrefix(kind).length), value = Number(draft[name])
    if (isOtherAxis(tag) && draft[name] !== '' && isAxisValue(value)) axes[tag] = roundAxis(value)
  }
  return { family, size: number('size'), weight: number('weight'), spacing: number('spacing'), axes, changed: entries.length > 0 || FONT_PROPS.some(prop => draft[fontDraft(kind, prop)] !== undefined) }
}

/** Changes a font's family. The theme file's own takes the change back out
 *  of the draft. What was set for the other axes goes with the font it was
 *  set for. */
export function setFont(themeId: string, kind: FontKind, family: string): void {
  if (!isFontName(family)) return
  const base = fileFont(themeId, kind).family
  changeDraft(themeId, draft => {
    for (const name of axisEntries(kind, draft)) delete draft[name]
    if (family === base) delete draft[fontDraft(kind)]; else draft[fontDraft(kind)] = family
  })
}

/** Changes one of a font's other axes. `plain` is the value the axis has
 *  when a theme says nothing about it (the font's own, or what the kind of
 *  text gives it): setting that takes the entry out again, unless the
 *  theme's file has another value to be changed back from. */
export function setFontAxis(themeId: string, kind: FontKind, tag: string, value: number, plain: number): void {
  if (!isOtherAxis(tag)) return
  const next = roundAxis(Math.min(FONT_AXES.max, Math.max(FONT_AXES.min, value)))
  if (!isAxisValue(next)) return
  const file = fileFont(themeId, kind)
  changeDraft(themeId, draft => {
    const given = draft[fontDraft(kind)]
    const saved = (isFontName(given) ? given : file.family) === file.family ? file.axes[tag] : undefined
    const name = axisDraft(kind, tag)
    if (next === (saved ?? roundAxis(plain))) delete draft[name]
    else if (draft[name] !== undefined || axisEntries(kind, draft).length < FONT_AXES.count) draft[name] = String(next)
  })
}

/** Changes a font's size, weight or spacing, kept inside the range a theme
 *  may give. */
export function setFontNumber(themeId: string, kind: FontKind, prop: Exclude<FontProp, 'family'>, value: number): void {
  const range = prop === 'size' ? FONT_SIZE : prop === 'weight' ? FONT_WEIGHT : FONT_SPACING
  const inside = Math.min(range.max, Math.max(range.min, value))
  const next = prop === 'spacing' ? roundSpacing(inside) : Math.round(inside)
  if (!FONT_CHECKS[prop](next)) return
  const base = fileFont(themeId, kind)[prop]
  changeDraft(themeId, draft => { if (next === base) delete draft[fontDraft(kind, prop)]; else draft[fontDraft(kind, prop)] = String(next) })
}

export function resetFont(themeId: string, kind: FontKind): void {
  changeDraft(themeId, draft => {
    for (const prop of FONT_PROPS) delete draft[fontDraft(kind, prop)]
    for (const name of axisEntries(kind, draft)) delete draft[name]
  })
}

// ── hex and channels ────────────────────────────────────────────────────────

export const isHex = (s: string): boolean => /^#[0-9a-f]{6}$/i.test(s)

const toChannels = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

const toHex = (channels: string): string =>
  '#' + channels.trim().split(/\s+/).map(c => Number(c).toString(16).padStart(2, '0')).join('')

// ── drafts ──────────────────────────────────────────────────────────────────

/** CSS variable name to its raw value: channels for a color, a number for an opacity. */
export type Draft = Record<string, string>

const STORAGE_PREFIX = 'sm.themeDraft.'

// Until 2026-12-14 a draft was kept across restarts, in localStorage, and
// stayed applied with the editor closed. One left from then is not applied
// any more. It is set aside once, whole, under another name, in case it is
// wanted back.
const SET_ASIDE_PREFIX = 'sm.themeDraftSetAside.'
try {
  for (const key of Object.keys(localStorage).filter(k => k.startsWith(STORAGE_PREFIX))) {
    const raw = localStorage.getItem(key)
    if (raw && raw !== '{}') localStorage.setItem(SET_ASIDE_PREFIX + key.slice(STORAGE_PREFIX.length), raw)
    localStorage.removeItem(key)
  }
} catch { /* nothing is kept then, and nothing to set aside */ }
const EMPTY: Draft = {}
const drafts = new Map<string, Draft>()
const listeners = new Set<() => void>()
const emit = (): void => { for (const l of listeners) l() }
const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function getDraft(themeId: string): Draft {
  let d = drafts.get(themeId)
  if (!d) {
    d = EMPTY
    try {
      const raw = sessionStorage.getItem(STORAGE_PREFIX + themeId)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (parsed && typeof parsed === 'object') d = parsed as Draft
    } catch { /* an unreadable draft counts as none */ }
    const read = d
    d = withoutSettled(themeId, withTodaysNames(read))
    // A draft whose names were only brought up to date is kept that way.
    if (d !== read) { try { if (Object.keys(d).length) sessionStorage.setItem(STORAGE_PREFIX + themeId, JSON.stringify(d)); else sessionStorage.removeItem(STORAGE_PREFIX + themeId) } catch { /* it still applies for this run */ } }
    drafts.set(themeId, d)
  }
  return d
}

/** Every name a draft can hold. A draft kept from an earlier version of the
 *  editor may hold others (a color that has since become something else);
 *  those are dropped, since nothing here could show or reset them. */
const DRAFT_NAMES = new Set<string>([
  ...TOKENS.flatMap(t => (t.alphaVar ? [t.varName, t.alphaVar] : [t.varName])),
  ...OVERLAY_PARTS.flatMap(part => OVERLAY_KEYS.map(key => overlayDraft(part, key))),
  ...SURFACE_NAMES.flatMap(name => SURFACE_KEYS.map(key => surfaceDraft(name, key))),
  ...TEXT_NAMES.flatMap(name => [surfaceDraft(name, 'ramp'), surfaceDraft(name, 'shade')]),
  ...BUTTON_KINDS.flatMap(kind => BUTTON_KEYS.map(key => buttonDraft(kind, key))),
  ...SHAPED.flatMap(name => CORNERS.flatMap(corner => CORNER_PROPS.map(prop => shapeDraft(name, corner, prop)))),
  ...SHAPED.flatMap(name => SIDES.map(side => borderDraft(name, side))),
  MARK_DRAFT,
  ...GRID_KEYS.map(gridDraft),
])

/** Where a draft is kept once, whole, before values it holds are dropped
 *  because this version no longer has them (a surface's own color, from
 *  before the surfaces took their colors from a ramp). */
const BACKUP_PREFIX = 'sm.themeDraftBackup.'

/** A draft without the values its theme's file already holds. Once a
 *  draft has been copied into the file, it empties itself this way. */
function withoutSettled(themeId: string, draft: Draft): Draft {
  let out = draft
  for (const name of Object.keys(draft)) {
    if (DRAFT_NAMES.has(name)) continue
    if (out === draft) {
      out = { ...draft }
      try { if (localStorage.getItem(BACKUP_PREFIX + themeId) === null) localStorage.setItem(BACKUP_PREFIX + themeId, JSON.stringify(draft)) } catch { /* the draft is cleaned all the same */ }
    }
    delete out[name]
  }
  for (const token of TOKENS) {
    const base = themeValue(themeId, token)
    const drop = (name: string | undefined, same: (raw: string) => boolean): void => {
      if (name === undefined || out[name] === undefined || !same(out[name])) return
      if (out === draft) out = { ...draft }
      delete out[name]
    }
    drop(token.varName, raw => raw === toChannels(base.hex))
    drop(token.alphaVar, raw => Number(raw) === base.alpha)
  }
  for (const part of OVERLAY_PARTS) {
    const overlay = fileOverlay(themeId, part)
    for (const key of OVERLAY_KEYS) {
      const raw = out[overlayDraft(part, key)]
      if (raw === undefined) continue
      if (key === 'amount' ? Number(raw) !== overlay.amount : raw !== overlay[key]) continue
      if (out === draft) out = { ...draft }
      delete out[overlayDraft(part, key)]
    }
  }
  for (const name of NAMED) {
    const surface = fileSurface(themeId, name)
    for (const key of SURFACE_KEYS) {
      const raw = out[surfaceDraft(name, key)]
      if (raw === undefined) continue
      if (key === 'alpha' ? Number(raw) !== surface.alpha : raw !== surface[key]) continue
      if (out === draft) out = { ...draft }
      delete out[surfaceDraft(name, key)]
    }
  }
  for (const kind of BUTTON_KINDS) {
    const button = fileButton(themeId, kind)
    for (const key of BUTTON_KEYS) {
      const raw = out[buttonDraft(kind, key)]
      if (raw === undefined || raw !== String(button[key])) continue
      if (out === draft) out = { ...draft }
      delete out[buttonDraft(kind, key)]
    }
  }
  for (const name of SHAPED) {
    const corners = fileCorners(themeId, name)
    CORNERS.forEach((corner, i) => {
      for (const prop of CORNER_PROPS) {
        const raw = out[shapeDraft(name, corner, prop)]
        if (raw === undefined || raw !== String(corners[i][prop])) continue
        if (out === draft) out = { ...draft }
        delete out[shapeDraft(name, corner, prop)]
      }
    })
    const border = fileBorder(themeId, name)
    SIDES.forEach((side, i) => {
      const raw = out[borderDraft(name, side)]
      if (raw === undefined || raw !== String(border[i])) return
      if (out === draft) out = { ...draft }
      delete out[borderDraft(name, side)]
    })
  }
  if (out[MARK_DRAFT] !== undefined && out[MARK_DRAFT] === fileMark(themeId)) {
    if (out === draft) out = { ...draft }
    delete out[MARK_DRAFT]
  }
  const grid = fileGrid(themeId)
  for (const key of GRID_KEYS) {
    if (out[gridDraft(key)] === undefined || out[gridDraft(key)] !== String(grid[key])) continue
    if (out === draft) out = { ...draft }
    delete out[gridDraft(key)]
  }
  for (const kind of FONT_KINDS) {
    const file = fileFont(themeId, kind)
    for (const [name, saved] of FONT_PROPS.map(prop => [fontDraft(kind, prop), String(file[prop])])) {
      if (out[name] === undefined || out[name] !== saved) continue
      if (out === draft) out = { ...draft }
      delete out[name]
    }
    // An axis the file has at the same value, for the same family.
    if (out[fontDraft(kind)] !== undefined) continue
    for (const name of axisEntries(kind, out)) {
      const saved = file.axes[name.slice(axisPrefix(kind).length)]
      if (saved === undefined || out[name] !== String(saved)) continue
      if (out === draft) out = { ...draft }
      delete out[name]
    }
  }
  if (out !== draft) {
    try {
      if (Object.keys(out).length) sessionStorage.setItem(STORAGE_PREFIX + themeId, JSON.stringify(out))
      else sessionStorage.removeItem(STORAGE_PREFIX + themeId)
    } catch { /* the cleaned draft still applies for this run */ }
  }
  return out
}

function storeDraft(themeId: string, draft: Draft): void {
  drafts.set(themeId, draft)
  try {
    if (Object.keys(draft).length) sessionStorage.setItem(STORAGE_PREFIX + themeId, JSON.stringify(draft))
    else sessionStorage.removeItem(STORAGE_PREFIX + themeId)
  } catch { /* the draft still applies for this run */ }
}

// The variables this module has written on <html>, so a theme switch or a
// reset can take exactly those away again.
let applied: string[] = []
let appliedTheme: string | null = null

/** Writes a theme's draft on <html>, replacing whatever draft was there. */
export function applyDraft(themeId: string): void {
  const style = document.documentElement.style
  for (const name of applied) style.removeProperty(name)
  const draft = getDraft(themeId)
  const vars: Record<string, string> = {}
  const ramps = new Set<string>()
  const buttons = new Set<ButtonKind>()
  const surfaces = new Set<string>()
  const shapes = new Set<ShapedName>()
  const fonts = new Set<FontKind>()
  let overlayChanged = false
  let gridChanged = false
  for (const [name, value] of Object.entries(draft)) {
    const ramp = RAMP_OF.get(name)
    if (ramp) ramps.add(ramp)
    else if (name.startsWith('--o-')) overlayChanged = true
    else if (name.startsWith('--h-grid-')) gridChanged = true
    else if (name.startsWith('--s-')) { const surface = NAMED.find(s => name === `--s-${s}-ramp` || name === `--s-${s}-shade`); if (surface) surfaces.add(surface) }
    else if (name.startsWith('--b-')) { const kind = BUTTON_KINDS.find(k => name.startsWith(`--b-${k}-`)); if (kind) buttons.add(kind) }
    else if (name.startsWith('--h-font-')) { const kind = FONT_KINDS.find(k => name.startsWith(axisPrefix(k)) || FONT_PROPS.some(prop => name === fontDraft(k, prop))); if (kind) fonts.add(kind) }
    else if (name.startsWith('--h-')) { const shaped = SHAPED.find(s => name.startsWith(`--h-${s}-`)); if (shaped) shapes.add(shaped) }
    else vars[name] = value
  }
  // A ramp whose colors changed may run the other way now (dark to light,
  // as a light theme's do), and what counts steps along it follows: the
  // buttons drawn in it and the plain tags, and with the surfaces the tag
  // colors and what the browser draws itself.
  const runs = (family: string): boolean => runsDarkToLight(rampHandles(themeId, family, draft))
  for (const kind of BUTTON_KINDS) if (ramps.has(buttonValue(themeId, kind, draft).ramp)) buttons.add(kind)
  if (ramps.has('surface')) for (const token of TOKENS) if (token.single && token.ramp) ramps.add(token.ramp)
  // Whether the page is light, which the checkerboards, the dimming and the
  // browser's own drawings go by (themeVariables.ts).
  const page = surfaceValue(themeId, 'page', draft)
  if (surfaces.has('page') || ramps.has(page.ramp)) {
    const light = isLightColor(rampShades(themeId, page.ramp, draft)[page.shade])
    vars['--page-light'] = light ? '1' : '0'
    vars['--color-scheme'] = light ? 'light' : 'dark'
  }
  // A changed value of a button changes that kind's variables, which are
  // what the button reads.
  for (const kind of buttons) { const value = buttonValue(themeId, kind, draft); Object.assign(vars, buttonVariables(kind, value, runs(value.ramp))) }
  // A changed corner changes the variables of that shape, all four corners
  // of it, which are what the element reads.
  for (const name of shapes) Object.assign(vars, shapeVariables(name, cornersValue(themeId, name, draft).corners), borderVariables(name, borderValue(themeId, name, draft).sides))
  if (shapes.has('checkbox')) Object.assign(vars, markVariables(markValue(themeId, draft).mark))
  // A changed part of a font changes all the variables of that kind: what
  // the size comes to depends on the family too, and so do the axes.
  for (const kind of fonts) { const { family, size, weight, spacing, axes } = fontValue(themeId, kind, draft); Object.assign(vars, fontVariables({ [kind]: { family, size, weight, spacing, axes } })) }
  // A color picked from a ramp is written as that ramp shade's variable,
  // so it keeps following the ramp.
  const shadeVar = (pick: RampPick): string => `var(--c-${pick.ramp}-${pick.shade})`
  // A changed overlay value changes the lines and the hover tint, which
  // are the variables the app reads: each in its picked shade, at the
  // opacity its amount stands for.
  if (overlayChanged) {
    const line = overlayValue(themeId, 'line', draft), hover = overlayValue(themeId, 'hover', draft)
    for (const [name, alpha] of Object.entries(overlayOpacities({ line: line.amount, hover: hover.amount }))) {
      vars[`--c-${name}`] = shadeVar(name === 'hover' ? hover : line)
      vars[`--c-${name}-a`] = String(alpha)
    }
    const grid = overlayValue(themeId, 'grid', draft)
    vars['--c-grid'] = shadeVar(grid)
    vars['--c-grid-a'] = String(grid.amount)
  }
  // A changed pattern, spacing or thickness of the grid changes the images
  // it is drawn with (themeGrid.ts).
  if (gridChanged) Object.assign(vars, gridVariables(gridValue(themeId, draft)))
  // A changed ramp or shade of a surface or a strength of text changes its
  // color variable. (A surface's opacity is a variable of its own and went
  // into the list above.)
  for (const name of surfaces) vars[`--c-${name}`] = shadeVar(surfaceValue(themeId, name, draft))
  // A changed Fill changes the fainter and the stronger fill with it.
  if (surfaces.has('fill') || draft['--c-fill-a'] !== undefined) {
    const fill = surfaceValue(themeId, 'fill', draft)
    for (const [name, alpha] of Object.entries(fillOpacities(fill.alpha))) {
      vars[`--c-${name}`] = shadeVar(fill)
      vars[`--c-${name}-a`] = String(alpha)
    }
  }
  // A changed color of the plain tags changes their outline and text too.
  const chip = surfaceValue(themeId, CHIP, draft)
  if (surfaces.has(CHIP) || draft[`--c-${CHIP}-a`] !== undefined || ramps.has(chip.ramp)) Object.assign(vars, chipVariables(chip, runs(chip.ramp)))
  // A changed ramp color changes the ramp's shades, which are the variables
  // the app reads.
  for (const family of ramps) {
    for (const [stop, hex] of Object.entries(rampShades(themeId, family, draft))) vars[`--c-${family}-${stop}`] = toChannels(hex)
    // Its dot is one of those shades, by the way the ramp runs now. (A tag
    // color is no ramp of its own and has no dot.)
    if (!family.startsWith('tag-')) vars[`--c-${family}-dot`] = `var(--c-${family}-${dotShade(runs(family))})`
  }
  applied = Object.keys(vars)
  for (const name of applied) style.setProperty(name, vars[name])
  appliedTheme = themeId
  // The window's border follows the line color, which a theme switch or a
  // change of the draft may just have changed; so may the colors that are
  // drawn on a canvas.
  syncWindowBorder()
  themeColorsChanged()
}

function changeDraft(themeId: string, change: (draft: Draft) => void): void {
  const next = { ...getDraft(themeId) }
  change(next)
  storeDraft(themeId, next)
  if (appliedTheme === themeId) applyDraft(themeId)
  emit()
}

/** A token's current value: the draft's if it has one, else the theme's. */
export function tokenValue(themeId: string, token: ThemeToken, draft: Draft = getDraft(themeId)): TokenValue & { changed: boolean } {
  const base = themeValue(themeId, token)
  const channels = draft[token.varName]
  const alpha = token.alphaVar ? draft[token.alphaVar] : undefined
  return {
    hex: channels !== undefined ? toHex(channels) : base.hex,
    alpha: alpha !== undefined ? Number(alpha) : base.alpha,
    changed: channels !== undefined || alpha !== undefined,
  }
}

/** Sets a token in a theme's draft. A value equal to the theme's own drops
 *  out of the draft, so the draft only ever holds real changes. */
export function setToken(themeId: string, token: ThemeToken, value: Partial<TokenValue>): void {
  const base = themeValue(themeId, token)
  changeDraft(themeId, draft => {
    if (value.hex !== undefined && isHex(value.hex)) {
      if (value.hex.toLowerCase() === base.hex.toLowerCase()) delete draft[token.varName]
      else draft[token.varName] = toChannels(value.hex)
    }
    if (value.alpha !== undefined && token.alphaVar) {
      const a = Math.min(1, Math.max(0, value.alpha))
      if (a === base.alpha) delete draft[token.alphaVar]
      else draft[token.alphaVar] = String(a)
    }
  })
}

/** A ramp's three colors as they stand: the draft's where it has them. */
export function rampHandles(themeId: string, family: string, draft: Draft = getDraft(themeId)): RampHandles {
  const of = (key: string): string => {
    const token = TOKENS.find(t => t.ramp === family && t.label === key)
    return token ? tokenValue(themeId, token, draft).hex : '#000000'
  }
  return { from: of('from'), mid: of('mid'), to: of('to') }
}

/** The eleven shades a ramp has right now, draft included: from its three
 *  colors, or for a tag color from its one. */
export function rampShades(themeId: string, family: string, draft: Draft = getDraft(themeId)): Record<string, string> {
  const single = TOKENS.find(t => t.single && t.ramp === family)
  // A tag's shades run the way the theme's surfaces do.
  if (single) return tagRamp(tokenValue(themeId, single, draft).hex, runsDarkToLight(rampHandles(themeId, 'surface', draft)))
  return generateRamp(rampHandles(themeId, family, draft))
}

/** One shade of a family right now, draft included. */
export function shadeHex(themeId: string, family: string, shade: string, draft: Draft = getDraft(themeId)): string | undefined {
  return TOKENS.some(t => t.ramp === family) ? rampShades(themeId, family, draft)[shade] : undefined
}

/** What a theme's contrast depends on, as it stands right now, draft
 *  included (src/shared/themeContrast.ts). */
export function contrastTheme(themeId: string, draft: Draft = getDraft(themeId)): ContrastTheme {
  const pick = ({ ramp, shade }: RampPick): RampPick => ({ ramp, shade })
  return {
    colors: Object.fromEntries(PICK_RAMPS.map(family => [family, rampHandles(themeId, family, draft)])),
    surfaces: Object.fromEntries(SURFACE_NAMES.map(name => { const value = surfaceValue(themeId, name, draft); return [name, { ...pick(value), alpha: value.alpha }] })),
    text: Object.fromEntries(TEXT_NAMES.map(name => [name, pick(surfaceValue(themeId, name, draft))])),
    buttons: Object.fromEntries(BUTTON_KINDS.map(kind => { const { look, ramp, shade, opacity } = buttonValue(themeId, kind, draft); return [kind, { look, ramp, shade, opacity }] })),
  }
}

/** Gives one of a ramp's three colors the value that mends a contrast. */
export function applyRampFix(themeId: string, fix: RampFix): void {
  const token = TOKENS.find(t => t.ramp === fix.family && t.label === fix.handle)
  if (token) setToken(themeId, token, { hex: fix.hex })
}

export function resetToken(themeId: string, token: ThemeToken): void {
  changeDraft(themeId, draft => {
    delete draft[token.varName]
    if (token.alphaVar) delete draft[token.alphaVar]
  })
}

export function resetDraft(themeId: string): void {
  changeDraft(themeId, draft => { for (const k of Object.keys(draft)) delete draft[k] })
}

/** The id of every theme a draft is kept for, read or not yet. */
function draftIds(): Set<string> {
  const ids = new Set<string>(drafts.keys())
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(STORAGE_PREFIX)) ids.add(key.slice(STORAGE_PREFIX.length))
    }
  } catch { /* the drafts read so far are then all there is */ }
  return ids
}

/** The themes that have unsaved changes right now. A draft left behind by
 *  a theme that no longer exists is not counted. */
export function themesWithDrafts(): string[] {
  return [...draftIds()].filter(id => themeFileOf(id) !== undefined && Object.keys(getDraft(id)).length > 0)
}

/** Throws away every theme's unsaved changes: what closing the editor does. */
export function clearAllDrafts(): void {
  for (const id of draftIds()) storeDraft(id, {})
  if (appliedTheme !== null) applyDraft(appliedTheme)
  emit()
}

export function useDraft(themeId: string): Draft {
  return useSyncExternalStore(subscribe, () => getDraft(themeId))
}

/** How many tokens a theme's draft changes. */
export function draftSize(themeId: string, draft: Draft = getDraft(themeId)): number {
  const overlay = OVERLAY_PARTS.reduce((n, part) => { const changed = overlayValue(themeId, part, draft).changed; return n + OVERLAY_KEYS.filter(k => changed[k]).length }, 0)
  const buttons = BUTTON_KINDS.reduce((n, kind) => { const changed = buttonValue(themeId, kind, draft).changed; return n + BUTTON_KEYS.filter(k => changed[k]).length }, 0)
  const surfaces = NAMED.reduce((n, name) => { const changed = surfaceValue(themeId, name, draft).changed; return n + SURFACE_KEYS.filter(k => changed[k]).length }, 0)
  // A value set for all four corners or sides at once is one change, not four.
  const asOne = (set: (string | undefined)[]): number => {
    const given = set.filter(value => value !== undefined)
    return given.length === 4 && given.every(value => value === given[0]) ? 1 : given.length
  }
  const shapes = SHAPED.reduce((n, name) => n
    + CORNER_PROPS.reduce((m, prop) => m + asOne(CORNERS.map(corner => draft[shapeDraft(name, corner, prop)])), 0)
    + asOne(SIDES.map(side => draft[borderDraft(name, side)])), 0) + (draft[MARK_DRAFT] !== undefined ? 1 : 0)
    + GRID_KEYS.filter(key => draft[gridDraft(key)] !== undefined).length
    + FONT_KINDS.reduce((n, kind) => n + FONT_PROPS.filter(prop => draft[fontDraft(kind, prop)] !== undefined).length + axisEntries(kind, draft).length, 0)
  return TOKENS.filter(t => tokenValue(themeId, t, draft).changed).length + overlay + buttons + surfaces + shapes
}

/** The theme's file with its draft written in, as JSON text: what the Copy
 *  button gives, and what a save starts from (custom.ts makes it whole). */
export function exportThemeFile(themeId: string): string {
  const file = themeFile(themeId)
  const out: ThemeFile = JSON.parse(JSON.stringify(file))
  const draft = getDraft(themeId)
  for (const token of TOKENS) {
    const v = tokenValue(themeId, token, draft)
    if (!v.changed) continue
    const [section, a, b] = token.path
    if (section === 'surfaces') (out.surfaces ??= {})[a] = v.alpha === 1 ? v.hex : { color: v.hex, alpha: v.alpha }
    else if (section === 'tags') (out.tags ??= {})[a] = v.hex
    else out.colors = { ...out.colors, [a]: { ...out.colors?.[a], [b]: v.hex } }
  }
  for (const part of OVERLAY_PARTS) {
    const overlay = overlayValue(themeId, part, draft)
    for (const key of OVERLAY_KEYS) {
      if (overlay.changed[key]) out.overlay = { ...out.overlay, [part]: { ...out.overlay?.[part], [key === 'amount' ? AMOUNT_NAME : key]: overlay[key] } }
    }
  }
  // The grid's thickness goes in as it was set, not as it is held.
  const grid = gridValue(themeId, draft)
  for (const key of GRID_KEYS) {
    if (grid.changed[key]) out.overlay = { ...out.overlay, grid: { ...out.overlay?.grid, [key]: grid[key] } }
  }
  for (const name of NAMED) {
    const surface = surfaceValue(themeId, name, draft)
    if (!SURFACE_KEYS.some(key => surface.changed[key])) continue
    if (sectionOf(name) === 'text') { (out.text ??= {})[name] = { ramp: surface.ramp, shade: surface.shade }; continue }
    // The whole pick, so the file reads the same for every surface; the
    // opacity only where the surface has one.
    const pick: SurfaceValue = { ramp: surface.ramp, shade: surface.shade, ...(SEE_THROUGH.has(name) || surface.alpha !== 1 ? { alpha: surface.alpha } : {}) }
    ;(out.surfaces ??= {})[name] = pick
  }
  for (const kind of BUTTON_KINDS) {
    const button = buttonValue(themeId, kind, draft)
    for (const key of BUTTON_KEYS) {
      if (button.changed[key]) out.buttons = { ...out.buttons, [kind]: { ...out.buttons?.[kind], [key]: button[key] } }
    }
  }
  for (const name of SHAPED) {
    const shape = cornersValue(themeId, name, draft), border = borderValue(themeId, name, draft)
    const mark = name === 'checkbox' ? markValue(themeId, draft) : null
    if (shape.changed || border.changed || mark?.changed) out.shapes = { ...out.shapes, [name]: { ...shapeValueOf(shape.corners), border: borderValueOf(border.sides), ...(mark ? { mark: mark.mark } : {}) } }
  }
  for (const kind of FONT_KINDS) {
    const font = fontValue(themeId, kind, draft)
    if (font.changed) out.fonts = { ...out.fonts, [kind]: { family: font.family, size: font.size, weight: font.weight, spacing: font.spacing, axes: font.axes } }
  }
  return JSON.stringify(out, null, 2) + '\n'
}

// ── the editor panel's open state ───────────────────────────────────────────

let editorOpen = false
export function setThemeEditorOpen(open: boolean): void {
  if (editorOpen === open) return
  editorOpen = open
  emit()
}
export function useThemeEditorOpen(): boolean {
  return useSyncExternalStore(subscribe, () => editorOpen)
}
