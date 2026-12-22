// The shape of an element's corners (APP-14). Run with `npm test` (Node's
// own runner). Excluded from the tsconfigs, which is why the imports carry
// their extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shapeRule, aroundRule, BOXES, resolveCorners, checkCorners, shapeValueOf, shapeVariables, cornersAlike, CORNERS, CORNER_SHAPES, RADIUS_MAX, resolveBorder, borderMin, heldBorder, checkBorder, borderValueOf, borderVariables, SIDES, BORDER_MAX, type Corners, type Sides } from './themeShapes.ts'

const all = (shape: string, radius: number): Corners => [0, 1, 2, 3].map(() => ({ shape, radius })) as Corners
const slate = resolveCorners({ shape: 'round', radius: 8 })

test('one corner in a file stands for all four', () => {
  assert.deepEqual(slate, all('round', 8))
  assert.ok(cornersAlike(slate))
})

test('a theme gives only what it changes; the rest is what it starts from', () => {
  assert.deepEqual(resolveCorners({ shape: 'bevel' }, slate), all('bevel', 8))
  assert.deepEqual(resolveCorners({ radius: 2 }, slate), all('round', 2))
  assert.deepEqual(resolveCorners(undefined, slate), slate)
  assert.notEqual(resolveCorners(undefined, slate)[0], slate[0], 'a copy, so a change to it does not reach what it came from')
})

test('four corners are read in the order CSS lists them, each over what all four share', () => {
  const corners = resolveCorners({ shape: 'squircle', corners: [{ radius: 0 }, {}, { shape: 'notch', radius: 12 }, {}] }, slate)
  assert.deepEqual(corners, [{ shape: 'squircle', radius: 0 }, { shape: 'squircle', radius: 8 }, { shape: 'notch', radius: 12 }, { shape: 'squircle', radius: 8 }])
  assert.deepEqual(CORNERS, ['tl', 'tr', 'br', 'bl'])
})

test('a file is written in the short form when the corners are alike, and in full when they are not', () => {
  assert.deepEqual(shapeValueOf(all('scoop', 6)), { shape: 'scoop', radius: 6 })
  const mixed: Corners = [{ shape: 'round', radius: 8 }, { shape: 'bevel', radius: 8 }, { shape: 'round', radius: 8 }, { shape: 'round', radius: 0 }]
  assert.deepEqual(shapeValueOf(mixed), { corners: mixed })
  // And what was written reads back as it was.
  assert.deepEqual(resolveCorners(shapeValueOf(mixed)), mixed)
  assert.deepEqual(resolveCorners(shapeValueOf(all('scoop', 6))), all('scoop', 6))
})

test('a shape or a radius that is not valid is named', () => {
  assert.equal(checkCorners(slate), null)
  for (const shape of CORNER_SHAPES) assert.equal(checkCorners(all(shape, RADIUS_MAX)), null)
  assert.match(checkCorners(all('star', 8)) ?? '', /needs a corner shape/)
  assert.match(checkCorners(all('round', RADIUS_MAX + 1)) ?? '', /needs a radius from 0 to/)
  assert.match(checkCorners(all('round', -1)) ?? '', /needs a radius/)
  assert.match(checkCorners(all('round', '8px; }' as unknown as number)) ?? '', /needs a radius/)
  assert.match(checkCorners(all('round; } body {' as string, 8)) ?? '', /needs a corner shape/)
})

test('a shape becomes a radius and a kind of corner per corner', () => {
  const vars = shapeVariables('button', [{ shape: 'round', radius: 8 }, { shape: 'bevel', radius: 12.345 }, { shape: 'notch', radius: 0 }, { shape: 'scoop', radius: 24 }])
  assert.deepEqual(vars, {
    '--shape-button-radius-tl': '8px', '--shape-button-corner-tl': 'round',
    '--shape-button-radius-tr': '12.35px', '--shape-button-corner-tr': 'bevel',
    '--shape-button-radius-br': '0px', '--shape-button-corner-br': 'notch',
    '--shape-button-radius-bl': '24px', '--shape-button-corner-bl': 'scoop',
  })
  assert.throws(() => shapeVariables('button', all('star', 8)), /the shape of button needs a corner shape/)
})

