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
// The lines' steps follow a curve (themeOverlay.ts), and these do not, for
// a reason: the curve brings its steps together as the value rises, until
// all are the same at 1. Lines sit near 0.1, where that never shows. A
// surface is usually at 1, which is exactly where its steps have to differ.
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
