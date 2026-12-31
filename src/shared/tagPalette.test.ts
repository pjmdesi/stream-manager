// The tag palette (tagPalette.ts) is the one list of the colors a user gives
// their content, and of how each is drawn. These tests hold what the list
// promises: it names the colors the themes define, it keeps the keys that
// are in users' data, every class it hands out exists and is kept in the
// stylesheet, and a look changes only on purpose.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TAG_PALETTE, paletteColor, DEFAULT_TAG_COLOR, DEFAULT_MARKER_COLOR, DEFAULT_TRACK_COLORS, FILE_KIND_COLORS, fileKindLook, CLIP_DRAFTS_LOOK, tagPaletteClasses, type ColoredFileKind } from './tagPalette.ts'
import { tagRamp } from './themeRamp.ts'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const slate = JSON.parse(read('../renderer/src/themes/slate.json'))
const stylesheet = read('../renderer/src/assets/index.css')
// The looks as they were recorded: of the sixteen colors on 2026-12-31, read
// from the three lists that held them until then, and of the kinds of files
// from the two files that wrote them out.
const recorded = JSON.parse(read('./tagPalette.looks.json'))

const KINDS = Object.keys(FILE_KIND_COLORS) as ColoredFileKind[]
const classesOf = (look: string): string[] => look.split(/\s+/).filter(Boolean)

test('the palette and the default theme name the same colors, in the same order', () => {
  // A theme's `tags` section gives each color its value, and the Tailwind
  // config and the theme editor read their list of colors from Slate. A color
  // in one list and not in the other is a tag with no color, or a color no
  // tag can have.
  assert.deepEqual(TAG_PALETTE.map(color => color.theme), Object.keys(slate.tags))
})

test('a key is there once, and the keys in users\' data are all still there', () => {
  const keys = TAG_PALETTE.map(color => color.key)
  assert.equal(new Set(keys).size, keys.length)
  // A tag, a track, and a marker store the key. One that is renamed or
  // removed leaves its tags gray, so the recorded keys stay for good.
  for (const key of Object.keys(recorded.colors)) assert.ok(keys.includes(key), `the key ${key} is in users' data and must stay`)
})

test('a look changes only on purpose', () => {
  // If this fails and the change is meant, write the new looks into
  // tagPalette.looks.json.
  const colors = Object.fromEntries(TAG_PALETTE.map(({ key, theme: _theme, ...looks }) => [key, looks]))
  assert.deepEqual(colors, recorded.colors)
  assert.deepEqual(Object.fromEntries(KINDS.map(kind => [kind, fileKindLook(kind)])), recorded.fileKinds)
  assert.equal(CLIP_DRAFTS_LOOK, recorded.clipDrafts)
})

test('the defaults and the kinds of files name colors of the palette', () => {
  const keys = new Set(TAG_PALETTE.map(color => color.key))
  for (const key of [DEFAULT_TAG_COLOR, DEFAULT_MARKER_COLOR, ...DEFAULT_TRACK_COLORS, ...Object.values(FILE_KIND_COLORS)]) assert.ok(keys.has(key), `${key} is no color of the palette`)
  // Each track starts with a color of its own, and each kind of file has one.
  assert.equal(new Set(DEFAULT_TRACK_COLORS).size, DEFAULT_TRACK_COLORS.length)
  assert.equal(new Set(Object.values(FILE_KIND_COLORS)).size, KINDS.length)
})

test('a key the palette does not know is drawn as the default', () => {
  assert.equal(paletteColor(undefined).key, DEFAULT_TAG_COLOR)
  assert.equal(paletteColor('no-such-color').key, DEFAULT_TAG_COLOR)
  assert.equal(paletteColor('no-such-color', 'red').key, 'red')
  assert.equal(paletteColor('teal', 'red').key, 'teal')
  // A name every object has is no key.
  assert.equal(paletteColor('constructor').key, DEFAULT_TAG_COLOR)
})

test('Tailwind is told to keep every class the palette hands out', () => {
  // The Tailwind config keeps `tagPaletteClasses()`. A look that is added to
  // a color or to a kind of file and left out of that list would have no
  // rule in the stylesheet, and nothing would say so.
  const kept = new Set(tagPaletteClasses())
  const handedOut = [
    ...TAG_PALETTE.flatMap(({ key: _key, label: _label, theme: _theme, ink: _ink, ...looks }) => Object.values(looks)),
    ...KINDS.flatMap(kind => Object.values(fileKindLook(kind))),
    CLIP_DRAFTS_LOOK,
  ]
  for (const look of handedOut) for (const name of classesOf(look)) assert.ok(kept.has(name), `${name} is not in the list Tailwind keeps`)
})

test('every class of the palette exists', () => {
  // A class of a tag color is `tag-<name>-<shade>`: the name is one of the
  // theme's tag colors, and the shade is one a tag color has. The few classes
  // that are no shade (a neutral's chip, the white name, a hover tone) are
  // rules of the stylesheet's own and must be found there.
  const shades = new Set(Object.keys(tagRamp(slate.tags.red)))
  const inStylesheet = (name: string): boolean => new RegExp(`\\.${name}(?![a-z0-9-])`).test(stylesheet)
  let checked = 0
  for (const name of tagPaletteClasses()) {
    const tone = /^hover-tone-tag-([a-z]+)$/.exec(name)
    const shaded = /tag-([a-z]+)-([a-z0-9]+)/.exec(name)
    if (tone) {
      assert.ok(tone[1] in slate.tags, `${name} names no tag color`)
      assert.ok(inStylesheet(name), `${name} is not in the stylesheet: add the hover tone there (index.css, beside the other tones)`)
    } else if (shaded) {
      assert.ok(shaded[1] in slate.tags, `${name} names no tag color`)
      if (!shades.has(shaded[2])) assert.ok(inStylesheet(name), `${name} is neither a shade of a tag color nor a class of the stylesheet`)
    } else continue
    checked++
  }
  assert.ok(checked > 100, `only ${checked} classes were checked`)
  // Every ink a texture is drawn with is a variable the stylesheet sets.
  for (const color of TAG_PALETTE) assert.ok(stylesheet.includes(`${color.ink}:`), `${color.ink} is not set in the stylesheet`)
})
