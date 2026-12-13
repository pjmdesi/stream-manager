/** @type {import('tailwindcss').Config} */
const plugin = require('tailwindcss/plugin')
const { generateRamp, isRampHandles, tagRamp } = require('./src/shared/themeRamp.ts')
const { overlayOpacities, fillOpacities, OVERLAY_NAMES, FILL_STEP_NAMES, FILL_MAX } = require('./src/shared/themeOverlay.ts')
const { buttonVariables, buttonKindRule, BUTTON_KINDS, BUTTON_SHADES } = require('./src/shared/themeButtons.ts')
const { SURFACE_STEPS, STEPPED_SURFACES, SURFACE_MAX } = require('./src/shared/themeSurfaces.ts')

// Themed colors. Every color the app's classes use is written once, as a hex
// value, in a theme file. Slate is the default theme: its values become CSS
// variables on :root (`--c-surface-900: 10 15 26`), and the color classes read
// those variables (`bg-surface-900` is `rgb(var(--c-surface-900) / <alpha>)`), so
// a theme recolors the app by redefining variables and no class changes.
//
// The families in the file:
// - surface: the neutrals of backgrounds, a ramp built from three colors like
//   the color ramps (a list of five dark shades until 2026-12-13, and two
//   families, navy and surface, until 2026-12-12). Its dark half is what a
//   few backgrounds still use directly; most use the surface names below.
//   Its 500 is a dark shade, where a color ramp's 500 is its main color.
// - accent: the app's semantic accent, a slate hue with +5pp HSL saturation
//   over Tailwind's slate scale. Until APP-16 (2026-09) these values were
//   remapped over the purple-* family; purple-* is Tailwind's real purple
//   again and accent-* is the only name for the app's accent.
// - text: the text shades, a list (it carried the name gray until 2026-12-13).
//   Text takes its color by name, from the theme file's `text`: see below.
// - the color ramps, named by what they are for and each written as three
//   colors: danger, caution, success, info (shown as Tools/Info), cloud,
//   upcoming, changed, defaults (the stars) and misc. Until 2026-12-12 they
//   carried Tailwind's color names (red, amber, blue, ...).
// `white`, `black`, `transparent` and the brand colors below are not themed.
//
// Any other theme lists only the colors it changes. Its values are written
// under :root[data-theme="<id>"], which the app sets on <html> (see
// src/renderer/src/themes/files.ts, which lists the same files).
const slate = require('./src/renderer/src/themes/slate.json')
const otherThemes = [
  require('./src/renderer/src/themes/black.json'),
]

const channels = (hex, where) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`theme color ${where} must be a six-digit hex value, got ${hex}`)
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

// Surfaces: a second set of names, by what a surface is for (the theme file's
// `surfaces`): page, sidebar, panel, card, field, well, tray, fill. Several of them
// share a color in Slate, and a theme may set each one on its own, which is
// how Pure Black makes its sidebars black and its inputs lighter than the
// page. A surface takes its color from a ramp: one shade of it
// (`{ "ramp": "surface", "shade": "900" }`), optionally with its own opacity
// (`"alpha": 0.2`). Its variable points at the ramp's (`--c-page:
// var(--c-surface-900)`), so a surface follows its ramp, and the opacity is a
// second variable (`--c-tray-a`) that the class multiplies in. A color of its
// own, as a hex value or `{ "color", "alpha" }`, still works; the strongest
// text and the texture ink are written that way. The overlay names its color
// the same way, as a shade of a ramp.
//
// A color family is written one of two ways, and Slate decides which:
// - a list of shades (text and the accent),
// - three colors, lightest, middle and darkest, from which the eleven shades
//   are worked out (src/shared/themeRamp.ts). Every color ramp is this kind,
//   and so is surface.
// Another theme that changes a three-color ramp gives the colors it changes;
// the rest come from Slate.
// The tag palette has a section of its own in the theme file, `tags`: one
// color per tag color. A tag's shades are worked out from that one color
// (tagRamp), so changing a color ramp does not recolor every tag and a tag
// can never be given a ramp that swings between colors. The classes read
// `tag-<name>-<shade>`.
const tagVariables = theme => {
  const vars = {}
  for (const [name, color] of Object.entries(theme.tags ?? {})) {
    if (typeof color !== 'string') throw new Error(`theme ${theme.id}: tag color ${name} is one hex value`)
    for (const [shade, hex] of Object.entries(tagRamp(color))) vars[`--c-tag-${name}-${shade}`] = channels(hex, `${theme.id} tags.${name}`)
  }
  return vars
}

