/** @type {import('tailwindcss').Config} */
const plugin = require('tailwindcss/plugin')
const { tagRamp } = require('./src/shared/themeRamp.ts')
const { OVERLAY_NAMES, FILL_STEP_NAMES } = require('./src/shared/themeOverlay.ts')
const { buttonKindRule, BUTTON_KINDS } = require('./src/shared/themeButtons.ts')
const { shapeRule, aroundRule, BOXES } = require('./src/shared/themeShapes.ts')
const { SURFACE_STEPS, STEPPED_SURFACES } = require('./src/shared/themeSurfaces.ts')
const { themeVariables, familyShades } = require('./src/shared/themeVariables.ts')
const { TAG_PALETTE, tagPaletteClasses } = require('./src/shared/tagPalette.ts')

// Themed colors. Every color the app's classes use is written once, as a hex
// value, in a theme file. Slate is the default theme: its values become CSS
// variables on :root (`--c-surface-900: 10 15 26`), and the color classes read
// those variables (`bg-surface-900` is `rgb(var(--c-surface-900) / <alpha>)`), so
// a theme recolors the app by redefining variables and no class changes.
//
// The families in the file:
// Each is a ramp written as three colors, from which its eleven shades are
// worked out (src/shared/themeRamp.ts).
// - surface: the neutrals of backgrounds (a list of five dark shades until 2026-12-13, and two
//   families, navy and surface, until 2026-12-12). Its dark half is what a
//   few backgrounds still use directly; most use the surface names below.
//   Its 500 is a dark shade, where a color ramp's 500 is its main color.
// - accent: the app's semantic accent, a slate hue with +5pp HSL saturation
//   over Tailwind's slate scale. Until APP-16 (2026-09) these values were
//   remapped over the purple-* family; purple-* is Tailwind's real purple
//   again and accent-* is the only name for the app's accent.
// - text: the text shades (it carried the name gray until 2026-12-13). Text
//   takes its color by name, from the theme file's `text`: see below.
// - the color ramps, named by what they are for: danger, caution, success, info (shown as Tools/Info), cloud,
//   upcoming, changed, defaults (the stars) and misc. Until 2026-12-12 they
//   carried Tailwind's color names (red, amber, blue, ...).
// `white`, `black`, `transparent` and the brand colors below are not themed.
//
// Any other theme lists only the colors it changes. Its values are written
// under :root[data-theme="<id>"], which the app sets on <html> (see
// src/renderer/src/themes/files.ts, which lists the same files).
//
// How a theme file becomes variables (surfaces, the overlay, text, buttons,
// the tag palette, the ramps) is in
// src/shared/themeVariables.ts. The app runs the same code on a theme of the
// user's own, which is read while the app runs and never passes through here.
const slate = require('./src/renderer/src/themes/slate.json')
const otherThemes = [
  require('./src/renderer/src/themes/light.json'),
  require('./src/renderer/src/themes/black.json'),
  require('./src/renderer/src/themes/cyberstream.json'),
]

// A theme file's colors as CSS variables, and the shades of one family.
const variablesOf = theme => themeVariables(slate, theme)
const shadesOf = (theme, family, value) => familyShades(slate, theme.id, family, value)

