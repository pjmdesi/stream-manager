// The cube color picker's math (APP-70). Run with `npm test` (Node's own
// runner). Excluded from the tsconfigs, which is why the import carries its
// extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CUBE_SPACES, CUBE_SPACE_IDS, CUBE_SIZE, cubeToSrgb, cubeFromSrgb, hexToSrgb, srgbToHex, turnView, viewKey,
  sliceValues, slicePosition, renderSlice, nearestShown, resolvePick, viewMatrix, turnMatrix, tipMatrix, dimPixel,
  type CubeSpaceId, type CubeView, type Vec3,
} from './colorCube.ts'

const SAMPLES = ['#000000', '#ffffff', '#808080', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#8fa2bc', '#44566f', '#0a0f1a', '#ef4444', '#123456', '#fedcba', '#010203']

const toHex = (space: CubeSpaceId, v: Vec3): string => {
  const rgb = [0, 0, 0]
  cubeToSrgb(space, v[0], v[1], v[2], rgb)
  return srgbToHex(rgb[0], rgb[1], rgb[2])
}
const fromHex = (space: CubeSpaceId, hex: string): Vec3 => {
  const rgb = hexToSrgb(hex)!
  return cubeFromSrgb(space, rgb[0], rgb[1], rgb[2])
}
const near = (actual: number, expected: number, by: number, what: string): void => {
  assert.ok(Math.abs(actual - expected) <= by, `${what}: ${actual} is not within ${by} of ${expected}`)
}

test('a color taken into a space and back is the same color, in every space', () => {
  for (const space of CUBE_SPACE_IDS) {
    for (const hex of SAMPLES) assert.equal(toHex(space, fromHex(space, hex)), hex, `${hex} through ${space}`)
  }
})

test('every color of a screen can be shown in every space', () => {
  const rgb = [0, 0, 0]
  for (const space of CUBE_SPACE_IDS) {
    for (const hex of SAMPLES) {
      const v = fromHex(space, hex)
      assert.ok(cubeToSrgb(space, v[0], v[1], v[2], rgb), `${hex} cannot be shown in ${space}`)
    }
  }
})

test('known colors sit where the color spaces put them', () => {
  assert.deepEqual(fromHex('hsl', '#ff0000'), [0, 100, 50])
  assert.deepEqual(fromHex('hsv', '#00ff00'), [120, 100, 100])
  assert.deepEqual(fromHex('rgb', '#123456'), [0x12, 0x34, 0x56])
  // CSS Color 4: red is lab(54.29 80.8 69.89), blue lab(29.57 68.3 -112.03).
  const red = fromHex('lab', '#ff0000'), blue = fromHex('lab', '#0000ff'), white = fromHex('lab', '#ffffff')
  near(red[0], 54.29, 0.01, 'red L'); near(red[1], 80.8, 0.01, 'red a'); near(red[2], 69.89, 0.01, 'red b')
  near(blue[0], 29.57, 0.01, 'blue L'); near(blue[1], 68.3, 0.02, 'blue a'); near(blue[2], -112.03, 0.01, 'blue b')
  near(white[0], 100, 1e-9, 'white L'); near(white[1], 0, 1e-9, 'white a'); near(white[2], 0, 1e-9, 'white b')
  // oklch(0.628 0.258 29.23) is red.
  const okRed = fromHex('oklch', '#ff0000')
  near(okRed[0], 0.628, 0.001, 'red L'); near(okRed[1], 0.2577, 0.001, 'red C'); near(okRed[2], 29.23, 0.01, 'red h')
})

test('a gray keeps the hue the picker was at, and black keeps the saturation', () => {
  assert.deepEqual(cubeFromSrgb('hsl', 0.5, 0.5, 0.5, [200, 40, 10]).slice(0, 2), [200, 0])
  assert.deepEqual(cubeFromSrgb('hsl', 0, 0, 0, [200, 40, 10]), [200, 40, 0])
  assert.deepEqual(cubeFromSrgb('hsv', 0, 0, 0, [200, 40, 10]), [200, 40, 0])
  assert.equal(cubeFromSrgb('oklch', 0.5, 0.5, 0.5, [0.2, 0.1, 123])[2], 123)
  assert.equal(cubeFromSrgb('hsl', 1, 0, 0, [360, 100, 50])[0], 360)
})

test('the Lab and OKLCH cubes end where the colors of a screen end', () => {
  // The ends are on the surface of the RGB cube: walk its six sides.
  let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity, cMax = 0
  const N = 64
  for (let side = 0; side < 6; side++) {
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const u = i / N, v = j / N, w = side % 2
        const [r, g, b] = side < 2 ? [w, u, v] : side < 4 ? [u, w, v] : [u, v, w]
        const lab = cubeFromSrgb('lab', r, g, b)
        aMin = Math.min(aMin, lab[1]); aMax = Math.max(aMax, lab[1]); bMin = Math.min(bMin, lab[2]); bMax = Math.max(bMax, lab[2])
        cMax = Math.max(cMax, cubeFromSrgb('oklch', r, g, b)[1])
      }
    }
  }
  const [, a, b] = CUBE_SPACES.lab.dims
  const c = CUBE_SPACES.oklch.dims[1]
  // Inside the cube, and with less than one step of room to its wall.
  assert.ok(a.min < aMin && aMin - a.min < 1, `a starts at ${aMin}`)
  assert.ok(a.max > aMax && a.max - aMax < 1, `a ends at ${aMax}`)
  assert.ok(b.min < bMin && bMin - b.min < 1, `b starts at ${bMin}`)
  assert.ok(b.max > bMax && b.max - bMax < 1, `b ends at ${bMax}`)
  assert.ok(c.max > cMax && c.max - cMax < 0.001, `chroma ends at ${cMax}`)
})

