// The tag palette: the sixteen colors a user gives their own content. A Type
// tag, an audio track of the Player, and a marker each take one, and the
// kinds of a stream's files are drawn in five of them. This file is the one
// list of those colors and of how each is drawn, so a color is added, taken
// away, or changed here (APP-19).
//
// What a color IS (its hex value) belongs to the theme: a theme file's
// `tags` section holds one color per name, and its shades are worked out
// from that color (src/shared/themeVariables.ts) and used as the classes
// `tag-<name>-<shade>`. What stands here is which shade each use takes. The
// names here and the names of Slate's `tags` section must be the same list
// (tagPalette.test.ts, and the Tailwind config stops the build otherwise).
//
// Tailwind keeps only the classes it finds written out in the pages, and
// most classes of this file are put together from a name. So the Tailwind
// config reads `tagPaletteClasses()` and keeps every class this file can
// hand out (its `safelist`). The pages take their classes from here and
// write none themselves: the linter refuses a `tag-<name>-<shade>` class in
// a page.
//
// THE KEYS are stored in users' data (a tag's color, a track's, a marker's)
// and never change. Two of them do not say what they draw: before APP-16
// (2026-09) the app's slate accent was laid over Tailwind's purple classes,
// so the entry in the accent's color got the key 'purple'. It is drawn gray
// and labeled Gray, and 'true-purple' is the real purple, labeled Purple.
// `theme` is the name each has in a theme file, which does say what it is.

export interface PaletteColor {
  /** What users' data holds. Never changes. */
  key: string
  /** The name the color picker shows. */
  label: string
  /** The color's name in a theme file's `tags` section, and so in its
   *  classes (`tag-<theme>-<shade>`). */
  theme: string
  /** A tag's chip: its fill, its text, and its outline. */
  chip: string
  /** The color as text on a panel, such as a tag's name in a sentence. */
  text: string
  /** The round swatch of the color picker, and the line a marker draws
   *  down the Player's timeline. */
  swatch: string
  /** The ring around the tag the keyboard is on, in a list of suggestions. */
  ring: string
  /** The check mark on the picker's swatch, on a swatch too light for the
   *  white one every other swatch has. */
  check?: string
  /** The fill of an audio track's waveform: a step lighter than the swatch
   *  and see-through, so it reads against the waveform's strip. */
  waveform: string
  /** The fill of a marker's triangle on the Player's timeline: the swatch's
   *  color, so a marker and its swatch in the popup read as one color. */
  marker: string
  /** The variable that holds the ink a texture is drawn with on the chip. */
  ink: string
}

// The ink a texture is drawn with on a chip, as variables the stylesheet
// sets (index.css): it depends on how light the chip is. A chip is dark on
// a dark page and light on a light one, except the Black chip, which is
// dark everywhere, and the White chip, which is light everywhere.
const INK = '--tag-ink'
const INK_ON_DARK = '--tag-ink-on-dark'
const INK_ON_LIGHT = '--tag-ink-on-light'
const INK_ON_SLATE = '--tag-ink-on-slate'

/** A color with a hue. Every look of it is a shade of its own ramp: `ink` is
 *  the shade of its text and outline, `line` the shade of its ring and its
 *  waveform. Yellow takes both a step darker than the others. */
function hue(key: string, label: string, { theme = key, ink = 300, line = 400 }: { theme?: string; ink?: number; line?: number } = {}): PaletteColor {
  const c = `tag-${theme}`
  return {
    key,
    label,
    theme,
    chip: `bg-${c}-900/40 text-${c}-${ink} border-${c}-${ink}/30`,
    text: `text-${c}-${ink}`,
    swatch: `bg-${c}-500`,
    ring: `ring-${c}-${line}/70`,
    waveform: `fill-${c}-${line}/70`,
    marker: `fill-${c}-500`,
    ink: INK,
  }
}

/* The order IS the picker's layout (the grid of swatches fills its rows
 * straight from it): the twelve colors with a hue in rainbow order, then
 * the four neutrals. A neutral is written out, since each has looks of its
 * own. */
