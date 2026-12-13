import { useState } from 'react'
import { Tags } from 'lucide-react'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { TagComboBox } from '../ui/TagComboBox'

export function BulkTagModal({
  count,
  allStreamTypes,
  allGames,
  presentStreamTypes,
  presentGames,
  tagColors,
  onNewStreamType,
  onApply,
  onClose,
}: {
  count: number
  allStreamTypes: string[]
  allGames: string[]
  presentStreamTypes: string[]
  presentGames: string[]
  tagColors: Record<string, string>
  onNewStreamType: (tag: string) => void
  onApply: (mode: 'add' | 'remove', streamTypes: string[], games: string[], onProgress: (done: number) => void) => Promise<{ failed: number } | void> | void
  onClose: () => void
}) {
  const [mode, setMode] = useState<'add' | 'remove'>('add')
  const [streamTypes, setStreamTypes] = useState<string[]>([])
  const [games, setGames] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)

  const switchMode = (next: 'add' | 'remove') => {
    setMode(next)
    setStreamTypes([])
    setGames([])
  }

  const canApply = (streamTypes.length > 0 || games.length > 0) && !progress
  const isRemoving = mode === 'remove'

  // The parent resolves with a failure count (it keeps going past bad
  // writes). Full success closes the modal from the parent side; any
  // failure lands back here so the modal can say so and stay closable —
  // it used to hang on the progress bar forever with close as a no-op.
  const handleApply = async () => {
    setApplyError(null)
    setProgress({ done: 0, total: count })
    try {
      const res = await onApply(mode, streamTypes, games, (done) => setProgress({ done, total: count }))
      if (res && res.failed > 0) {
        setProgress(null)
        setApplyError(`${res.failed} of ${count} stream${count === 1 ? '' : 's'} couldn’t be updated (the metadata file may be locked). The rest were updated. You can retry or close.`)
      }
    } catch (e: any) {
      setProgress(null)
      setApplyError(`Tag update failed: ${e?.message ?? String(e)}. Some streams may have been updated. You can retry or close.`)
    }
  }

  const pct = progress ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <Modal
      isOpen
      onClose={progress ? () => {} : onClose}
      title={`Edit Tags — ${count} stream${count !== 1 ? 's' : ''}`}
      width="sm"
      footer={
        progress ? (
          <div className="flex flex-col gap-2 w-full">
            <div className="w-full bg-fill-soft rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-accent-500 h-full rounded-full transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-xs text-secondary text-center">
              {progress.done} / {progress.total} streams updated…
            </p>
          </div>
        ) : (
          <div className="flex gap-2 justify-end w-full">
            <Button variant="ghost" onClick={onClose}>{applyError ? 'Close' : 'Cancel'}</Button>
            <Button
              variant="primary"
              icon={<Tags size={13} />}
              onClick={handleApply}
              disabled={!canApply}
            >
              {applyError ? 'Retry' : `${isRemoving ? 'Remove from' : 'Add to'} ${count}`}
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-5">
        {applyError && (
          <p className="text-xs text-danger-400 bg-danger-500/10 border border-danger-500/30 rounded-md px-3 py-2">{applyError}</p>
        )}
        {/* Mode toggle */}
        {!progress && (
          <div className="flex rounded-lg overflow-hidden border border-line self-start">
            <button
              onClick={() => switchMode('add')}
              className={`px-4 py-1.5 text-xs font-medium transition-colors ${mode === 'add' ? 'bg-accent-600 text-white' : 'text-secondary hover:text-primary hover:bg-hover'}`}
            >
              Add Tags
            </button>
            <button
              onClick={() => switchMode('remove')}
              className={`px-4 py-1.5 text-xs font-medium transition-colors border-l border-line ${mode === 'remove' ? 'bg-danger-700/70 text-white' : 'text-secondary hover:text-primary hover:bg-hover'}`}
            >
              Remove Tags
            </button>
          </div>
        )}
        {!progress && (
          <p className="text-xs text-secondary -mt-2">
            {isRemoving
              ? <>Selected tags will be <span className="text-danger-400">removed from</span> each stream's existing tags.</>
              : <>Selected tags will be <span className="text-label">added to</span> each stream's existing tags.</>
            }
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-secondary uppercase tracking-wide">Stream Types</label>
          <TagComboBox
            values={streamTypes}
            onChange={progress ? () => {} : setStreamTypes}
            allOptions={isRemoving ? presentStreamTypes : allStreamTypes}
            placeholder={isRemoving ? 'Select tags to remove…' : 'Type to search or add…'}
            emptyLabel="No stream types selected"
            tagColors={tagColors}
            onNewTag={isRemoving ? undefined : onNewStreamType}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-secondary uppercase tracking-wide">Topics / Games</label>
          <TagComboBox
            values={games}
            onChange={progress ? () => {} : setGames}
            allOptions={isRemoving ? presentGames : allGames}
            placeholder={isRemoving ? 'Select topics to remove…' : 'Type to search or add…'}
            emptyLabel="No topics selected"
            compact
          />
        </div>
      </div>
    </Modal>
  )
}
