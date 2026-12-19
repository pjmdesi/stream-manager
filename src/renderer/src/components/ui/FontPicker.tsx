import { useMemo } from 'react'
import { SearchSelect, type SearchSelectOption } from './SearchSelect'
import type { FieldSize, FieldTone } from './field'

/** What a font's sample in the list reads. */
const SAMPLE = 'Aa 123'

/**
 * Picks a font family out of the ones installed on this computer: a
 * `SearchSelect` whose rows give each family's name in the app's font, so
 * it can be read whatever the font is (a symbol font's name in its own
 * letters cannot), and a sample in the family's own font beside it.
 *
 * `pinned` are fonts that come before the installed ones, under their own
 * labels and with a line after them (the fonts that come with the app, in
 * the theme editor). A value that is neither pinned nor installed stays in
 * the list, first of the installed ones, with `missingNote` after its
 * name, so what is saved is not lost by opening the list. That mark is
 * only given once the installed fonts are `known`; until the list has come
 * nothing can be called missing.
 *
 * Used by the theme editor and the thumbnail editor. The list of installed
 * fonts comes from `useInstalledFonts`.
 */
export function FontPicker({
  value, onChange, fonts, pinned, known = true, missingNote = 'not installed', size = 'dense', tone, 'aria-label': ariaLabel,
}: {
  value: string
  onChange: (family: string) => void
  /** The installed families. */
  fonts: string[]
  pinned?: { value: string; label: string }[]
  known?: boolean
  missingNote?: string
  size?: FieldSize
  tone?: FieldTone
  'aria-label': string
}) {
  const options = useMemo(() => {
    const sample = (family: string): SearchSelectOption['aside'] => (
      <span className="shrink-0 text-secondary" style={{ fontFamily: `"${family}"` }} aria-hidden>{SAMPLE}</span>
    )
    const first = pinned ?? []
    const taken = new Set(first.map(font => font.value))
    const installed: SearchSelectOption[] = fonts.filter(family => !taken.has(family)).map(family => ({ value: family, aside: sample(family), group: 'installed' }))
    // A value that is in neither list leads the installed fonts.
    if (!taken.has(value) && !installed.some(option => option.value === value)) installed.unshift({ value, label: known ? `${value} (${missingNote})` : value, group: 'installed' })
    return [...first.map(font => ({ value: font.value, label: font.label, aside: sample(font.value), group: 'pinned' })), ...installed]
  }, [fonts, pinned, value, known, missingNote])
  return <SearchSelect value={value} onChange={onChange} options={options} size={size} tone={tone} aria-label={ariaLabel} searchPlaceholder="Search fonts" emptyLabel="No font by that name" />
}
