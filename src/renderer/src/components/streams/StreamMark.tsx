import type { ReactNode } from 'react'

/** What a mark says, by its color. YouTube and Twitch wear their brand's
 *  color, which no theme changes; the others take the theme's ramp for what
 *  they say. */
const TONES = {
  // A faint wash of the brand color, as Twitch has: a dark fill of its own
  // (it was `youtube-900`) turned muddy on a light page.
  youtube: { look: 'bg-youtube-400/10 text-youtube-400 border-youtube-400/40', hover: 'hover:text-youtube-300' },
  twitch: { look: 'bg-twitch-400/10 text-twitch-400 border-twitch-400/40', hover: 'hover:text-twitch-300' },
  archived: { look: 'bg-success-900/30 text-success-400 border-success-400/40', hover: 'hover:text-success-300' },
  live: { look: 'bg-success-900/30 text-success-400 border-success-400/40', hover: 'hover:text-success-300' },
  upcoming: { look: 'bg-upcoming-900/30 text-upcoming-400 border-upcoming-400/40', hover: 'hover:text-upcoming-300' },
  missing: { look: 'bg-caution-900/30 text-caution-400 border-caution-400/40', hover: 'hover:text-caution-300' },
  none: { look: 'bg-text-800/30 text-secondary border-text-500/30', hover: 'hover:text-primary' },
} as const
export type MarkTone = keyof typeof TONES

/** One mark of a stream in the streams list: an icon or two in a small box.
 *  With `onClick` it is a button, and the click does not reach the row. */
export function StreamMark({ tone, onClick, children }: { tone: MarkTone; onClick?: () => void; children: ReactNode }) {
  const { look, hover } = TONES[tone]
  const cls = `inline-flex items-center gap-0.5 chip-shape chip-mark shrink-0 ${look}`
  return onClick
    ? <button type="button" onClick={e => { e.stopPropagation(); onClick() }} className={`${cls} hover-layer ${hover} transition-colors`}>{children}</button>
    : <span className={cls}>{children}</span>
}