test('HSL opens with saturation across, lightness up and hue as the depth', () => {
  const { view, dims } = CUBE_SPACES.hsl
  assert.equal(dims[view.across.dim].label, 'Saturation')
  assert.equal(dims[view.up.dim].label, 'Lightness')
  assert.equal(dims[view.depth.dim].label, 'Hue')
})

test('a turn to the left keeps lightness up and brings hue across', () => {
  const { dims, view } = CUBE_SPACES.hsl
  const turned = turnView(view, 'left')
  assert.equal(dims[turned.up.dim].label, 'Lightness')
  assert.equal(dims[turned.across.dim].label, 'Hue')
  assert.ok(turned.across.rising, 'hue rises to the right')
  assert.equal(dims[turned.depth.dim].label, 'Saturation')
})

test('the opposite side shows the same dimension mirrored', () => {
  const start = CUBE_SPACES.hsl.view
  const left = turnView(start, 'left'), right = turnView(start, 'right')
  assert.equal(left.across.dim, right.across.dim)
  assert.notEqual(left.across.rising, right.across.rising)
  const up = turnView(start, 'up'), down = turnView(start, 'down')
  assert.equal(up.up.dim, down.up.dim)
  assert.notEqual(up.up.rising, down.up.rising)
  // Seen from behind: the same two dimensions, the one across mirrored.
  const behind = turnView(left, 'left')
  assert.equal(behind.across.dim, start.across.dim)
  assert.equal(behind.across.rising, false)
  assert.deepEqual(behind.up, start.up)
})

test('turns are the turns of a real cube', () => {
  const start = CUBE_SPACES.rgb.view
  const run = (v: CubeView, turns: string): CubeView => [...turns].reduce((at, t) => turnView(at, ({ l: 'left', r: 'right', u: 'up', d: 'down' } as const)[t as 'l' | 'r' | 'u' | 'd']), v)
  for (const back of ['lr', 'rl', 'ud', 'du', 'llll', 'rrrr', 'uuuu', 'dddd']) assert.equal(viewKey(run(start, back)), viewKey(start), back)
  // A cube can be put down in 24 ways, and turns reach every one of them.
  const seen = new Set([viewKey(start)])
  let edge = [start]
  while (edge.length) {
    const next: CubeView[] = []
    for (const v of edge) {
      for (const t of ['left', 'right', 'up', 'down'] as const) {
        const to = turnView(v, t)
        if (!seen.has(viewKey(to))) { seen.add(viewKey(to)); next.push(to) }
      }
    }
    edge = next
  }
  assert.equal(seen.size, 24)
})