// The overlay: the lines and the hover tint (the theme file's `overlay`).
// Each is a shade of a ramp and a number: the opacity of the standard border
// for the lines, an intensity for the hover. The steps of the lines and the
// opacity of the hover tint are worked out from those
// (src/shared/themeOverlay.ts), and all are used as ordinary color classes
// (border-line-soft, hover:bg-hover); the hover tint is also what the
// `hover-layer` class draws (index.css). Another theme gives the values it
// changes; the rest come from Slate.
const overlayVariables = theme => {
  const vars = {}
  if (!theme.overlay) return vars
  // A part that gives a color of its own wins over the ramp shade it would
  // take from Slate.
  const part = name => ({ ...slate.overlay[name], ...theme.overlay[name] })
  const pick = name => (theme.overlay[name]?.color !== undefined ? { color: theme.overlay[name].color } : part(name))
  const opacities = overlayOpacities({ line: part('line').opacity, hover: part('hover').intensity })
  for (const [name, alpha] of Object.entries(opacities)) {
    vars[`--c-${name}`] = colorOf(pick(name === 'hover' ? 'hover' : 'line'), `${theme.id} overlay ${name}`)
    vars[`--c-${name}-a`] = String(alpha)
  }
  return vars
}

// Fill is a surface: a see-through color with its own opacity
// (`surfaces.fill`). Its fainter and stronger steps, fill-soft and
// fill-strong, follow that opacity on the curve the lines use.
const fillVariables = theme => {
  const vars = {}
  if (theme.surfaces?.fill === undefined) return vars
  const fill = surfaceOf(theme, 'fill')
  const color = colorOf(fill, `${theme.id} surfaces.fill`)
  for (const [name, alpha] of Object.entries(fillOpacities(fill.alpha))) {
    vars[`--c-${name}`] = color
    vars[`--c-${name}-a`] = String(alpha)
  }
  return vars
}

// A surface as a theme gives it, with what it leaves out. One written as a
// shade of a ramp takes the parts it does not give from Slate's.
const surfaceOf = (theme, name) => {
  const value = theme.surfaces[name]
  if (typeof value === 'string') return { color: value, alpha: 1 }
  if (value.color !== undefined) return { alpha: 1, ...value }
  const base = slate.surfaces[name]
  return { alpha: 1, ...(base && typeof base === 'object' && base.ramp !== undefined ? base : {}), ...value }
}

// The color of a surface or of the overlay, as the value of its variable:
// the variable of the ramp shade it names, or its own color's channels.
const colorOf = (value, where) => {
  if (value.ramp === undefined) return channels(value.color, where)
  const family = slate.colors[value.ramp]
  const shades = family && typeof family !== 'string' ? Object.keys(shadesOf(slate, value.ramp, family)) : []
  if (!shades.includes(String(value.shade))) throw new Error(`${where}: ${value.ramp} ${value.shade} is not a shade of a ramp`)
  return `var(--c-${value.ramp}-${value.shade})`
}

// Buttons: a theme says how each kind of button looks (the theme file's
// `buttons`): Solid or Glass, one shade of one ramp as its color, and for
// Glass the opacity of its fill. src/shared/themeButtons.ts turns that into
// the variables of that kind (`--btn-primary-fill` and so on), which point at
// the ramp's own variables. The class `btn-<kind>` hands them to a button and
// `btn-look` (index.css) draws it. Another theme gives the values it changes;
// the rest come from Slate.
const buttonsVariables = theme => {
  const vars = {}
  for (const [kind, value] of Object.entries(theme.buttons ?? {})) {
    if (!BUTTON_KINDS.includes(kind)) throw new Error(`theme ${theme.id}: ${kind} is not a kind of button`)
    const setting = { ...slate.buttons[kind], ...value }
    const family = slate.colors[setting.ramp]
    const shades = family && typeof family !== 'string' ? Object.keys(shadesOf(slate, setting.ramp, family)) : []
    if (!BUTTON_SHADES.every(shade => shades.includes(shade))) throw new Error(`theme ${theme.id}: the ${kind} button needs a ramp with all eleven shades, and ${setting.ramp} is not one`)
    Object.assign(vars, buttonVariables(kind, setting))
  }
  return vars
}

