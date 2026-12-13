import { Fragment, useState } from 'react'
import {
  Plus, Trash2, Save, Pencil, Info, AlertTriangle, CheckCircle2, XCircle, ImageOff, Film, FolderOpen, Download, Radio,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { Card, CardHeader } from '../ui/Card'
import { Input, Textarea, Select, NumberInput } from '../ui/Input'
import { Checkbox } from '../ui/Checkbox'
import { TogglePill } from '../ui/TogglePill'
import { Slider } from '../ui/Slider'
import { DatePicker } from '../ui/DatePicker'
import { ColorAlphaField } from '../ui/ColorField'
import { GradientSpine } from '../ui/GradientSpine'
import { TopicSelect } from '../ui/TopicSelect'
import { FileDropZone } from '../ui/FileDropZone'
import { Modal } from '../ui/Modal'
import { Tooltip } from '../ui/Tooltip'
import { TruncatedText } from '../ui/TruncatedText'
import { PathList } from '../ui/PathList'
import { RecentRow } from '../ui/RecentRow'
import { RecycleBinNote } from '../ui/RecycleBinNote'
import { TagComboBox } from '../ui/TagComboBox'
import { GroupIcon } from '../ui/GroupIcon'
import { Youtube, Twitch, Claude } from '../ui/BrandIcons'
import { rowActionClass, type RowActionTone } from '../ui/rowAction'
import { DisplayTagChip } from '../streams/DisplayTagChip'
import { ClampedComment } from '../streams/ClampedComment'
import { SaveAsTemplateButton } from '../streams/SaveAsTemplateButton'
import { TAG_COLORS, TAG_TEXTURES, getTagTextureStyle, DEFAULT_TAG_COLOR } from '../../constants/tagColors'
import { TagColorSwatches } from '../ui/TagColorSwatches'

// The Elements page (Dev Tools): every reusable piece of the UI on one page,
// with fixed sample content, so a theme can be judged against all of them at
// once. It shows the real shared components, so it cannot drift from them.
// Markup that lives inside a page (stream rows, the player timeline) is not
// repeated here; those are checked on their own pages. Nothing on this page
// reads or writes the library or the settings.

// Class names are written out in full: Tailwind only keeps classes it can
// find as literal text.
const SURFACES: { name: string; cls: string; note: string }[] = [
  { name: 'page', cls: 'bg-page', note: 'the main background' },
  { name: 'sidebar', cls: 'bg-sidebar', note: 'nav, bars, side panels' },
  { name: 'panel', cls: 'bg-panel', note: 'modals, menus, popovers' },
  { name: 'card', cls: 'bg-card', note: 'boxes on a page' },
  { name: 'field', cls: 'bg-field', note: 'inputs and controls like them' },
  { name: 'well', cls: 'bg-well', note: 'inset boxes' },
  { name: 'tray', cls: 'bg-tray', note: 'around a group of small buttons' },
  { name: 'fill', cls: 'bg-fill', note: 'see-through, on top of another surface' },
]

const GRAYS: { cls: string; label: string }[] = [
  { cls: 'text-strong', label: 'strong: strongest text' },
  { cls: 'text-gray-100', label: 'gray-100: strong' },
  { cls: 'text-gray-200', label: 'gray-200: primary' },
  { cls: 'text-gray-300', label: 'gray-300: labels' },
  { cls: 'text-gray-400', label: 'gray-400: secondary' },
  { cls: 'text-gray-500', label: 'gray-500: muted' },
  { cls: 'text-gray-600', label: 'gray-600: faint' },
]

const ACCENT_TEXT: { cls: string; label: string }[] = [
  { cls: 'text-accent-200', label: 'accent-200' },
  { cls: 'text-accent-300', label: 'accent-300' },
  { cls: 'text-accent-400', label: 'accent-400' },
]

const STATUS_TEXT: { cls: string; label: string }[] = [
  { cls: 'text-danger-400', label: 'danger-400: errors, live' },
  { cls: 'text-caution-300', label: 'caution-300: warning' },
  { cls: 'text-caution-400', label: 'caution-400: paused' },
  { cls: 'text-success-400', label: 'success-400: done, connected' },
  { cls: 'text-info-300', label: 'info-300: tools and notes' },
  { cls: 'text-cloud-300', label: 'cloud-300: cloud download' },
  { cls: 'text-upcoming-400', label: 'upcoming-400: scheduled' },
  { cls: 'text-changed-300', label: 'changed-300: changed on YouTube' },
  { cls: 'text-defaults-400', label: 'defaults-400: stars' },
  { cls: 'text-misc-300', label: 'misc-300: offload' },
]

const BORDERS: { cls: string; label: string }[] = [
  { cls: 'border-line-soft', label: 'line-soft: quiet borders, dividers' },
  { cls: 'border-line', label: 'line: standard' },
  { cls: 'border-line-strong', label: 'line-strong: emphasis, hover' },
  { cls: 'border-accent-500/50', label: 'accent-500/50: focus, selected' },
]

const NOTES: { cls: string; icon: React.ReactNode; text: string }[] = [
  { cls: 'text-danger-300 bg-danger-500/10 border-danger-500/30', icon: <XCircle size={14} className="shrink-0 mt-0.5" />, text: 'Danger: something failed and needs attention.' },
  { cls: 'text-caution-300 bg-caution-500/10 border-caution-500/30', icon: <AlertTriangle size={14} className="shrink-0 mt-0.5" />, text: 'Warning: this can be done, with a catch.' },
  { cls: 'text-success-300 bg-success-500/10 border-success-500/30', icon: <CheckCircle2 size={14} className="shrink-0 mt-0.5" />, text: 'Success: the work finished.' },
  { cls: 'text-info-300 bg-info-500/10 border-info-500/30', icon: <Info size={14} className="shrink-0 mt-0.5" />, text: 'Info: something worth knowing.' },
]

const ROW_TONES: RowActionTone[] = ['gray', 'accent', 'blue', 'green', 'yellow', 'red', 'pink', 'cyan']
const BUTTON_VARIANTS = ['primary', 'secondary', 'ghost', 'danger', 'success'] as const
const BUTTON_SIZES = ['sm', 'md', 'lg'] as const

// The two button looks on trial (APP-14): every color a button could take,
// the accent first, then the color ramps.
const LOOK_RAMPS = ['accent', 'danger', 'caution', 'success', 'info', 'cloud', 'upcoming', 'changed', 'defaults', 'misc'] as const
const SOLID_SHADES = ['400', '500', '600', '700', '800'].map(shade => ({ value: shade, label: shade }))

/** One ramp's colors for Button's two looks, as the --btn-* variables of
 *  index.css. Solid is filled with the chosen shade; Glass takes the shades
 *  the Danger and Success buttons have today. */
function lookColors(ramp: string, solidShade: string): React.CSSProperties {
  return {
    '--btn-fill': `var(--c-${ramp}-${solidShade})`,
    '--btn-wash': `var(--c-${ramp}-900)`,
    '--btn-line': `var(--c-${ramp}-800)`,
    '--btn-ink': `var(--c-${ramp}-400)`,
    '--btn-tone': `var(--c-${ramp}-500)`,
  } as React.CSSProperties
}

const SAMPLE_TOPICS = ['Hollow Knight', 'Celeste', 'Factorio', 'Outer Wilds']
const SAMPLE_TAG_COLORS: Record<string, string> = { 'Hollow Knight': 'blue', Celeste: 'pink', Factorio: 'orange', 'Outer Wilds': 'teal' }
const SAMPLE_TAG_TEXTURES: Record<string, string> = { 'Hollow Knight': 'solid', Celeste: 'diagonal', Factorio: 'dots', 'Outer Wilds': 'crosshatch' }
const LONG_TEXT = 'A long line of sample text that does not fit in the space it is given, so it has to be cut off somewhere and show the rest another way.'

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-300 border-b border-line-soft pb-2">{title}</h2>
      {children}
    </section>
  )
}