test('a turn drawn to its end is the turned view, from every side of the cube', () => {
  // All 24 views, each turned all four ways.
  const seen = new Map([[viewKey(CUBE_SPACES.hsl.view), CUBE_SPACES.hsl.view]])
  let edge = [CUBE_SPACES.hsl.view]
  while (edge.length) {
    const next: CubeView[] = []
    for (const v of edge) {
      for (const t of ['left', 'right', 'up', 'down'] as const) {
        const to = turnView(v, t)
        if (!seen.has(viewKey(to))) { seen.set(viewKey(to), to); next.push(to) }
      }
    }
    edge = next
  }
  for (const v of seen.values()) {
    for (const t of ['left', 'right', 'up', 'down'] as const) {
      const end = turnMatrix(v, t, Math.PI / 2, 0), want = viewMatrix(turnView(v, t))
      end.forEach((n, i) => near(n, want[i], 1e-12, `${viewKey(v)} ${t} [${i}]`))
      const start = turnMatrix(v, t, 0, 0), from = viewMatrix(v)
      start.forEach((n, i) => near(n, from[i], 1e-12, `${viewKey(v)} ${t} start [${i}]`))
    }
  }
})

test('a turn to the left moves the face to the left, and a tilt shows the top', () => {
  const v = CUBE_SPACES.rgb.view // red across, green up, blue into the screen
  // A point at the near right: far along red, at the front in blue.
  const m = turnMatrix(v, 'left', Math.PI / 4, 0)
  const x = (p: number[]): number => m[0] * p[0] + m[1] * p[1] + m[2] * p[2]
  assert.ok(x([1, 0, -1]) < x([1, 0, 1]), 'the near right corner is left of the far right corner')
  near(x([1, 0, -1]), 0, 1e-12, 'the near right corner has reached the middle')
  // Tilted, a point farther in sits higher on the screen: the top shows.
  const tipped = turnMatrix(v, 'left', 0, 0.3)
  const y = (p: number[]): number => tipped[3] * p[0] + tipped[4] * p[1] + tipped[5] * p[2]
  assert.ok(y([0, 0, 1]) > y([0, 0, -1]))
})

test('a tipped view shows what lies deeper to the right and higher', () => {
  const v = CUBE_SPACES.rgb.view // red across, green up, blue into the screen
  tipMatrix(v, 0, 0).forEach((n, i) => near(n, viewMatrix(v)[i], 1e-12, `flat [${i}]`))
  const m = tipMatrix(v, 0.2, 0.3)
  const deep = [0, 0, 1]
  const x = m[0] * deep[0] + m[1] * deep[1] + m[2] * deep[2], y = m[3] * deep[0] + m[4] * deep[1] + m[5] * deep[2]
  assert.ok(x > 0, 'deeper is to the right')
  assert.ok(y > 0, 'deeper is higher')
  const other = tipMatrix(v, -0.2, -0.3)
  assert.ok(other[2] < 0 && other[5] < 0, 'and the other way with negative angles')
})

test('a value sits on the pixel its face draws it at', () => {
  assert.equal(dimPixel('rgb', 0, 0), 0)
  assert.equal(dimPixel('rgb', 0, 200), 200)
  assert.equal(dimPixel('hsl', 0, 360), CUBE_SIZE - 1)
  near(dimPixel('lab', 1, CUBE_SPACES.lab.dims[1].min), 0, 1e-12, 'a at its lowest')
})

test('a pixel of the face and its position agree, in every view', () => {
  for (const space of CUBE_SPACE_IDS) {
    let v = CUBE_SPACES[space].view
    for (const t of ['left', 'up', 'left', 'down', 'right', 'right'] as const) {
      v = turnView(v, t)
      const d = CUBE_SPACES[space].dims[v.depth.dim]
      const depth = d.min + (d.max - d.min) * 0.4
      for (const [px, py] of [[0, 0], [255, 255], [17, 201], [128, 64]]) {
        const at = slicePosition(space, v, sliceValues(space, v, px, py, depth))
        near(at.x, px, 1e-9, `${space} x`); near(at.y, py, 1e-9, `${space} y`)
      }
    }
  }
})

test('in RGB a pixel is one value of a channel', () => {
  const v = CUBE_SPACES.rgb.view
  assert.deepEqual(sliceValues('rgb', v, 0, CUBE_SIZE - 1, 7), [0, 0, 7])
  assert.deepEqual(sliceValues('rgb', v, 200, CUBE_SIZE - 1 - 31, 7), [200, 31, 7])
  assert.deepEqual(sliceValues('rgb', v, 255, 0, 7), [255, 255, 7])
})