const shadesOf = (theme, family, value) => {
  const base = slate.colors[family]
  if (!isRampHandles(base)) return value
  for (const key of Object.keys(value)) {
    if (!['from', 'mid', 'to'].includes(key)) throw new Error(`theme ${theme.id}: ${family} is built from three colors (from, mid, to); ${key} is not one of them`)
  }
  return generateRamp({ ...base, ...value })
}

// Text: the strengths of text have names (the theme file's `text`): strong,
// primary, label, secondary, muted and faint. Each is one shade of a ramp,
// as a surface is, and is used as an ordinary color class (`text-secondary`,
// `hover:text-primary`, `placeholder-muted`). Another theme gives the ones
// it changes.
const textVariables = theme => {
  const vars = {}
  for (const [name, value] of Object.entries(theme.text ?? {})) {
    if (!(name in slate.text)) throw new Error(`theme ${theme.id}: ${name} is not a name for text`)
    vars[`--c-${name}`] = colorOf({ ...slate.text[name], ...value }, `${theme.id} text.${name}`)
  }
  return vars
}

// A theme file's colors as CSS variables.
const variablesOf = theme => {
  const vars = {}
  for (const name of Object.keys(theme.surfaces ?? {})) {
    const value = surfaceOf(theme, name)
    // A surface with fainter steps may go past 1: past it the steps keep
    // rising until the faintest is full too.
    const max = name === 'fill' ? FILL_MAX : STEPPED_SURFACES.includes(name) ? SURFACE_MAX : 1
    if (typeof value.alpha !== 'number' || value.alpha < 0 || value.alpha > max) throw new Error(`theme surface ${theme.id} ${name} needs an alpha from 0 to ${max}`)
    vars[`--c-${name}`] = colorOf(value, `${theme.id} surfaces.${name}`)
    vars[`--c-${name}-a`] = String(value.alpha)
  }
  for (const [family, value] of Object.entries(theme.colors ?? {})) {
    if (family.startsWith('tag-')) throw new Error(`theme ${theme.id}: ${family} belongs in the tags section`)
    if (typeof value === 'string') { vars[`--c-${family}`] = channels(value, `${theme.id} ${family}`); continue }
    for (const [shade, hex] of Object.entries(shadesOf(theme, family, value))) vars[`--c-${family}-${shade}`] = channels(hex, `${theme.id} ${family}.${shade}`)
  }
  return { ...vars, ...textVariables(theme), ...tagVariables(theme), ...overlayVariables(theme), ...fillVariables(theme), ...buttonsVariables(theme) }
}

const rootVariables = variablesOf(slate)
const themedColors = {}
for (const [family, value] of Object.entries(slate.colors)) {
  if (typeof value === 'string') {
    themedColors[family] = `rgb(var(--c-${family}) / <alpha-value>)`
    continue
  }
  themedColors[family] = {}
  for (const shade of Object.keys(shadesOf(slate, family, value))) themedColors[family][shade] = `rgb(var(--c-${family}-${shade}) / <alpha-value>)`
}
for (const [name, color] of Object.entries(slate.tags ?? {})) {
  themedColors[`tag-${name}`] = {}
  for (const shade of Object.keys(tagRamp(color))) themedColors[`tag-${name}`][shade] = `rgb(var(--c-tag-${name}-${shade}) / <alpha-value>)`
}
for (const name of [...Object.keys(slate.surfaces), ...OVERLAY_NAMES, ...FILL_STEP_NAMES]) {
  if (name in themedColors) throw new Error(`surface ${name} has the name of a color family`)
  // Never past full: a surface's opacity may be more than 1 (see above).
  themedColors[name] = `rgb(var(--c-${name}) / calc(min(1, var(--c-${name}-a)) * <alpha-value>))`
}

// The fainter steps of Card, Field and Well (`bg-well-soft`, `bg-well-faint`):
// the surface's own color at a fixed share of its own opacity
// (src/shared/themeSurfaces.ts). They are classes only and read the
// surface's variables, so they follow a theme and the editor with it.
for (const name of STEPPED_SURFACES) {
  for (const [step, share] of Object.entries(SURFACE_STEPS)) {
    if (`${name}-${step}` in themedColors) throw new Error(`the surface step ${name}-${step} is already the name of a color`)
    themedColors[`${name}-${step}`] = `rgb(var(--c-${name}) / calc(min(1, var(--c-${name}-a) * ${share}) * <alpha-value>))`
  }
}

