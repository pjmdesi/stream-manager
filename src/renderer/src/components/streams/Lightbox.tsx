import { useState, useEffect, useRef } from 'react'
import { PencilLine, X, ChevronLeft, ChevronRight, Check, Trash2, Bookmark } from 'lucide-react'
import { useModalOpenRegistration } from '../ui/Modal'
import { Tooltip } from '../ui/Tooltip'
import { ThumbImage } from './ThumbImage'
import { parseSmThumbnailOrdinal } from './StreamFilesGrid'

interface LightboxProps {
  thumbnails: string[]
  index: number
  thumbsKey?: number
  preferredThumbnail?: string
  onSetAsThumbnail?: (path: string) => void
  /** Fired when the user confirms a delete in the inline confirm pair.
   *  Caller is expected to move the file to the recycle bin and refresh
   *  the source thumbnails list so the lightbox re-renders without it. */
  onDeleteImage?: (path: string) => Promise<void> | void
  /** Non-null disables the delete control for the CURRENT image, with
   *  this text as the tooltip reason (e.g. the image is open in the
   *  thumbnail editor — same guard the files grid applies). */
  deleteBlockReason?: string | null
  /** Opens the SM thumbnail editor for the folder. Surfaced as an "Edit
   *  thumbnail" button only when the current image is an SM thumbnail.
   *  Caller is expected to close the lightbox as part of the transition. */
  /** Receives the variant ordinal (1 = primary `_sm-thumbnail.png`,
   *  N ≥ 2 = `_sm-thumbnail-N.png`) of the carousel image the user
   *  clicked from, so the editor can open the matching variant
   *  instead of always defaulting to the preferred one. */
  onEditThumbnail?: (variantOrdinal?: number) => void
  onClose: () => void
  onNavigate: (index: number) => void
  /** Parallel to `thumbnails`; false → cloud placeholder. */
  localFlags?: boolean[]
}

