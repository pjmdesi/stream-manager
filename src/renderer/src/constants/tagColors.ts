/**
 * Tag color system — 16 predefined color options.
 *
 * All class strings are written out fully so Tailwind's build-time purge
 * never removes them. Dynamic construction (e.g. `bg-${color}-900/40`) is
 * intentionally avoided. Literal hex arbitrary classes (the Brown entry)
 * are equally purge-safe as long as they appear verbatim in the source.
 *
 * KEY-NAME HISTORY: before APP-16 (2026-09) the app's slate accent was
 * remapped OVER Tailwind's purple-* classes, so the accent-colored tag
 * entry got the key 'purple'. The remap is gone (accent-* is the accent,
 * purple-* is real purple again) but the KEYS are persisted in users'
 * tagColors data and never change: 'purple' renders the slate accent and
 * is labeled Gray; 'true-purple' is actual purple and is labeled Purple.
 */

export interface TagColor {
  key: string
  label: string
  /** Classes for the chip in tag lists / stream cards */
  chip: string
  /** Text color used in dropdown option labels */
  text: string
  /** Background highlight used for the hovered / selected dropdown row */
  highlight: string
  /** Solid Tailwind background class for the swatch circle in the color picker */
  swatch: string
  /** Ring class for the highlighted chip in the dropdown */
  ring: string
  /** Class for the check icon shown on the selected swatch. Only set on
   *  swatches too light for the default white check (e.g. White). Render
   *  sites fall back to 'text-white drop-shadow'. */
  check?: string
}

/* Array order IS the picker layout (both swatch grids render rows of 4
 * straight from it): rows 1-3 run the 12 chromatic colors in rainbow
 * order, row 4 is the neutrals — White, Gray, Slate, Black. */