for (const name of Object.keys(slate.text)) {
  if (name in themedColors) throw new Error(`the text name ${name} is already the name of a color`)
  themedColors[name] = `rgb(var(--c-${name}) / <alpha-value>)`
}

// Every other theme may only change colors Slate defines, so a typo in a
// theme file stops the build.
const themeRules = { ':root': rootVariables }
for (const theme of otherThemes) {
  const vars = variablesOf(theme)
  for (const name of Object.keys(vars)) {
    if (!(name in rootVariables)) throw new Error(`theme ${theme.id} sets ${name}, which the default theme does not define`)
  }
  themeRules[`:root[data-theme="${theme.id}"]`] = vars
}

module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      screens: {
        wide: '1200px',
      },
      colors: {
        ...themedColors,
        // Twitch brand purple — kept literal so Twitch-related UI doesn't pick up the
        // theme's slate accent and lose its brand cue.
        twitch: {
          500: '#9146ff',
          400: '#a970ff',
          300: '#bf94ff',
        },
        // YouTube's red, kept literal for the same reason: the YouTube logo
        // and the YouTube badge in the streams list must not follow whatever a
        // theme makes of its danger color. 500 is the brand value; 400 and 300
        // are the softer reds the logo and badge have always used on dark
        // surfaces, and 900 is the badge's fill.
        youtube: {
          500: '#ff0000',
          400: '#ff7774',
          300: '#ffa8a6',
          900: '#721818',
        },
        // Buy Me a Coffee's yellow, for the link to it. A color taken from
        // someone else's brand is written out and never themed (rule,
        // 2026-12-12); these are the yellows the link has always had.
        bmc: {
          400: '#f3c846',
          300: '#f7dd7c',
        },
        // Claude brand terracotta (the logo color), kept literal for the same
        // reason as twitch-*: third-party services wear their real brand
        // colors. 500 is the brand value; 400/300 are white-mixed tints for
        // hover and text on dark surfaces. Tailwind's orange-* stays the
        // "changed on YouTube / pull" color and must not be used for Claude.
        claude: {
          500: '#d97757',
          400: '#e19279',
          300: '#e8ad9a',
        },
      },
      // Tailwind's default ring color is its blue-500 at 50%; here that is
      // info-500. Tailwind works the default out from a color it can parse,
      // and a variable is not one, so it is given in a form that takes the
      // opacity as an argument.
      ringColor: {
        DEFAULT: ({ opacityValue }) => `rgb(var(--c-info-500) / ${opacityValue})`,
      },
      fontFamily: {
        sans: ['Recursive', 'system-ui', 'sans-serif'],
        mono: ['Recursive', 'monospace'],
        // YouTube's UI stack — used by the thumbnail editor's preview
        // mockups so badges/chrome match the real site.
        roboto: ['Roboto', 'Arial', 'sans-serif'],
      },
      // App-wide default timing function for transitions. App preference
      // is linear — eased transitions caused visible drift when multiple
      // elements of different sizes animated together. This overrides
      // Tailwind's built-in cubic-bezier(0.4, 0, 0.2, 1) default that's
      // baked into the `transition` / `transition-all` shorthands. Note:
      // `transition-[<property>]` classes still need `ease-linear`
      // explicitly because they don't pull in the default timing-function
      // (only `transition-property`).
      transitionTimingFunction: {
        DEFAULT: 'linear',
      },
      // Tailwind's own lists plus --hover-layer, so the hover tint of a
      // `hover-layer` element (index.css) fades with its colors. `all` needs
      // it named too: measured 2026-12-12, the browser's `all` leaves a
      // registered custom property out and the tint snapped.
      transitionProperty: {
        all: 'all, --hover-layer',
        DEFAULT: 'color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter, --hover-layer',
        colors: 'color, background-color, border-color, text-decoration-color, fill, stroke, --hover-layer',
      },
    }
  },
  plugins: [
    require('@tailwindcss/container-queries'),
    // The themes' values, as variables every color class reads, and the
    // class of each kind of button, which hands that kind's variables on.
    plugin(({ addBase, addComponents }) => {
      addBase(themeRules)
      addComponents(Object.fromEntries(BUTTON_KINDS.map(kind => [`.btn-${kind}`, buttonKindRule(kind)])))
    }),
  ]
}
