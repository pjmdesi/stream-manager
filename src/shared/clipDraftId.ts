// The number a new clip draft takes (PLR-40). One rule for both sides: the
// Player picks the number while its session panel shows the draft's stream,
// and the main process picks it when the panel has already moved on and the
// Player's own list is another stream's.

/** The id of the next draft for a source video: `<sourceName>-clip-N`, with
 *  N the lowest number that is free.
 *
 *  Taken numbers are those of the source's other drafts and those of clips
 *  already EXPORTED from it. A draft is deleted on export, but its number
 *  lives on in the exported file (default export suffix "-Clip N"); without
 *  counting those, the next draft became "Clip 1" again and its default
 *  export path collided with, and could overwrite, the finished clip.
 *
 *  @param draftIds the ids of the drafts in the source's stream (drafts of
 *    other videos in it are ignored)
 *  @param exportedClipNames the file names of the clips exported from this
 *    source */
export function nextClipDraftId(sourceName: string, draftIds: Iterable<string>, exportedClipNames: Iterable<string>): string {
  const prefix = `${sourceName}-clip-`
  const taken = new Set<number>()
  for (const id of draftIds) {
    if (!id.startsWith(prefix)) continue
    const n = Number(id.slice(prefix.length))
    if (Number.isFinite(n)) taken.add(n)
  }
  for (const name of exportedClipNames) {
    const m = name.match(/clip[ _-]*(\d+)/i)
    if (m) taken.add(Number(m[1]))
  }
  let n = 1
  while (taken.has(n)) n++
  return `${prefix}${n}`
}
