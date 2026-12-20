import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aliasFaces, aliasRules, faceCoords, infoFromFaces, isAliasFaces, nearestWeight, type FaceFacts } from './fontInfo'

const face = (weight: number | null, more: Partial<FaceFacts> = {}): FaceFacts => ({ weight, italic: false, fixedPitch: false, axes: [], style: 'Regular', fullName: '', postscriptName: '', instances: [], places: [], ...more })
const none = { axes: [], alias: null, mixed: false }

test('a static family has the weights of its upright styles', () => {
  // Rajdhani as installed: five styles, in the order the system gives them.
  const info = infoFromFaces([face(700), face(300), face(500), face(400), face(600)])
  assert.deepEqual(info, { weights: [300, 400, 500, 600, 700], variable: false, monospace: false, italic: false, ...none })
  // Italics add no weight of their own, and a weight is listed once.
  assert.deepEqual(infoFromFaces([face(400), face(700), face(700, { italic: true }), face(400, { italic: true }), face(900, { italic: true })])?.weights, [400, 700])
  // A family with italic styles only is taken as it is.
  assert.deepEqual(infoFromFaces([face(300, { italic: true }), face(600, { italic: true })])?.weights, [300, 600])
  assert.deepEqual(infoFromFaces([face(400)])?.weights, [400])
})

// Bahnschrift: every named style is the same file, weight class 400, and
// the system lists each style under the name the file gives it.
const bahnAxes = [{ tag: 'wght', min: 300, max: 700, default: 400 }, { tag: 'wdth', min: 75, max: 100, default: 100 }]
const bahnStyles = [{ name: 'Light', coords: { wght: 300, wdth: 100 } }, { name: 'Regular', coords: { wght: 400, wdth: 100 } }, { name: 'Bold', coords: { wght: 700, wdth: 100 } }, { name: 'Condensed', coords: { wght: 400, wdth: 75 } }, { name: 'Bold Condensed', coords: { wght: 700, wdth: 75 } }]
const bahn = (style: string): FaceFacts => face(400, { axes: bahnAxes, instances: bahnStyles, style, fullName: style === 'Regular' ? 'Bahnschrift' : `Bahnschrift ${style}`, postscriptName: style === 'Regular' ? 'Bahnschrift' : `Bahnschrift-${style.replace(/ /g, '-')}` })

test('a variable font has the range of its weight axis', () => {
  const info = infoFromFaces([bahn('Bold'), bahn('Bold Condensed'), bahn('Condensed'), bahn('Light'), bahn('Regular')], 'Bahnschrift')
  assert.deepEqual(info, {
    weights: [300, 700], variable: true, monospace: false, italic: false,
    axes: [{ tag: 'wdth', min: 75, max: 100, default: 100 }],
    alias: [{ names: ['Bahnschrift'], weight: [300, 700], italic: false, slant: null, coords: { wdth: 100 } }],
    mixed: false,
  })
  // An axis of one value is one weight. A variable font no rule can be made
  // for (its style has no name here) counts as fixed styles, since that is
  // how it is drawn.
  assert.deepEqual(infoFromFaces([face(400, { axes: bahnAxes, instances: bahnStyles, style: 'Bold' })]), { weights: [700], variable: false, monospace: false, italic: false, ...none })
  assert.deepEqual(infoFromFaces([face(400, { axes: [{ tag: 'wght', min: 400, max: 400, default: 400 }] })]), { weights: [400], variable: false, monospace: false, italic: false, ...none })
})

test('a family is monospaced when every one of its files says so', () => {
  assert.equal(infoFromFaces([face(400, { fixedPitch: true }), face(700, { fixedPitch: true })])?.monospace, true)
  assert.equal(infoFromFaces([face(400, { fixedPitch: true }), face(700)])?.monospace, false)
})

test('a family has italics when a style is italic or an axis slants it', () => {
  assert.equal(infoFromFaces([face(400), face(400, { italic: true })])?.italic, true)
  assert.equal(infoFromFaces([face(400), face(700)])?.italic, false)
  assert.equal(infoFromFaces([face(400, { fullName: 'Recursive', axes: [{ tag: 'wght', min: 300, max: 1000, default: 300 }, { tag: 'slnt', min: -15, max: 0, default: 0 }] })])?.italic, true)
})

