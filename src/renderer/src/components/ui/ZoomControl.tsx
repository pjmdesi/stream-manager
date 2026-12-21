import type { Ref } from 'react'
import { RotateCcw } from 'lucide-react'
import { SegmentedRadio } from './SegmentedRadio'
import { Tooltip } from './Tooltip'
import { PLATE_BOX } from './plate'
import { SAME_ZOOM } from '../../../../shared/zoomSnap'

const same = (a: number, b: number): boolean => Math.abs(a - b) < SAME_ZOOM
const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`

/**
 * The zoom of a canvas or a video, drawn over its corner (the thumbnail
 * editor's canvas, the Player's stage; PLR-25): what the zoom is, a switch
 * of a few zooms and Fit, and a reset.
 *
 * A zoom is a share of the picture's own pixels: 1 is one pixel of the
 * picture on one pixel of the screen ("1:1"), and `fit` is the zoom at
 * which the whole picture is in view. The part of the switch that matches
 * the zoom is the chosen one; at any other zoom (the wheel) none is. The
 * wheel of the view it belongs to stops on each of these zooms as it passes
 * them (`snapZoom`, shared/zoomSnap.ts).
 *
 * It sits on a plate in the page's color (ui/plate.ts), which keeps it
 * readable on any picture. The control lets clicks through to what is under it,
 * except on the switch and the reset. The caller places it (`className`),
 * and may ask for its box (`boxRef`), for a panel that has to keep clear of it.
 */
export function ZoomControl({
  zoom, fit, steps, onZoom, onReset, fitTooltip, resetTooltip, className = '', boxRef,
}: {
  zoom: number
  fit: number
  /** The zooms the switch offers, in front of Fit (1.5 is 150%). */
  steps: readonly number[]
  /** A part of the switch was chosen: one of the steps, or `fit`. */
  onZoom: (zoom: number) => void
  onReset: () => void
  fitTooltip: string
  resetTooltip: string
  className?: string
  boxRef?: Ref<HTMLDivElement>
}) {
  const atFit = same(zoom, fit)
  const step = steps.find(s => same(zoom, s))
  return (
    <div ref={boxRef} className={`flex items-center gap-1.5 pointer-events-none ${PLATE_BOX} p-1 ${className}`}>
      {/* As wide as its longest text ("100% 1:1"), so the switch beside it
          stays where it is while the zoom changes. */}
      <span className="input-shape bg-field-soft border-line h-5 min-w-[62px] px-1.5 flex items-center text-[10px] tabular-nums text-secondary">
        {percent(zoom)}
        {atFit && <span className="ml-1">fit</span>}
        {same(zoom, 1) && <span className="ml-1">1:1</span>}
      </span>
      <div className="flex items-center gap-1 pointer-events-auto">
        <SegmentedRadio
          aria-label="Zoom"
          size="micro"
          fit
          value={atFit ? 'fit' : step !== undefined ? String(step) : null}
          onChange={value => onZoom(value === 'fit' ? fit : Number(value))}
          options={[
            ...steps.map(s => ({ value: String(s), label: percent(s), tooltip: `Zoom to ${percent(s)}` })),
            { value: 'fit', label: 'Fit', tooltip: fitTooltip },
          ]}
        />
        <Tooltip content={resetTooltip}>
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset zoom"
            className="p-1 btn-shape flex items-center justify-center text-secondary hover:text-primary hover-layer transition-colors"
          >
            <RotateCcw size={11} />
          </button>
        </Tooltip>
      </div>
    </div>
  )
}
