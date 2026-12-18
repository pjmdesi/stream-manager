import { useEffect, useState } from 'react'

type LocalFont = { family: string }
type FontQuery = () => Promise<LocalFont[]>

// One list for every picker on screen, asked for once.
let known: string[] | null = null
let asking: Promise<string[]> | null = null

function ask(): Promise<string[]> {
  const query = (window as unknown as { queryLocalFonts?: FontQuery }).queryLocalFonts
  if (!query) return Promise.resolve([])
  asking ??= query()
    .then(fonts => [...new Set(fonts.map(f => f.family))].sort((a, b) => a.localeCompare(b)))
    .then(names => { if (names.length) known = names; return names })
    .finally(() => { asking = null })
  return asking
}

/** The families of the fonts installed on this computer, by name, for a
 *  font picker (the theme editor's is the first user). The browser only
 *  answers in a window that has the focus, so the list is asked for when
 *  the hook mounts and again each time the window gets the focus, until it
 *  has come. Empty until then, and for good where the browser has no such
 *  list. (The thumbnail editor has its own listing, with the styles of each
 *  family, from before this hook; it is to move here.) */
export function useInstalledFonts(): string[] {
  const [fonts, setFonts] = useState<string[]>(known ?? [])
  useEffect(() => {
    if (known) { setFonts(known); return }
    let alive = true
    const load = (): void => { ask().then(names => { if (alive && names.length) setFonts(names) }).catch(() => { /* asked again on the next focus */ }) }
    load()
    window.addEventListener('focus', load)
    return () => { alive = false; window.removeEventListener('focus', load) }
  }, [])
  return fonts
}