export const TAG_PALETTE: PaletteColor[] = [
  hue('red', 'Red'),
  hue('orange', 'Orange'),
  hue('amber', 'Amber'),
  hue('yellow', 'Yellow', { ink: 400, line: 500 }),
  hue('lime', 'Lime'),
  hue('green', 'Green'),
  hue('teal', 'Teal'),
  hue('cyan', 'Cyan'),
  hue('blue', 'Blue'),
  hue('true-purple', 'Purple', { theme: 'purple' }),
  hue('pink', 'Pink'),
  hue('brown', 'Brown'),
  {
    // A light chip with dark text in every theme, and the one swatch on
    // which a white check mark would vanish. Its text and outline are
    // written out (the dark end and a middle shade of the white ramp as
    // Slate has them): a shade number flips in a theme whose ramps run from
    // dark to light, which left white text on the white chip in Light.
    key: 'white',
    label: 'White',
    theme: 'white',
    chip: 'bg-tag-white-500/90 text-[#28292a] border-[#747677]/40',
    // On a light page a white name cannot be read: it is dark there.
    text: 'text-tag-white-name',
    swatch: 'bg-tag-white-500',
    ring: 'ring-strong/80',
    check: 'text-[#28292a]',
    // The theme's strongest text color, which is white in a dark theme and
    // dark in a light one, where the waveform's strip is light.
    waveform: 'fill-strong/70',
    marker: 'fill-tag-white-500',
    ink: INK_ON_LIGHT,
  },
  {
    // Drawn GRAY (see THE KEYS above). The neutral tags are told apart by
    // how light their chip is, so their fill does not flip with the theme's
    // ramps the way a hue's tint may: `bg-tag-gray-chip` and the like
    // (index.css) pick it by the page.
    key: 'purple',
    label: 'Gray',
    theme: 'gray',
    chip: 'bg-tag-gray-chip text-tag-gray-50 border-tag-gray-50/30',
    text: 'text-tag-gray-50',
    swatch: 'bg-tag-gray-500',
    ring: 'ring-tag-gray-200/70',
    waveform: 'fill-tag-gray-200/70',
    marker: 'fill-tag-gray-500',
    ink: INK,
  },
  {
    key: 'slate',
    label: 'Slate',
    theme: 'slate',
    chip: 'bg-tag-slate-chip text-tag-slate-chip border-tag-slate-chip',
    text: 'text-tag-slate-200',
    swatch: 'bg-tag-slate-500',
    ring: 'ring-tag-slate-400/70',
    waveform: 'fill-tag-slate-400/70',
    marker: 'fill-tag-slate-500',
    ink: INK_ON_SLATE,
  },
  {
    // A dark chip in every theme, so its text is written out too (the light
    // shade of the black ramp as Slate has it). The swatch has an outline:
    // a black circle disappears against a dark picker.
    key: 'black',
    label: 'Black',
    theme: 'black',
    chip: 'bg-tag-black-chip text-[#dcdee2] border-white/25',
    text: 'text-tag-black-100',
    swatch: 'bg-tag-black-500 border border-white/30',
    ring: 'ring-tag-black-200/70',
    // A mid gray: black itself could not be seen on the dark strip of a
    // waveform.
    waveform: 'fill-tag-black-300/70',
    marker: 'fill-tag-black-500',
    ink: INK_ON_DARK,
  },
]

const BY_KEY = new Map(TAG_PALETTE.map(color => [color.key, color]))

/** The color of a tag that has none recorded yet, and what a key the
 *  palette does not know is drawn as: Gray. */
export const DEFAULT_TAG_COLOR = 'purple'

/** The color of a marker of the Player that was given none: one the app
 *  added, and a chapter read from the file until it is recolored. Gray:
 *  neutral until the user gives a marker a meaning, easier to see than Slate
 *  on the dark strip, and unlike the blue of the clip tools, so a marker
 *  never reads as one of those (chosen 2026-09-05). */
export const DEFAULT_MARKER_COLOR = 'purple'

