// A theme of the user's own: the check its file goes through and the rule it
// becomes (APP-14). Run with `npm test` (Node's own runner), which loads
// test-resolve.mjs first: the modules under test import their neighbors
// without an extension. Excluded from the tsconfigs, which is why the
// imports here carry their extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { completeThemeFile, THEME_FILE_FORMAT } from './themeFile.ts'
import { themeVariables, themeRule } from './themeVariables.ts'
import { SHAPED } from './themeShapes.ts'
import { BUNDLED_FONTS } from './themeFonts.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../renderer/src/themes/${name}.json`, import.meta.url), 'utf8'))
const slate = read('slate')
const black = read('black')
const light = read('light')
const cyberstream = read('cyberstream')

const whole = (input: unknown) => {
  const result = completeThemeFile(slate, input)
  assert.ok(result.ok, result.ok ? '' : result.error)
  return result.file
}
const refused = (input: unknown): string => {
  const result = completeThemeFile(slate, input)
  assert.ok(!result.ok, 'the file should have been refused')
  return result.error
}

test('the default theme made whole draws exactly as the default theme', () => {
  assert.deepEqual(themeVariables(slate, whole(slate)), themeVariables(slate, slate))
})

test('every ramp of the default theme is three colors, so recoloring one never takes eleven', () => {
  for (const [family, value] of Object.entries(slate.colors)) assert.deepEqual(Object.keys(value as object), ['from', 'mid', 'to'], family)
})

test('a theme that lists only its changes draws the same once it is whole', () => {
  assert.deepEqual(themeVariables(slate, whole(black)), { ...themeVariables(slate, slate), ...themeVariables(slate, black) })
})

test('every built-in theme that lists its changes draws the same once it is whole', () => {
  for (const theme of [light, black, cyberstream]) {
    assert.deepEqual(themeVariables(slate, whole(theme)), { ...themeVariables(slate, slate), ...themeVariables(slate, theme) }, theme.id)
    assert.deepEqual(whole(whole(theme)), whole(theme), theme.id)
  }
})

test('Cyberstream 2077 names a font that comes with the app for every kind of text', () => {
  const file = whole(cyberstream)
  assert.deepEqual(Object.values(file.fonts ?? {}).map(font => font.family), ['Rajdhani', 'Rajdhani', 'Rajdhani', 'Rajdhani', 'Rajdhani'])
  assert.ok(BUNDLED_FONTS.includes('Rajdhani'))
  assert.equal(themeVariables(slate, cyberstream)['--font-body'], '"sm-var Rajdhani", "Rajdhani"')
})

test('a whole file gives every variable, so it does not lean on the default theme', () => {
  assert.deepEqual(Object.keys(themeVariables(slate, whole(black))).sort(), Object.keys(themeVariables(slate, slate)).sort())
})

test('making a whole file whole again changes nothing', () => {
  const once = whole(black)
  assert.deepEqual(whole(once), once)
})

test('a file with nothing in it is the default theme', () => {
  const file = whole({})
  assert.equal(file.format, THEME_FILE_FORMAT)
  assert.deepEqual(themeVariables(slate, file), themeVariables(slate, slate))
})

test('the name is kept, trimmed, and the id is left to the caller', () => {
  const file = whole({ id: 'whatever', name: '  Night  ' })
  assert.equal(file.name, 'Night')
  assert.equal(file.id, '')
})

test('names the default theme does not have are left out', () => {
  const file = whole({ colors: { 'x;} body{display:none': '#ffffff', accent: { mid: '#112233', 'mid;}': '#ffffff' } }, surfaces: { nowhere: { ramp: 'surface', shade: '900' } }, tags: { nope: '#ffffff' } })
  assert.deepEqual(Object.keys(file.colors ?? {}), Object.keys(slate.colors))
  assert.deepEqual(Object.keys((file.colors ?? {}).accent), Object.keys(slate.colors.accent))
  assert.equal(file.colors?.accent.mid, '#112233')
  assert.deepEqual(Object.keys(file.surfaces ?? {}), Object.keys(slate.surfaces))
  assert.deepEqual(Object.keys(file.tags ?? {}), Object.keys(slate.tags))
})

