// The look of each kind of button (APP-14).
//
// A theme says four things about each kind of button (primary, secondary,
// danger, success, tools, caution):
// - look: `solid` (filled) or `glass` (a see-through fill with an outline
//   and colored text),
// - ramp and shade: the color, as one shade of one of the theme's ramps,
// - opacity: how much of that color a Glass button's fill has, 0 to 1. A
//   Solid button ignores it.
// Everything else about the button follows from those:
// - Solid: the fill at full strength and a soft shadow in the next darker
//   shade. Its text and its hover are worked out by the browser from how
//   light the fill is (`btn-look` in index.css).
// - Glass: the fill at its opacity. The outline is always another shade
//   than the fill, the next lighter one (the next darker one for the three
//   lightest shades), and a little stronger than the fill, so a Glass
//   button never looks like a Solid one, at full opacity either. The text
//   is five shades from the fill, lighter or darker; the browser takes the
//   one that reads on what the button ends up looking like. Under the
//   pointer the button gets a wash of its text color.
//
// What this file gives is the CSS variables of one kind of button. They
// point at the ramp's own variables (`var(--c-accent-800)`), so a button
// follows its ramp when a theme or the editor changes the ramp.
//
// tailwind.config.js uses this at build time and the theme editor uses it
// while a value is being changed, so both always agree.

/** Tools is the kind of what starts or belongs to a tool (clip mode in the
 *  Player); Caution of what can be done, with a catch. Both since
 *  2026-12-17. */
export const BUTTON_KINDS = ['primary', 'secondary', 'danger', 'success', 'tools', 'caution'] as const
export type ButtonKind = (typeof BUTTON_KINDS)[number]

export const BUTTON_LOOKS = ['solid', 'glass'] as const
export type ButtonLook = (typeof BUTTON_LOOKS)[number]

export interface ButtonSetting {
  look: ButtonLook
  /** A color family that has all eleven shades, such as `accent`. */
  ramp: string
  /** One of the eleven shades, `50` to `950`. */
  shade: string
  /** The opacity of a Glass button's fill, 0 to 1. */
  opacity: number
}

/** The eleven shades of a ramp, lightest first (RAMP_STOPS in themeRamp.ts;
 *  written again here so this file stands alone for tailwind.config.js). */
export const BUTTON_SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const

/** The parts of a button's look that a theme sets, each a CSS variable
 *  `--btn-<kind>-<part>` on the page and `--btn-<part>` on the button. */
export const BUTTON_PARTS = ['fill', 'a', 'line', 'line-a', 'ink-light', 'ink-dark', 'shadow', 'shadow-a', 'glass-a', 'glass-line-a', 'glass-ink-light', 'glass-ink-dark'] as const

/** How much stronger a Glass button's outline is than its fill. */
const OUTLINE_OVER_FILL = 0.2
/** How far a Glass button's text sits from its fill, in shades. */
const TEXT_STEPS = 5
/** The opacity of a Solid button's soft shadow. */
const SOLID_SHADOW = 0.3
/** Shades this light take the next darker shade as their outline. */
const LIGHTEST = 3

const clampIndex = (i: number): number => Math.min(BUTTON_SHADES.length - 1, Math.max(0, i))

/** The shades a button draws with, by what each is for. A Solid button
 *  uses its fill and its shadow; a Glass one its fill, outline and one of
 *  the two text shades. */