/** The colors the audio tracks of the Player start with, by the track's
 *  number, so that each track has a color of its own out of the box. */
export const DEFAULT_TRACK_COLORS = [
  'purple', 'cyan', 'amber', 'pink', 'lime', 'orange',
  'blue', 'teal', 'green', 'yellow', 'red', 'slate',
]

/** The palette's color for a stored key. No key, or one the palette does
 *  not know, gives the color of `fallback`. */
export function paletteColor(key: string | undefined, fallback: string = DEFAULT_TAG_COLOR): PaletteColor {
  return BY_KEY.get(key ?? '') ?? BY_KEY.get(fallback) ?? TAG_PALETTE[0]
}

// ── The kinds of a stream's files ───────────────────────────────────────────
// A kind of file is a category like a tag, so it takes a color of the
// palette. The videos have the warm ones: red for a recording, pink for a
// clip, purple for a short, orange for a combined video. A thumbnail has the
// cool teal. A plain video and an image that is no thumbnail are gray, which
// is no color of the palette: the lists draw those themselves. Blue is held
// back for a later marker.

export const FILE_KIND_COLORS = {
  recording: 'red',
  clip: 'pink',
  short: 'true-purple',
  combined: 'orange',
  thumbnail: 'teal',
} as const

/** A kind of file that has a color. */
export type ColoredFileKind = keyof typeof FILE_KIND_COLORS

export interface FileKindLook {
  /** The outline around a file's thumbnail and its tray, in the files grid. */
  outline: string
  /** That outline for a tag that shows only while the pointer is on the
   *  file's card (the card is the group `file`). */
  outlineOnHover: string
  /** The tray under the thumbnail, which names the kind. */
  tray: string
  /** The outline of the kind's filter button above the files grid, whether
   *  the filter is on or off, and the line of a button look that draws one
   *  (`--btn-line`, index.css). */
  filterEdge: string
  /** The kind's badge in a list of videos (REC, CLIP, SHORT, COMBINED). */
  badge: string
}

function kindLook(kind: ColoredFileKind): FileKindLook {
  const c = `tag-${paletteColor(FILE_KIND_COLORS[kind]).theme}`
  return {
    outline: `border-${c}-400/70`,
    outlineOnHover: `border-transparent group-hover/file:border-${c}-400/70`,
    tray: `bg-${c}-500/20 text-${c}-100`,
    filterEdge: `!border-${c}-400 [--btn-line:var(--c-${c}-400)] [--btn-line-a:1]`,
    badge: `text-${c}-300 border-${c}-400/40`,
  }
}

const FILE_KIND_LOOKS = Object.fromEntries(
  (Object.keys(FILE_KIND_COLORS) as ColoredFileKind[]).map(kind => [kind, kindLook(kind)]),
) as Record<ColoredFileKind, FileKindLook>

/** How a kind of file is drawn, in its color. */
export const fileKindLook = (kind: ColoredFileKind): FileKindLook => FILE_KIND_LOOKS[kind]

/** The small chip on a video's card that counts its clip drafts: the color
 *  of a clip, and a hover in that color. The stylesheet has a hover tone for
 *  this one color (`hover-tone-tag-<name>`, index.css), so a clip given
 *  another color needs that tone added there; the test says so. */
export const CLIP_DRAFTS_LOOK = (() => {
  const c = `tag-${paletteColor(FILE_KIND_COLORS.clip).theme}`
  return `text-${c}-300 border-${c}-300/40 hover-tone-${c}`
})()

/** Every class this file can hand out, for the Tailwind config to keep. */
export function tagPaletteClasses(): string[] {
  const looks = [
    ...TAG_PALETTE.flatMap(color => [color.chip, color.text, color.swatch, color.ring, color.check ?? '', color.waveform, color.marker]),
    ...Object.values(FILE_KIND_LOOKS).flatMap(look => Object.values(look) as string[]),
    CLIP_DRAFTS_LOOK,
  ]
  return [...new Set(looks.flatMap(look => look.split(/\s+/)).filter(Boolean))]
}
