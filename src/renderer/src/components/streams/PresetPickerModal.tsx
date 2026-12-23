import { useState, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import type { ConversionPreset } from '../../types'
import { useStore } from '../../hooks/useStore'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Checkbox } from '../ui/Checkbox'
import { Select } from '../ui/Input'

/** A stream the dialog is about, as its list shows it. */
export interface ArchiveDialogStream { key: string; date: string; title: string }

interface PresetPickerProps {
  onPick: (preset: ConversionPreset, setAsDefault: boolean) => void
  onClose: () => void
  isDumpMode: boolean
  /** Pre-select this preset on open. When provided, the modal acts as a
   *  "confirm or override" step rather than a first-time picker, so the
   *  "save as default" checkbox starts unchecked. */
  defaultPresetId?: string
  /** The streams the dialog is about: what Archive converts, and what the
   *  Archived mark is set on or taken off. */
  streams: ArchiveDialogStream[]
  /** How many of them have a recording to archive. With none there is
   *  nothing to convert, and only the mark can be set. */
  archivableCount: number
  /** How many of them have a recording whose kind is still being checked
   *  (the first scan after an update judges every recording again,
   *  STR-63). Archive waits for that: a render that still counts as a
   *  recording must not be converted. */
  checkingCount?: number
  /** 'unmark': the streams are archived already. A second pass would only
   *  cost quality, so there is no preset to pick and the dialog opens on
   *  the page that takes the mark off. */
  mode: 'archive' | 'unmark'
  /** Streams of a selection that were left out, because they are archived
   *  already or have not aired yet. */
  leftOut?: number
  /** Sets the Archived mark on the streams, or takes it off, and does
   *  nothing else. A number it returns is how many could not be saved: the
   *  dialog then stays open and says so. */
  onMark: (archived: boolean) => Promise<number | void>
}

/** The archive dialog (STR-71 gave it its second page). Its first page
 *  picks the converter preset an archive run uses. "Mark only", at the left
 *  of its footer, leads to a page that sets the Archived mark by hand: it
 *  says what the mark is, lists the streams, and asks to confirm. On
 *  streams that are archived already the dialog opens on that page and
 *  takes the mark off. The mark is something a user should rarely need to
 *  set by hand, which is why it sits a step away. */