test('files that say nothing usable leave one regular weight, and no files leave nothing', () => {
  assert.deepEqual(infoFromFaces([face(null), face(0), face(4000)])?.weights, [400])
  assert.equal(infoFromFaces([]), null)
})

test('a weight snaps to what the family has', () => {
  const still = infoFromFaces([face(400), face(700), face(900)])
  assert.deepEqual([100, 400, 500, 540, 560, 800, 850, 900].map(w => nearestWeight(still, w)), [400, 400, 400, 400, 700, 700, 900, 900])
  const variable = infoFromFaces([face(400, { fullName: 'Bahnschrift', axes: [{ tag: 'wght', min: 300, max: 700, default: 400 }] })])
  assert.deepEqual([100, 300, 450, 700, 900].map(w => nearestWeight(variable, w)), [300, 300, 450, 700, 700])
  assert.equal(nearestWeight(null, 550), 550)
})

// Segoe UI Variable: one file, which the system lists as three families by
// optical size. The file's own style names ("Bold Display") are not the
// ones the system uses ("Display Bold"), so the places on the axes decide.
const segoeAxes = [{ tag: 'wght', min: 300, max: 700, default: 400 }, { tag: 'opsz', min: 5, max: 36, default: 10.5 }]
const segoePlaces = [
  { name: 'Small', elided: false, coords: { opsz: 5 } }, { name: 'Text', elided: false, coords: { opsz: 10.5 } }, { name: 'Display', elided: false, coords: { opsz: 36 } },
  { name: 'Light', elided: false, coords: { wght: 300 } }, { name: 'Semilight', elided: false, coords: { wght: 350 } }, { name: 'Regular', elided: true, coords: { wght: 400 } }, { name: 'Semibold', elided: false, coords: { wght: 600 } }, { name: 'Bold', elided: false, coords: { wght: 700 } },
]
const segoe = (style: string): FaceFacts => face(400, { axes: segoeAxes, places: segoePlaces, instances: [{ name: 'Regular Display', coords: { wght: 400, opsz: 36 } }, { name: 'Bold Display', coords: { wght: 700, opsz: 36 } }], style, fullName: `Segoe UI Variable ${style}`, postscriptName: `Segoe-UI-Variable-${style.replace(/ /g, '-')}` })

test('a family that is a slice of a font stands where its name says', () => {
  const family = 'Segoe UI Variable Display'
  assert.deepEqual(faceCoords(segoe('Display'), family), { wght: 400, opsz: 36 })
  assert.deepEqual(faceCoords(segoe('Display Semibold'), family), { wght: 600, opsz: 36 })
  assert.deepEqual(faceCoords(segoe('Display Semilight'), family), { wght: 350, opsz: 36 })
  const info = infoFromFaces([segoe('Display'), segoe('Display Bold'), segoe('Display Light'), segoe('Display Semibold'), segoe('Display Semilight')], family)
  assert.deepEqual(info?.axes, [{ tag: 'opsz', min: 5, max: 36, default: 36 }])
  assert.deepEqual(info?.alias, [{ names: ['Segoe-UI-Variable-Display', 'Segoe UI Variable Display'], weight: [300, 700], italic: false, slant: null, coords: { opsz: 36 } }])
  // The longest name is the one meant, and a name is a whole word.
  const wide = face(400, { axes: [{ tag: 'wdth', min: 100, max: 200, default: 100 }, { tag: 'SOFT', min: 0, max: 100, default: 0 }], places: [{ name: 'Wide', elided: false, coords: { wdth: 200 } }, { name: 'Semi Wide', elided: false, coords: { wdth: 150 } }, { name: 'Soft', elided: false, coords: { SOFT: 50 } }, { name: 'SuperSoft', elided: false, coords: { SOFT: 100 } }] })
  assert.deepEqual(faceCoords({ ...wide, style: 'Black Semi Wide' }, 'Sixtyfour SuperSoft'), { wdth: 150, SOFT: 100 })
  assert.deepEqual(faceCoords({ ...wide, style: 'Wide' }, 'Sixtyfour Soft'), { wdth: 200, SOFT: 50 })
  assert.deepEqual(faceCoords({ ...wide, style: 'Black' }, 'Sixtyfour'), { wdth: 100, SOFT: 0 })
})