export const TAG_COLORS: TagColor[] = [
  {
    key: 'red',
    label: 'Red',
    chip: 'bg-tag-red-900/40 text-tag-red-300 border-tag-red-300/30',
    text: 'text-tag-red-300',
    highlight: 'bg-tag-red-600/30',
    swatch: 'bg-tag-red-500',
    ring: 'ring-tag-red-400/70',
  },
  {
    key: 'orange',
    label: 'Orange',
    chip: 'bg-tag-orange-900/40 text-tag-orange-300 border-tag-orange-300/30',
    text: 'text-tag-orange-300',
    highlight: 'bg-tag-orange-600/30',
    swatch: 'bg-tag-orange-500',
    ring: 'ring-tag-orange-400/70',
  },
  {
    key: 'amber',
    label: 'Amber',
    chip: 'bg-tag-amber-900/40 text-tag-amber-300 border-tag-amber-300/30',
    text: 'text-tag-amber-300',
    highlight: 'bg-tag-amber-600/30',
    swatch: 'bg-tag-amber-500',
    ring: 'ring-tag-amber-400/70',
  },
  {
    key: 'yellow',
    label: 'Yellow',
    chip: 'bg-tag-yellow-900/40 text-tag-yellow-400 border-tag-yellow-400/30',
    text: 'text-tag-yellow-400',
    highlight: 'bg-tag-yellow-600/30',
    swatch: 'bg-tag-yellow-500',
    ring: 'ring-tag-yellow-500/70',
  },
  {
    key: 'lime',
    label: 'Lime',
    chip: 'bg-tag-lime-900/40 text-tag-lime-300 border-tag-lime-300/30',
    text: 'text-tag-lime-300',
    highlight: 'bg-tag-lime-600/30',
    swatch: 'bg-tag-lime-500',
    ring: 'ring-tag-lime-400/70',
  },
  {
    key: 'green',
    label: 'Green',
    chip: 'bg-tag-green-900/40 text-tag-green-300 border-tag-green-300/30',
    text: 'text-tag-green-300',
    highlight: 'bg-tag-green-600/30',
    swatch: 'bg-tag-green-500',
    ring: 'ring-tag-green-400/70',
  },
  {
    key: 'teal',
    label: 'Teal',
    chip: 'bg-tag-teal-900/40 text-tag-teal-300 border-tag-teal-300/30',
    text: 'text-tag-teal-300',
    highlight: 'bg-tag-teal-600/30',
    swatch: 'bg-tag-teal-500',
    ring: 'ring-tag-teal-400/70',
  },
  {
    key: 'cyan',
    label: 'Cyan',
    chip: 'bg-tag-cyan-900/40 text-tag-cyan-300 border-tag-cyan-300/30',
    text: 'text-tag-cyan-300',
    highlight: 'bg-tag-cyan-600/30',
    swatch: 'bg-tag-cyan-500',
    ring: 'ring-tag-cyan-400/70',
  },
  {
    key: 'blue',
    label: 'Blue',
    chip: 'bg-tag-blue-900/40 text-tag-blue-300 border-tag-blue-300/30',
    text: 'text-tag-blue-300',
    highlight: 'bg-tag-blue-600/30',
    swatch: 'bg-tag-blue-500',
    ring: 'ring-tag-blue-400/70',
  },
  {
    // Actual purple. Written as literal hexes while the theme remap
    // squatted on purple-*; real classes since APP-16 (same pixels —
    // the old literals WERE Tailwind's default purple values).
    key: 'true-purple',
    label: 'Purple',
    chip: 'bg-tag-purple-900/40 text-tag-purple-300 border-tag-purple-300/30',
    text: 'text-tag-purple-300',
    highlight: 'bg-tag-purple-600/30',
    swatch: 'bg-tag-purple-500',
    ring: 'ring-tag-purple-400/70',
  },
  {
    key: 'pink',
    label: 'Pink',
    chip: 'bg-tag-pink-900/40 text-tag-pink-300 border-tag-pink-300/30',
    text: 'text-tag-pink-300',
    highlight: 'bg-tag-pink-600/30',
    swatch: 'bg-tag-pink-500',
    ring: 'ring-tag-pink-400/70',
  },
  {
    // No Tailwind brown family exists — hand-rolled scale, same shape as
    // the stock entries (dark translucent chip, light text).
    key: 'brown',
    label: 'Brown',
    chip: 'bg-tag-brown-900/40 text-tag-brown-300 border-tag-brown-300/30',
    text: 'text-tag-brown-300',
    highlight: 'bg-tag-brown-600/30',
    swatch: 'bg-tag-brown-500',
    ring: 'ring-tag-brown-400/70',
  },
  {
    // Inverted chip (light background, dark text) — the only entry where
    // the default white check would vanish, hence the check override.
    // Its text and border are written out (the dark end and a middle shade
    // of the white ramp as Slate has them): the chip is light in every
    // theme, and a shade number flips in a theme whose ramps run from dark
    // to light, which left white text on the white chip in Light.
    key: 'white',
    label: 'White',
    chip: 'bg-tag-white-500/90 text-[#28292a] border-[#747677]/40',
    // On a light page a white name cannot be read: it is dark there.
    text: 'text-tag-white-name',
    highlight: 'bg-strong/20',
    swatch: 'bg-tag-white-500',
    ring: 'ring-strong/80',
    check: 'text-[#28292a]',
  },
  {
    // Renders GRAY: this is the app's slate accent (accent-*). Key stays
    // 'purple' for stored data (see KEY-NAME HISTORY in the header); the
    // label tells the truth. Swatch darkened one step (accent-500 is
    // #c9d5e3, nearly white — indistinguishable from the White swatch).
    key: 'purple',
    label: 'Gray',
    // The neutral tags are told apart by how light their chip is, so their
    // fill does not flip with the theme's ramps the way a hue's tint may:
    // `bg-tag-gray-chip` and the like (index.css) pick it by the page.
    chip: 'bg-tag-gray-chip text-tag-gray-50 border-tag-gray-50/30',
    text: 'text-tag-gray-50',
    highlight: 'bg-tag-gray-500/30',
    swatch: 'bg-tag-gray-500',
    ring: 'ring-tag-gray-200/70',
  },
  {
    // Drawn with the gray shades since 2026-12-12: the slate ramp sat within
    // a few steps of gray on every shade, and this was its only use.
    key: 'slate',
    label: 'Slate',
    chip: 'bg-tag-slate-chip text-tag-slate-chip border-tag-slate-chip',
    text: 'text-tag-slate-200',
    highlight: 'bg-tag-slate-700/30',
    swatch: 'bg-tag-slate-500',
    ring: 'ring-tag-slate-400/70',
  },
  {
    // Bordered swatch: a pure-black circle disappears against the dark
    // picker background.
    // The chip is dark in every theme, so its text is written out too (the
    // light shade of the black ramp as Slate has it).
    key: 'black',
    label: 'Black',
    chip: 'bg-tag-black-chip text-[#dcdee2] border-white/25',
    text: 'text-tag-black-100',
    highlight: 'bg-strong/10',
    swatch: 'bg-tag-black-500 border border-white/30',
    ring: 'ring-tag-black-200/70',
  },
]

// ── Tag Textures ──────────────────────────────────────────────────────────────

export interface TagTexture {
  key: string
  label: string
  /** Short symbol shown in the picker button tooltip */
  symbol: string
}

