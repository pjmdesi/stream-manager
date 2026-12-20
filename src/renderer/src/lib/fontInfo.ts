// What a font family can do, read from its font files: which weights it
// has, whether it is a variable font, whether it is monospaced. The theme
// editor uses it to offer only the weights a font really has (APP-88).
//
// The facts come from the files themselves and not from the names of the
// styles, which are free text ("Demi", "Heavy", "Text"): the weight is
// OS/2.usWeightClass, a variable font's range is its `fvar` table's `wght`
// axis, and even width is post.isFixedPitch. Measured 2026-12-19 on this
// app's browser: a face reads in 2 to 8 ms, 25 ms out of a 14 MB
// collection, since only the few tables needed are taken from the file.

import { APP_FONT } from '../../../shared/themeFonts'
import { infoFromFaces, type FaceFacts, type FontInfo } from '../../../shared/fontInfo'

export { nearestWeight, type FontInfo } from '../../../shared/fontInfo'

/** A face as the browser's list of installed fonts gives it. */
export interface FontFace {
  family: string
  style: string
  postscriptName: string
  blob: () => Promise<Blob>
}

/** The fonts that come with the app, which the system's list does not
 *  have. Recursive's even-width form is its MONO axis, which the app sets
 *  for data. */
const BUNDLED: Record<string, FontInfo> = {
  [APP_FONT]: { weights: [300, 1000], variable: true, monospace: false, italic: true, axes: ['MONO', 'CASL', 'slnt', 'CRSV'] },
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

/** A font's PostScript name (name ID 6), which tells the fonts of a
 *  collection apart. */
async function postscriptNameOf(blob: Blob, tables: Tables): Promise<string> {
  const name = tables.name
  if (!name) return ''
  const view = await part(blob, name.at, name.length)
  const count = view.getUint16(2), strings = view.getUint16(4)
  for (let i = 0; i < count; i++) {
    const at = 6 + 12 * i
    if (view.getUint16(at + 6) !== 6) continue
    const platform = view.getUint16(at), length = view.getUint16(at + 8), from = strings + view.getUint16(at + 10)
    let text = ''
    // Windows and Unicode strings are two bytes a letter, Macintosh ones one.
    if (platform === 3 || platform === 0) for (let k = 0; k + 1 < length; k += 2) text += String.fromCharCode(view.getUint16(from + k))
    else for (let k = 0; k < length; k++) text += String.fromCharCode(view.getUint8(from + k))
    return text
  }
  return ''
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
  const facts: FaceFacts = { weight: null, italic: false, fixedPitch: false, axes: [] }
  if (tables['OS/2'] && tables['OS/2'].length >= 64) {
    const os2 = await part(blob, tables['OS/2'].at, 64)
    facts.weight = os2.getUint16(4)
    facts.italic = (os2.getUint16(62) & 1) === 1
  }
  if (tables.post && tables.post.length >= 16) facts.fixedPitch = (await part(blob, tables.post.at, 16)).getUint32(12) !== 0
  if (tables.fvar) {
    const fvar = await part(blob, tables.fvar.at, tables.fvar.length)
    const first = fvar.getUint16(4), count = fvar.getUint16(8), size = fvar.getUint16(10)
    for (let i = 0; i < count; i++) {
      const at = first + i * size
      facts.axes.push({ tag: tag(fvar, at), min: fvar.getInt32(at + 4) / 65536, max: fvar.getInt32(at + 12) / 65536 })
    }
  }
  return facts
}

const known = new Map<string, Promise<FontInfo | null>>()

/** What a family can do, or null when it cannot be told (the family is not
 *  installed, or its files cannot be read). Read once for each family. */
export function readFontInfo(family: string, faces: FontFace[]): Promise<FontInfo | null> {
  if (BUNDLED[family]) return Promise.resolve(BUNDLED[family])
  if (!faces.length) return Promise.resolve(null)
  let info = known.get(family)
  if (!info) {
    info = Promise.all(faces.map(face => readFace(face).catch(() => null)))
      .then(read => infoFromFaces(read.filter((facts): facts is FaceFacts => facts !== null)))
      .catch(() => null)
    known.set(family, info)
  }
  return info
}