test('a font rule has a face for upright text and one for italic text', () => {
  // Recursive as a desktop font: italic styles are a place on its slant axis.
  const axes = [{ tag: 'MONO', min: 0, max: 1, default: 0 }, { tag: 'CASL', min: 0, max: 1, default: 0 }, { tag: 'wght', min: 300, max: 1000, default: 300 }, { tag: 'slnt', min: -15, max: 0, default: 0 }, { tag: 'CRSV', min: 0, max: 1, default: 0.5 }]
  const instances = [
    { name: 'Mono Casual', coords: { MONO: 1, CASL: 1, wght: 400, slnt: 0, CRSV: 0.5 } }, { name: 'Mono Casual Bold', coords: { MONO: 1, CASL: 1, wght: 700, slnt: 0, CRSV: 0.5 } },
    { name: 'Mono Casual Italic', coords: { MONO: 1, CASL: 1, wght: 400, slnt: -15, CRSV: 1 } }, { name: 'Mono Casual Black Italic', coords: { MONO: 1, CASL: 1, wght: 900, slnt: -15, CRSV: 1 } },
  ]
  const recursive = (style: string): FaceFacts => face(300, { axes, instances, style, fullName: `Recursive ${style}`, postscriptName: `Recursive-${style.replace(/ /g, '-')}` })
  const family = 'Recursive Mono Casual'
  const faces = aliasFaces(family, instances.map(instance => recursive(instance.name)))
  assert.deepEqual(faces, [
    { names: ['Recursive-Mono-Casual', 'Recursive Mono Casual'], weight: [300, 1000], italic: false, slant: null, coords: { MONO: 1, CASL: 1, CRSV: 0.5 } },
    { names: ['Recursive-Mono-Casual-Italic', 'Recursive Mono Casual Italic'], weight: [300, 1000], italic: true, slant: null, coords: { MONO: 1, CASL: 1, slnt: -15, CRSV: 1 } },
  ])
  assert.equal(aliasRules(family, faces ?? []), [
    '@font-face{font-family:"sm-var Recursive Mono Casual";src:local("Recursive-Mono-Casual"),local("Recursive Mono Casual");font-weight:300 1000;font-style:normal;font-variation-settings:"MONO" 1,"CASL" 1,"CRSV" 0.5;font-display:swap}',
    '@font-face{font-family:"sm-var Recursive Mono Casual";src:local("Recursive-Mono-Casual-Italic"),local("Recursive Mono Casual Italic");font-weight:300 1000;font-style:italic;font-variation-settings:"MONO" 1,"CASL" 1,"slnt" -15,"CRSV" 1;font-display:swap}',
  ].join('\n'))
  // With no italic style named, the font slants by itself for italic text.
  const upright = aliasFaces(family, [recursive('Mono Casual'), recursive('Mono Casual Bold')])
  assert.deepEqual(upright?.map(f => [f.italic, f.slant]), [[false, 15]])
  assert.match(aliasRules(family, upright ?? []), /font-style:oblique 0deg 15deg;/)
  // Italics in a file of their own (the file says it is italic): a second face.
  const sitka = (style: string, italic: boolean): FaceFacts => face(400, { italic, axes: [{ tag: 'opsz', min: 6, max: 27.5, default: 11 }, { tag: 'wght', min: 400, max: 700, default: 400 }], instances: [{ name: style, coords: { opsz: 27.5, wght: /Bold/.test(style) ? 700 : 400 } }], style, fullName: `Sitka ${style}`, postscriptName: `Sitka-${style.replace(/ /g, '-')}` })
  assert.deepEqual(aliasFaces('Sitka Banner', [sitka('Banner', false), sitka('Banner Bold', false), sitka('Banner Bold Italic', true), sitka('Banner Italic', true)])?.map(f => [f.names[0], f.italic, f.coords]), [['Sitka-Banner', false, { opsz: 27.5 }], ['Sitka-Banner-Italic', true, { opsz: 27.5 }]])
  // A static family needs no rule.
  assert.equal(aliasFaces('Rajdhani', [face(400, { fullName: 'Rajdhani Regular' }), face(700, { fullName: 'Rajdhani Bold' })]), null)
})