export function PresetPickerModal({ onPick, onClose, isDumpMode, defaultPresetId, streams, archivableCount, checkingCount = 0, mode, leftOut = 0, onMark }: PresetPickerProps) {
  const [presets, setPresets] = useState<ConversionPreset[]>([])
  const [selected, setSelected] = useState<string>('')
  // When there's an existing default the user is overriding for one run, don't
  // try to overwrite their saved default unless they explicitly opt in.
  const [setAsDefault, setSetAsDefault] = useState(!defaultPresetId)
  const [loading, setLoading] = useState(true)
  const isOverride = !!defaultPresetId
  const unmark = mode === 'unmark'
  const [page, setPage] = useState<'preset' | 'mark'>(unmark ? 'mark' : 'preset')
  const [marking, setMarking] = useState(false)
  const [notSaved, setNotSaved] = useState(0)
  const count = streams.length
  const noun = count === 1 ? 'stream' : 'streams'

  // First-run gate: archiving replaces the originals with no way back, so
  // the first time the picker opens it shows a notice with the steps to
  // test a preset on one recording. Continue records the acknowledgement
  // in config; Cancel leaves it unset so the notice returns next time.
  const { config, updateConfig } = useStore()
  const [noticeStep, setNoticeStep] = useState(!config.archiveNoticeAcknowledged)
  const acknowledgeNotice = () => {
    void updateConfig({ archiveNoticeAcknowledged: true })
    setNoticeStep(false)
  }

  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    Promise.all([window.api.getBuiltinPresets(), window.api.getImportedPresets()])
      .then(([builtin, imported]) => {
        const all = [...builtin, ...imported]
        setPresets(all)
        // Prefer the configured default; fall back to the first preset.
        const initial = (defaultPresetId && all.some(p => p.id === defaultPresetId))
          ? defaultPresetId
          : (all[0]?.id ?? '')
        setSelected(initial)
        setLoading(false)
      })
      // Without this, an IPC rejection left the spinner up forever with
      // no way forward but Cancel.
      .catch(() => { setLoading(false); setLoadError(true) })
  }, [defaultPresetId])

  const confirm = () => {
    const preset = presets.find(p => p.id === selected)
    if (preset) onPick(preset, setAsDefault)
  }

  const mark = async () => {
    setMarking(true); setNotSaved(0)
    try {
      const failed = await onMark(!unmark)
      if (typeof failed === 'number' && failed > 0) setNotSaved(failed)
    } finally { setMarking(false) }
  }

  if (page === 'mark') {
    return (
      <Modal
        isOpen
        onClose={onClose}
        title={unmark ? 'Take the Archived mark off' : 'Mark as archived'}
        width="md"
        footer={
          <>
            {/* Where "Mark only" stood on the page before, so the way back
                is under the pointer. */}
            {!unmark && <Button variant="ghost" className="mr-auto" onClick={() => setPage('preset')} disabled={marking}>Back</Button>}
            <Button variant="ghost" onClick={onClose} disabled={marking}>Cancel</Button>
            <Button variant="primary" onClick={() => { void mark() }} loading={marking} disabled={marking}>
              {unmark ? 'Unmark' : 'Mark'} {count} {noun}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm leading-relaxed">
          <p className="text-primary">
            {unmark
              ? 'This takes the Archived mark off by hand. No recording is changed and no file is touched.'
              : 'This sets the Archived mark by hand. No recording is converted and no file is touched.'}
          </p>
          <p className="text-secondary">
            {unmark
              ? 'Afterward the stream can be archived again. Recordings that were converted before are found, and you are asked whether to skip them.'
              : 'A full archive run sets the mark by itself when it finishes, so this is only for a stream you do not want converted.'}
          </p>
          <div className="flex flex-col gap-1">
            <p className="text-xs text-secondary">{unmark ? 'The mark comes off:' : 'The mark goes on:'}</p>
            <ul className="max-h-48 overflow-y-auto bg-well border border-line-soft card-shape divide-y divide-line-soft">
              {streams.map(s => (
                <li key={s.key} className="flex items-baseline gap-2 px-2.5 py-1.5 text-xs">
                  <span className="shrink-0 font-mono tabular-nums text-secondary">{s.date}</span>
                  <span className="min-w-0 truncate text-primary">{s.title}</span>
                </li>
              ))}
            </ul>
          </div>
          {notSaved > 0 && (
            <p role="alert" className="text-sm text-danger-400">
              {notSaved === count
                ? 'The mark could not be saved. Close this dialog and try again.'
                : `The mark could not be saved on ${notSaved} of ${count} streams. The others have it.`}
            </p>
          )}
        </div>
      </Modal>
    )
  }

  if (noticeStep) {
    return (
      <Modal
        isOpen
        onClose={onClose}
        title="Before your first archive"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={acknowledgeNotice}>Continue</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm leading-relaxed">
          <p className="text-primary">
            Archiving replaces the original recording with a smaller, lower quality version. The original is not kept, and this cannot be undone.
          </p>
          <p className="text-secondary">Test the preset on one recording first:</p>
          <ol className="list-decimal pl-5 flex flex-col gap-1.5 text-secondary">
            <li>Use <strong className="text-label">Convert</strong> on a stream, or add a recording on the Converter page. Choose the archive preset, keep the output next to the original and start it. This writes a new file beside the original; nothing is replaced.</li>
            <li>Play both files and compare the picture and the size.</li>
            <li>If the result is not what you want, create a custom preset in Manage presets with a different quality and test again. The Archive action can use any converter preset.</li>
          </ol>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={isOverride ? 'Confirm archive preset' : 'Choose Archive Preset'}
      width="md"
      footer={
        <>
          {/* The quiet way to the mark alone, apart from the two answers
              of this page. */}
          <Button variant="ghost" className="mr-auto" onClick={() => setPage('mark')}>Mark only</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={confirm} disabled={!selected || loading || archivableCount === 0 || checkingCount > 0}>
            Archive {count} {noun}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-secondary">
          {isOverride
            ? 'Confirm the preset to use, or pick a different one for this run.'
            : 'No default archive preset is set. Choose which converter preset to use for compression.'}
        </p>
        {checkingCount > 0 && (
          <p className="text-sm text-caution-400">
            {count === 1
              ? 'The videos of this stream are still being checked. Try again in a moment.'
              : 'The videos of some of these streams are still being checked. Try again in a moment.'}
          </p>
        )}
        {archivableCount === 0 && checkingCount === 0 && (
          <p className="text-sm text-caution-400">
            {count === 1
              ? 'This stream has no recording to archive. It can still be marked as archived.'
              : 'None of these streams has a recording to archive. They can still be marked as archived.'}
          </p>
        )}
        {leftOut > 0 && (
          <p className="text-xs text-secondary">
            {leftOut === 1
              ? 'One selected stream is left out, because it is archived already or has not aired yet.'
              : `${leftOut} selected streams are left out, because they are archived already or have not aired yet.`}
          </p>
        )}
        {isDumpMode && (
          <p className="text-xs text-secondary italic">
            In dump-folder mode, archived files are converted in place — they replace the originals in the same folder.
          </p>
        )}
        {loading ? (
          <div className="flex items-center gap-2 text-secondary text-sm"><Loader2 size={14} className="animate-spin" /> Loading presets…</div>
        ) : loadError ? (
          <p className="text-sm text-danger-400">Couldn’t load the preset list. Close this dialog and try again.</p>
        ) : presets.length === 0 ? (
          <p className="text-sm text-caution-600">No presets found. Configure your presets directory in Settings first.</p>
        ) : (
          <Select
            value={selected}
            onChange={e => setSelected(e.target.value)}
            options={presets.map(p => ({ value: p.id, label: p.name }))}
            aria-label="Preset"
          />
        )}
        {selected !== defaultPresetId && (
          <Checkbox checked={setAsDefault} onChange={setSetAsDefault} label="Save as default archive preset" />
        )}
        <p className="text-xs text-secondary italic leading-relaxed">
          Test your preset on a few video files in the Converter page first to verify the output quality before archiving in bulk.
        </p>
      </div>
    </Modal>
  )
}