test('a value that is not valid refuses the file and says which one', () => {
  assert.match(refused('a theme'), /does not hold a theme/)
  assert.match(refused([]), /does not hold a theme/)
  assert.match(refused({ colors: { accent: { mid: 'red' } } }), /colors\.accent\.mid must be a six-digit hex color/)
  assert.match(refused({ colors: { danger: '#ff0000' } }), /colors\.danger must be three colors/)
  assert.match(refused({ surfaces: { page: { ramp: 'nope', shade: '900' } } }), /surfaces\.page\.ramp must be one of the ramps/)
  assert.match(refused({ surfaces: { page: { shade: '975' } } }), /surfaces\.page\.shade must be one of the shades/)
  assert.match(refused({ surfaces: { card: { alpha: 3 } } }), /surfaces\.card\.alpha must be a number from 0 to 2\.86/)
  assert.match(refused({ surfaces: { page: '#000000' } }), /surfaces\.page must be a ramp and a shade/)
  assert.match(refused({ surfaces: { page: { color: '#000000', alpha: 1 } } }), /not a color of its own/)
  assert.match(refused({ overlay: { line: { color: '#ffffff' } } }), /overlay\.line must be a ramp and a shade/)
  assert.match(refused({ overlay: { hover: { opacity: 1.5 } } }), /overlay\.hover\.opacity must be a number from 0 to 1/)
  assert.match(refused({ overlay: { line: { opacity: '0.1; }' } } }), /overlay\.line\.opacity must be a number/)
  assert.match(refused({ text: { primary: { ramp: 'text', shade: 'x' } } }), /text\.primary\.shade/)
  assert.match(refused({ buttons: { primary: { look: 'neon' } } }), /buttons\.primary\.look must be solid or glass/)
  assert.match(refused({ buttons: { danger: { opacity: 2 } } }), /buttons\.danger\.opacity must be a number from 0 to 1/)
  assert.match(refused({ tags: { [Object.keys(slate.tags)[0]]: '#fff' } }), /tags\.\w+ must be a six-digit hex color/)
  assert.match(refused({ surfaces: 'dark' }), /surfaces must be a list of named values/)
})

test('the shape of buttons is kept, in the short form or corner by corner, and Slate\'s where a file gives none', () => {
  // A file that gives no shapes (Pure Black gave none until 2026-12-18).
  assert.deepEqual(whole({ ...black, shapes: undefined }).shapes, slate.shapes)
  assert.deepEqual(whole({ shapes: { button: { shape: 'bevel' } } }).shapes?.button, { ...slate.shapes.button, shape: 'bevel' })
  const corners = [{ shape: 'round', radius: 0 }, { shape: 'notch', radius: 10 }, { shape: 'round', radius: 8 }, { shape: 'scoop', radius: 8 }]
  const file = whole({ shapes: { button: { corners }, lamp: { shape: 'round', radius: 1 } } })
  assert.deepEqual(file.shapes?.button, { corners, border: 1 })
  const vars = themeVariables(slate, file)
  assert.equal(vars['--shape-button-corner-tr'], 'notch')
  assert.equal(vars['--shape-button-radius-tr'], '10px')
  assert.ok(themeRule(slate, 'custom-shapes', file).includes('--shape-button-corner-bl:scoop;'))
})

test('the border of buttons is kept, as one thickness or side by side', () => {
  assert.deepEqual(whole({ shapes: { button: { border: 3 } } }).shapes?.button, { ...slate.shapes.button, border: 3 })
  const file = whole({ shapes: { button: { border: [0, 1, 2, 3] } } })
  assert.deepEqual(file.shapes?.button, { ...slate.shapes.button, border: [0, 1, 2, 3] })
  const vars = themeVariables(slate, file)
  assert.equal(vars['--shape-button-border-t'], '0px')
  assert.equal(vars['--shape-button-border-b'], '2px')
  assert.ok(themeRule(slate, 'custom-border', file).includes('--shape-button-border-l:3px;'))
  assert.match(refused({ shapes: { button: { border: 9 } } }), /shapes\.button needs a border thickness from 0 to 6/)
  assert.match(refused({ shapes: { button: { border: [1, 2] } } }), /shapes\.button\.border must be one thickness, or four/)
  assert.match(refused({ shapes: { button: { border: '2px' } } }), /shapes\.button\.border must be one thickness, or four/)
  assert.match(refused({ shapes: { button: { border: [1, 1, '1px; }', 1] } } }), /shapes\.button needs a border thickness/)
})

