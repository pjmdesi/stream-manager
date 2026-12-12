import { Check } from 'lucide-react'
import { TAG_COLORS } from '../../constants/tagColors'
import { Tooltip } from './Tooltip'

/** How wide the grid is, and so how wide a popup that holds it must be:
 *  the grid, plus the popup's own padding and border. */
export const TAG_SWATCHES_WIDTH = 216

/** The tag palette as a grid of round swatches to pick one from, two rows of
 *  eight. A tag's color, an audio track's color and a player marker's color
 *  are all chosen from it, and it looks the same in each place. Each swatch
 *  shows its name on hover, and the current one carries a check mark.
 *
 *  The pick is taken on mouse down with the default prevented, so a text
 *  field that has the focus keeps it while a color is chosen. */
export function TagColorSwatches({ currentKey, onPick }: {
  currentKey?: string
  onPick: (colorKey: string) => void
}) {
  return (
    <div className="grid grid-cols-8 gap-1" style={{ width: TAG_SWATCHES_WIDTH }}>
      {TAG_COLORS.map(c => (
        <Tooltip key={c.key} content={c.label}>
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); onPick(c.key) }}
            className={`w-5 h-5 rounded-full ${c.swatch} transition-transform hover:scale-110 flex items-center justify-center`}
          >
            {c.key === currentKey && <Check size={10} className={c.check ?? 'text-white drop-shadow'} />}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
