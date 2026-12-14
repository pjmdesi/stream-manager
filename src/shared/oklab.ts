// OKLab and the sRGB transfer curve, in one place.
//
// Three parts of the app work in OKLab: the theme ramps (themeRamp.ts), the
// color picker (colorCube.ts) and the thumbnail editor's gradients
// (src/renderer/src/lib/gradient.ts). Each had its own copy of this math
// until 2026-12-14. The numbers are Björn Ottosson's published reference
// constants, and the expressions are written as all three had them, so
// nothing any of them draws moved when the copies became one.
//
// The two conversions write into an array the caller hands in. The picker
// converts every pixel of a face, 65,536 at a time, and must not make an
// array for each.

/** One sRGB channel, 0 to 1, as linear light. */
export const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** Linear light as an sRGB channel. Not cut off at 0 or 1: a value outside
 *  means the color cannot be shown on a screen, and the caller decides what
 *  to do about it. */
export const linearToSrgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** Linear red, green and blue to OKLab: lightness, a and b go into
 *  `out[0]`, `out[1]` and `out[2]`. */
export function linearToOklab(r: number, g: number, b: number, out: number[]): void {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
}

/** OKLab to linear red, green and blue, into `out[0]`, `out[1]` and
 *  `out[2]`. A value outside 0 to 1 means the color cannot be shown on a
 *  screen. */
export function oklabToLinear(L: number, A: number, B: number, out: number[]): void {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
}