test('the default theme gives everything that has a shape one, with its border', () => {
  assert.deepEqual(Object.keys(slate.shapes ?? {}), [...SHAPED])
  const vars = themeVariables(slate, slate)
  for (const name of SHAPED) for (const part of ['radius-tl', 'corner-br', 'border-l']) assert.ok(`--shape-${name}-${part}` in vars, `${name} ${part}`)
})

test('a theme file from before cards and the rest had a shape gets the default ones', () => {
  const file = whole({ shapes: { button: { shape: 'bevel', radius: 10 }, tag: { radius: 0 } } })
  assert.deepEqual(file.shapes?.button, { shape: 'bevel', radius: 10, border: 1 })
  for (const name of ['input', 'checkbox', 'chip', 'card', 'note', 'dialog', 'menu']) assert.deepEqual(file.shapes?.[name], slate.shapes?.[name])
})

test('a checkbox has lower limits for its corners and its border', () => {
  assert.deepEqual(whole({ shapes: { checkbox: { radius: 8, border: 3 } } }).shapes?.checkbox, { ...slate.shapes.checkbox, radius: 8, border: 3 })
  assert.match(refused({ shapes: { checkbox: { radius: 9 } } }), /shapes\.checkbox needs a radius from 0 to 8/)
  assert.match(refused({ shapes: { checkbox: { border: 4 } } }), /shapes\.checkbox needs a border thickness from 0 to 3/)
  assert.ok(whole({ shapes: { card: { radius: 24, border: 6 } } }))
})

test('a checkbox border of 0 from an older file is read as 1, side by side too, and is not refused', () => {
  assert.equal(whole({ shapes: { checkbox: { border: 0 } } }).shapes?.checkbox?.border, 1)
  assert.deepEqual(whole({ shapes: { checkbox: { border: [0, 2, 0, 3] } } }).shapes?.checkbox?.border, [1, 2, 1, 3])
  assert.match(refused({ shapes: { checkbox: { border: -1 } } }), /shapes\.checkbox needs a border thickness/)
  // Nothing else has a floor.
  assert.equal(whole({ shapes: { button: { border: 0 } } }).shapes?.button?.border, 0)
})

test('an input has a lower limit for its border than a button, since it keeps its size', () => {
  assert.deepEqual(whole({ shapes: { input: { shape: 'bevel', radius: 24, border: 4 } } }).shapes?.input, { shape: 'bevel', radius: 24, border: 4 })
  assert.match(refused({ shapes: { input: { border: 5 } } }), /shapes\.input needs a border thickness from 0 to 4/)
})

test('tags have a shape and a border of their own, and a lower limit for the border', () => {
  const file = whole({ shapes: { tag: { shape: 'bevel', radius: 4, border: 3 } } })
  assert.deepEqual(file.shapes?.tag, { shape: 'bevel', radius: 4, border: 3 })
  assert.deepEqual(file.shapes?.button, slate.shapes.button)
  const vars = themeVariables(slate, file)
  assert.equal(vars['--shape-tag-corner-tl'], 'bevel')
  assert.equal(vars['--shape-tag-radius-br'], '4px')
  assert.equal(vars['--shape-tag-border-l'], '3px')
  assert.equal(vars['--shape-button-border-l'], '1px')
  assert.match(refused({ shapes: { tag: { border: 4 } } }), /shapes\.tag needs a border thickness from 0 to 3/)
  assert.ok(whole({ shapes: { button: { border: 4 } } }))
})