const rootVariables = variablesOf(slate)
const themedColors = {}
for (const [family, value] of Object.entries(slate.colors)) {
  themedColors[family] = {}
  for (const shade of Object.keys(shadesOf(slate, family, value))) themedColors[family][shade] = `rgb(var(--c-${family}-${shade}) / <alpha-value>)`
  // `bg-success-dot`: the shade a status dot takes, which depends on the
  // way the theme's ramp runs (dotShade in src/shared/themeRamp.ts).
  themedColors[family].dot = `rgb(var(--c-${family}-dot) / <alpha-value>)`
}
for (const [name, color] of Object.entries(slate.tags ?? {})) {
  themedColors[`tag-${name}`] = {}
  for (const shade of Object.keys(tagRamp(color))) themedColors[`tag-${name}`][shade] = `rgb(var(--c-tag-${name}-${shade}) / <alpha-value>)`
}
// The colors of the theme's `tags` section and the colors of the tag palette
// (src/shared/tagPalette.ts) are the same list: a color in one and not in
// the other would be a tag with no color, or a color no tag can have.
{
  const inTheme = Object.keys(slate.tags ?? {}).join(' ')
  const inPalette = TAG_PALETTE.map(color => color.theme).join(' ')
  if (inTheme !== inPalette) throw new Error(`the tag colors of the default theme (${inTheme}) are not those of the tag palette (${inPalette})`)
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
  // The weight and the tracking classes are written by the plugin at the
  // end of this file, so that they follow the fonts of the theme.
  corePlugins: {
    fontWeight: false,
    letterSpacing: false,
  },
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,ts,jsx,tsx}'
  ],
  // The classes of the tag palette are put together from a color's name, so
  // no page has them written out for Tailwind to find. The palette lists
  // every class it can hand out, and all of them are kept.
  safelist: tagPaletteClasses(),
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
        // are the softer reds the logo and badge have always used.
        youtube: {
          500: '#ff0000',
          400: '#ff7774',
          300: '#ffa8a6',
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
        // A theme names the font of each kind of text (its `fonts`,
        // src/shared/themeFonts.ts); the app's own font stands behind each
        // name, for a computer that does not have the font. `mono` is the
        // data font and comes after `input`, so a number field, which has
        // both classes, is set as data.
        sans: ['var(--font-body)', 'Recursive', 'system-ui', 'sans-serif'],
        input: ['var(--font-input)', 'Recursive', 'system-ui', 'sans-serif'],
        heading: ['var(--font-heading)', 'Recursive', 'system-ui', 'sans-serif'],
        mono: ['var(--font-data)', 'Recursive', 'monospace'],
        // For a tag that is not drawn with one of the chip classes, which
        // take the tag font by themselves (index.css).
        tag: ['var(--font-tag)', 'Recursive', 'system-ui', 'sans-serif'],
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
    // The themes' values, as variables every color class reads, the class
    // of each kind of button, which hands that kind's variables on, and the
    // class of each kind of plain box, which sets its corners and border.
    plugin(({ addBase, addComponents }) => {
      addBase(themeRules)
      addComponents(Object.fromEntries(BUTTON_KINDS.map(kind => [`.btn-${kind}`, buttonKindRule(kind)])))
      addComponents({ '.chip-look': buttonKindRule('chip') })
      addComponents(Object.fromEntries(BOXES.map(name => [`.${name}-shape`, shapeRule(name)])))
      addComponents({ '.card-shape-around': aroundRule() })
    }),
    // The weight and the tracking classes, in place of Tailwind's own. A
    // theme gives each kind of text a weight and a letter spacing
    // (src/shared/themeFonts.ts). The stylesheet hands the current kind's
    // on as `--font-shift` (how much heavier than the app's design its
    // regular text is) and `--font-spacing`, and these classes add them to
    // their own value. Each also notes its own value in a variable
    // (`--font-w`, `--font-track`), which the rule of a kind reads when it
    // sets the weight or the spacing on the same element or below it
    // (index.css, "The kinds of text").
    plugin(({ matchUtilities, theme }) => {
      matchUtilities(
        { font: value => ({ '--font-w': `${value}`, 'font-weight': `calc(${value} + var(--font-shift, 0))` }) },
        { values: theme('fontWeight'), type: ['lookup', 'number', 'any'] },
      )
      matchUtilities(
        { tracking: value => ({ '--font-track': value, 'letter-spacing': `calc(${value} + var(--font-spacing, 0px))` }) },
        { values: theme('letterSpacing'), supportsNegativeValues: true },
      )
    }),
  ]
}
