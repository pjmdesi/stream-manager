// The number a new clip draft takes (PLR-40). Run with `npm test` (Node's
// own runner). Excluded from the tsconfigs, which is why the import carries
// its extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextClipDraftId } from './clipDraftId.ts'

test('the first draft of a video is clip 1', () => {
  assert.equal(nextClipDraftId('rec.mkv', [], []), 'rec.mkv-clip-1')
})

test('the lowest free number is taken, gaps included', () => {
  assert.equal(nextClipDraftId('rec.mkv', ['rec.mkv-clip-1', 'rec.mkv-clip-2'], []), 'rec.mkv-clip-3')
  assert.equal(nextClipDraftId('rec.mkv', ['rec.mkv-clip-1', 'rec.mkv-clip-3'], []), 'rec.mkv-clip-2')
})

test('drafts of other videos in the stream do not count', () => {
  assert.equal(nextClipDraftId('rec.mkv', ['other.mkv-clip-1', 'rec.mkv.bak-clip-1', 'rec.mp4-clip-1'], []), 'rec.mkv-clip-1')
})

test('a clip already exported keeps its number', () => {
  // The draft was deleted on export; a new "Clip 1" would export over it.
  assert.equal(nextClipDraftId('rec.mkv', [], ['rec-Clip 1.mp4']), 'rec.mkv-clip-2')
  assert.equal(nextClipDraftId('rec.mkv', ['rec.mkv-clip-2'], ['rec-Clip 1.mp4', 'rec_clip-3.mp4', 'rec clip4.mkv']), 'rec.mkv-clip-5')
  // An exported file with no number in its name takes none.
  assert.equal(nextClipDraftId('rec.mkv', [], ['highlight.mp4', 'rec-Clip.mp4']), 'rec.mkv-clip-1')
})

test('an id that carries no number is ignored', () => {
  assert.equal(nextClipDraftId('rec.mkv', ['rec.mkv-clip-x', 'custom-id'], []), 'rec.mkv-clip-1')
})

test('a source name with brackets and spaces is taken as it is', () => {
  const source = '2026-01-12 11-52-25 (The Art of Reflection).mkv'
  assert.equal(nextClipDraftId(source, [`${source}-clip-1`], []), `${source}-clip-2`)
})