/** One specimen with a small caption above it. */
function Spec({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <span className="text-[10px] uppercase tracking-wider text-gray-500">{label}</span>
      {children}
    </div>
  )
}

export function ElementsPage() {
  const [text, setText] = useState('Some text')
  const [area, setArea] = useState('A text area\nwith two lines')
  const [choice, setChoice] = useState('b')
  const [num, setNum] = useState(42)
  const [date, setDate] = useState('2026-12-12')
  const [tagColor, setTagColor] = useState(DEFAULT_TAG_COLOR)
  const [color, setColor] = useState('#8fa2bcb3')
  const [plain, setPlain] = useState('#44566f')
  const [spineTop, setSpineTop] = useState('#f59e0b')
  const [spineEnd, setSpineEnd] = useState('#6366f1')
  const [topic, setTopic] = useState(SAMPLE_TOPICS[0])
  const [checks, setChecks] = useState({ a: true, b: false })
  const [pill, setPill] = useState(true)
  const [slide, setSlide] = useState(40)
  const [tags, setTags] = useState(['Hollow Knight', 'Celeste'])
  const [modal, setModal] = useState(false)
  const [solidShade, setSolidShade] = useState('600')
  const [flip, setFlip] = useState(0.7)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft shrink-0">
        <div>
          <h1 className="text-lg font-semibold">Elements</h1>
          <p className="text-xs text-gray-400 mt-0.5">Every reusable piece of the UI, with sample content. Nothing here touches your library.</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-8">
        <Group title="Surfaces">
          <div className="grid grid-cols-2 wide:grid-cols-4 gap-3">
            {SURFACES.map(s => (
              <div key={s.name} className={`${s.cls} border border-line rounded-lg px-3 py-3 flex flex-col gap-0.5`}>
                <span className="text-sm font-medium text-gray-200">{s.name}</span>
                <span className="text-xs text-gray-400">{s.note}</span>
              </div>
            ))}
          </div>
          <Spec label="Card, with a header, holding a well and a field">
            <Card className="max-w-xl">
              <CardHeader className="flex items-center gap-2">
                <Radio size={14} className="text-accent-400 shrink-0" />
                <span className="text-xs font-medium text-gray-400">A card title</span>
              </CardHeader>
              <div className="px-4 py-4 flex flex-col gap-4">
                <div className="bg-well border border-line-soft rounded-lg px-3 py-2 text-xs text-gray-400">A well inside the card</div>
                <Input value={text} onChange={e => setText(e.target.value)} placeholder="A field inside the card" />
              </div>
            </Card>
          </Spec>
        </Group>

        <Group title="Text">
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-6">
            <Spec label="Gray ramp">
              {GRAYS.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
            </Spec>
            <Spec label="Accent and status">
              {ACCENT_TEXT.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
              {STATUS_TEXT.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
            </Spec>
            <Spec label="Sizes">
              <span className="text-lg font-semibold text-gray-200">Page title, text-lg</span>
              <span className="text-base text-gray-200">Body, text-base</span>
              <span className="text-sm text-gray-200">Body, text-sm</span>
              <span className="text-xs text-gray-400">Help text, text-xs</span>
              <span className="text-[11px] text-gray-400">Fine print, 11px</span>
              <span className="text-sm font-mono text-gray-200">Mono 0123456789</span>
            </Spec>
          </div>
        </Group>

        <Group title="Borders">
          <div className="grid grid-cols-2 wide:grid-cols-4 gap-3">
            {BORDERS.map(b => (
              <div key={b.cls} className={`border ${b.cls} rounded-lg px-3 py-3 text-xs text-gray-400`}>{b.label}</div>
            ))}
          </div>
        </Group>

        <Group title="Buttons">
          {BUTTON_SIZES.map(size => (
            <div key={size} className="flex flex-wrap items-center gap-2">
              <span className="w-8 text-[10px] uppercase tracking-wider text-gray-500">{size}</span>
              {BUTTON_VARIANTS.map(variant => <Button key={variant} variant={variant} size={size}>{variant}</Button>)}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-8 text-[10px] uppercase tracking-wider text-gray-500">more</span>
            <Button variant="primary" size="sm" icon={<Plus size={14} />}>With icon</Button>
            <Button variant="secondary" size="sm" icon={<Save size={14} />} loading>Loading</Button>
            <Button variant="primary" size="sm" disabled>Disabled</Button>
            <Button variant="secondary" size="sm" disabled>Disabled</Button>
            <Button variant="ghost" size="icon-sm" icon={<Pencil size={14} />} aria-label="Icon only" />
            <Button variant="danger" size="icon-sm" icon={<Trash2 size={14} />} aria-label="Icon only, danger" />
          </div>
          <Spec label="Looks, on trial: every color as a Solid and as a Glass button">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div className="w-32">
                <Select label="Solid fill, shade" value={solidShade} onChange={e => setSolidShade(e.target.value)} options={SOLID_SHADES} />
              </div>
              <div className="flex flex-col gap-2 w-64">
                <span className="text-xs text-gray-400">Dark text and a darker hover above lightness <span className="font-mono text-gray-200">{flip.toFixed(2)}</span></span>
                <Slider value={flip} min={0.4} max={0.9} step={0.01} onChange={setFlip} />
              </div>
            </div>
            <div
              className="grid grid-cols-[auto_auto_auto_auto_auto] w-max items-center gap-x-4 gap-y-3 mt-2"
              style={{ '--btn-flip': flip } as React.CSSProperties}
            >
              <span />
              <span className="text-[10px] uppercase tracking-wider text-gray-500">Solid</span>
              <span className="text-[10px] uppercase tracking-wider text-gray-500">Glass</span>
              <span className="text-[10px] uppercase tracking-wider text-gray-500">Solid, disabled</span>
              <span className="text-[10px] uppercase tracking-wider text-gray-500">Glass, disabled</span>
              {LOOK_RAMPS.map(ramp => (
                <Fragment key={ramp}>
                  <span className="text-xs text-gray-400">{ramp}</span>
                  <Button look="solid" size="sm" icon={<Save size={14} />} style={lookColors(ramp, solidShade)}>Save changes</Button>
                  <Button look="glass" size="sm" icon={<Save size={14} />} style={lookColors(ramp, solidShade)}>Save changes</Button>
                  <Button look="solid" size="sm" style={lookColors(ramp, solidShade)} disabled>Disabled</Button>
                  <Button look="glass" size="sm" style={lookColors(ramp, solidShade)} disabled>Disabled</Button>
                </Fragment>
              ))}
            </div>
          </Spec>
          <Spec label="Row actions (hover for the tone)">
            <div className="flex flex-wrap items-center gap-1">
              {ROW_TONES.map(tone => (
                <button key={tone} type="button" className={rowActionClass(tone)}><FolderOpen size={12} />{tone}</button>
              ))}
              <button type="button" className={rowActionClass('gray', 'sm')}><Download size={11} />small</button>
              <button type="button" className={rowActionClass('gray')} disabled><Download size={12} />disabled</button>
            </div>
          </Spec>
        </Group>

        <Group title="Fields">
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-x-6 gap-y-4">
            <Input label="Input" value={text} onChange={e => setText(e.target.value)} hint="A hint under the field" />
            <Input label="Empty, with placeholder" value="" onChange={() => {}} placeholder="Placeholder text" />
            <Input label="With an error" value="Not valid" onChange={() => {}} error="This value is not accepted" />
            <Input label="Disabled" value="Cannot be edited" onChange={() => {}} disabled />
            <Select label="Select" value={choice} onChange={e => setChoice(e.target.value)} options={[{ value: 'a', label: 'First option' }, { value: 'b', label: 'Second option' }, { value: 'c', label: 'Third option' }]} />
            <Spec label="Number input">
              <NumberInput value={num} onChange={setNum} min={0} max={100} className="w-28" aria-label="Sample number" />
            </Spec>
            <Textarea label="Text area" value={area} onChange={e => setArea(e.target.value)} rows={3} />
            <Spec label="Date picker (the calendar with its field, as dialogs show it)">
              <DatePicker inline value={date} onChange={setDate} />
            </Spec>
            <Spec label="Topic select">
              <TopicSelect topics={SAMPLE_TOPICS} value={topic} onChange={setTopic} aria-label="Sample topic" />
            </Spec>
            <Spec label="Color field, with opacity">
              <ColorAlphaField value={color} fallback="#8fa2bc" onChange={setColor} showHex />
            </Spec>
            <Spec label="Color field, color only">
              <ColorAlphaField value={plain} fallback="#44566f" onChange={setPlain} showHex showAlpha={false} />
            </Spec>
            <Spec label="Gradient spine (here without its click and drag)">
              <div className="flex">
                <GradientSpine
                  tooltip="A gradient from its first color to its last"
                  triggerClassName="w-2 shrink-0 self-stretch flex"
                  barClassName="w-full border border-line-strong rounded-sm"
                  barStyle={{ backgroundImage: `linear-gradient(180deg in oklch, ${spineTop} 0%, ${spineEnd} 100%)` }}
                  stops={[{ key: 'top', pos: 0, row: 0 }, { key: 'end', pos: 1, row: 1 }]}
                  marks={[0.25, 0.5, 0.75]}
                />
                <div className="flex flex-col gap-1.5 flex-1 min-w-0 ps-1">
                  <ColorAlphaField value={spineTop} fallback="#f59e0b" onChange={setSpineTop} showHex showAlpha={false} />
                  <ColorAlphaField value={spineEnd} fallback="#6366f1" onChange={setSpineEnd} showHex showAlpha={false} />
                </div>
              </div>
            </Spec>
            <Spec label="Tag combo box">
              <TagComboBox values={tags} onChange={setTags} allOptions={SAMPLE_TOPICS} tagColors={SAMPLE_TAG_COLORS} tagTextures={SAMPLE_TAG_TEXTURES} />
            </Spec>
          </div>
          <Spec label="File drop zone" className="max-w-xl">
            <FileDropZone onFiles={() => {}} label="Drop files here or click to browse" compact />
          </Spec>
        </Group>

        <Group title="Toggles">
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-6">
            <Spec label="Checkbox">
              <Checkbox checked={checks.a} onChange={v => setChecks(c => ({ ...c, a: v }))} label="Checked" />
              <Checkbox checked={checks.b} onChange={v => setChecks(c => ({ ...c, b: v }))} label="Unchecked" />
              <Checkbox checked onChange={() => {}} label="Disabled" disabled />
              <div className="flex items-center gap-4">
                <Checkbox checked onChange={() => {}} color="red" label="red" size="sm" />
                <Checkbox checked onChange={() => {}} color="green" label="green" size="sm" />
                <Checkbox checked onChange={() => {}} color="blue" label="blue" size="sm" />
              </div>
            </Spec>
            <Spec label="Toggle pill">
              <div className="flex items-center gap-2">
                <TogglePill checked={pill} onChange={setPill} tooltip={pill ? 'Click to turn off' : 'Click to turn on'} label="Toggle" />
                <TogglePill checked={false} onChange={() => {}} tooltip="Off" label="Off" />
                <TogglePill checked onChange={() => {}} tooltip="On" label="On" />
              </div>
            </Spec>
            <Spec label="Slider">
              <Slider value={slide} min={0} max={100} onChange={setSlide} />
              <Slider value={70} min={0} max={100} onChange={() => {}} color="blue" />
              <Slider value={25} min={0} max={100} onChange={() => {}} color="green" />
            </Spec>
          </div>
        </Group>

        <Group title="Tag palette">
          <Spec label="The colors a tag, an audio track or a marker can have, as the Player's marker editor lists them">
            <TagColorSwatches currentKey={tagColor} onPick={setTagColor} />
          </Spec>
        </Group>

        <Group title="Tag chips">
          <div className="overflow-x-auto">
            <div className="grid gap-x-2 gap-y-1.5 w-fit" style={{ gridTemplateColumns: `repeat(${TAG_TEXTURES.length}, max-content)` }}>
              {TAG_COLORS.map(c => TAG_TEXTURES.map(t => (
                <DisplayTagChip
                  key={`${c.key}-${t.key}`}
                  text={`${c.label} ${t.label}`}
                  className={`inline-block text-xs leading-tight px-2 py-0.5 rounded-full border truncate max-w-full ${c.chip}`}
                  style={getTagTextureStyle(t.key, c.key)}
                />
              )))}
            </div>
          </div>
        </Group>

        <Group title="Status notes">
          <div className="grid grid-cols-1 wide:grid-cols-2 gap-3">
            {NOTES.map(n => (
              <div key={n.text} className={`flex items-start gap-2 text-xs border rounded-lg px-3 py-2 leading-relaxed ${n.cls}`}>
                {n.icon}
                <span>{n.text}</span>
              </div>
            ))}
          </div>
          <RecycleBinNote total={3} offloaded={1} />
        </Group>

        <Group title="Overlays">
          <div className="flex flex-wrap items-start gap-6">
            <Spec label="Modal">
              <Button variant="secondary" size="sm" onClick={() => setModal(true)}>Open a modal</Button>
            </Spec>
            <Spec label="Tooltip">
              <div className="flex items-center gap-2">
                <Tooltip content="A tooltip above" side="top"><Button variant="ghost" size="sm">top</Button></Tooltip>
                <Tooltip content="A tooltip below" side="bottom"><Button variant="ghost" size="sm">bottom</Button></Tooltip>
                <Tooltip content="A tooltip to the left" side="left"><Button variant="ghost" size="sm">left</Button></Tooltip>
                <Tooltip content="A tooltip to the right" side="right"><Button variant="ghost" size="sm">right</Button></Tooltip>
              </div>
            </Spec>
            <Spec label="Menu (a panel with rows)">
              <div className="bg-panel border border-line rounded-lg shadow-xl py-1 w-56">
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-gray-200 hover:bg-hover transition-colors">A menu row</button>
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs bg-accent-600/25 text-accent-200">The selected row</button>
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-gray-200 hover:bg-hover transition-colors">Another row</button>
                <div className="border-t border-line my-1" />
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-danger-400 hover-layer hover-tone-danger transition-colors">A destructive row</button>
              </div>
            </Spec>
          </div>
        </Group>

        <Group title="Small pieces">
          <div className="grid grid-cols-1 wide:grid-cols-2 gap-6">
            <Spec label="Truncated text (hover for the rest)">
              <div className="max-w-xs"><TruncatedText text={LONG_TEXT} className="truncate text-sm text-gray-200" /></div>
            </Spec>
            <Spec label="Clamped comment (hover for the rest)">
              <div className="max-w-xs text-xs text-gray-400"><ClampedComment text={`${LONG_TEXT} ${LONG_TEXT}`} maxLines={2} /></div>
            </Spec>
            <Spec label="Path list">
              <PathList
                folder="2026-12-12/"
                items={[
                  { key: 'a', label: '2026-12-12 recording.mkv' },
                  { key: 'b', label: '2026-12-12 recording-Clip 1.mkv', to: '2026-12-12 highlight.mkv' },
                  { key: 'c', label: '2026-12-12_sm-thumbnail.png' },
                ]}
              />
            </Spec>
            <Spec label="Recent row">
              <RecentRow
                thumbSrc={null}
                thumbFallback={<ImageOff size={16} className="text-gray-500" />}
                title="A recent item"
                subtitle={<p className="text-[10px] text-gray-400 truncate">2 thumbnails</p>}
                trailing={<span className="text-[11px] text-gray-500 pr-2">12:34</span>}
                onOpen={() => {}}
                onRemove={() => {}}
              />
            </Spec>
            <Spec label="Save as template">
              <SaveAsTemplateButton onSave={() => {}} suggestedName="Sample template" existingNames={['Existing template']} />
            </Spec>
            <Spec label="Icons">
              <div className="flex items-center gap-4 text-gray-300">
                <Youtube size={20} className="text-youtube-400" />
                <Twitch size={20} className="text-twitch-400" />
                <Claude size={20} className="text-claude-500" />
                <GroupIcon name="gamepad-2" size={20} />
                <Film size={20} />
                <Radio size={20} className="text-upcoming-400" />
              </div>
            </Spec>
          </div>
        </Group>
      </div>

      <Modal
        isOpen={modal}
        onClose={() => setModal(false)}
        title="A sample modal"
        width="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setModal(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={() => setModal(false)}>Confirm</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-gray-300">The body of a modal, with a field and a note, the way most dialogs are built.</p>
          <Input label="A field in a modal" value={text} onChange={e => setText(e.target.value)} />
          <div className="flex items-start gap-2 text-xs border rounded-lg px-3 py-2 leading-relaxed text-caution-300 bg-caution-500/10 border-caution-500/30">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>A warning inside a modal.</span>
          </div>
        </div>
      </Modal>
    </div>
  )
}
