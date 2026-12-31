import React, { useState, useRef, useEffect, useMemo, Fragment } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useStore } from '../../hooks/useStore'
import { Popup } from './Popup'

/** A single date's marker for the calendar's stream dots. `archived` adds a
 *  green ring to that dot (matching the sidebar calendar). The array
 *  length drives how many dots render (capped at 4). */
export interface DateMark { archived?: boolean }

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function isoToday(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function pad(n: number) { return String(n).padStart(2, '0') }

/**
 * DatePicker: a calendar with a date field under it, as one panel, for the
 * date steps of dialogs (Reschedule, New stream or episode), where there is
 * room to show it. The calendar honors the app's first-day-of-week setting
 * and can show each day's stream dots. The field is the native
 * `<input type="date">`, for typing and arrow-key editing (locale-correct,
 * free), with the native calendar dropdown hidden. The panel has a fixed
 * width (about the calendar of the empty Streams sidebar) and centers
 * itself. Value is a `YYYY-MM-DD` string (or '' for empty).
 */
export function DatePicker({
  value, onChange, disabled, className, markedDates, min,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
  /** ISO date → markers. Drives the stream dots in the calendar. */
  markedDates?: Map<string, DateMark[]>
  /** Optional minimum selectable date (YYYY-MM-DD). Days before it are
   *  disabled in the calendar; the native input also gets the `min`. */
  min?: string
}) {
  const { config } = useStore()
  const firstDayMondayBased = config.calendarFirstDayOfWeek === 'monday'

  const today = useMemo(() => isoToday(), [])

  // View month: starts at the value (or today) and follows the value.
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const base = valid ? value : today
  const [viewYear, setViewYear] = useState(() => parseInt(base.slice(0, 4), 10))
  const [viewMonth, setViewMonth] = useState(() => parseInt(base.slice(5, 7), 10) - 1)

  // The grid of months and years (the month's name opens it and closes it
  // again), as in the sidebar calendar. ui/Popup.tsx places it and closes it
  // on a click elsewhere and on Escape; a dialog the calendar is in stays
  // open for that press.
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [pickerYear, setPickerYear] = useState(viewYear)
  const monthLabelRef = useRef<HTMLButtonElement>(null)

  // The calendar follows the VALUE, so typing a date in the input walks it
  // to that month (picking a day passes through here too, which is a no-op
  // month-wise).
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return
    setViewYear(parseInt(value.slice(0, 4), 10))
    setViewMonth(parseInt(value.slice(5, 7), 10) - 1)
  }, [value])

  // 6-week grid (42 cells) starting on the first-day-of-week column on or
  // before the 1st of the viewed month. Same start-index math as the
  // sidebar calendar.
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1)
    const startDow = firstDayMondayBased ? (first.getDay() + 6) % 7 : first.getDay()
    const out: Array<{ iso: string; day: number; inMonth: boolean }> = []
    const start = new Date(viewYear, viewMonth, 1 - startDow)
    for (let i = 0; i < 42; i++) {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      out.push({ iso, day: d.getDate(), inMonth: d.getMonth() === viewMonth })
    }
    return out
  }, [viewYear, viewMonth, firstDayMondayBased])

  const DOW = firstDayMondayBased
    ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
    : ['S', 'M', 'T', 'W', 'T', 'F', 'S']

  const prevMonth = () => {
    setViewMonth(m => { if (m === 0) { setViewYear(y => y - 1); return 11 } return m - 1 })
  }
  const nextMonth = () => {
    setViewMonth(m => { if (m === 11) { setViewYear(y => y + 1); return 0 } return m + 1 })
  }
  const pick = (iso: string) => onChange(iso)

  // The calendar: the month's header, the days of the week, and the days.
  const calendarBody = (
    <>
      {/* Month header with nav */}
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              ref={monthLabelRef}
              type="button"
              onClick={() => { setPickerYear(viewYear); setMonthPickerOpen(o => !o) }}
              className="font-heading text-xs font-medium text-primary hover:text-strong px-2 py-0.5 btn-shape hover-layer transition-colors"
            >
              {MONTHS_LONG[viewMonth]} {viewYear}
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors"
              aria-label="Next month"
            >
              <ChevronRight size={14} />
            </button>

            {monthPickerOpen && (
              // Centered under the month's name, 5 px below it, as in the
              // sidebar calendar.
              <Popup anchor={monthLabelRef} onClose={() => setMonthPickerOpen(false)} align="center" gap={5} className="bg-panel border-line menu-shape shadow-lg p-2 w-56">
                <div className="flex items-center justify-between mb-2">
                  <button type="button" onClick={() => setPickerYear(y => y - 1)} className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors" aria-label="Previous year">
                    <ChevronLeft size={14} />
                  </button>
                  <span className="font-heading text-xs font-medium text-primary">{pickerYear}</span>
                  <button type="button" onClick={() => setPickerYear(y => y + 1)} className="p-1 btn-shape text-secondary hover:text-primary hover-layer transition-colors" aria-label="Next year">
                    <ChevronRight size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {MONTHS_SHORT.map((m, i) => {
                    const isSel = pickerYear === viewYear && i === viewMonth
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => { setViewYear(pickerYear); setViewMonth(i); setMonthPickerOpen(false) }}
                        className={[
                          'py-1.5 btn-shape text-xs transition-colors',
                          isSel ? 'bg-accent-600/30 text-accent-200 border border-accent-500/40' : 'text-label hover-layer',
                        ].join(' ')}
                      >
                        {m}
                      </button>
                    )
                  })}
                </div>
              </Popup>
            )}
          </div>

          {/* Day-of-week header */}
          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {DOW.map((d, i) => (
              <div key={i} className="text-center text-[10px] uppercase tracking-wider text-muted">{d}</div>
            ))}
          </div>

          {/* Day grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((c, i) => {
              const marks = markedDates?.get(c.iso)
              const has = !!marks?.length
              const isToday = c.iso === today
              const isSelected = c.iso === value
              const isFuture = c.iso > today
              const belowMin = !!min && c.iso < min
              const dotColor = isFuture ? 'bg-upcoming-dot' : 'bg-text-500'
              const dayNumberClass = isSelected
                ? 'text-accent-100 font-semibold'
                : isToday
                  ? 'text-accent-300 font-semibold'
                  : !c.inMonth
                    ? 'text-faint'
                    : has
                      ? 'text-primary'
                      : 'text-secondary'
              return (
                <Fragment key={`${c.iso}-${i}`}>
                  <button
                    type="button"
                    disabled={belowMin}
                    onClick={() => pick(c.iso)}
                    className={[
                      'relative h-7 w-full flex items-center justify-center btn-shape transition-colors',
                      belowMin ? 'cursor-not-allowed opacity-30' : 'hover-layer cursor-pointer',
                      isSelected ? 'bg-accent-600/30 ring-1 ring-accent-500/50' : isToday ? 'ring-1 ring-accent-500/40' : '',
                    ].join(' ')}
                  >
                    <span className={`text-xs leading-none ${dayNumberClass}`}>{c.day}</span>
                    {has && !isSelected && (
                      <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5">
                        {marks!.slice(0, 4).map((mk, idx) => (
                          <span
                            key={idx}
                            className={`w-1 h-1 rounded-full ${dotColor} ${mk.archived ? 'ring-1 ring-success-dot' : ''}`}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                </Fragment>
              )
            })}
          </div>
    </>
  )

  // One combined panel: the calendar on top, the typed-entry input below
  // it. Fixed width (about the empty-sidebar calendar) instead of
  // stretching to the container; the calendar half grays out and ignores
  // clicks while disabled (the input's own disabled attribute covers the
  // rest).
  return (
    // mx-auto: the panel is a fixed-width block, so it centers itself
    // in whatever container it's dropped into (the modal content box).
    <div className="w-64 mx-auto bg-well border-line menu-shape p-2 flex flex-col gap-1.5">
      <div className={disabled ? 'opacity-60 pointer-events-none' : ''}>
        {calendarBody}
      </div>
      {/* Typed-entry footer — deliberately frameless (no border-in-
          border nesting): a full-bleed hairline separates it from the
          calendar and the input sits directly on the panel background,
          so the combined element reads as ONE control. The native
          date-segment highlight plus a focus tint carry the focus
          affordance. `date-picker-input` hides the native calendar
          indicator (see index.css) — the calendar above IS the
          calendar; typing + arrow-key editing stay native. */}
      <div className="border-t border-line -mx-2 px-2 pt-1.5">
        <input
          type="date"
          value={value}
          min={min}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          className={`date-picker-input w-full bg-transparent font-input text-xs text-primary text-center px-1 py-0.5 rounded focus:outline-none focus:bg-hover disabled:opacity-60 [color-scheme:dark] ${className ?? ''}`}
        />
      </div>
    </div>
  )
}