test('a shape that is not valid refuses the file', () => {
  assert.match(refused({ shapes: { button: { shape: 'star' } } }), /shapes\.button needs a corner shape/)
  assert.match(refused({ shapes: { button: { radius: 99 } } }), /shapes\.button needs a radius from 0 to 24/)
  assert.match(refused({ shapes: { button: { radius: '8px; }' } } }), /shapes\.button needs a radius/)
  assert.match(refused({ shapes: { button: { corners: [{}, {}] } } }), /shapes\.button\.corners must be four corners/)
  assert.match(refused({ shapes: { button: 'round' } }), /shapes\.button must be a corner shape and a radius/)
})

test('a shade written as a number is read as the shade', () => {
  const file = whole({ surfaces: { page: { ramp: 'surface', shade: 950 } } })
  assert.deepEqual((file.surfaces ?? {}).page, { ramp: 'surface', shade: '950' })
})

test('the texture ink keeps a color of its own', () => {
  assert.deepEqual((whole({ surfaces: { 'texture-ink': '#112233' } }).surfaces ?? {})['texture-ink'], { color: '#112233', alpha: 1 })
  assert.deepEqual((whole({ surfaces: { 'texture-ink': { alpha: 0.25 } } }).surfaces ?? {})['texture-ink'], { color: '#000000', alpha: 0.25 })
})

test('a theme becomes one rule under its id, holding only variables the default theme has', () => {
  const rule = themeRule(slate, 'custom-night', whole(black))
  assert.ok(rule.startsWith(':root[data-theme="custom-night"]{'))
  assert.ok(rule.endsWith('}'))
  assert.equal(rule.split('{').length, 2, 'one rule and nothing after it')
  const names = [...rule.matchAll(/(--[a-z0-9-]+):/g)].map(m => m[1])
  assert.deepEqual(names.sort(), Object.keys(themeVariables(slate, slate)).sort())
})

test('a rule is refused for an id or a file that could put anything but colors on the page', () => {
  assert.throws(() => themeRule(slate, 'night"] body{', whole(black)), /not a theme id/)
  // A file that skipped the check: a family the default theme does not have.
  assert.throws(() => themeRule(slate, 'custom-x', { id: 'x', name: 'x', colors: { evil: '#ffffff' } }), /does not define/)
  // And a value that is no number, where the helpers take what they are given.
  assert.throws(() => themeRule(slate, 'custom-x', { id: 'x', name: 'x', surfaces: { fill: { ramp: 'surface', shade: '950', alpha: '0.2;} body{display:none' as unknown as number } } }))
})

test('the plain tags take one shade of a ramp, and their outline and text follow it', () => {
  // A theme saved before they had a color gets the default one, on its own ramp.
  assert.deepEqual((whole({ colors: { accent: { mid: '#ff0000' } } }).surfaces ?? {}).chip, slate.surfaces?.chip)
  const file = whole({ surfaces: { chip: { ramp: 'cloud', shade: '900', alpha: 0.5 } } })
  const vars = themeVariables(slate, file)
  assert.equal(vars['--btn-chip-fill'], 'var(--c-cloud-900)')
  assert.equal(vars['--btn-chip-a'], '0.5')
  assert.equal(vars['--btn-chip-line'], 'var(--c-cloud-800)')
  assert.equal(vars['--btn-chip-ink-light'], 'var(--c-cloud-400)')
  assert.ok(themeRule(slate, 'custom-chips', file).includes('--btn-chip-line-a:0.7;'))
  assert.match(refused({ surfaces: { chip: { alpha: 1.5 } } }), /surfaces\.chip\.alpha must be a number from 0 to 1/)
})

test('the mark of a checked box is a theme setting, and only one of the four', () => {
  assert.equal(whole({}).shapes?.checkbox?.mark, 'check')
  const file = whole({ shapes: { checkbox: { mark: 'fill' } } })
  assert.deepEqual(file.shapes?.checkbox, { ...slate.shapes.checkbox, mark: 'fill' })
  const vars = themeVariables(slate, file)
  assert.equal(vars['--shape-checkbox-mark-fill'], '1')
  assert.equal(vars['--shape-checkbox-mark-check'], '0')
  assert.match(refused({ shapes: { checkbox: { mark: 'star' } } }), /shapes\.checkbox\.mark must be one of the marks/)
  // Only a checkbox has one.
  assert.equal(whole({ shapes: { button: { mark: 'dot' } } }).shapes?.button?.mark, undefined)
})