test('one border thickness stands for all four sides, and four are read top, right, bottom, left', () => {
  assert.deepEqual(resolveBorder({ border: 1 }), [1, 1, 1, 1])
  assert.deepEqual(resolveBorder({ border: [0, 1, 2, 3] }), [0, 1, 2, 3])
  assert.deepEqual(SIDES, ['t', 'r', 'b', 'l'])
  // A theme that says nothing about the border keeps what it starts from.
  const base: Sides = [2, 2, 2, 2]
  assert.deepEqual(resolveBorder({ shape: 'bevel' }, base), base)
  assert.deepEqual(resolveBorder(undefined, base), base)
  assert.notEqual(resolveBorder(undefined, base), base, 'a copy')
})

test('a border is written as one number when its sides are alike', () => {
  assert.equal(borderValueOf([2, 2, 2, 2]), 2)
  assert.deepEqual(borderValueOf([2, 2, 0, 2]), [2, 2, 0, 2])
  assert.deepEqual(resolveBorder({ border: borderValueOf([2, 2, 0, 2]) }), [2, 2, 0, 2])
})

test('a border thickness that is not valid is named', () => {
  assert.equal(checkBorder([0, 1, BORDER_MAX, 2]), null)
  assert.match(checkBorder([1, 1, BORDER_MAX + 1, 1]) ?? '', /needs a border thickness from 0 to/)
  assert.match(checkBorder([-1, 1, 1, 1]) ?? '', /needs a border thickness/)
  assert.match(checkBorder([1, '1px; }' as unknown as number, 1, 1]) ?? '', /needs a border thickness/)
})

test('a checkbox keeps a border of 1 px at the least, and nothing else is held', () => {
  assert.equal(borderMin('checkbox'), 1)
  assert.equal(borderMin('button'), 0)
  assert.deepEqual(heldBorder('checkbox', [0, 2, 0, 3]), [1, 2, 1, 3])
  assert.deepEqual(heldBorder('button', [0, 2, 0, 3]), [0, 2, 0, 3])
  // What is no number or below 0 stays, so that the check can name it.
  assert.match(checkBorder(heldBorder('checkbox', [1, 'x' as unknown as number, 1, 1])) ?? '', /needs a border thickness/)
  assert.match(checkBorder(heldBorder('checkbox', [1, -1, 1, 1])) ?? '', /needs a border thickness/)
  assert.match(checkBorder(heldBorder('button', [1, -0.1, 1, 1])) ?? '', /needs a border thickness/)
})

test('a border becomes a thickness per side', () => {
  assert.deepEqual(borderVariables('button', [0, 1, 2.5, 4]), {
    '--shape-button-border-t': '0px', '--shape-button-border-r': '1px', '--shape-button-border-b': '2.5px', '--shape-button-border-l': '4px',
  })
  assert.throws(() => borderVariables('button', [1, 1, 9, 1]), /the shape of button needs a border thickness/)
})

test('the class of a plain box reads the variables of that box, and the box around cards grows with a card', () => {
  const rule = shapeRule('note')
  assert.equal(rule['border-radius'], 'var(--shape-note-radius-tl) var(--shape-note-radius-tr) var(--shape-note-radius-br) var(--shape-note-radius-bl)')
  assert.equal(rule['corner-shape'], 'var(--shape-note-corner-tl) var(--shape-note-corner-tr) var(--shape-note-corner-br) var(--shape-note-corner-bl)')
  assert.equal(rule['border-width'], 'var(--shape-note-border-t) var(--shape-note-border-r) var(--shape-note-border-b) var(--shape-note-border-l)')
  for (const name of BOXES) assert.ok(Object.keys(shapeVariables(name, resolveCorners({}))).every(variable => Object.values(shapeRule(name)).some(value => value.includes(variable))))
  const around = aroundRule()
  assert.ok(around['border-radius'].startsWith('calc(var(--shape-card-radius-tl) + min(12px, var(--shape-card-radius-tl) * 1.5))'))
  assert.equal(around['corner-shape'], shapeRule('card')['corner-shape'])
})
