/**
 * The small tags that are not the user's own colored ones (APP-14): "Other
 * tags" in the theme editor. A theme sets the corners and the border of all
 * of them (`chip-shape`, index.css), and one color for the plain ones: the
 * tags of YouTube and Twitch, and the merge fields of a template. The marks
 * of the streams list (streams/StreamMark.tsx) and the badges of videos have
 * colors that say what they are, so they carry those as classes.
 */

/** A plain tag's corners, border and color. */
export const PLAIN_CHIP = 'chip-shape chip-look'

/** A tag of YouTube or Twitch. */
export const PLAIN_TAG = `inline-flex items-center gap-1 text-[10px] max-w-full ${PLAIN_CHIP}`

/** A badge in a line of small text; its color comes beside it (a kind of
 *  file's `badge` look, src/shared/tagPalette.ts). */
export const BADGE = 'shrink-0 inline-block text-[9px] font-mono leading-tight chip-shape chip-badge'
