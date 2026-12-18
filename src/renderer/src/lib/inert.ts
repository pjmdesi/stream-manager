import type React from 'react'

/** Takes a panel out of use while it cannot be seen: `inert` on an element
 *  keeps everything inside it out of the tab order and away from the
 *  pointer, and takes the focus off whatever in it had it. Nothing is hidden
 *  or laid out for it, so it costs a transition nothing. For a panel that
 *  is covered by another one or is fading out (APP-7): spread the result
 *  onto the panel's element, `<div {...inertWhen(covered)}>`.
 *
 *  React 18 does not know the attribute yet, so it is passed as the plain
 *  string HTML takes; without it the element simply has no such attribute. */
export function inertWhen(on: boolean): React.HTMLAttributes<HTMLElement> {
  return (on ? { inert: '' } : {}) as React.HTMLAttributes<HTMLElement>
}
