import { useState, useEffect } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import type { ConversionPreset } from '../../types'
import { useStore } from '../../hooks/useStore'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Checkbox } from '../ui/Checkbox'

interface PresetPickerProps {
  onPick: (preset: ConversionPreset, setAsDefault: boolean) => void
  onClose: () => void
  isDumpMode: boolean
  /** Pre-select this preset on open. When provided, the modal acts as a
   *  "confirm or override" step rather than a first-time picker, so the
   *  "save as default" checkbox starts unchecked. */
  defaultPresetId?: string
  /** Number of streams about to be archived — for the modal copy. */
  selectionCount: number
}

export function PresetPickerModal({ onPick, onClose, isDumpMode, defaultPresetId, selectionCount }: PresetPickerProps) {
  const [presets, setPresets] = useState<ConversionPreset[]>([])
  const [selected, setSelected] = useState<string>('')
  // When there's an existing default the user is overriding for one run, don't
  // try to overwrite their saved default unless they explicitly opt in.
  const [setAsDefault, setSetAsDefault] = useState(!defaultPresetId)
  const [loading, setLoading] = useState(true)
  const isOverride = !!defaultPresetId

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

  if (noticeStep) {
    return (
      <Modal
        isOpen
        onClose={onClose}
        title="Before your first archive"
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={acknowledgeNotice}>Continue</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm leading-relaxed">
          <p className="text-gray-200">
            Archiving replaces the original recording with a smaller, lower quality version. The original is not kept, and this cannot be undone.
          </p>
          <p className="text-gray-400">Test the preset on one recording first:</p>
          <ol className="list-decimal pl-5 flex flex-col gap-1.5 text-gray-400">
            <li>Use <strong className="text-gray-300">Convert</strong> on a stream, or add a recording on the Converter page. Choose the archive preset, keep the output next to the original and start it. This writes a new file beside the original; nothing is replaced.</li>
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
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={confirm} disabled={!selected || loading}>
            Archive {selectionCount} {selectionCount === 1 ? 'stream' : 'streams'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-gray-400">
          {isOverride
            ? 'Confirm the preset to use, or pick a different one for this run.'
            : 'No default archive preset is set. Choose which converter preset to use for compression.'}
        </p>
        {isDumpMode && (
          <p className="text-xs text-gray-400 italic">
            In dump-folder mode, archived files are converted in place — they replace the originals in the same folder.
          </p>
        )}
        {loading ? (
          <div className="flex items-center gap-2 text-gray-400 text-sm"><Loader2 size={14} className="animate-spin" /> Loading presets…</div>
        ) : loadError ? (
          <p className="text-sm text-red-400">Couldn’t load the preset list. Close this dialog and try again.</p>
        ) : presets.length === 0 ? (
          <p className="text-sm text-yellow-600">No presets found. Configure your presets directory in Settings first.</p>
        ) : (
          <div className="relative">
            <select
              value={selected}
              onChange={e => setSelected(e.target.value)}
              className="w-full appearance-none bg-navy-900 border border-white/10 text-gray-200 text-sm rounded-lg px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
            >
              {presets.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        )}
        {selected !== defaultPresetId && (
          <Checkbox checked={setAsDefault} onChange={setSetAsDefault} label="Save as default archive preset" />
        )}
        <p className="text-xs text-gray-400 italic leading-relaxed">
          Test your preset on a few video files in the Converter page first to verify the output quality before archiving in bulk.
        </p>
      </div>
    </Modal>
  )
}
