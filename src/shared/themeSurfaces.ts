// The fainter steps of a surface (APP-14).
//
// A box sometimes wants a quieter version of a surface: a read-only field,
// a box inside a dialog, a switch that is off. Card, Field and Well each
// have two such steps, used as color classes (`bg-well-soft`,
// `bg-well-faint`). A step is a fixed share of the surface's own opacity,
// so it follows the theme's Opacity for that surface: at an opacity of 1
// the soft step is 0.6 and the faint one 0.35, at 0.5 they are 0.3 and
// 0.175.
//
// The steps of the lines and of Fill are shares in the same way
// (themeOverlay.ts). None goes past full, and a surface's opacity may go
// past 1 ("overdrive", up to SURFACE_MAX): the surface itself is full from 1
// on, and its fainter steps keep rising until the faintest is full as well.
//
// Until 2026-12-13 each such place wrote an opacity of its own
// (`bg-well/40`): eleven different numbers in 38 places. They became the
// nearer of the two steps.
//
// tailwind.config.js turns this into the classes, and the theme editor
// uses the names to find what a surface draws.

/** The share of a surface's opacity each step has. */
export const SURFACE_STEPS = { soft: 0.6, faint: 0.35 } as const
export type SurfaceStep = keyof typeof SURFACE_STEPS

/** The surfaces that have the steps. */
export const STEPPED_SURFACES = ['card', 'field', 'well'] as const

/** How far the opacity of such a surface can go: the first value, in
 *  hundredths, at which its faintest step is full too (2.86). */
export const SURFACE_MAX = Math.ceil(100 / Math.min(...Object.values(SURFACE_STEPS))) / 100