test('a family with fixed styles beside a variable font stays a family of fixed styles', () => {
  // JetBrains Mono as installed here: static files, and a variable file
  // whose styles the system lists under the same family.
  const axes = [{ tag: 'wght', min: 100, max: 800, default: 400 }]
  const instances = [{ name: 'Thin', coords: { wght: 100 } }, { name: 'Regular', coords: { wght: 400 } }, { name: 'SemiBold', coords: { wght: 600 } }, { name: 'ExtraBold', coords: { wght: 800 } }]
  const variable = (style: string): FaceFacts => face(400, { axes, instances, style, fullName: `JetBrains Mono ${style}`, postscriptName: `JetBrains-Mono-${style}` })
  const faces = [face(400, { fullName: 'JetBrains Mono Regular', postscriptName: 'JetBrainsMono-Regular' }), face(700, { fullName: 'JetBrains Mono Bold', postscriptName: 'JetBrainsMono-Bold' }), face(700, { italic: true, fullName: 'JetBrains Mono Bold Italic', postscriptName: 'JetBrainsMono-BoldItalic' }), variable('Thin'), variable('Regular'), variable('SemiBold'), variable('ExtraBold')]
  assert.equal(aliasFaces('JetBrains Mono', faces), null)
  assert.deepEqual(infoFromFaces(faces, 'JetBrains Mono'), { weights: [100, 400, 600, 700, 800], variable: false, monospace: false, italic: true, axes: [], alias: null, mixed: true })
  // The variable styles alone are a variable family.
  assert.deepEqual(infoFromFaces(faces.slice(3), 'JetBrains Mono')?.weights, [100, 800])
})

test('a font rule is written from names, tags and numbers only', () => {
  const good = [{ names: ['Bahnschrift'], weight: [300, 700] as [number, number], italic: false, slant: null, coords: { wdth: 100 } }]
  assert.equal(aliasRules('Bahnschrift', good), '@font-face{font-family:"sm-var Bahnschrift";src:local("Bahnschrift");font-weight:300 700;font-style:normal;font-variation-settings:"wdth" 100;font-display:swap}')
  assert.equal(aliasRules('Bahnschrift"; } body { display: none } x {', good), '')
  for (const bad of [
    null, 5, [], 'x', [null], [{}], [...good, ...good, ...good],
    [{ ...good[0], names: [] }], [{ ...good[0], names: ['a"); } body { display: none'] }], [{ ...good[0], names: ['url(x)'] }], [{ ...good[0], names: 'Bahnschrift' }],
    [{ ...good[0], weight: [700, 300] }], [{ ...good[0], weight: [300, 7000] }], [{ ...good[0], weight: ['300', '700; color: red'] }], [{ ...good[0], weight: [300.5, 700] }],
    [{ ...good[0], italic: 'yes' }], [{ ...good[0], slant: 0 }], [{ ...good[0], slant: '15deg; x' }], [{ ...good[0], slant: 91 }],
    [{ ...good[0], coords: null }], [{ ...good[0], coords: { 'a"b;': 1 } }], [{ ...good[0], coords: { wdth: '100; color: red' } }], [{ ...good[0], coords: { wdth: Infinity } }], [{ ...good[0], coords: { toolong: 1 } }],
  ]) {
    assert.equal(isAliasFaces(bad), false, JSON.stringify(bad))
    assert.equal(aliasRules('Bahnschrift', bad as never), '')
  }
  assert.equal(isAliasFaces(good), true)
})