test('a face is drawn with the color each pixel stands for', () => {
  for (const space of CUBE_SPACE_IDS) {
    const v = turnView(CUBE_SPACES[space].view, 'right')
    const d = CUBE_SPACES[space].dims[v.depth.dim]
    const depth = d.min + (d.max - d.min) * 0.5
    const slice = renderSlice(space, v, depth)
    let checked = 0
    for (let py = 2; py < CUBE_SIZE; py += 23) {
      for (let px = 1; px < CUBE_SIZE; px += 19) {
        const i = (py * CUBE_SIZE + px) * 4
        if (slice.pixels[i + 3] === 0) continue
        const hex = srgbToHex(slice.pixels[i] / 255, slice.pixels[i + 1] / 255, slice.pixels[i + 2] / 255)
        assert.equal(hex, toHex(space, sliceValues(space, v, px, py, depth)), `${space} at ${px}, ${py}`)
        checked++
      }
    }
    assert.ok(checked > 0, `${space}: no pixel checked`)
  }
})

test('HSL, HSV and RGB fill the whole face; Lab and OKLCH leave part of it empty', () => {
  for (const space of CUBE_SPACE_IDS) {
    const { view, dims, bounded } = CUBE_SPACES[space]
    const d = dims[view.depth.dim]
    const slice = renderSlice(space, view, (d.min + d.max) / 2)
    if (bounded) assert.ok(slice.count > 1000 && slice.count < CUBE_SIZE * CUBE_SIZE, `${space}: ${slice.count}`)
    else assert.equal(slice.count, CUBE_SIZE * CUBE_SIZE, space)
  }
})

test('a position outside the shape gives the nearest color of the face, and comes back', () => {
  const v = CUBE_SPACES.lab.view
  // Far out in the red and yellow corner, where no screen color is.
  const want: Vec3 = [50, 90, 90]
  const slice = renderSlice('lab', v, 50)
  const pick = resolvePick('lab', v, want, slice)!
  assert.ok(pick.values[1] < 90 && pick.values[2] < 90, 'the pick moved inward')
  assert.equal(pick.values[0], 50, 'the depth is untouched')
  assert.notEqual(slice.pixels[(pick.py * CUBE_SIZE + pick.px) * 4 + 3], 0, 'the pick is on the shape')
  assert.deepEqual(nearestShown(slice, pick.px, pick.py), { px: pick.px, py: pick.py })
  // No pixel that can be shown lies nearer to the position asked for.
  const at = slicePosition('lab', v, want)
  const dist = (px: number, py: number): number => Math.hypot(px - at.x, py - at.y)
  for (let i = 0; i < slice.pixels.length; i += 4) {
    if (slice.pixels[i + 3] === 0) continue
    const px = (i / 4) % CUBE_SIZE, py = Math.floor(i / 4 / CUBE_SIZE)
    assert.ok(dist(px, py) >= dist(pick.px, pick.py) - 1e-9)
  }
  // A position on the shape is itself.
  const inside: Vec3 = [50, 10, -20]
  assert.deepEqual(resolvePick('lab', v, inside, slice)!.values, inside)
})

test('a face with nothing to show gives no pick', () => {
  // The cube's wall in a, just past the last screen color.
  const v = turnView(CUBE_SPACES.lab.view, 'left')
  assert.equal(CUBE_SPACES.lab.dims[v.depth.dim].label, 'a (green to red)')
  const slice = renderSlice('lab', v, CUBE_SPACES.lab.dims[1].max)
  assert.equal(slice.count, 0)
  assert.equal(resolvePick('lab', v, [50, CUBE_SPACES.lab.dims[1].max, 0], slice), null)
})

test('hex values are read and written as #rrggbb', () => {
  assert.deepEqual(hexToSrgb('#ff8000'), [1, 128 / 255, 0])
  assert.equal(hexToSrgb('#ff80'), null)
  assert.equal(hexToSrgb('ff8000'), null)
  assert.equal(srgbToHex(1, 128 / 255, 0), '#ff8000')
  assert.equal(srgbToHex(1.2, -0.1, 0.5), '#ff0080')
})