export function Lightbox({ thumbnails, index, thumbsKey, preferredThumbnail, onSetAsThumbnail, onDeleteImage, deleteBlockReason, onEditThumbnail, onClose, onNavigate, localFlags }: LightboxProps) {
  // Register as an open overlay so page-level shortcut handlers (Esc
  // closes the detail sidebar) stand down — the Lightbox isn't a Modal,
  // so isAnyModalOpen() didn't know about it and one Esc closed both.
  useModalOpenRegistration(true)
  const total = thumbnails.length
  const currentPath = thumbnails[index]
  const currentIsLocal = localFlags?.[index] ?? true
  const filename = currentPath.split(/[\\/]/).pop() ?? ''
  const isPreferred = preferredThumbnail
    ? filename === preferredThumbnail
    : index === 0
  const filmstripBtnRefs = useRef<(HTMLButtonElement | null)[]>([])
  // Tracks the path that's pending delete confirmation. Cleared whenever the
  // user navigates away from that image so the confirm pair doesn't carry
  // over to a different file.
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  useEffect(() => { setDeleteConfirm(null) }, [currentPath])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft')  onNavigate(Math.max(0, index - 1))
      if (e.key === 'ArrowRight') onNavigate(Math.min(total - 1, index + 1))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [index, total, onClose, onNavigate])

  // Keep the active filmstrip thumbnail in view as the user navigates.
  useEffect(() => {
    filmstripBtnRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }, [index])

  // Reserved vertical space below the image. Because the wrapper uses
  // `justify-center`, any content height takes equal margin above AND
  // below — so to leave a real gap above the filmstrip the reservation
  // must be roughly *twice* the filmstrip's footprint (~76px) plus the
  // button row (~36px) plus the title bar offset (`top-10` = 40px) and a
  // bit of breathing room. ~16rem (256px) gives a clean ~14px gap at
  // every window size. The 75vh cap keeps the image from getting
  // absurdly large on tall monitors.
  const IMAGE_MAX_H = 'min(calc(100vh - 16rem), 75vh)'

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-10 z-50 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm select-none"
      onClick={onClose}
    >
      {/* Close */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors z-10"
      >
        <X size={20} />
      </button>

      {/* Counter */}
      {total > 1 && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 text-xs text-gray-400 font-mono bg-black/50 px-3 py-1 rounded-full z-10">
          {index + 1} / {total}
        </div>
      )}

      {/* Prev arrow */}
      {index > 0 && (
        <button
          onClick={e => { e.stopPropagation(); onNavigate(index - 1) }}
          className="absolute left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors z-10"
        >
          <ChevronLeft size={28} />
        </button>
      )}

      {/* Next arrow */}
      {index < total - 1 && (
        <button
          onClick={e => { e.stopPropagation(); onNavigate(index + 1) }}
          className="absolute right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors z-10"
        >
          <ChevronRight size={28} />
        </button>
      )}

      {/* Image + caption/button row, centered. The image carries a
          viewport-relative max-height that already accounts for the
          filmstrip and button row, so on short windows it shrinks to
          leave both visible rather than overflowing them. */}
      <div className="flex flex-col items-center" onClick={e => e.stopPropagation()}>
        <ThumbImage
          path={currentPath}
          thumbsKey={thumbsKey ?? 0}
          isLocal={currentIsLocal}
          hydrate
          className="max-w-[85vw] object-contain shadow-2xl shadow-black"
          style={{ maxHeight: IMAGE_MAX_H }}
          placeholderClassName="rounded shadow-2xl shadow-black"
          placeholderStyle={{
            aspectRatio: '16 / 9',
            width: `min(85vw, calc(${IMAGE_MAX_H} * 16 / 9))`,
            maxHeight: IMAGE_MAX_H,
          }}
          iconSize={48}
          draggable={false}
        />
        <div className="mt-3 flex items-center gap-3">
          <p className="text-sm text-gray-400 font-mono">{filename}</p>
          {/* Edit control — only for SM-generated thumbnails (matches the
              `<date>_sm-thumbnail.png` pattern). Opens the thumbnail editor
              for the stream item via the parent's callback. Same gate used
              in the inline ThumbnailCarousel below. */}
          {onEditThumbnail && SM_THUMB_REGEX.test(currentPath) && (
            <button
              onClick={() => onEditThumbnail(parseSmThumbnailOrdinal(currentPath) ?? undefined)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-accent-600/40 border border-line-strong hover:border-accent-500/50 text-gray-300 hover:text-accent-200 text-xs font-medium transition-colors"
            >
              <PencilLine size={12} /> Edit thumbnail
            </button>
          )}
          {onSetAsThumbnail && (
            isPreferred ? (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-600/30 border border-accent-500/40 text-accent-300 text-xs font-medium">
                <Check size={12} /> Currently shown
              </span>
            ) : (
              <button
                onClick={() => onSetAsThumbnail(currentPath)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-accent-600/40 border border-line-strong hover:border-accent-500/50 text-gray-300 hover:text-accent-200 text-xs font-medium transition-colors"
              >
                <Bookmark size={12} /> Set as item thumbnail
              </button>
            )
          )}
          {/* Delete control. Hidden for the preferred thumbnail so the user
              has to demote it before they can trash it — prevents accidentally
              orphaning the row's main image. The icon button expands inline
              into a Cancel / Delete pair on first click. */}
          {!isPreferred && onDeleteImage && deleteBlockReason && (
            <Tooltip content={deleteBlockReason}>
              <button
                disabled
                className="flex items-center justify-center p-1.5 rounded-full bg-white/10 border border-line-strong text-gray-400 opacity-40 cursor-not-allowed"
              >
                <Trash2 size={12} />
              </button>
            </Tooltip>
          )}
          {!isPreferred && onDeleteImage && !deleteBlockReason && (
            deleteConfirm === currentPath ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-line-strong text-gray-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    const path = currentPath
                    setDeleteConfirm(null)
                    await onDeleteImage(path)
                  }}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-danger-600/40 hover:bg-danger-600/60 border border-danger-500/50 text-danger-100 text-xs font-medium transition-colors"
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            ) : (
              <Tooltip content="Delete image (moves to Recycle Bin)">
              <button
                onClick={() => setDeleteConfirm(currentPath)}
                className="flex items-center justify-center p-1.5 rounded-full bg-white/10 hover:bg-danger-600/30 border border-line-strong hover:border-danger-500/50 text-gray-400 hover:text-danger-300 transition-colors"
              >
                <Trash2 size={12} />
              </button>
              </Tooltip>
            )
          )}
        </div>
      </div>

      {/* Filmstrip — absolute at the bottom; the image's max-height
          already reserves space for it so it never overlaps the
          image/button row. */}
      {total > 1 && (
        <div className="absolute inset-x-0 bottom-5 px-5 flex justify-center pointer-events-none">
          <div
            className="flex items-center gap-2 px-4 py-2 bg-black/60 rounded-xl max-w-full overflow-x-auto pointer-events-auto"
            onClick={e => e.stopPropagation()}
          >
            {thumbnails.map((t, i) => (
              <button
                key={t}
                ref={el => { filmstripBtnRefs.current[i] = el }}
                onClick={() => onNavigate(i)}
                className={`shrink-0 h-10 aspect-video bg-surface-600 rounded overflow-hidden border-2 transition-all ${
                  i === index
                    ? 'border-accent-500 opacity-100 scale-105'
                    : 'border-transparent opacity-40 hover:opacity-75'
                }`}
              >
                <div className="relative w-full h-full">
                  <ThumbImage
                    path={t}
                    thumbsKey={thumbsKey ?? 0}
                    isLocal={localFlags?.[i] ?? true}
                    className="w-full h-full object-cover"
                    placeholderClassName="w-full h-full"
                    iconSize={10}
                    draggable={false}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Matches both the primary `<date>_sm-thumbnail.png` and any
// `<date>_sm-thumbnail-N.png` ordinal variants. The optional `(?:-\d+)?`
// captures the suffix without consuming non-numeric ad-hoc names.
const SM_THUMB_REGEX = /[_-]sm-thumbnail(?:-\d+)?\./i
