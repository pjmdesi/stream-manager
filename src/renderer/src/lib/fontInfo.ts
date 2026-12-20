// What a font family can do, read from its font files: which weights it
// has, whether it is a variable font, whether it is monospaced, and which
// other axes it has. The theme editor uses it to offer only what a font
// really has (APP-88), and the font rule that has the browser open an
// installed variable font itself is made from it (lib/fontAlias.ts,
// src/shared/fontInfo.ts).
//
// The facts come from the files themselves and not from the names of the
// styles, which are free text ("Demi", "Heavy", "Text"): the weight is
// OS/2.usWeightClass, a variable font's range is its `fvar` table's `wght`
// axis, and even width is post.isFixedPitch. Measured 2026-12-19 on this
// app's browser: a face reads in 2 to 8 ms, 25 ms out of a 14 MB
// collection, since only the few tables needed are taken from the file.
// Where a style of a variable font stands on the font's axes is in two
// more tables: `fvar` lists the styles the file names itself, and `STAT`
// the names of places on each axis, which is what the system builds a
// family's and a style's name from when the two do not agree.

import { APP_FONT } from '../../../shared/themeFonts'
import { infoFromFaces, type FaceFacts, type FontInfo } from '../../../shared/fontInfo'
import { registerAlias } from './fontAlias'

export { nearestWeight, type FontInfo, type FontAxis } from '../../../shared/fontInfo'

/** A face as the browser's list of installed fonts gives it. */
export interface FontFace {
  family: string
  style: string
  fullName: string
  postscriptName: string
  blob: () => Promise<Blob>
}

/** The fonts that come with the app, which the system's list does not
 *  have. Recursive's even-width form is its MONO axis, which the app sets
 *  for data. The app's own font rule opens it (index.css), so it needs
 *  none made. */
const BUNDLED: Record<string, FontInfo> = {
  [APP_FONT]: {
    weights: [300, 1000], variable: true, monospace: false, italic: true, alias: null, mixed: false,
    axes: [{ tag: 'MONO', min: 0, max: 1, default: 0 }, { tag: 'CASL', min: 0, max: 1, default: 0 }, { tag: 'slnt', min: -15, max: 0, default: 0 }, { tag: 'CRSV', min: 0, max: 1, default: 0.5 }],
  },
  // Five fixed styles (index.css has a font rule for each file).
  Rajdhani: { weights: [300, 400, 500, 600, 700], variable: false, monospace: false, italic: false, alias: null, mixed: false, axes: [] },
}

const tag = (view: DataView, at: number): string => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))
const part = async (blob: Blob, from: number, length: number): Promise<DataView> => new DataView(await blob.slice(from, from + length).arrayBuffer())

type Tables = Record<string, { at: number; length: number }>

/** The table directory of the font that starts at `base` in the file. */
async function tablesAt(blob: Blob, base: number): Promise<Tables> {
  const count = (await part(blob, base, 12)).getUint16(4)
  const dir = await part(blob, base + 12, 16 * count)
  const tables: Tables = {}
  for (let i = 0; i < count; i++) tables[tag(dir, 16 * i)] = { at: dir.getUint32(16 * i + 8), length: dir.getUint32(16 * i + 12) }
  return tables
}

/** The names of a font by their ids (the `name` table). Where a name is
 *  there in several languages the English one is taken. */
async function namesOf(blob: Blob, tables: Tables): Promise<Map<number, string>> {
  const names = new Map<number, string>()
  const name = tables.name
  if (!name) return names
  const view = await part(blob, name.at, name.length)
  const count = view.getUint16(2), strings = view.getUint16(4)
  const english = new Set<number>()
  for (let i = 0; i < count; i++) {
    const at = 6 + 12 * i
    if (at + 12 > view.byteLength) break
    const platform = view.getUint16(at), language = view.getUint16(at + 4), id = view.getUint16(at + 6), length = view.getUint16(at + 8), from = strings + view.getUint16(at + 10)
    if (english.has(id) || from + length > view.byteLength) continue
    let text = ''
    // Windows and Unicode strings are two bytes a letter, Macintosh ones one.
    if (platform === 3 || platform === 0) for (let k = 0; k + 1 < length; k += 2) text += String.fromCharCode(view.getUint16(from + k))
    else for (let k = 0; k < length; k++) text += String.fromCharCode(view.getUint8(from + k))
    const isEnglish = (platform === 3 && language === 0x409) || (platform === 1 && language === 0)
    if (isEnglish || !names.has(id)) names.set(id, text)
    if (isEnglish) english.add(id)
  }
  return names
}

/** A font's PostScript name (name ID 6), which tells the fonts of a
 *  collection apart. */
async function postscriptNameOf(blob: Blob, tables: Tables): Promise<string> {
  return (await namesOf(blob, tables)).get(6) ?? ''
}

const fixed = (view: DataView, at: number): number => view.getInt32(at) / 65536

