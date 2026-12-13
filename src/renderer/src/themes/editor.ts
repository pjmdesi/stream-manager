// The data side of the theme editor (Dev Tools): the list of colors a theme
// can set, and drafts.
//
// A draft is a set of changed colors for one theme. It is written on <html>
// as CSS variables, on top of the theme's own values, so the app recolors at
// once, and it is kept in localStorage per theme, so it survives a restart.
// It ends when it is reset, or when its values are copied into the theme's
// file (the editor's Copy button gives that file's text).
import { useSyncExternalStore } from 'react'
import { generateRamp, isRampHandles, tagRamp, type RampHandles } from '../../../shared/themeRamp'
import { overlayColors, fillSteps, type Overlay } from '../../../shared/themeOverlay'
import { buttonVariables, buttonShades, BUTTON_KINDS, BUTTON_LOOKS, BUTTON_SHADES, type ButtonKind, type ButtonLook, type ButtonSetting } from '../../../shared/themeButtons'
import { SLATE, THEME_FILES, type SurfaceValue, type ThemeFile } from './files'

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
  /** 'surfaces', 'text', 'tags' (a color of the tag
   *  palette), or a color family's name. */
  group: string
  label: string
  /** Where the value sits in a theme file. */
  path: ['base', string] | ['surfaces', string] | ['colors', string] | ['colors', string, string] | ['tags', string]
}

export interface TokenValue {
  hex: string
  alpha: number
}

