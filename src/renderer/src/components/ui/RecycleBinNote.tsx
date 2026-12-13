/**
 * What a move to the Recycle Bin can and cannot undo: the closing lines of a
 * delete confirmation.
 *
 * An offloaded file's delete may never reach the local Recycle Bin (Synology
 * Drive moves it to the NAS recycle bin instead; other clients differ), so the
 * dialog says so instead of promising an undo that is not there. One component
 * for every delete dialog that can hold offloaded files: the stream delete
 * promised the undo unconditionally while the file delete already warned.
 *
 * `total` is the number of files the confirm will delete, `offloaded` how many
 * of those are offloaded. Render it only once the files' status is known: with
 * `offloaded` 0 it promises the undo.
 */
export function RecycleBinNote({ total, offloaded, className }: {
  total: number
  offloaded: number
  /** Extra classes for the closing line (the dialogs space it differently). */
  className?: string
}) {
  return (
    <>
      {offloaded > 0 && (
        <div className="mb-3 rounded-lg border border-caution-300/40 bg-caution-500/10 px-3 py-2 text-xs text-caution-300">
          {offloaded === 1 && total === 1
            ? 'This file is offloaded, so it may not appear in your local recycle bin once deleted.'
            : `${offloaded} of these files are offloaded, so they may not appear in your local recycle bin once deleted.`}
        </div>
      )}
      {total > offloaded && (
        <p className={`text-xs text-secondary${className ? ` ${className}` : ''}`}>
          {offloaded > 0 ? 'The local files can be undone from the Recycle Bin.' : 'This action can be undone from the Recycle Bin.'}
        </p>
      )}
    </>
  )
}
