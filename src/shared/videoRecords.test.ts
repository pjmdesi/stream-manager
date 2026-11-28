// A video's records follow it to its new name (CONV-31). Run with
// `npm test` (Node's own runner). Excluded from the tsconfigs, which is why
// the import carries its extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repointVideoRecords, adoptOrphanedVideoRecords } from './videoRecords.ts'

const marker = (id: string, time: number, name?: string) => ({ id, time, name, createdAt: 1, updatedAt: 1 })
const draft = (id: string, sourceName: string) => ({ id, sourceName, state: { clipRegions: [{ inPoint: 1, outPoint: 2 }] }, createdAt: 1, updatedAt: 2 })

// The stream item as it looked after an archive run replaced rec.mp4 with
// rec.mkv: every record still names the .mp4.
const archived = () => ({
  date: '2026-09-16',
  ytTitle: 'kept as it is',
  videoMap: {
    'rec.mkv': { size: 10, mtime: 1 },
    'rec-part.mkv': { size: 2, mtime: 1, clipOf: 'rec.mp4', clipState: { a: 1 } },
  },
  clipDrafts: { 'rec.mp4-clip-1': draft('rec.mp4-clip-1', 'rec.mp4'), 'rec.mp4-clip-2': draft('rec.mp4-clip-2', 'rec.mp4') },
  videoMarkers: { 'rec.mp4': [marker('m1', 10, 'start'), marker('m2', 50)] },
  audioSettings: { 'rec.mp4': { 0: { muted: true } } },
})

test('a known rename moves every record of the video', () => {
  const before = archived()
  const { meta, moved } = repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mkv' }])
  assert.equal(meta.videoMap['rec-part.mkv'].clipOf, 'rec.mkv')
  assert.deepEqual(meta.videoMap['rec-part.mkv'].clipState, { a: 1 })
  assert.deepEqual(Object.keys(meta.clipDrafts), ['rec.mkv-clip-1', 'rec.mkv-clip-2'])
  assert.equal(meta.clipDrafts['rec.mkv-clip-1'].id, 'rec.mkv-clip-1')
  assert.equal(meta.clipDrafts['rec.mkv-clip-1'].sourceName, 'rec.mkv')
  assert.deepEqual(meta.clipDrafts['rec.mkv-clip-1'].state, before.clipDrafts['rec.mp4-clip-1'].state)
  assert.deepEqual(Object.keys(meta.videoMarkers), ['rec.mkv'])
  assert.equal(meta.videoMarkers['rec.mkv'].length, 2)
  assert.deepEqual(meta.audioSettings, { 'rec.mkv': { 0: { muted: true } } })
  assert.equal(meta.ytTitle, 'kept as it is')
  assert.equal(moved.length, 5)
  // The input is not modified.
  assert.deepEqual(before, archived())
})