/** The names a font gives to places on its axes (the `STAT` table). */
async function placesOf(blob: Blob, tables: Tables, names: Map<number, string>): Promise<FaceFacts['places']> {
  const stat = tables.STAT
  if (!stat || stat.length < 18) return []
  const view = await part(blob, stat.at, stat.length)
  const axisSize = view.getUint16(4), axisCount = view.getUint16(6), axesAt = view.getUint32(8), valueCount = view.getUint16(12), valuesAt = view.getUint32(14)
  const tags: string[] = []
  for (let i = 0; i < axisCount; i++) { const at = axesAt + i * axisSize; if (at + 4 <= view.byteLength) tags.push(tag(view, at)) }
  const places: FaceFacts['places'] = []
  for (let i = 0; i < valueCount; i++) {
    if (valuesAt + 2 * i + 2 > view.byteLength) break
    const at = valuesAt + view.getUint16(valuesAt + 2 * i)
    if (at + 12 > view.byteLength) continue
    const format = view.getUint16(at)
    const coords: Record<string, number> = {}
    // One axis (the three forms differ in what follows the value), or
    // several at once.
    if (format >= 1 && format <= 3) {
      const axis = tags[view.getUint16(at + 2)]
      if (axis) coords[axis] = fixed(view, at + 8)
    } else if (format === 4) {
      const count = view.getUint16(at + 2)
      for (let k = 0; k < count && at + 8 + 6 * k + 6 <= view.byteLength; k++) { const axis = tags[view.getUint16(at + 8 + 6 * k)]; if (axis) coords[axis] = fixed(view, at + 10 + 6 * k) }
    } else continue
    const flags = view.getUint16(at + 4), nameId = view.getUint16(at + 6)
    if (Object.keys(coords).length) places.push({ name: names.get(nameId) ?? '', elided: (flags & 2) === 2, coords })
  }
  return places
}

async function readFace(face: FontFace): Promise<FaceFacts> {
  const blob = await face.blob()
  let base = 0
  const head = await part(blob, 0, 12)
  if (tag(head, 0) === 'ttcf') {
    // A collection: several fonts in one file. Take the one this face is.
    const count = head.getUint32(8)
    const offsets = await part(blob, 12, 4 * count)
    base = offsets.getUint32(0)
    for (let i = 0; i < count; i++) {
      const at = offsets.getUint32(4 * i)
      if (await postscriptNameOf(blob, await tablesAt(blob, at)) === face.postscriptName) { base = at; break }
    }
  }
  const tables = await tablesAt(blob, base)
  const facts: FaceFacts = { weight: null, italic: false, fixedPitch: false, axes: [], style: face.style, fullName: face.fullName ?? '', postscriptName: face.postscriptName, instances: [], places: [] }
  if (tables['OS/2'] && tables['OS/2'].length >= 64) {
    const os2 = await part(blob, tables['OS/2'].at, 64)
    facts.weight = os2.getUint16(4)
    facts.italic = (os2.getUint16(62) & 1) === 1
  }
  if (tables.post && tables.post.length >= 16) facts.fixedPitch = (await part(blob, tables.post.at, 16)).getUint32(12) !== 0
  if (tables.fvar) {
    const fvar = await part(blob, tables.fvar.at, tables.fvar.length)
    const first = fvar.getUint16(4), count = fvar.getUint16(8), size = fvar.getUint16(10), styles = fvar.getUint16(12), styleSize = fvar.getUint16(14)
    for (let i = 0; i < count; i++) {
      const at = first + i * size
      facts.axes.push({ tag: tag(fvar, at), min: fixed(fvar, at + 4), default: fixed(fvar, at + 8), max: fixed(fvar, at + 12) })
    }
    // Where each style stands: the styles the file names, and the names it
    // gives to places on its axes.
    const names = await namesOf(blob, tables)
    for (let i = 0; i < styles; i++) {
      const at = first + count * size + i * styleSize
      if (at + 4 + 4 * count > fvar.byteLength) break
      facts.instances.push({ name: names.get(fvar.getUint16(at)) ?? '', coords: Object.fromEntries(facts.axes.map((axis, k) => [axis.tag, fixed(fvar, at + 4 + 4 * k)])) })
    }
    facts.places = await placesOf(blob, tables, names).catch(() => [])
  }
  return facts
}

const known = new Map<string, Promise<FontInfo | null>>()

/** What a family can do, or null when it cannot be told (the family is not
 *  installed, or its files cannot be read). Read once for each family.
 *  Reading it also makes the family's font rule, or takes note that it
 *  needs none. */
export function readFontInfo(family: string, faces: FontFace[]): Promise<FontInfo | null> {
  if (BUNDLED[family]) return Promise.resolve(BUNDLED[family])
  if (!faces.length) return Promise.resolve(null)
  let info = known.get(family)
  if (!info) {
    info = Promise.all(faces.map(face => readFace(face).catch(() => null)))
      .then(read => infoFromFaces(read.filter((facts): facts is FaceFacts => facts !== null), family))
      .catch(() => null)
    known.set(family, info)
    void info.then(read => { if (read) registerAlias(family, read.alias) })
  }
  return info
}