test('the canvas grid is a third part of the overlay, drawn in the color of the lines at an opacity of its own', () => {
  assert.deepEqual(whole({}).overlay?.grid, slate.overlay.grid)
  assert.equal(themeVariables(slate, slate)['--c-grid-a'], String(slate.overlay.grid.opacity))
  const file = whole({ overlay: { line: { ramp: 'danger', shade: '500' }, grid: { opacity: 0.04 } } })
  assert.deepEqual(file.overlay?.grid, { ...slate.overlay.grid, opacity: 0.04 })
  const vars = themeVariables(slate, file)
  assert.equal(vars['--c-line'], 'var(--c-danger-500)')
  assert.equal(vars['--c-grid-a'], '0.04')
  // It has no color of its own: there is no variable for one, and a ramp,
  // a shade or a color that a file still gives it is left out.
  assert.equal(vars['--c-grid'], undefined)
  assert.deepEqual(whole({ overlay: { grid: { ramp: 'danger', shade: '500', color: '#ff0000' } } }).overlay?.grid, slate.overlay.grid)
  assert.match(refused({ overlay: { grid: { opacity: 1.5 } } }), /overlay\.grid\.opacity must be a number from 0 to 1/)
  assert.match(refused({ overlay: { grid: 'dots' } }), /overlay\.grid must be an opacity, a pattern, a spacing and a thickness/)
})

test('a grid with the pattern none is not drawn, and an opacity of 0 still reads as none', () => {
  const drawn = (grid: Record<string, unknown>): string => gridOf(grid).split(' ').slice(-3).join(' ')
  assert.equal(drawn({ pattern: 'none' }), '0 0 0')
  // The values of a grid that is off are kept for when it is on again.
  assert.deepEqual(whole({ overlay: { grid: { pattern: 'none', spacing: 12, thickness: 3, opacity: 0.5 } } }).overlay?.grid, { pattern: 'none', spacing: 12, thickness: 3, opacity: 0.5 })
  // An opacity of 0 is how a file turned the grid off before there was the
  // pattern none. It reads as none, with the default theme's opacity, so
  // that picking a pattern shows a grid again.
  assert.deepEqual(whole({ overlay: { grid: { opacity: 0, pattern: 'lines' } } }).overlay?.grid, { ...slate.overlay.grid, pattern: 'none' })
  assert.equal(drawn({ opacity: 0, pattern: 'lines' }), '0 0 0')
  assert.equal(whole({ overlay: { grid: { opacity: 0.004 } } }).overlay?.grid?.pattern, 'none')
  assert.equal(whole({ overlay: { grid: { opacity: 0.01 } } }).overlay?.grid?.pattern, slate.overlay.grid.pattern)
})

// The grid's pattern, its spacing and its thickness (APP-99, themeGrid.ts).
const GRID_VARS = ['--grid-step', '--grid-thick', '--grid-row', '--grid-piece', '--grid-is-lines', '--grid-is-dots', '--grid-is-hex']
const gridOf = (grid: Record<string, unknown>): string => {
  const vars = themeVariables(slate, whole({ overlay: { grid } }))
  return GRID_VARS.map(name => vars[name]).join(' ')
}

test("a file that gives the grid no pattern, spacing, or thickness gets the default theme's", () => {
  const { pattern, spacing, thickness } = slate.overlay.grid
  assert.equal(gridOf({ opacity: 0.1 }), gridOf({ pattern, spacing, thickness }))
  // Light and Pure Black give none of the three.
  for (const theme of [black, light]) {
    const grid = whole(theme).overlay?.grid
    assert.deepEqual([grid?.pattern, grid?.spacing, grid?.thickness], [pattern, spacing, thickness], theme.id)
  }
  // One of them alone leaves the other two as the default theme has them.
  assert.deepEqual(whole({ overlay: { grid: { pattern: 'hex' } } }).overlay?.grid, { ...slate.overlay.grid, pattern: 'hex' })
  assert.equal(gridOf({ pattern: 'lines', spacing: 32, thickness: 1 }), '32px 1px 28px 32px 1 0 0')
})

