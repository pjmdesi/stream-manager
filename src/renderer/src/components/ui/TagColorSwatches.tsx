import { Check } from 'lucide-react'
import { TAG_COLORS } from '../../constants/tagColors'
import { Tooltip } from './Tooltip'

const SIZES = {
  sm: { box: 'w-5 h-5', check: 10 },
  md: { box: 'w-6 h-6', check: 11 },
  lg: { box: 'w-7 h-7', check: 12 },
}

/** The tag palette as a grid of round swatches to pick one from. A tag's
 *  color, an audio track's color and a player marker's color are all chosen
 *  from it. Each swatch shows its name on hover, and the current one carries
 *  a check mark.
 *
 *  The pick is taken on mouse down with the default prevented, so a text
 *  field that has the focus keeps it while a color is chosen. */
export function TagColorSwatches({ columns, size, currentKey, onPick }: {
  /** 8 is the usual grid, two rows of eight, and has one width wherever it
   *  shows. 4 is the narrow one that hangs from a small button. */
  columns: 4 | 8
  size: keyof typeof SIZES
  currentKey?: string
  onPick: (colorKey: string) => void
}) {
  const { box, check } = SIZES[size]
  return (
    <div className={columns === 8 ? 'grid grid-cols-8 gap-1 w-[216px]' : 'grid grid-cols-4 gap-1.5'}>
      {TAG_COLORS.map(c => (
        <Tooltip key={c.key} content={c.label}>
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); onPick(c.key) }}
            className={`${box} rounded-full ${c.swatch} transition-transform hover:scale-110 flex items-center justify-center`}
          >
            {c.key === currentKey && <Check size={check} className={c.check ?? 'text-white drop-shadow'} />}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