/** Every color a theme can set, read off the default theme's file. */
export const TOKENS: ThemeToken[] = (() => {
  const out: ThemeToken[] = []
  for (const name of Object.keys(SLATE.surfaces ?? {})) {
    // The theme file keeps every named color in one list; the editor shows
    // them in groups by what they are.
    const group = name === 'strong' ? 'text' : 'surfaces'
    // A text color has no opacity part: the text shades do that job.
    out.push({ varName: `--c-${name}`, alphaVar: group === 'text' ? undefined : `--c-${name}-a`, group, label: name, path: ['surfaces', name] })
  }
  out.push({ varName: '--c-base-text', group: 'text', label: 'text', path: ['base', 'text'] })
  for (const [family, value] of Object.entries(SLATE.colors ?? {})) {
    if (typeof value === 'string') { out.push({ varName: `--c-${family}`, group: family, label: family, path: ['colors', family] }); continue }
    // A ramp built from three colors is edited through those three; a
    // listed ramp shade by shade.
    const ramp = isRampHandles(value) ? family : undefined
    for (const key of Object.keys(value)) out.push({ varName: `--c-${family}-${key}`, group: family, label: key, path: ['colors', family, key], ...(ramp ? { ramp } : {}) })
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
const TITLES: Record<string, string> = { strong: 'Strong Text', info: 'Tools/Info' }

/** Where a named color is used, for the editor's tooltips. Examples, not a
 *  full list. Keyed by the token's label. */
export const TOKEN_USES: Record<string, string> = {
  page: 'The main background behind a page\'s content, such as the streams list and the Player.',
  sidebar: 'Bars and side panels, such as the navigation, the title bar, the stream details sidebar and toolbars.',
  panel: 'Things that float over the app, such as dialogs, menus, dropdown lists and popovers.',
  card: 'Boxes that sit on a page, such as the Settings and Integrations sections, Converter jobs and auto-rules.',
  field: 'Inputs and controls drawn like them, such as text fields, dropdowns, number fields and segmented controls.',
  well: 'Inset areas, such as file lists, previews, thumbnail placeholders and the Stream Relay strip in the navigation.',
  tray: 'The backing behind a group of small buttons, such as the arrows that step through streams.',
  fill: 'A see-through fill that sits on top of another surface, such as a chip, a quiet button, a slider\'s track, a button that is switched on and a file in a stream\'s files. The fainter and the stronger fills follow its opacity.',
  text: 'The default text color, used wherever text has no color of its own.',
  strong: 'The strongest text, such as dialog titles and a label under the pointer.',
}

/** What each control of the overlay does, shown as a tooltip on its row. */
export const OVERLAY_USES: Record<OverlayKey, string> = {
  color: 'The one color that draws every border and divider. White suits a dark theme, black a light one.',
  line: 'How strong borders and dividers are, from 0 (none) to 1 (solid). The quiet and the emphasized borders follow it.',
  hover: 'What happens under the pointer: above 0 the spot gets lighter, below 0 darker, and further from 0 means more. It is drawn on top of whatever is there. Where the hover says what a thing does, such as Delete, the tint takes that color at the same strength. A button takes only the strength from here: a Solid one gets lighter or darker by its own color, and a Glass one gets more of its color.',
}

/** What each color ramp is for, shown as a tooltip on its row. The ramps
 *  are named by use, so a theme can make any of them any color. */
export const RAMP_USES: Record<string, string> = {
  surface: 'The neutrals behind the surface colors above. The Secondary button takes its color from them, and a few backgrounds still use the dark shades directly.',
  accent: 'The app\'s accent, such as the primary button, the selected page in the navigation and focus rings.',
  gray: 'The text shades, from the lightest text to the faintest.',
  danger: 'Errors and destructive actions, such as a failed step, a Delete button, a muted audio track and a live broadcast.',
  caution: 'Warnings and things that need attention, such as a limit reached, a paused job, an expired sign-in, an update waiting and Dev Tools sections.',
  success: 'Things that went well or are healthy, such as a finished job, a connected service, a running relay and an archived recording.',
  info: 'Tools and notes: clip mode in the Player (its regions, handles and buttons), values that are ready to push, the mark on a filter that is on or a setting that changed, and info notes.',
  cloud: 'Cloud activity, such as a file downloading from the cloud and its progress.',
  upcoming: 'Streams that are scheduled and have not aired yet.',
  changed: 'Values that changed on YouTube since the last sync and can be pulled.',
  defaults: 'The star that marks a default or a favorite: the default preset or template, the startup page, the launcher\'s widget group.',
  misc: 'What fits no other ramp: the selected merge field in a template, the pulse on the Help link, the mark of a sync conflict, and offload.',
}

/** Tokens the editor does not list. A theme sets them once in its file.
 *  `texture-ink` only colors the six swatches of the tag texture picker. */
const NOT_IN_EDITOR = new Set(['--c-texture-ink'])
export const EDITOR_TOKENS: ThemeToken[] = TOKENS.filter(t => !NOT_IN_EDITOR.has(t.varName))

/** The draft name of each ramp color, to the family it belongs to. */
const RAMP_OF = new Map(TOKENS.filter(t => t.ramp).map(t => [t.varName, t.ramp as string]))

const themeFile = (themeId: string): ThemeFile => THEME_FILES.find(t => t.id === themeId) ?? SLATE

function fileValue(file: ThemeFile, token: ThemeToken): TokenValue | undefined {
  const [section, a, b] = token.path
  if (section === 'base') { const hex = file.base?.text; return hex ? { hex, alpha: 1 } : undefined }
  if (section === 'surfaces') {
    const v: SurfaceValue | undefined = file.surfaces?.[a]
    if (v === undefined) return undefined
    return typeof v === 'string' ? { hex: v, alpha: 1 } : { hex: v.color, alpha: v.alpha }
  }
  if (section === 'tags') { const hex = file.tags?.[a]; return hex ? { hex, alpha: 1 } : undefined }
  const family = file.colors?.[a]
  if (family === undefined) return undefined
  if (typeof family === 'string') return b === undefined ? { hex: family, alpha: 1 } : undefined
  const hex = b === undefined ? undefined : family[b]
  return hex ? { hex, alpha: 1 } : undefined
}

/** A token's value in a theme's file; what the theme does not set comes
 *  from the default theme. */
export function themeValue(themeId: string, token: ThemeToken): TokenValue {
  return fileValue(themeFile(themeId), token) ?? fileValue(SLATE, token) ?? { hex: '#000000', alpha: 1 }
}

// ── the overlay ─────────────────────────────────────────────────────────────

export type OverlayKey = keyof Overlay
export const OVERLAY_KEYS: OverlayKey[] = ['color', 'line', 'hover']
/** The names a draft keeps the overlay's values under. They are not CSS
 *  variables: the variables the app reads are worked out from them. */
const OVERLAY_DRAFT: Record<OverlayKey, string> = { color: '--o-color', line: '--o-line', hover: '--o-hover' }

/** A theme's overlay as its file has it; what it leaves out is Slate's. */
function fileOverlay(themeId: string): Overlay {
  return { ...(SLATE.overlay as Overlay), ...themeFile(themeId).overlay }
}

/** The overlay right now, draft included, and which of its values the draft changed. */
export function overlayValue(themeId: string, draft: Draft = getDraft(themeId)): Overlay & { changed: Record<OverlayKey, boolean> } {
  const base = fileOverlay(themeId)
  const raw = (key: OverlayKey): string | undefined => draft[OVERLAY_DRAFT[key]]
  const num = (key: 'line' | 'hover'): number => { const n = Number(raw(key)); return raw(key) !== undefined && Number.isFinite(n) ? n : base[key] }
  const color = raw('color')
  return {
    color: color && isHex(color) ? color : base.color,
    line: num('line'),
    hover: num('hover'),
    changed: { color: raw('color') !== undefined, line: raw('line') !== undefined, hover: raw('hover') !== undefined },
  }
}

/** Changes one value of the overlay. A value equal to the theme file's
 *  takes the change back out of the draft. */
export function setOverlay(themeId: string, key: OverlayKey, value: string | number): void {
  const base = fileOverlay(themeId)
  changeDraft(themeId, draft => {
    const same = key === 'color' ? String(value).toLowerCase() === base.color.toLowerCase() : Number(value) === base[key]
    if (same) delete draft[OVERLAY_DRAFT[key]]
    else draft[OVERLAY_DRAFT[key]] = String(value)
  })
}

export function resetOverlay(themeId: string, key: OverlayKey): void {
  changeDraft(themeId, draft => { delete draft[OVERLAY_DRAFT[key]] })
}

// ── buttons ─────────────────────────────────────────────────────────────────

export type ButtonKey = keyof ButtonSetting
export const BUTTON_KEYS: ButtonKey[] = ['look', 'ramp', 'shade', 'opacity']

/** The families a button can take its color from: those with all eleven
 *  shades, in the theme file's order. */
export const BUTTON_RAMPS: string[] = Object.entries(SLATE.colors ?? {})
  .filter(([, value]) => typeof value !== 'string' && (isRampHandles(value) || BUTTON_SHADES.every(shade => shade in value)))
  .map(([family]) => family)

/** What each kind of button is for, shown as a tooltip on its row. */
export const BUTTON_USES: Record<ButtonKind, string> = {
  primary: 'The main action of a place, such as Save, New stream and Connect.',
  secondary: 'Every ordinary button, such as Browse, Copy and the button beside a main action.',
  danger: 'Actions that delete something or cannot be undone, such as Delete and Disconnect.',
  success: 'A button that says something went through, such as Saved.',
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
    ramp: ramp !== undefined && BUTTON_RAMPS.includes(ramp) ? ramp : base.ramp,
    shade: shade !== undefined && (BUTTON_SHADES as readonly string[]).includes(shade) ? shade : base.shade,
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

/** The kinds of button that draw with a color right now: every kind on the
 *  family, or with `shade` only those that use that shade of it. */
export function buttonKindsUsing(themeId: string, family: string, shade?: string): ButtonKind[] {
  return BUTTON_KINDS.filter(kind => {
    const setting = buttonValue(themeId, kind)
    if (setting.ramp !== family) return false
    if (shade === undefined) return true
    const shades = buttonShades(setting)
    const used = setting.look === 'solid' ? [shades.fill, shades.shadow] : [shades.fill, shades.line, shades.inkLight, shades.inkDark]
    return used.includes(shade)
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
      const raw = localStorage.getItem(STORAGE_PREFIX + themeId)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (parsed && typeof parsed === 'object') d = parsed as Draft
    } catch { /* an unreadable draft counts as none */ }
    d = withoutSettled(themeId, d)
    drafts.set(themeId, d)
  }
  return d
}

/** Every name a draft can hold. A draft kept from an earlier version of the
 *  editor may hold others (a color that has since become something else);
 *  those are dropped, since nothing here could show or reset them. */
const DRAFT_NAMES = new Set<string>([
  ...TOKENS.flatMap(t => (t.alphaVar ? [t.varName, t.alphaVar] : [t.varName])),
  ...Object.values(OVERLAY_DRAFT),
  ...BUTTON_KINDS.flatMap(kind => BUTTON_KEYS.map(key => buttonDraft(kind, key))),
])

/** A draft without the values its theme's file already holds. Once a
 *  draft has been copied into the file, it empties itself this way. */
function withoutSettled(themeId: string, draft: Draft): Draft {
  let out = draft
  for (const name of Object.keys(draft)) {
    if (DRAFT_NAMES.has(name)) continue
    if (out === draft) out = { ...draft }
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
  const overlay = fileOverlay(themeId)
  for (const key of OVERLAY_KEYS) {
    const raw = out[OVERLAY_DRAFT[key]]
    if (raw === undefined) continue
    if (key === 'color' ? raw.toLowerCase() !== overlay.color.toLowerCase() : Number(raw) !== overlay[key]) continue
    if (out === draft) out = { ...draft }
    delete out[OVERLAY_DRAFT[key]]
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
  if (out !== draft) {
    try {
      if (Object.keys(out).length) localStorage.setItem(STORAGE_PREFIX + themeId, JSON.stringify(out))
      else localStorage.removeItem(STORAGE_PREFIX + themeId)
    } catch { /* the cleaned draft still applies for this run */ }
  }
  return out
}

function storeDraft(themeId: string, draft: Draft): void {
  drafts.set(themeId, draft)
  try {
    if (Object.keys(draft).length) localStorage.setItem(STORAGE_PREFIX + themeId, JSON.stringify(draft))
    else localStorage.removeItem(STORAGE_PREFIX + themeId)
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
  let overlayChanged = false
  for (const [name, value] of Object.entries(draft)) {
    const ramp = RAMP_OF.get(name)
    if (ramp) ramps.add(ramp)
    else if (name.startsWith('--o-')) overlayChanged = true
    else if (name.startsWith('--b-')) { const kind = BUTTON_KINDS.find(k => name.startsWith(`--b-${k}-`)); if (kind) buttons.add(kind) }
    else vars[name] = value
  }
  // A changed value of a button changes that kind's variables, which are
  // what the button reads.
  for (const kind of buttons) Object.assign(vars, buttonVariables(kind, buttonValue(themeId, kind, draft)))
  // A changed overlay value changes every line and the hover tint, which
  // are the variables the app reads.
  if (overlayChanged) {
    for (const [name, { color, alpha }] of Object.entries(overlayColors(overlayValue(themeId, draft)))) {
      vars[`--c-${name}`] = toChannels(color)
      vars[`--c-${name}-a`] = String(alpha)
    }
  }
  // A changed Fill changes the fainter and the stronger fill with it.
  if (draft['--c-fill'] !== undefined || draft['--c-fill-a'] !== undefined) {
    const token = TOKENS.find(t => t.varName === '--c-fill')
    if (token) {
      const fill = tokenValue(themeId, token, draft)
      for (const [name, { color, alpha }] of Object.entries(fillSteps({ color: fill.hex, alpha: fill.alpha }))) {
        vars[`--c-${name}`] = toChannels(color)
        vars[`--c-${name}-a`] = String(alpha)
      }
    }
  }
  // A changed ramp color changes the ramp's shades, which are the variables
  // the app reads.
  for (const family of ramps) {
    for (const [stop, hex] of Object.entries(rampShades(themeId, family, draft))) vars[`--c-${family}-${stop}`] = toChannels(hex)
  }
  applied = Object.keys(vars)
  for (const name of applied) style.setProperty(name, vars[name])
  appliedTheme = themeId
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
  if (single) return tagRamp(tokenValue(themeId, single, draft).hex)
  return generateRamp(rampHandles(themeId, family, draft))
}

/** One shade of a family right now, draft included: a shade of a ramp built
 *  from three colors, or a listed shade. */
export function shadeHex(themeId: string, family: string, shade: string, draft: Draft = getDraft(themeId)): string | undefined {
  if (TOKENS.some(t => t.ramp === family)) return rampShades(themeId, family, draft)[shade]
  const token = TOKENS.find(t => t.varName === `--c-${family}-${shade}`)
  return token ? tokenValue(themeId, token, draft).hex : undefined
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

export function useDraft(themeId: string): Draft {
  return useSyncExternalStore(subscribe, () => getDraft(themeId))
}

/** How many tokens a theme's draft changes. */
export function draftSize(themeId: string, draft: Draft = getDraft(themeId)): number {
  const overlay = overlayValue(themeId, draft).changed
  const buttons = BUTTON_KINDS.reduce((n, kind) => { const changed = buttonValue(themeId, kind, draft).changed; return n + BUTTON_KEYS.filter(k => changed[k]).length }, 0)
  return TOKENS.filter(t => tokenValue(themeId, t, draft).changed).length + OVERLAY_KEYS.filter(k => overlay[k]).length + buttons
}

/** The theme's file with its draft written in, as the text to paste over
 *  the file in src/renderer/src/themes. */
export function exportThemeFile(themeId: string): string {
  const file = themeFile(themeId)
  const out: ThemeFile = JSON.parse(JSON.stringify(file))
  const draft = getDraft(themeId)
  for (const token of TOKENS) {
    const v = tokenValue(themeId, token, draft)
    if (!v.changed) continue
    const [section, a, b] = token.path
    if (section === 'base') out.base = { ...out.base, text: v.hex }
    else if (section === 'surfaces') (out.surfaces ??= {})[a] = v.alpha === 1 ? v.hex : { color: v.hex, alpha: v.alpha }
    else if (section === 'tags') (out.tags ??= {})[a] = v.hex
    else if (b === undefined) (out.colors ??= {})[a] = v.hex
    else {
      const colors = (out.colors ??= {})
      const family = colors[a]
      colors[a] = { ...(typeof family === 'object' ? family : {}), [b]: v.hex }
    }
  }
  const overlay = overlayValue(themeId, draft)
  for (const key of OVERLAY_KEYS) {
    if (overlay.changed[key]) out.overlay = { ...out.overlay, [key]: overlay[key] }
  }
  for (const kind of BUTTON_KINDS) {
    const button = buttonValue(themeId, kind, draft)
    for (const key of BUTTON_KEYS) {
      if (button.changed[key]) out.buttons = { ...out.buttons, [kind]: { ...out.buttons?.[kind], [key]: button[key] } }
    }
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
