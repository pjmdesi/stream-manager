import { useEffect, useState, type RefObject } from 'react'

/** Where an element is in the window right now, for a floating list that
 *  is drawn in a portal and has to stay with it (a tag field's
 *  suggestions, a search-and-select list).
 *
 *  The box follows the element through scrolling of any ancestor, a resize
 *  of the element and a resize of the window, one update a frame at most.
 *  It is null while `active` is false, before the first measurement, and
 *  while the element is scrolled out of its nearest scrolling ancestor
 *  altogether: a list that stayed up then would sit over whatever is at
 *  that place instead (a modal's header, for one). Partly in view still
 *  counts as in view, as it does for a native select. */
export function useAnchorRect(anchorRef: RefObject<HTMLElement | null>, active = true): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    const el = anchorRef.current
    if (!active || !el) { setRect(null); return }
    const getScrollParent = (node: HTMLElement | null): HTMLElement | null => {
      let cur = node?.parentElement ?? null
      while (cur) {
        if (/auto|scroll|overlay/.test(getComputedStyle(cur).overflowY)) return cur
        cur = cur.parentElement
      }
      return null
    }
    const scrollParent = getScrollParent(el)
    let raf = 0
    const measure = (): void => {
      const anchorRect = el.getBoundingClientRect()
      if (scrollParent) {
        const parentRect = scrollParent.getBoundingClientRect()
        if (anchorRect.bottom < parentRect.top || anchorRect.top > parentRect.bottom) { setRect(null); return }
      }
      setRect(prev => (prev && prev.left === anchorRect.left && prev.top === anchorRect.top && prev.width === anchorRect.width && prev.height === anchorRect.height ? prev : anchorRect))
    }
    const update = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(measure)
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(el)
    // In the capture phase, so the scroll of any ancestor is caught.
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(raf)
      obs.disconnect()
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [anchorRef, active])

  return rect
}