test('nothing to move returns the same object', () => {
  const before = archived()
  assert.equal(repointVideoRecords(before, []).meta, before)
  assert.equal(repointVideoRecords(before, [{ from: 'other.mp4', to: 'other.mkv' }]).meta, before)
  assert.equal(repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mp4' }]).meta, before)
  const once = repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mkv' }]).meta
  assert.equal(repointVideoRecords(once, [{ from: 'rec.mp4', to: 'rec.mkv' }]).meta, once)
})

test('a draft keeps its number unless the new name already has it', () => {
  const before = {
    clipDrafts: {
      'rec.mkv-clip-1': draft('rec.mkv-clip-1', 'rec.mkv'),
      'rec.mp4-clip-1': draft('rec.mp4-clip-1', 'rec.mp4'),
      'rec.mp4-clip-3': draft('rec.mp4-clip-3', 'rec.mp4'),
      'custom-id': draft('custom-id', 'rec.mp4'),
    },
  }
  const { meta } = repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mkv' }])
  assert.deepEqual(Object.keys(meta.clipDrafts).sort(), ['custom-id', 'rec.mkv-clip-1', 'rec.mkv-clip-2', 'rec.mkv-clip-3'])
  // Four drafts in, four drafts out, each on the new name.
  assert.equal(Object.values(meta.clipDrafts).length, 4)
  assert.ok(Object.values(meta.clipDrafts).every(d => d.sourceName === 'rec.mkv'))
  assert.ok(Object.entries(meta.clipDrafts).every(([key, d]) => key === d.id))
})

test('markers already on the new name stay, the old ones join them', () => {
  const before = {
    videoMarkers: {
      'rec.mp4': [marker('m1', 10, 'start'), marker('m2', 50), marker('m3', 70, 'end')],
      'rec.mkv': [marker('n1', 30), marker('n2', 70, 'end'), marker('m2', 55)],
    },
  }
  const { meta } = repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mkv' }])
  assert.deepEqual(Object.keys(meta.videoMarkers), ['rec.mkv'])
  // m2 is there by id, the 70 s "end" by time and name: neither is doubled.
  assert.deepEqual(meta.videoMarkers['rec.mkv'].map(m => m.id), ['m1', 'n1', 'm2', 'n2'])
})

test('audio settings made on the new name win', () => {
  const before = { audioSettings: { 'rec.mp4': { 0: { volume: 0.2 } }, 'rec.mkv': { 0: { volume: 0.9 } }, 'other.mp4': { 1: { muted: true } } } }
  const { meta } = repointVideoRecords(before, [{ from: 'rec.mp4', to: 'rec.mkv' }])
  assert.deepEqual(meta.audioSettings, { 'rec.mkv': { 0: { volume: 0.9 } }, 'other.mp4': { 1: { muted: true } } })
})

test('a reschedule renames several files at once, sub-folders included', () => {
  const before = {
    videoMap: { 'clips/2026-09-16 a-cut.mkv': { clipOf: '2026-09-16 a.mkv' } },
    clipDrafts: { '2026-09-16 a.mkv-clip-1': draft('2026-09-16 a.mkv-clip-1', '2026-09-16 a.mkv') },
    videoMarkers: { '2026-09-16 a.mkv': [marker('m1', 1)], 'clips/2026-09-16 a-cut.mkv': [marker('m2', 2)] },
    audioSettings: { '2026-09-16 a.mkv': { 0: {} }, '2026-09-16 a-cut.mkv': { 0: {} } },
  }
  const { meta } = repointVideoRecords(before, [
    { from: '2026-09-16 a.mkv', to: '2026-09-17 a.mkv' },
    { from: 'clips/2026-09-16 a-cut.mkv', to: 'clips/2026-09-17 a-cut.mkv' },
  ])
  assert.equal(meta.videoMap['clips/2026-09-16 a-cut.mkv'].clipOf, '2026-09-17 a.mkv')
  assert.deepEqual(Object.keys(meta.clipDrafts), ['2026-09-17 a.mkv-clip-1'])
  assert.deepEqual(Object.keys(meta.videoMarkers).sort(), ['2026-09-17 a.mkv', 'clips/2026-09-17 a-cut.mkv'])
  // Audio settings are kept under base names, also for a file in a sub-folder.
  assert.deepEqual(Object.keys(meta.audioSettings).sort(), ['2026-09-17 a-cut.mkv', '2026-09-17 a.mkv'])
})

test('one base name in two sub-folders: base-name records are left alone', () => {
  const before = { clipDrafts: { 'x.mp4-clip-1': draft('x.mp4-clip-1', 'x.mp4') }, videoMarkers: { 'a/x.mp4': [marker('m1', 1)] } }
  const { meta } = repointVideoRecords(before, [{ from: 'a/x.mp4', to: 'a/x.mkv' }, { from: 'b/x.mp4', to: 'b/y.mkv' }])
  assert.deepEqual(Object.keys(meta.clipDrafts), ['x.mp4-clip-1'])
  assert.deepEqual(Object.keys(meta.videoMarkers), ['a/x.mkv'])
})

test('the scan hands orphaned records to the same name with another extension', () => {
  const { meta, moved } = adoptOrphanedVideoRecords(archived(), ['rec.mkv', 'rec-part.mkv'])
  assert.equal(meta.videoMap['rec-part.mkv'].clipOf, 'rec.mkv')
  assert.deepEqual(Object.keys(meta.clipDrafts), ['rec.mkv-clip-1', 'rec.mkv-clip-2'])
  assert.deepEqual(Object.keys(meta.videoMarkers), ['rec.mkv'])
  assert.deepEqual(Object.keys(meta.audioSettings), ['rec.mkv'])
  assert.equal(moved.length, 5)
  // A second scan finds nothing left to do.
  assert.equal(adoptOrphanedVideoRecords(meta, ['rec.mkv', 'rec-part.mkv']).meta, meta)
})

test('the scan leaves a record alone when it cannot tell where it belongs', () => {
  // The file is still there: nothing is orphaned.
  const present = archived()
  assert.equal(adoptOrphanedVideoRecords(present, ['rec.mp4', 'rec.mkv', 'rec-part.mkv']).meta, present)
  // No file with that name under any extension (the draft of another
  // stream's video that started this ticket).
  const foreign = { clipDrafts: { '2026-09-16 x.mp4-clip-1': draft('2026-09-16 x.mp4-clip-1', '2026-09-16 x.mp4') } }
  assert.equal(adoptOrphanedVideoRecords(foreign, ['2026-09-24 y.mkv']).meta, foreign)
  // Two files could be the one: do not guess.
  const two = archived()
  assert.equal(adoptOrphanedVideoRecords(two, ['rec.mkv', 'rec.mov', 'rec-part.mkv']).meta, two)
  // A longer name is another video, not the same one.
  const suffix = { audioSettings: { 'rec_archive-av1.mkv': { 0: {} } } }
  assert.equal(adoptOrphanedVideoRecords(suffix, ['rec.mkv']).meta, suffix)
  // An empty stream.
  const empty = {}
  assert.equal(adoptOrphanedVideoRecords(empty, []).meta, empty)
})

test('the scan follows a file inside a sub-folder', () => {
  const before = {
    clipDrafts: { 'x.mp4-clip-1': draft('x.mp4-clip-1', 'x.mp4') },
    videoMarkers: { 'recordings/x.mp4': [marker('m1', 1)] },
    audioSettings: { 'x.mp4': { 0: {} } },
  }
  const { meta } = adoptOrphanedVideoRecords(before, ['recordings/x.mkv', 'clips/other.mkv'])
  assert.deepEqual(Object.keys(meta.clipDrafts), ['x.mkv-clip-1'])
  assert.deepEqual(Object.keys(meta.videoMarkers), ['recordings/x.mkv'])
  assert.deepEqual(Object.keys(meta.audioSettings), ['x.mkv'])
  // A marker key names its sub-folder: a same-named file elsewhere is not it.
  const elsewhere = { videoMarkers: { 'recordings/x.mp4': [marker('m1', 1)] } }
  assert.equal(adoptOrphanedVideoRecords(elsewhere, ['clips/x.mkv']).meta, elsewhere)
})
