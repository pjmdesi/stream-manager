import React, { useState, useEffect } from 'react'
import { Plus, Trash2, FolderOpen, CheckCircle, AlertCircle, Clock, Ban, X } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import type { WatchRule, WatchEvent, ConversionPreset } from '../../types'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Input, Select } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Tooltip } from '../ui/Tooltip'
import { useWatcher } from '../../context/WatcherContext'
import { useStore } from '../../hooks/useStore'

function RuleModal({
  rule,
  onClose,
  onSave,
}: {
  rule: WatchRule | null
  onClose: () => void
  onSave: (r: WatchRule) => void
}) {
  const { config } = useStore()
  const [name, setName] = useState(rule?.name || '')
  // A new rule starts on the Default Watch Directory from Settings; an
  // existing rule keeps its own folder. (The setting had no reader at all
  // until 2026-10-05, found by the APP-41 config-key scan.)
  const [watchPath, setWatchPath] = useState(rule?.watchPath || (rule ? '' : config.defaultWatchDir) || '')
  const [pattern, setPattern] = useState(rule?.pattern || '*.mkv')
  const [action, setAction] = useState<WatchRule['action']>(rule?.action || 'move')
  const [destinationMode, setDestinationMode] = useState<'static' | 'auto' | 'next-to-original'>(rule?.destinationMode || 'static')
  const [destination, setDestination] = useState(rule?.destination || '')
  const [autoMatchDate, setAutoMatchDate] = useState(rule?.autoMatchDate ?? true)
  const [namePattern, setNamePattern] = useState(rule?.namePattern || '')
  const [onlyNewFiles, setOnlyNewFiles] = useState(rule?.onlyNewFiles ?? false)
  const [conversionPresetId, setConversionPresetId] = useState(rule?.conversionPresetId || '')
  const [startImmediately, setStartImmediately] = useState(rule?.startImmediately ?? false)
  const [presets, setPresets] = useState<ConversionPreset[]>([])

  useEffect(() => {
    Promise.all([window.api.getBuiltinPresets(), window.api.getImportedPresets()])
      .then(([builtin, imported]) => setPresets([...builtin, ...imported]))
      .catch(() => {})
  }, [])

  const pickDir = async (current: string, setter: (v: string) => void) => {
    const dir = await window.api.openDirectoryDialog({ defaultPath: current || undefined })
    if (dir) setter(dir)
  }

  const save = () => {
    onSave({
      id: rule?.id || uuidv4(),
      enabled: rule?.enabled ?? true,
      name: name.trim() || undefined,
      watchPath,
      pattern,
      action,
      destinationMode: action !== 'rename' ? destinationMode : undefined,
      destination: action !== 'rename' && destinationMode === 'static' ? destination : undefined,
      autoMatchDate: action !== 'rename' && destinationMode === 'auto' ? autoMatchDate : undefined,
      namePattern: namePattern || undefined,
      onlyNewFiles: onlyNewFiles || undefined,
      conversionPresetId: action === 'convert' ? (conversionPresetId || undefined) : undefined,
      startImmediately: action === 'convert' ? startImmediately : undefined,
    })
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={rule ? 'Edit Rule' : 'New Rule'}
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>Save</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label="Name (optional)"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. Archive Barotrauma streams"
          hint="Helps tell similar rules apart in the list"
        />
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-label">Watch Path</label>
          <div className="flex gap-2">
            <input
              className="flex-1 bg-field border border-line text-primary text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              value={watchPath}
              onChange={e => setWatchPath(e.target.value)}
              placeholder="Folder to watch…"
            />
            <Button variant="secondary" size="sm" icon={<FolderOpen size={14} />} onClick={() => pickDir(watchPath, setWatchPath)}>
              Browse
            </Button>
          </div>
        </div>

        <Input
          label="File Pattern"
          value={pattern}
          onChange={e => setPattern(e.target.value)}
          placeholder="*.mkv"
          hint="Glob pattern, e.g. *.mkv, stream_*.mp4"
        />

        <Select
          label="Action"
          value={action}
          onChange={e => setAction(e.target.value as WatchRule['action'])}
          options={[
            { value: 'move', label: 'Move' },
            { value: 'copy', label: 'Copy' },
            { value: 'rename', label: 'Rename only' },
            { value: 'convert', label: 'Convert (send to converter)' },
          ]}
        />

        {action === 'convert' && (
          <div className="flex flex-col gap-3">
            <Select
              label="Conversion Preset"
              value={conversionPresetId}
              onChange={e => setConversionPresetId(e.target.value)}
              options={[
                { value: '', label: 'Select a preset…' },
                ...presets.map(p => ({ value: p.id, label: p.name })),
              ]}
            />
            <Checkbox
              checked={startImmediately}
              onChange={setStartImmediately}
              label="Start conversion immediately"
            />
            {startImmediately ? (
              <div className="flex items-start gap-2 pl-6 -mt-2 text-xs text-caution-500/90">
                <AlertCircle size={12} className="shrink-0 mt-0.5" />
                <span>Encoding is CPU/GPU-intensive. Make sure this rule only matches files you actually want to convert right away.</span>
              </div>
            ) : (
              <p className="text-xs text-secondary pl-6 -mt-2">
                Matched files are added to the converter queue. Start them manually from the Converter page.
              </p>
            )}
          </div>
        )}

        {action !== 'rename' && (
          <div className="flex flex-col gap-3">
            <Select
              label="Destination"
              value={destinationMode}
              onChange={e => setDestinationMode(e.target.value as 'static' | 'auto' | 'next-to-original')}
              options={[
                { value: 'auto', label: 'Automatically detect location' },
                { value: 'static', label: 'Static location' },
                { value: 'next-to-original', label: 'Next to original' },
              ]}
            />

            {destinationMode === 'static' && (
              <div className="flex gap-2">
                <input
                  className="flex-1 bg-field border border-line text-primary text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
                  value={destination}
                  onChange={e => setDestination(e.target.value)}
                  placeholder="Destination folder…"
                />
                <Button variant="secondary" size="sm" icon={<FolderOpen size={14} />} onClick={() => pickDir(destination, setDestination)}>
                  Browse
                </Button>
              </div>
            )}

            {destinationMode === 'auto' && (
              <div className="flex flex-col gap-2 pl-1">
                <Checkbox checked={autoMatchDate} onChange={setAutoMatchDate} label="Match date in filename" />
                {autoMatchDate && (
                  <p className="text-xs text-secondary pl-6">
                    Looks for a <span className="font-mono text-secondary">YYYY-MM-DD</span> date in the filename and moves the file to the matching stream folder. The watcher will wait for the recording to finish writing before moving.
                  </p>
                )}
              </div>
            )}

            {destinationMode === 'next-to-original' && (
              <p className="text-xs text-secondary pl-1">
                The output file is placed next to the original in the same folder.
              </p>
            )}
          </div>
        )}

        <Input
          label="Rename Pattern (optional)"
          value={namePattern}
          onChange={e => setNamePattern(e.target.value)}
          placeholder="{date}_{name}.{ext}"
          hint="Variables: {name} {ext} {date} {year} {month} {day} {time}"
        />

        <div className="border-t border-line-soft pt-4 flex flex-col gap-1.5">
          <Checkbox checked={onlyNewFiles} onChange={setOnlyNewFiles} label="Only apply to new files" />
          {onlyNewFiles && (
            <p className="text-xs text-secondary pl-6">The rule will only apply to files created when the watcher is active.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}

function EventBadge({ status }: { status: WatchEvent['status'] }) {
  return (
    <div className="w-3 h-3 shrink-0 flex items-center justify-center mt-0.5">
      {status === 'applied'                      && <CheckCircle size={12} className="text-success-400" />}
      {status === 'error'                        && <AlertCircle size={12} className="text-danger-400" />}
      {status === 'cancelled'                    && <Ban size={12} className="text-muted" />}
      {(status === 'matched' || status === 'waiting') && <Clock size={12} className="text-caution-500" />}
    </div>
  )
}

export function RulesPage() {
  const { rules, running, events, saveRules, toggleRule } = useWatcher()
  const [editing, setEditing] = useState<WatchRule | null>(null)
  const [showEdit, setShowEdit] = useState(false)
  const [autoStart, setAutoStart] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    window.api.getConfig().then(c => setAutoStart(c.autoStartWatcher))
  }, [])

  const toggleAutoStart = async (value: boolean) => {
    setAutoStart(value)
    await window.api.setConfig({ autoStartWatcher: value })
  }

  const confirmDelete = (id: string) => setConfirmDeleteId(id)

  const deleteRule = async () => {
    if (!confirmDeleteId) return
    await saveRules(rules.filter(r => r.id !== confirmDeleteId))
    setConfirmDeleteId(null)
  }

  const handleSave = async (rule: WatchRule) => {
    const exists = rules.find(r => r.id === rule.id)
    const updated = exists ? rules.map(r => r.id === rule.id ? rule : r) : [...rules, rule]
    await saveRules(updated)
    setShowEdit(false)
    setEditing(null)
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left column: header + rules list. The right sidebar spans full height
          (matching the rest of the app); the header sits over the content only. */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
      <div className="@container flex items-center justify-between gap-3 px-6 py-4 border-b border-line-soft shrink-0">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">Auto-Rules</h1>
          <p className="text-xs text-secondary mt-0.5 truncate">Watch folders and automatically move, copy, or rename files</p>
        </div>
        <Checkbox checked={autoStart} onChange={toggleAutoStart} label="Start on launch" className="whitespace-nowrap shrink-0" />
        <Button
          variant="primary"
          size="sm"
          icon={<Plus size={14} />}
          collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
          onClick={() => { setEditing(null); setShowEdit(true) }}
        >
          Add Rule
        </Button>
      </div>

        {/* Rules list */}
        <div className="flex-1 overflow-hidden pr-2"><div className="h-full overflow-y-auto p-4 flex flex-col gap-2">
          {rules.length === 0 && (
            <div className="text-center text-secondary py-16">No rules yet. Add one to start automating.</div>
          )}
          {rules.map(rule => (
            <div
              key={rule.id}
              className={`bg-card border rounded-lg p-4 flex items-center gap-3 ${rule.enabled ? 'border-line-soft' : 'border-line-soft opacity-50'}`}
            >
              <Checkbox checked={rule.enabled} onChange={() => toggleRule(rule.id)} />
              <div className="flex-1 min-w-0">
                {rule.name && (
                  <div className="text-sm font-medium text-primary truncate mb-1">{rule.name}</div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-mono text-label truncate">{rule.watchPath}</span>
                  <span className="text-xs bg-surface-600 text-accent-300 px-2 py-0.5 rounded">{rule.pattern}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${
                    rule.action === 'move' ? 'bg-info-900/30 text-info-300' :
                    rule.action === 'copy' ? 'bg-success-900/30 text-success-300' :
                    rule.action === 'convert' ? 'bg-accent-900/30 text-accent-300' :
                    'bg-caution-900/30 text-caution-300'
                  }`}>{rule.action}</span>
                </div>
                {rule.destinationMode === 'auto' ? (
                  <div className="text-xs text-secondary mt-1">
                    → <span className="text-accent-400">auto</span>
                    {rule.autoMatchDate && <span className="text-secondary"> · match date in filename</span>}
                  </div>
                ) : rule.destinationMode === 'next-to-original' ? (
                  <div className="text-xs text-secondary mt-1">→ <span className="text-accent-400">next to original</span></div>
                ) : rule.destination ? (
                  <div className="text-xs text-secondary mt-1 truncate">→ {rule.destination}</div>
                ) : null}
                {rule.namePattern && (
                  <div className="text-xs text-secondary mt-0.5">rename: {rule.namePattern}</div>
                )}
              </div>
              <div className="flex gap-1 shrink-0">
                <Button variant="ghost" size="sm" onClick={() => { setEditing(rule); setShowEdit(true) }}>
                  Edit
                </Button>
                <Button variant="danger" size="sm" icon={<Trash2 size={12} />} onClick={() => confirmDelete(rule.id)} />
              </div>
            </div>
          ))}
        </div></div>
      </div>

        {/* Event log — full-height sidebar on the right */}
        <div className="w-72 bg-sidebar border-l border-line-soft flex flex-col shrink-0">
          <div className="px-4 py-3 border-b border-line-soft flex items-center justify-between">
            <h3 className="text-xs font-semibold text-secondary uppercase tracking-wider">Activity</h3>
            {running && (
              <span className="flex items-center gap-1 text-xs text-success-400">
                <span className="w-1.5 h-1.5 rounded-full bg-success-400 animate-pulse" />
                Live
              </span>
            )}
          </div>
          <div className="flex-1 overflow-hidden pr-2"><div className="h-full overflow-y-auto">
            {events.length === 0 && (
              <div className="text-center text-xs text-secondary py-8">No events yet</div>
            )}
            {events.map((ev) => (
              <div key={ev.id} className="px-3 py-2 border-b border-line-soft flex items-start gap-2">
                <EventBadge status={ev.status} />
                <div className="min-w-0 w-full">
                  <div className="text-xs text-label truncate">{ev.filePath.split(/[\\/]/).pop()}</div>
                  <div className="text-xs text-secondary">{ev.action} · {new Date(ev.timestamp).toLocaleTimeString()}</div>
                  {ev.progress !== undefined && ev.status !== 'applied' && ev.status !== 'error' && ev.status !== 'cancelled' && (
                    <div className="mt-1">
                      <div className="w-full h-1 bg-fill rounded-full overflow-hidden">
                        <div
                          className="h-full bg-accent-500 rounded-full transition-all duration-200"
                          style={{ width: `${ev.progress}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-secondary mt-0.5">{ev.progress}%</div>
                    </div>
                  )}
                  {ev.status === 'waiting' && ev.progress === undefined && (
                    <div className="text-xs text-caution-600">
                      File busy — retrying every 30s
                      {ev.lastChecked && <span> · last checked {new Date(ev.lastChecked).toLocaleTimeString()}</span>}
                    </div>
                  )}
                  {ev.status === 'cancelled' && (
                    <div className="text-xs text-muted">Cancelled — partial file removed, original untouched</div>
                  )}
                  {ev.status === 'error' && ev.error && (
                    <div className="text-xs text-danger-400 break-words whitespace-pre-wrap">{ev.error}</div>
                  )}
                </div>
                {/* Cancel: only for in-progress transfers and busy-waits. Convert
                    rows are converter jobs — they cancel from the Converter page. */}
                {ev.action !== 'convert' &&
                  (ev.status === 'waiting' || (ev.status === 'matched' && ev.progress !== undefined && ev.progress < 100)) && (
                  <Tooltip content="Cancel — removes the partial destination file; the original stays in place" triggerClassName="shrink-0">
                    <button
                      type="button"
                      onClick={() => { void window.api.cancelWatcherEvent(ev.id) }}
                      className="p-1 rounded text-secondary hover:text-danger-400 hover:bg-hover transition-colors"
                    >
                      <X size={12} />
                    </button>
                  </Tooltip>
                )}
              </div>
            ))}
          </div></div>
        </div>

      {showEdit && (
        <RuleModal
          rule={editing as WatchRule | null}
          onClose={() => { setShowEdit(false); setEditing(null) }}
          onSave={handleSave}
        />
      )}

      {confirmDeleteId && (
        <Modal
          isOpen
          onClose={() => setConfirmDeleteId(null)}
          title="Delete rule?"
          width="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
              <Button variant="danger" onClick={deleteRule}>Delete</Button>
            </>
          }
        >
          <p className="text-sm text-secondary">This rule will be permanently removed. Any files already moved by this rule will not be affected.</p>
        </Modal>
      )}
    </div>
  )
}