export const TAG_TEXTURES: TagTexture[] = [
  { key: 'solid',            label: 'Solid',              symbol: '■'   },
  { key: 'diagonal',         label: 'Diagonal',           symbol: '///' },
  { key: 'reverse-diagonal', label: 'Reverse Diagonal',   symbol: '\\\\\\' },
  { key: 'crosshatch',       label: 'Crosshatch',         symbol: '###' },
  { key: 'dots',             label: 'Dots',               symbol: '⬡'  },
  { key: 'checker',          label: 'Checker',            symbol: '🏁'  },
]

export const DEFAULT_TAG_TEXTURE = 'solid'

export type TagTextureStyle = {
  backgroundImage?: string
  backgroundSize?: string
  backgroundPosition?: string
}

// The ink a texture is drawn with on a chip, as variables the stylesheet
// sets (index.css): it depends on how light the chip is. A chip is dark on
// a dark page and light on a light one, except the Black chip, which is
// dark everywhere, and the White chip, which is light everywhere.
const CHIP_INK = 'var(--tag-ink)'
const BLACK_CHIP_INK = 'var(--tag-ink-on-dark)'
const WHITE_CHIP_INK = 'var(--tag-ink-on-light)'
const SLATE_CHIP_INK = 'var(--tag-ink-on-slate)'

/** Texture ink for a preview drawn straight on a panel (the texture picker's
 *  swatches), where no tag color sits underneath. The theme sets it: dark on
 *  Slate's panel, light on a black one (theme surface `texture-ink`). */
const SURFACE_INK = 'rgb(var(--c-texture-ink) / var(--c-texture-ink-a))'

