/**
 * What is particular to tags: their textures, the look of a topic tag, and
 * the color and texture a new tag starts with.
 *
 * The colors a Type tag can have are the tag palette, which audio tracks,
 * markers, and the kinds of files share: src/shared/tagPalette.ts.
 */
import { TAG_PALETTE, paletteColor, type PaletteColor } from '../../../shared/tagPalette'

// ── Tag Textures ──────────────────────────────────────────────────────────────

export interface TagTexture {
  key: string
  label: string
  /** Short symbol shown in the picker button tooltip */
  symbol: string
}

export const TAG_TEXTURES: TagTexture[] = [
  { key: 'solid',            label: 'Solid',              symbol: '■'   },
  { key: 'diagonal',         label: 'Diagonal',           symbol: '///' },
  { key: 'reverse-diagonal', label: 'Reverse Diagonal',   symbol: '\\\\\\' },
  { key: 'crosshatch',       label: 'Crosshatch',         symbol: '###' },
  { key: 'dots',             label: 'Dots',               symbol: '⬡'  },
  { key: 'checker',          label: 'Checker',            symbol: '🏁'  },
]

export const DEFAULT_TAG_TEXTURE = 'solid'

export type TagTextureStyle = {
  backgroundImage?: string
  backgroundSize?: string
  backgroundPosition?: string
}

/** Texture ink for a preview drawn straight on a panel (the texture picker's
 *  swatches), where no tag color sits underneath. The theme sets it: dark on
 *  Slate's panel, light on a black one (theme surface `texture-ink`). */
const SURFACE_INK = 'rgb(var(--c-texture-ink) / var(--c-texture-ink-a))'

export function getTagTextureStyle(textureKey: string | undefined, colorKey?: string, onSurface = false): TagTextureStyle {
  // Pass the tag's colorKey wherever the caller renders an actual colored
  // chip: the ink depends on the chip's color (the palette names it for
  // each color). Pass `onSurface` where the texture is drawn on the panel
  // itself; the theme's ink is used there.
  const D = onSurface ? SURFACE_INK : `var(${paletteColor(colorKey).ink})`
  switch (textureKey) {
    case 'diagonal':
      return { backgroundImage: `repeating-linear-gradient(45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'reverse-diagonal':
      return { backgroundImage: `repeating-linear-gradient(-45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'crosshatch':
      return { backgroundImage: `repeating-linear-gradient(45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px), repeating-linear-gradient(-45deg, ${D} 0px, ${D} 1.4px, transparent 1.4px, transparent 4.2px)` }
    case 'dots':
      return {
        backgroundImage: `radial-gradient(circle, ${D} 1px, transparent 1px), radial-gradient(circle, ${D} 1px, transparent 1px)`,
        backgroundSize: '6px 9px, 6px 9px',
        backgroundPosition: '0 0, 3px 4.5px',
      }
    case 'checker':
      return {
        backgroundImage: `repeating-conic-gradient(${D} 0% 25%, transparent 0% 50%)`,
        backgroundSize: '6px 6px',
      }
    default:
      return {}
  }
}

export function pickTextureForNewTag(tagTextures: Record<string, string>): string {
  const usageCounts: Record<string, number> = {}
  for (const t of TAG_TEXTURES) usageCounts[t.key] = 0
  for (const texture of Object.values(tagTextures)) {
    if (texture in usageCounts) usageCounts[texture]++
  }
  const minUsage = Math.min(...Object.values(usageCounts))
  const candidates = TAG_TEXTURES.filter(t => usageCounts[t.key] === minUsage)
  return candidates[Math.floor(Math.random() * candidates.length)].key
}

/**
 * Pick the best color for a newly created tag:
 * – randomly selects from colors not yet used by any tag;
 * – if all are used, randomly selects from those with the lowest usage count.
 */
export function pickColorForNewTag(tagColors: Record<string, string>): string {
  const usageCounts: Record<string, number> = {}
  for (const c of TAG_PALETTE) usageCounts[c.key] = 0
  for (const color of Object.values(tagColors)) {
    if (color in usageCounts) usageCounts[color]++
  }
  const minUsage = Math.min(...Object.values(usageCounts))
  const candidates = TAG_PALETTE.filter(c => usageCounts[c.key] === minUsage)
  return candidates[Math.floor(Math.random() * candidates.length)].key
}

// ── Topic tags ────────────────────────────────────────────────────────────────

/** The colors of a topic tag, wherever one is drawn: the rows of the
 *  streams list, its search, the tag fields and their popup, and Manage
 *  Tags. A topic has no color of its own, unlike a Type tag, so every topic
 *  tag looks the same. */
export const TOPIC_TAG_LOOK = 'bg-accent-900/20 text-accent-300 border-accent-300/30'

/** The topic look in the form of a Type tag's color, for the code that
 *  draws both kinds of tag (`TagComboBox`, `TagSuggestions`). */
export const TOPIC_TAG_COLOR: Pick<PaletteColor, 'chip' | 'text' | 'ring'> = {
  chip: TOPIC_TAG_LOOK,
  text: 'text-accent-300',
  ring: 'ring-accent-400/70',
}