export function buttonShades(setting: ButtonSetting, darkToLight = false): { fill: string; line: string; inkLight: string; inkDark: string; shadow: string } {
  const i = BUTTON_SHADES.indexOf(setting.shade as (typeof BUTTON_SHADES)[number])
  if (i < 0) throw new Error(`a button's shade must be one of ${BUTTON_SHADES.join(', ')}, got ${setting.shade}`)
  // Steps are counted in lightness, 0 the lightest shade. In a ramp that
  // runs from dark to light (a light theme, themeRamp.ts) that is the
  // other end of the list, so "lighter" and "darker" keep their meaning.
  const last = BUTTON_SHADES.length - 1
  const at = (lightness: number): string => BUTTON_SHADES[darkToLight ? last - clampIndex(lightness) : clampIndex(lightness)]
  const l = darkToLight ? last - i : i
  return {
    fill: BUTTON_SHADES[i],
    line: at(l < LIGHTEST ? l + 1 : l - 1),
    inkLight: at(l - TEXT_STEPS),
    inkDark: at(l + TEXT_STEPS),
    shadow: at(l + 1),
  }
}

/** One kind of button as CSS variables, name to value. The plain tags are
 *  worked out the same way (chipVariables). `darkToLight` is the direction
 *  of the ramp the button is drawn in (runsDarkToLight, themeRamp.ts). */
export function buttonVariables(kind: ButtonKind | 'chip', setting: ButtonSetting, darkToLight = false): Record<string, string> {
  if (!BUTTON_LOOKS.includes(setting.look)) throw new Error(`a button's look must be solid or glass, got ${String(setting.look)}`)
  if (typeof setting.opacity !== 'number' || setting.opacity < 0 || setting.opacity > 1) throw new Error(`a button's opacity must be a number from 0 to 1, got ${String(setting.opacity)}`)
  const shades = buttonShades(setting, darkToLight)
  const color = (shade: string): string => `var(--c-${setting.ramp}-${shade})`
  const glass = setting.look === 'glass'
  // Rounded so that 0.3 + 0.2 reads 0.5.
  const number = (n: number): string => String(Math.round(n * 1000) / 1000)
  return {
    [`--btn-${kind}-fill`]: color(shades.fill),
    [`--btn-${kind}-a`]: glass ? number(setting.opacity) : '1',
    [`--btn-${kind}-line`]: color(shades.line),
    [`--btn-${kind}-line-a`]: glass ? number(Math.min(1, setting.opacity + OUTLINE_OVER_FILL)) : '0',
    // `initial` leaves the variable without a value, which is how the
    // stylesheet tells a Solid button: it then works the text out itself.
    [`--btn-${kind}-ink-light`]: glass ? color(shades.inkLight) : 'initial',
    [`--btn-${kind}-ink-dark`]: glass ? color(shades.inkDark) : 'initial',
    [`--btn-${kind}-shadow`]: color(shades.shadow),
    [`--btn-${kind}-shadow-a`]: glass ? '0' : String(SOLID_SHADOW),
    // The same kind as Glass, whatever its look: for a button on top of a
    // picture, which is always drawn that way (`btn-glass` in index.css).
    [`--btn-${kind}-glass-a`]: number(setting.opacity),
    [`--btn-${kind}-glass-line-a`]: number(Math.min(1, setting.opacity + OUTLINE_OVER_FILL)),
    [`--btn-${kind}-glass-ink-light`]: color(shades.inkLight),
    [`--btn-${kind}-glass-ink-dark`]: color(shades.inkDark),
  }
}

/** The plain tags (the theme file's `surfaces.chip`): YouTube and Twitch
 *  tags and the merge fields of a template. They are drawn like a Glass
 *  button, so from the one color a theme picks come a see-through fill, an
 *  outline in the next shade and a text that reads on it. */
export const chipVariables = ({ ramp, shade, alpha }: { ramp: string; shade: string; alpha: number }, darkToLight = false): Record<string, string> =>
  buttonVariables('chip', { look: 'glass', ramp, shade, opacity: alpha }, darkToLight)

/** The class of one kind of button: it hands the kind's variables to the
 *  button under the names `btn-look` reads (index.css). */
export function buttonKindRule(kind: ButtonKind | 'chip'): Record<string, string> {
  return Object.fromEntries(BUTTON_PARTS.map(part => [`--btn-${part}`, `var(--btn-${kind}-${part})`]))
}