export function getTagTextureStyle(textureKey: string | undefined, colorKey?: string, onSurface = false): TagTextureStyle {
  // Pass the tag's colorKey wherever the caller renders an actual colored
  // chip: the Black and the White chip have an ink of their own. Pass
  // `onSurface` where the texture is drawn on the panel itself; the theme's
  // ink is used there.
  const D = onSurface ? SURFACE_INK : colorKey === 'black' ? BLACK_CHIP_INK : colorKey === 'white' ? WHITE_CHIP_INK : colorKey === 'slate' ? SLATE_CHIP_INK : CHIP_INK
  switch (textureKey) {
    case 'diagonal':
      return { backgroundImage: `repeating-linear-gradient(45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'reverse-diagonal':
      return { backgroundImage: `repeating-linear-gradient(-45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'crosshatch':
      return { backgroundImage: `repeating-linear-gradient(45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px), repeating-linear-gradient(-45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'dots':
      return {
        backgroundImage: `radial-gradient(circle, ${D} 1px, transparent 1px), radial-gradient(circle, ${D} 1px, transparent 1px)`,
        backgroundSize: '6px 9px, 6px 9px',
        backgroundPosition: '0 0, 3px 4.5px',
      }
    case 'checker':
      return {
        backgroundImage: `repeating-conic-gradient(${D} 0% 25%, transparent 0% 50%)`,
        backgroundSize: '6px 6px',
      }
    default:
      return {}
  }
}

export function pickTextureForNewTag(tagTextures: Record<string, string>): string {
  const usageCounts: Record<string, number> = {}
  for (const t of TAG_TEXTURES) usageCounts[t.key] = 0
  for (const texture of Object.values(tagTextures)) {
    if (texture in usageCounts) usageCounts[texture]++
  }
  const minUsage = Math.min(...Object.values(usageCounts))
  const candidates = TAG_TEXTURES.filter(t => usageCounts[t.key] === minUsage)
  return candidates[Math.floor(Math.random() * candidates.length)].key
}

/** Fast key → color lookup */
export const TAG_COLOR_MAP: Record<string, TagColor> = Object.fromEntries(
  TAG_COLORS.map(c => [c.key, c])
)

/** The colors of a topic tag, wherever one is drawn: the rows of the
 *  streams list, its search, the tag fields and their popup, and Manage
 *  Tags. A topic has no color of its own, unlike a Type tag, so every topic
 *  tag looks the same. */
export const TOPIC_TAG_LOOK = 'bg-accent-900/20 text-accent-300 border-accent-300/30'

/** The topic look in the form of a Type tag's color, for the code that
 *  draws both kinds of tag (`TagComboBox`, `TagSuggestions`). */
export const TOPIC_TAG_COLOR: Pick<TagColor, 'chip' | 'text' | 'ring'> = {
  chip: TOPIC_TAG_LOOK,
  text: 'text-accent-300',
  ring: 'ring-accent-400/70',
}

/** Fallback used when a tag has no recorded color yet */
export const DEFAULT_TAG_COLOR = 'purple'

/**
 * Per-color SVG fill class for waveform paths. Mirrors the TAG_COLORS
 * palette one step lighter (400) at ~70% opacity so the fill reads
 * against the waveform strip (`strip-60`: dark on a dark page, faint on a
 * light one). A static map, so Tailwind keeps the classes.
 */
const WAVEFORM_FILL: Record<string, string> = {
  slate: 'fill-tag-slate-400/70',
  red: 'fill-tag-red-400/70',
  orange: 'fill-tag-orange-400/70',
  amber: 'fill-tag-amber-400/70',
  yellow: 'fill-tag-yellow-500/70',
  lime: 'fill-tag-lime-400/70',
  green: 'fill-tag-green-400/70',
  teal: 'fill-tag-teal-400/70',
  cyan: 'fill-tag-cyan-400/70',
  blue: 'fill-tag-blue-400/70',
  purple: 'fill-tag-gray-200/70',
  pink: 'fill-tag-pink-400/70',
  'true-purple': 'fill-tag-purple-400/70',
  brown: 'fill-tag-brown-400/70',
  // Black's literal fill could not be seen on the dark waveform strip: a
  // mid gray keeps the waveform readable while staying "black flavored".
  // White takes the theme's strongest text color, which is white in a dark
  // theme and dark in a light one, where the strip is light.
  black: 'fill-tag-black-300/70',
  white: 'fill-strong/70',
}

export function getWaveformFillClass(colorKey: string | undefined): string {
  return WAVEFORM_FILL[colorKey ?? ''] ?? WAVEFORM_FILL[DEFAULT_TAG_COLOR]
}

/**
 * Per-color SVG fill class for player timeline markers. Solid fills that
 * mirror each entry's picker swatch so a marker triangle and its swatch in
 * the edit popup read as the same color. Static map — purge-safe.
 */
const MARKER_FILL: Record<string, string> = {
  red: 'fill-tag-red-500',
  orange: 'fill-tag-orange-500',
  amber: 'fill-tag-amber-500',
  yellow: 'fill-tag-yellow-500',
  lime: 'fill-tag-lime-500',
  green: 'fill-tag-green-500',
  teal: 'fill-tag-teal-500',
  cyan: 'fill-tag-cyan-500',
  blue: 'fill-tag-blue-500',
  'true-purple': 'fill-tag-purple-500',
  pink: 'fill-tag-pink-500',
  brown: 'fill-tag-brown-500',
  white: 'fill-tag-white-500',
  purple: 'fill-tag-gray-500',
  slate: 'fill-tag-slate-500',
  black: 'fill-tag-black-500',
}

/** Default color for player markers: SM-added markers with no explicit
 *  choice and file-read chapters until recolored. The Gray entry (key
 *  'purple' — the app's accent slate; see KEY-NAME HISTORY): neutral until
 *  the user gives a marker meaning, stands out better than Slate on the
 *  dark strip, and is distinct from the clip feature's blue so markers
 *  never read as clip UI (chosen 2026-09-05). */
export const DEFAULT_MARKER_COLOR = 'purple'

export function getMarkerFillClass(colorKey: string | undefined): string {
  return MARKER_FILL[colorKey ?? ''] ?? MARKER_FILL[DEFAULT_MARKER_COLOR]
}

/** Default color rotation for per-track audio coloring. Indexed by track
 *  number so each track gets a distinct color out of the box. */
export const DEFAULT_TRACK_COLORS = [
  'purple', 'cyan', 'amber', 'pink', 'lime', 'orange',
  'blue', 'teal', 'green', 'yellow', 'red', 'slate',
]

/** Resolve a stored color key (or undefined) to a TagColor, falling back to purple. */
export function getTagColor(colorKey: string | undefined): TagColor {
  return TAG_COLOR_MAP[colorKey ?? ''] ?? TAG_COLOR_MAP[DEFAULT_TAG_COLOR]
}

/**
 * Pick the best color for a newly created tag:
 * – randomly selects from colors not yet used by any tag;
 * – if all are used, randomly selects from those with the lowest usage count.
 */
export function pickColorForNewTag(tagColors: Record<string, string>): string {
  const usageCounts: Record<string, number> = {}
  for (const c of TAG_COLORS) usageCounts[c.key] = 0
  for (const color of Object.values(tagColors)) {
    if (color in usageCounts) usageCounts[color]++
  }
  const minUsage = Math.min(...Object.values(usageCounts))
  const candidates = TAG_COLORS.filter(c => usageCounts[c.key] === minUsage)
  return candidates[Math.floor(Math.random() * candidates.length)].key
}