test('the grid is drawn as lines, as dots, or as dots in a hex pattern', () => {
  assert.equal(gridOf({ pattern: 'lines', spacing: 20, thickness: 3 }), '20px 3px 17px 20px 1 0 0')
  assert.equal(gridOf({ pattern: 'dots', spacing: 20, thickness: 4 }), '20px 4px 17px 20px 0 1 0')
  // The hex pattern is the dots and a second dot: its rows are a whole
  // number of pixels apart (17 for a spacing of 20, where six equal
  // neighbors would take 17.32), and its piece is two rows high.
  assert.equal(gridOf({ pattern: 'hex', spacing: 20, thickness: 4 }), '20px 4px 17px 34px 0 1 1')
  assert.equal(gridOf({ pattern: 'hex', spacing: 2, thickness: 1 }), '2px 1px 2px 4px 0 1 1')
  assert.equal(gridOf({ pattern: 'hex', spacing: 100, thickness: 50 }), '100px 50px 87px 174px 0 1 1')
})

test('the thickness is drawn at half of the spacing at the most, and the file keeps what was set', () => {
  const file = whole({ overlay: { grid: { spacing: 16, thickness: 12 } } })
  assert.equal(file.overlay?.grid?.thickness, 12)
  const at = (spacing: number): string => themeVariables(slate, whole({ overlay: { grid: { spacing, thickness: 12 } } }))['--grid-thick']
  assert.deepEqual([2, 16, 18, 22, 24, 26, 100].map(at), ['1px', '8px', '9px', '11px', '12px', '12px', '12px'])
})

test('a spacing that is odd or out of range, a thickness that is no whole number, or a pattern that is not one refuses the file', () => {
  for (const spacing of [0, 1, 3, 55, 101, 102, 2.5, -2, '32', null]) assert.match(refused({ overlay: { grid: { spacing } } }), /overlay\.grid\.spacing must be an even whole number from 2 to 100/, String(spacing))
  for (const thickness of [0, 51, 1.5, -1, '1', null]) assert.match(refused({ overlay: { grid: { thickness } } }), /overlay\.grid\.thickness must be a whole number from 1 to 50/, String(thickness))
  for (const pattern of ['', 'Lines', 'None', 'squares', 3, null]) assert.match(refused({ overlay: { grid: { pattern } } }), /overlay\.grid\.pattern must be one of the patterns \(none, lines, dots, hex\)/, String(pattern))
  // Only the grid has them.
  assert.equal((whole({ overlay: { line: { pattern: 'dots', spacing: 3 } } }).overlay?.line as Record<string, unknown>).pattern, undefined)
})

test('the light theme is a theme like any other, with ramps that run from dark to light', () => {
  const file = whole(light)
  assert.deepEqual(themeVariables(slate, file), { ...themeVariables(slate, slate), ...themeVariables(slate, light) })
  const vars = themeVariables(slate, light)
  assert.equal(vars['--color-scheme'], 'light')
  assert.equal(themeVariables(slate, slate)['--color-scheme'], 'dark')
  // Shade 50 of its surfaces is the dark end.
  assert.equal(vars['--c-surface-50'], '11 18 32')
  assert.equal(vars['--c-surface-950'], '255 255 255')
  // A Glass button's text for a light fill is a darker shade of its ramp.
  assert.equal(vars['--btn-danger-ink-dark'], 'var(--c-danger-200)')
  // A tag's lightest shade is at the other end too.
  assert.notEqual(vars['--c-tag-red-50'], themeVariables(slate, slate)['--c-tag-red-50'])
  assert.equal(vars['--c-tag-red-950'], themeVariables(slate, slate)['--c-tag-red-50'])
  // A status dot takes the shade beside the main color on the light side,
  // which is on the other side of it here.
  assert.equal(themeVariables(slate, slate)['--c-success-dot'], 'var(--c-success-400)')
  assert.equal(vars['--c-success-dot'], 'var(--c-success-600)')
  // It can be the start of a theme of the user's own.
  assert.ok(themeRule(slate, 'custom-day', file).includes('--color-scheme:light;'))
})
