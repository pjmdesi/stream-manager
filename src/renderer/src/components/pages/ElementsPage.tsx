import { useState } from 'react'
import {
  Plus, Trash2, Save, Pencil, Info, AlertTriangle, CheckCircle2, XCircle, ImageOff, Film, FolderOpen, Download, Radio, Globe, Lock, Link as LinkIcon, Archive, Unlink2, Crop, Magnet, X,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { Card, CardHeader } from '../ui/Card'
import { Input, Textarea, Select, NumberInput, TimeInput } from '../ui/Input'
import type { FieldSize } from '../ui/field'
import { PathField } from '../ui/PathField'
import { RenameField } from '../ui/RenameField'
import { SearchField } from '../ui/SearchField'
import { Checkbox } from '../ui/Checkbox'
import { Switch } from '../ui/Switch'
import { TogglePill } from '../ui/TogglePill'
import { SegmentedRadio } from '../ui/SegmentedRadio'
import { CornerIcon, CORNER_SHAPE_TITLES, CORNER_SHAPE_TIPS } from '../ui/CornerIcon'
import { CORNER_SHAPES, type CornerShape } from '../../../../shared/themeShapes'
import { ZoomControl } from '../ui/ZoomControl'
import { AnchoredPanel } from '../ui/AnchoredPanel'
import { PLATE_BOX } from '../ui/plate'
import { ValueBar } from '../ui/ValueBar'
import { DatePicker } from '../ui/DatePicker'
import { ColorAlphaField, splitColorAlpha, joinColorAlpha } from '../ui/ColorField'
import { ColorCube } from '../ui/ColorCube'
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
import { TagSearchField, type TagSearchChip } from '../ui/TagSearchField'
import { SearchSelect } from '../ui/SearchSelect'
import { FontPicker } from '../ui/FontPicker'
import { useInstalledFonts } from '../../hooks/useInstalledFonts'
import { APP_FONT } from '../../../../shared/themeFonts'
import { TagChipEditor } from '../ui/TagChipEditor'
import { TemplateBodyEditor, MergeFieldPicker } from '../ui/TemplateBodyEditor'
import { CategoryBadge } from '../ui/VideoRow'
import { StreamMark } from '../streams/StreamMark'
import { RowChip } from '../streams/VideoRow'
import { GroupIcon } from '../ui/GroupIcon'
import { Youtube, Twitch, Claude } from '../ui/BrandIcons'
import { rowActionClass, type RowActionTone } from '../ui/rowAction'
import { DisplayTagChip } from '../streams/DisplayTagChip'
import { ClampedComment } from '../streams/ClampedComment'
import { SaveAsTemplateButton } from '../streams/SaveAsTemplateButton'
import { SaveNameRow } from '../ui/SaveNameRow'
import { TAG_TEXTURES, getTagTextureStyle, TOPIC_TAG_LOOK } from '../../constants/tags'
import { TAG_PALETTE, paletteColor, DEFAULT_TAG_COLOR } from '../../../../shared/tagPalette'
import { TagColorSwatches } from '../ui/TagColorSwatches'

// The Elements page (reached from the theme editor): every reusable piece of the UI on one page,
// with fixed sample content, so a theme can be judged against all of them at
// once. It shows the real shared components, so it cannot drift from them.
// Markup that lives inside a page (stream rows, the player timeline) is not
// repeated here; those are checked on their own pages. Nothing on this page
// reads or writes the library or the settings.

// Class names are written out in full: Tailwind only keeps classes it can
// find as literal text.
// The fainter steps of the three surfaces that have them (themeSurfaces.ts).
const SURFACE_STEP_SAMPLES: { cls: string; label: string }[] = [
  { cls: 'bg-card', label: 'card' },
  { cls: 'bg-card-soft', label: 'card-soft' },
  { cls: 'bg-card-faint', label: 'card-faint' },
  { cls: 'bg-field', label: 'field' },
  { cls: 'bg-field-soft', label: 'field-soft' },
  { cls: 'bg-field-faint', label: 'field-faint' },
  { cls: 'bg-well', label: 'well' },
  { cls: 'bg-well-soft', label: 'well-soft' },
  { cls: 'bg-well-faint', label: 'well-faint' },
]

const SURFACES: { name: string; cls: string; note: string }[] = [
  { name: 'page', cls: 'bg-page', note: 'the main background' },
  { name: 'sidebar', cls: 'bg-sidebar', note: 'nav, bars, side panels' },
  { name: 'panel', cls: 'bg-panel', note: 'modals, menus, popovers' },
  { name: 'card', cls: 'bg-card', note: 'boxes on a page' },
  { name: 'field', cls: 'bg-field', note: 'inputs and controls like them' },
  { name: 'well', cls: 'bg-well', note: 'inset boxes' },
  { name: 'fill', cls: 'bg-fill', note: 'see-through, on top of another surface' },
]

// The strengths of text, by the names a theme gives them (its `text`).
const TEXT_STRENGTHS: { cls: string; label: string }[] = [
  { cls: 'text-strong', label: 'strong: dialog titles, a label under the pointer' },
  { cls: 'text-primary', label: 'primary: names, titles, what you type' },
  { cls: 'text-label', label: 'label: the labels of fields' },
  { cls: 'text-secondary', label: 'secondary: descriptions, details, most icons' },
  { cls: 'text-muted', label: 'muted: placeholders, small captions' },
  { cls: 'text-faint', label: 'faint: the faintest text' },
]

const ACCENT_TEXT: { cls: string; label: string }[] = [
  { cls: 'text-accent-200', label: 'accent-200' },
  { cls: 'text-accent-300', label: 'accent-300' },
  { cls: 'text-accent-400', label: 'accent-400' },
]

/** A status dot of each ramp that has one in the app (`status-dot`,
 *  index.css): the ramp's dot shade, outlined in the text color around it. */
const STATUS_DOTS: { cls: string; label: string }[] = [
  { cls: 'bg-success-dot', label: 'connected, running' },
  { cls: 'bg-caution-dot', label: 'needs a look, unsaved' },
  { cls: 'bg-danger-dot', label: 'failed' },
  { cls: 'bg-info-dot', label: 'changed here' },
  { cls: 'bg-changed-dot', label: 'changed on YouTube' },
  { cls: 'bg-gradient-to-br from-info-dot to-changed-dot', label: 'changed on both' },
  { cls: 'bg-upcoming-dot', label: 'scheduled' },
  { cls: 'bg-text-500', label: 'unknown' },
]

const STATUS_TEXT: { cls: string; label: string }[] = [
  { cls: 'text-danger-400', label: 'danger-400: errors' },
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
const BUTTON_VARIANTS = ['primary', 'secondary', 'ghost', 'danger', 'success', 'tools', 'caution'] as const
const BUTTON_SIZES = ['dense', 'sm', 'md', 'lg'] as const

// The fields a sample template knows; the last does not apply to the sample.
const SAMPLE_KEYS: ReadonlySet<string> = new Set(['topic', 'tagline', 'season', 'episode'])
const SAMPLE_INAPPLICABLE: ReadonlySet<string> = new Set(['episode'])

const FIELD_SIZES: { size: FieldSize; label: string }[] = [
  { size: 'lg', label: 'Large, as high as a normal button: forms, dialogs, Settings' },
  { size: 'sm', label: 'Small, as high as a small button: toolbars, the stream sidebar' },
  { size: 'dense', label: 'Dense, as high as a value bar: the editors, rows of files' },
]

const SAMPLE_TOPICS = ['Hollow Knight', 'Celeste', 'Factorio', 'Outer Wilds']
/** Names without a color, for the samples of topic tags. */
const SAMPLE_PLAIN_TOPICS = ['Chill', 'Co-op', 'First look']
const SAMPLE_TAG_COLORS: Record<string, string> = { 'Hollow Knight': 'blue', Celeste: 'pink', Factorio: 'orange', 'Outer Wilds': 'teal' }
const SAMPLE_TAG_TEXTURES: Record<string, string> = { 'Hollow Knight': 'solid', Celeste: 'diagonal', Factorio: 'dots', 'Outer Wilds': 'crosshatch' }
const LONG_TEXT = 'A long line of sample text that does not fit in the space it is given, so it has to be cut off somewhere and show the rest another way.'

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-label border-b border-line-soft pb-2">{title}</h2>
      {children}
    </section>
  )
}

/** One specimen with a small caption above it. */
function Spec({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <span className="text-[10px] uppercase tracking-wider text-muted">{label}</span>
      {children}
    </div>
  )
}

/** The name field in its row-wide form (ui/SaveNameRow), as the theme
 *  editor's footer shows it: the button turns into the field, which takes
 *  the row. "Existing theme" is a name that is taken and "Slate" one that
 *  cannot be used. Opened by the button, since the field takes the focus. */
function NameRowSpecimen() {
  const [open, setOpen] = useState(false)
  return (
    <div className="w-80 min-h-[30px] flex items-center justify-end">
      {open
        ? <SaveNameRow fill onSave={() => {}} onClose={() => setOpen(false)} suggestedName="Slate - Copy" existingNames={['Existing theme']} refusedNames={['Slate']} refusedTooltip="A built-in theme has this name" overwriteTooltip="A theme with this name exists. Click to save over it." placeholder="Theme name…" />
        : <Button variant="primary" size="sm" onClick={() => setOpen(true)}>Save</Button>}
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
  const [switches, setSwitches] = useState({ a: true, b: false, c: true, d: false })
  const [pill, setPill] = useState(true)
  const [pillRow, setPillRow] = useState(true)
  const [over, setOver] = useState(1.4)
  const [bar, setBar] = useState(35)
  const [tags, setTags] = useState(['Hollow Knight', 'Celeste'])
  const [topicTags, setTopicTags] = useState(['Chill', 'Co-op'])
  const [modal, setModal] = useState(false)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft shrink-0">
        <div>
          <h1 className="text-lg font-semibold">Elements</h1>
          <p className="text-xs text-secondary mt-0.5">Every reusable piece of the UI, with sample content. Nothing here touches your library.</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-8">
        <Group title="Surfaces">
          <div className="grid grid-cols-2 wide:grid-cols-4 gap-3">
            {SURFACES.map(s => (
              <div key={s.name} className={`${s.cls} border-line card-shape px-3 py-3 flex flex-col gap-0.5`}>
                <span className="text-sm font-medium text-primary">{s.name}</span>
                <span className="text-xs text-secondary">{s.note}</span>
              </div>
            ))}
          </div>
          <Spec label="Card, Field and Well with their soft and faint steps, on a panel">
            <div className="bg-panel border-line card-shape p-3 grid grid-cols-3 gap-2 max-w-xl">
              {SURFACE_STEP_SAMPLES.map(s => (
                <div key={s.cls} className={`${s.cls} border-line card-shape px-3 py-2 text-xs text-secondary`}>{s.label}</div>
              ))}
            </div>
          </Spec>
          <Spec label="Card, with a header, holding a well and a field">
            <Card className="max-w-xl">
              <CardHeader className="flex items-center gap-2">
                <Radio size={14} className="text-accent-400 shrink-0" />
                <span className="font-heading text-xs font-medium text-secondary">A card title</span>
              </CardHeader>
              <div className="px-4 py-4 flex flex-col gap-4">
                <div className="bg-well border-line-soft card-shape px-3 py-2 text-xs text-secondary">A well inside the card</div>
                <Input value={text} onChange={e => setText(e.target.value)} placeholder="A field inside the card" />
              </div>
            </Card>
          </Spec>
        </Group>

        <Group title="Text">
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-6">
            <Spec label="Text">
              {TEXT_STRENGTHS.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
            </Spec>
            <Spec label="Accent and status">
              {ACCENT_TEXT.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
              {STATUS_TEXT.map(g => <span key={g.cls} className={`text-sm ${g.cls}`}>{g.label}</span>)}
            </Spec>
            <Spec label="Sizes">
              <span className="font-heading text-lg font-semibold text-primary">Page title, text-lg</span>
              <span className="text-base text-primary">Body, text-base</span>
              <span className="text-sm text-primary">Body, text-sm</span>
              <span className="text-xs text-secondary">Help text, text-xs</span>
              <span className="text-[11px] text-secondary">Fine print, 11px</span>
              <span className="text-sm font-mono text-primary">Mono 0123456789</span>
            </Spec>
          </div>
          <Spec label="Status dots: each ramp's dot shade, outlined in the color of the text around it">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-secondary">
              {STATUS_DOTS.map(d => (
                <span key={d.cls} className="flex items-center gap-1.5"><span className={`w-1.5 h-1.5 status-dot shrink-0 ${d.cls}`} />{d.label}</span>
              ))}
            </div>
          </Spec>
        </Group>

        <Group title="Borders">
          <div className="grid grid-cols-2 wide:grid-cols-4 gap-3">
            {BORDERS.map(b => (
              <div key={b.cls} className={`${b.cls} card-shape px-3 py-3 text-xs text-secondary`}>{b.label}</div>
            ))}
          </div>
        </Group>

        <Group title="Canvas grid">
          <Spec label="the background of the thumbnail editor and of the Player's video (Style, Canvas grid; its color is the Line color in Color, Overlays)">
            <div className="canvas-grid bg-page w-72 h-28 border border-line" />
          </Spec>
        </Group>

        <Group title="Buttons">
          {BUTTON_SIZES.map(size => (
            <div key={size} className="flex flex-wrap items-center gap-2">
              <span className="w-8 text-[10px] uppercase tracking-wider text-muted">{size}</span>
              {BUTTON_VARIANTS.map(variant => <Button key={variant} variant={variant} size={size}>{variant}</Button>)}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-8 text-[10px] uppercase tracking-wider text-muted">more</span>
            <Button variant="primary" size="sm" icon={<Plus size={14} />}>With icon</Button>
            <Button variant="secondary" size="sm" icon={<Save size={14} />} loading>Loading</Button>
            <Button variant="primary" size="sm" disabled>Disabled</Button>
            <Button variant="secondary" size="sm" disabled>Disabled</Button>
            <Button variant="ghost" size="icon-sm" icon={<Pencil size={14} />} aria-label="Icon only" />
            <Button variant="danger" size="icon-sm" icon={<Trash2 size={14} />} aria-label="Icon only, danger" />
          </div>
          <Spec label="On top of a picture: always Glass, on a plate of the page's color. A group shares one plate, a button alone brings its own">
            <div className="flex flex-wrap items-center gap-3 w-fit p-3 rounded-md" style={{ backgroundImage: 'linear-gradient(135deg, #3b2a55, #1d4a52 40%, #5a3a1e 60%, #e8dcc4)' }}>
              <div className={`flex items-center gap-1.5 ${PLATE_BOX} p-1`}>
                <Button variant="primary" size="icon-dense" glass icon={<Plus size={14} />} aria-label="Add" />
                <Button variant="danger" size="icon-dense" glass icon={<Trash2 size={14} />} aria-label="Delete" />
                <Button variant="secondary" size="sm" glass icon={<Pencil size={12} />}>Edit thumbnail</Button>
                <Button variant="primary" size="sm" glass>Primary</Button>
              </div>
              <div className={`flex items-center gap-1.5 ${PLATE_BOX} p-1`}>
                <span className="px-1.5 text-xs text-secondary font-mono">picture.png</span>
                <Button variant="secondary" size="icon-dense" glass icon={<Pencil size={12} />} aria-label="Edit" />
                <Button variant="danger" size="icon-dense" glass icon={<Trash2 size={12} />} aria-label="Delete" />
              </div>
              <Button variant="secondary" size="icon-sm" glass icon={<X size={16} />} aria-label="Alone" />
            </div>
          </Spec>
          <Spec label="Quiet buttons: nothing at rest; a delete is red at rest too">
            <div className="flex flex-wrap items-center gap-1">
              <Button variant="ghost" size="icon-dense" icon={<Pencil size={13} />} aria-label="Quiet" />
              <Button variant="ghost" size="dense" icon={<FolderOpen size={12} />}>Quiet</Button>
              <Button variant="ghost" tone="danger" size="icon-dense" icon={<Trash2 size={13} />} aria-label="Delete" />
              <Button variant="ghost" tone="danger" size="dense" icon={<Trash2 size={12} />}>Delete</Button>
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
          <FieldSizesSpec />
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-x-6 gap-y-4">
            <Input label="Input" value={text} onChange={e => setText(e.target.value)} hint="A hint under the field" />
            <Input label="Empty, with placeholder" value="" onChange={() => {}} placeholder="Placeholder text" />
            <Input label="With an error" value="Not valid" onChange={() => {}} error="This value is not accepted" />
            <Input label="Disabled" value="Cannot be edited" onChange={() => {}} disabled />
            <Select label="Select" value={choice} onChange={e => setChoice(e.target.value)} options={[{ value: 'a', label: 'First option' }, { value: 'b', label: 'Second option' }, { value: 'c', label: 'Third option' }]} />
            <Spec label="Number input">
              <NumberInput size="lg" value={num} onChange={setNum} min={0} max={100} className="w-28" aria-label="Sample number" />
            </Spec>
            <Textarea label="Text area" value={area} onChange={e => setArea(e.target.value)} rows={3} />
            <Spec label="Date picker (the calendar with its field, as dialogs show it)">
              <DatePicker inline value={date} onChange={setDate} />
            </Spec>
            <PathAndNameSpecs />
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
            <Spec label="Tag combo box, topic tags">
              <TagComboBox topics values={topicTags} onChange={setTopicTags} allOptions={SAMPLE_PLAIN_TOPICS} />
            </Spec>
            <TagSearchSpec />
            <SearchSelectSpec />
            <FontPickerSpec />
          </div>
          <Spec label="File drop zone" className="max-w-xl">
            <FileDropZone onFiles={() => {}} label="Drop files here or click to browse" compact />
          </Spec>
        </Group>

        <Group title="Color cube">
          <ColorCubeSpec />
        </Group>

        <Group title="Toggles">
          <div className="grid grid-cols-1 wide:grid-cols-3 gap-6">
            <Spec label="Checkbox">
              <Checkbox checked={checks.a} onChange={v => setChecks(c => ({ ...c, a: v }))} label="Checked" />
              <Checkbox checked={checks.b} onChange={v => setChecks(c => ({ ...c, b: v }))} label="Unchecked" />
              <Checkbox checked onChange={() => {}} label="Disabled" disabled />
              <div className="flex items-center gap-4">
                <Checkbox checked onChange={() => {}} label="primary" size="sm" />
                <Checkbox checked onChange={() => {}} variant="danger" label="danger" size="sm" />
                <Checkbox checked onChange={() => {}} variant="success" label="success" size="sm" />
              </div>
            </Spec>
            <Spec label="Switch">
              <Switch checked={switches.a} onChange={v => setSwitches(c => ({ ...c, a: v }))} label="On" />
              <Switch checked={switches.b} onChange={v => setSwitches(c => ({ ...c, b: v }))} label="Off" />
              <Switch checked onChange={() => {}} label="Disabled" disabled />
              <div className="flex items-center gap-4">
                <Switch checked={switches.c} onChange={v => setSwitches(c => ({ ...c, c: v }))} label="small" size="sm" />
                <Switch checked={switches.d} onChange={v => setSwitches(c => ({ ...c, d: v }))} aria-label="A sample switch without a label" />
              </div>
            </Spec>
            <Spec label="Toggle">
              <div className="flex flex-wrap items-center gap-2">
                <TogglePill checked={pill} onChange={setPill} tooltip={pill ? 'Click to turn off' : 'Click to turn on'} label="Toggle" />
                <TogglePill checked={false} onChange={() => {}} tooltip="Off" label="Off" />
                <TogglePill checked onChange={() => {}} tooltip="On" label="On" />
              </div>
            </Spec>
            <Spec label="Toggles whose color says something, in the three sizes">
              <div className="flex flex-wrap items-center gap-2">
                <TogglePill checked onChange={() => {}} tone="tools" icon={<Crop size={12} />} tooltip="A tool that is on" label="Crop" />
                <TogglePill checked onChange={() => {}} tone="tools" size="dense" icon={<Crop size={11} />} tooltip="A tool that is on" label="Crop" />
                <TogglePill checked={false} onChange={() => {}} size="dense" icon={<Crop size={11} />} tooltip="A tool that is off" label="Crop" />
                <TogglePill checked onChange={() => {}} size="dense" icon={<Magnet size={13} />} tooltip="An icon alone" />
                <TogglePill checked={false} onChange={() => {}} size="dense" icon={<Magnet size={13} />} tooltip="An icon alone, off" />
                <TogglePill checked onChange={() => {}} tone="danger" size="micro" icon={false} tooltip="Muted" label="M" className="w-5 justify-center [--btn-px:0px]" />
                <TogglePill checked onChange={() => {}} tone="caution" size="micro" icon={false} tooltip="Solo" label="S" className="w-5 justify-center [--btn-px:0px]" />
                <TogglePill checked={false} onChange={() => {}} size="micro" icon={false} tooltip="Not muted" label="M" className="w-5 justify-center [--btn-px:0px]" />
              </div>
            </Spec>
            <Spec label="A toggle that is a row of a list: a second line and a right end">
              <div className="flex flex-col gap-1 w-80">
                <TogglePill checked={pillRow} onChange={setPillRow} className="w-full" tooltip={pillRow ? 'Click to turn off' : 'Click to turn on'} label="Game audio" detail="aac · 2ch" trailing="85%" />
                <TogglePill checked={false} onChange={() => {}} className="w-full" tooltip="Off" label="Microphone" detail="aac · 1ch" trailing="100%" />
              </div>
            </Spec>
            <Spec label="Value bar (drag, type, arrow keys; double-click resets)">
              <ValueBar label="Opacity %" min={0} max={100} step={1} value={bar} onChange={setBar} defaultValue={100} />
            </Spec>
            <Spec label="Value bar with an overdrive (drag past the right end; here it starts in overdrive)">
              <ValueBar label="Intensity" min={0} max={1} step={0.01} value={over} onChange={setOver} overdriveMax={2} />
            </Spec>
          </div>
        </Group>

        <Group title="Switches">
          <SwitchesSpec />
        </Group>

        <Group title="Zoom control">
          <ZoomControlSpec />
        </Group>

        <Group title="Floating panel">
          <AnchoredPanelSpec />
        </Group>

        <Group title="Tag palette">
          <Spec label="The colors a tag, an audio track or a marker can have, as the Player's marker editor lists them">
            <TagColorSwatches currentKey={tagColor} onPick={setTagColor} />
          </Spec>
        </Group>

        <Group title="Tag chips">
          <div className="overflow-x-auto">
            <div className="grid gap-x-2 gap-y-1.5 w-fit" style={{ gridTemplateColumns: `repeat(${TAG_TEXTURES.length}, max-content)` }}>
              {TAG_PALETTE.map(c => TAG_TEXTURES.map(t => (
                <DisplayTagChip
                  key={`${c.key}-${t.key}`}
                  text={`${c.label} ${t.label}`}
                  className={`inline-block text-xs leading-tight tag-chip truncate max-w-full ${c.chip}`}
                  style={getTagTextureStyle(t.key, c.key)}
                />
              )))}
            </div>
          </div>
          {/* The tags in the rows of the streams list are filter buttons
              (STR-11). The sign shows over the end of the name while the
              pointer is on the tag; a tag that filters has the clear sign
              in room of its own; with Alt held both show the slashed
              circle, which the last pair shows for good. */}
          <Spec label="Tags of a stream row: point at the first, the second filters already, the last two as with Alt held">
            <div className="flex flex-wrap items-center gap-1">
              <DisplayTagChip text="Playthrough" filterSign="add" onClick={() => {}} className={`inline-block text-xs leading-tight tag-chip truncate max-w-full ${paletteColor('teal').chip}`} />
              <DisplayTagChip text="Factorio" filterSign="clear" onClick={() => {}} className={`inline-block text-[10px] leading-tight tag-chip [--tag-px:0.375rem] ${TOPIC_TAG_LOOK} truncate max-w-full`} />
              <span className="group/list contents" data-exclude="">
                <DisplayTagChip text="Playthrough" filterSign="clear" onClick={() => {}} className={`inline-block text-xs leading-tight tag-chip truncate max-w-full ${paletteColor('teal').chip}`} />
                <DisplayTagChip text="Factorio" filterSign="clear" onClick={() => {}} className={`inline-block text-[10px] leading-tight tag-chip [--tag-px:0.375rem] ${TOPIC_TAG_LOOK} truncate max-w-full`} />
              </span>
            </div>
          </Spec>
        </Group>

        <Group title="Other tags">
          <OtherTagsSpecs />
        </Group>

        <Group title="Status notes">
          <div className="grid grid-cols-1 wide:grid-cols-2 gap-3">
            {NOTES.map(n => (
              <div key={n.text} className={`flex items-start gap-2 text-xs note-shape px-3 py-2 leading-relaxed ${n.cls}`}>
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
              <div className="bg-panel border-line menu-shape shadow-xl overflow-hidden py-1 w-56">
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-primary hover-layer transition-colors">A menu row</button>
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs bg-accent-600/25 text-accent-200">The selected row</button>
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-primary hover-layer transition-colors">Another row</button>
                <div className="border-t border-line my-1" />
                <button type="button" className="w-full text-left px-3 py-1.5 text-xs text-danger-400 hover-layer hover-tone-danger transition-colors">A destructive row</button>
              </div>
            </Spec>
          </div>
        </Group>

        <Group title="Small pieces">
          <div className="grid grid-cols-1 wide:grid-cols-2 gap-6">
            <Spec label="Truncated text (hover for the rest)">
              <div className="max-w-xs"><TruncatedText text={LONG_TEXT} className="truncate text-sm text-primary" /></div>
            </Spec>
            <Spec label="Clamped comment (hover for the rest)">
              <div className="max-w-xs text-xs text-secondary"><ClampedComment text={`${LONG_TEXT} ${LONG_TEXT}`} maxLines={2} /></div>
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
                thumbFallback={<ImageOff size={16} className="text-muted" />}
                title="A recent item"
                subtitle={<p className="text-[10px] text-secondary truncate">2 thumbnails</p>}
                trailing={<span className="text-[11px] text-muted pr-2">12:34</span>}
                onOpen={() => {}}
                onRemove={() => {}}
              />
            </Spec>
            <Spec label="Save as template">
              <SaveAsTemplateButton onSave={() => {}} suggestedName="Sample template" existingNames={['Existing template']} />
            </Spec>
            <Spec label="Save under a name, row-wide">
              <NameRowSpecimen />
            </Spec>
            <Spec label="Icons">
              <div className="flex items-center gap-4 text-label">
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
          <p className="text-sm text-label">The body of a modal, with a field and a note, the way most dialogs are built.</p>
          <Input label="A field in a modal" value={text} onChange={e => setText(e.target.value)} />
          <div className="flex items-start gap-2 text-xs note-shape px-3 py-2 leading-relaxed text-caution-300 bg-caution-500/10 border-caution-500/30">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>A warning inside a modal.</span>
          </div>
        </div>
      </Modal>
    </div>
  )
}

/** The three sizes of a field, one row each, and the quieter fill. */
/** A select with a search, for a list too long to scroll: closed it is drawn
 *  as a select, open it is a search box over the options. */
/** The search of the streams list, which also filters by tag: `(` asks
 *  for a Type tag and `[` for a topic tag, and a picked one is a chip in
 *  front of the text. With a `!` in front it is a tag to leave out, and
 *  its chip has the slashed circle. Here the samples with a color stand
 *  for Type tags and three plain names for topic tags. */
function TagSearchSpec() {
  const [text, setText] = useState('')
  // In the order they were made: a tag to leave out stands between two to have.
  const [chips, setChips] = useState<TagSearchChip[]>([
    { kind: 'type', tag: 'Celeste', negated: false },
    { kind: 'topic', tag: 'First look', negated: true },
    { kind: 'type', tag: 'Factorio', negated: true },
  ])
  const same = (a: TagSearchChip, b: TagSearchChip): boolean => a.kind === b.kind && a.tag === b.tag
  return (
    <Spec label="Tag search: type ( for a Type tag, [ for a topic tag, with ! in front for one to leave out" className="max-w-xl">
      <TagSearchField
        aria-label="Sample tag search"
        value={text}
        onChange={setText}
        onClear={() => { setText(''); setChips([]) }}
        placeholder="Search"
        chips={chips}
        onAddChip={chip => setChips(prev => (prev.some(c => same(c, chip)) ? prev.map(c => (same(c, chip) ? chip : c)) : [...prev, chip]))}
        onRemoveChip={chip => setChips(prev => prev.filter(c => !same(c, chip)))}
        groups={[
          {
            kind: 'type',
            options: SAMPLE_TOPICS,
            chipClass: tag => `text-[11px] tag-chip tag-chip-compact ${paletteColor(SAMPLE_TAG_COLORS[tag]).chip}`,
            chipStyle: tag => getTagTextureStyle(SAMPLE_TAG_TEXTURES[tag], SAMPLE_TAG_COLORS[tag]),
            tagColors: SAMPLE_TAG_COLORS,
          },
          {
            kind: 'topic',
            options: SAMPLE_PLAIN_TOPICS,
            chipClass: () => `text-[10px] leading-tight tag-chip [--tag-px:0.375rem] ${TOPIC_TAG_LOOK}`,
          },
        ]}
      />
    </Spec>
  )
}

function SearchSelectSpec() {
  const [color, setColor] = useState('Teal')
  return (
    <Spec label="Search select">
      <SearchSelect aria-label="Sample search select" value={color} onChange={setColor} options={SAMPLE_COLOR_NAMES.map(name => ({ value: name }))} />
    </Spec>
  )
}

/** The font picker of the theme editor and the thumbnail editor: a search
 *  select of the installed fonts, each with a sample in its own font. */
function FontPickerSpec() {
  const installed = useInstalledFonts()
  const [font, setFont] = useState(APP_FONT)
  return (
    <Spec label="Font picker">
      <FontPicker aria-label="Sample font family" size="lg" value={font} onChange={setFont} fonts={installed.families} known={installed.loaded} pinned={[{ value: APP_FONT, label: `${APP_FONT} (default)` }]} />
    </Spec>
  )
}

const SAMPLE_COLOR_NAMES = ['Amber', 'Apricot', 'Aqua', 'Azure', 'Beige', 'Black', 'Blue', 'Bronze', 'Brown', 'Burgundy', 'Charcoal', 'Cobalt', 'Copper', 'Coral', 'Cream', 'Crimson', 'Cyan', 'Emerald', 'Fuchsia', 'Gold', 'Gray', 'Green', 'Indigo', 'Ivory', 'Jade', 'Khaki', 'Lavender', 'Lemon', 'Lilac', 'Lime', 'Magenta', 'Maroon', 'Mauve', 'Mint', 'Mustard', 'Navy', 'Ochre', 'Olive', 'Orange', 'Orchid', 'Peach', 'Pink', 'Plum', 'Purple', 'Red', 'Rose', 'Ruby', 'Rust', 'Salmon', 'Sand', 'Scarlet', 'Silver', 'Tan', 'Teal', 'Turquoise', 'Violet', 'White', 'Yellow']

function FieldSizesSpec() {
  const [text, setText] = useState('Typed text')
  const [choice, setChoice] = useState('a')
  const [num, setNum] = useState(25)
  const [time, setTime] = useState('19:00')
  const [search, setSearch] = useState('')
  const [bar, setBar] = useState(40)
  return (
    <div className="flex flex-col gap-3">
      {FIELD_SIZES.map(({ size, label }) => (
        <Spec key={size} label={label}>
          <div className="flex flex-wrap items-center gap-2">
            <Input size={size} value={text} onChange={e => setText(e.target.value)} aria-label="Sample text" wrapperClassName="w-40" />
            <Input size={size} quiet value={text} onChange={e => setText(e.target.value)} aria-label="Sample text, quieter" wrapperClassName="w-40" />
            <Select size={size} value={choice} onChange={e => setChoice(e.target.value)} options={[{ value: 'a', label: 'First option' }, { value: 'b', label: 'Second option' }]} aria-label="Sample list" wrapperClassName="w-40" />
            <NumberInput size={size} value={num} onChange={setNum} min={0} max={100} className="w-28" aria-label="Sample number" />
            <TimeInput size={size} value={time} onChange={setTime} aria-label="Sample time" />
            <SearchField size={size} value={search} onChange={setSearch} placeholder="Search" aria-label="Sample search" wrapperClassName="w-40" />
            {size === 'lg' && <Button>Normal button</Button>}
            {size === 'sm' && <Button size="sm">Small button</Button>}
            {size === 'dense' && <div className="w-40"><ValueBar label="Value bar" min={0} max={100} step={1} value={bar} onChange={setBar} /></div>}
          </div>
        </Spec>
      ))}
    </div>
  )
}

/** A switch in its three sizes: parts as wide as their words, parts of one
 *  width, icons beside the words, icons alone, and a choice that is off. */
/** The zoom control of a canvas or a video (ui/ZoomControl): with the steps
 *  of the thumbnail editor's canvas on the page, and with those of the
 *  Player's stage over a bright picture, where its plate keeps it readable.
 *  The sample's picture fits at 68%. */
function ZoomControlSpec() {
  const [zoom, setZoom] = useState(0.68)
  const sample = { fit: 0.68, onZoom: setZoom, fitTooltip: 'Fit the whole picture in view' }
  return (
    <div className="flex flex-col gap-3">
      <Spec label="on a canvas">
        <ZoomControl {...sample} zoom={zoom} steps={[0.5, 0.75, 1]} onReset={() => setZoom(1)} resetTooltip="Reset zoom to 100%" />
      </Spec>
      <Spec label="over a bright picture">
        <div className="p-3 w-fit" style={{ background: 'linear-gradient(120deg, #2b6cb0, #f6e05e 55%, #f7fafc)' }}>
          <ZoomControl {...sample} zoom={zoom} steps={[1, 1.5, 2, 4]} onReset={() => setZoom(0.68)} resetTooltip="Show the whole picture again" />
        </div>
      </Spec>
    </div>
  )
}

/** The panel of tools that follows a selection on a canvas or a video
 *  (ui/AnchoredPanel): under the frame it belongs to, inside the frame
 *  where there is no room below, and above the zoom control where that is
 *  in its way. The switch moves the frame. */
const PANEL_FRAMES = {
  below: { x: 330, y: 24, w: 150, h: 84 },
  inside: { x: 330, y: 96, w: 150, h: 96 },
  corner: { x: 24, y: 70, w: 150, h: 84 },
} as const
function AnchoredPanelSpec() {
  const [where, setWhere] = useState<keyof typeof PANEL_FRAMES>('below')
  const [zoomEl, setZoomEl] = useState<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(0.68)
  const W = 560, H = 200
  const frame = PANEL_FRAMES[where]
  return (
    <Spec label="a panel of tools under a selection, with a zoom control in the corner">
      <SegmentedRadio
        aria-label="Where the selection is"
        fit
        value={where}
        onChange={setWhere}
        options={[
          { value: 'below', label: 'Room below' },
          { value: 'inside', label: 'No room below' },
          { value: 'corner', label: 'Over the zoom control' },
        ]}
      />
      <div className="relative overflow-hidden bg-page canvas-grid border border-line" style={{ width: W, height: H }}>
        <div className="absolute border border-dashed border-strong/50" style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }} />
        <AnchoredPanel anchor={frame} boundsW={W} boundsH={H} avoid={[zoomEl]} className="gap-0.5 px-1 py-0.5 border-line">
          {[<Pencil key="a" size={14} />, <Crop key="b" size={14} />, <Magnet key="c" size={14} />].map((icon, i) => (
            <button key={i} type="button" aria-label={`Sample tool ${i + 1}`} className="p-1.5 btn-shape hover-layer text-secondary hover:text-label transition-colors">
              {icon}
            </button>
          ))}
        </AnchoredPanel>
        <ZoomControl boxRef={setZoomEl} className="absolute bottom-3 left-3" zoom={zoom} fit={0.68} steps={[1, 2]} onZoom={setZoom} onReset={() => setZoom(0.68)} fitTooltip="Fit the whole picture in view" resetTooltip="Show the whole picture again" />
      </div>
    </Spec>
  )
}

function SwitchesSpec() {
  const [day, setDay] = useState('sunday')
  const [who, setWho] = useState('public')
  const [corner, setCorner] = useState<CornerShape>('round')
  return (
    <div className="flex flex-col gap-3">
      {FIELD_SIZES.map(({ size, label }) => (
        <Spec key={size} label={label}>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedRadio aria-label="Sample switch" size={size} fit value={who} onChange={setWho} options={[{ value: 'public', label: 'Public' }, { value: 'unlisted', label: 'Unlisted' }, { value: 'private', label: 'Private' }]} />
            <SegmentedRadio aria-label="Sample switch, equal parts" size={size} className="w-48" value={day} onChange={setDay} options={[{ value: 'sunday', label: 'Sunday' }, { value: 'monday', label: 'Monday' }]} />
            <SegmentedRadio aria-label="Sample switch, with icons" size={size} fit value={who} onChange={setWho} options={[{ value: 'public', label: 'Public', icon: <Globe size={11} /> }, { value: 'unlisted', label: 'Unlisted', icon: <LinkIcon size={11} /> }, { value: 'private', label: 'Private', icon: <Lock size={11} />, disabled: true, tooltip: 'This choice is off' }]} />
            <SegmentedRadio aria-label="Sample switch, icons alone" size={size} fit iconOnly value={who} onChange={setWho} options={[{ value: 'public', label: 'Public', tooltip: 'Public', icon: <Globe size={11} /> }, { value: 'unlisted', label: 'Unlisted', tooltip: 'Unlisted', icon: <LinkIcon size={11} /> }, { value: 'private', label: 'Private', tooltip: 'Private', icon: <Lock size={11} /> }]} />
            <SegmentedRadio aria-label="Sample switch, disabled" size={size} fit disabled value="b" onChange={() => {}} options={[{ value: 'a', label: 'Switched' }, { value: 'b', label: 'Off' }]} />
          </div>
        </Spec>
      ))}
      <Spec label="Micro, for the header of a panel or a card">
        <SegmentedRadio aria-label="Sample switch, for a header" size="micro" fit value={day} onChange={setDay} options={[{ value: 'sunday', label: 'Solid' }, { value: 'monday', label: 'Gradient' }]} />
      </Spec>
      <Spec label="the kinds of corner, each drawn as that corner (CornerIcon): every kind in the theme editor, two with their names for a rectangle of the thumbnail editor">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedRadio aria-label="Sample kinds of corner" className="w-48" iconOnly value={corner} onChange={setCorner} options={CORNER_SHAPES.map(shape => ({ value: shape, label: CORNER_SHAPE_TITLES[shape], tooltip: CORNER_SHAPE_TIPS[shape], icon: <CornerIcon shape={shape} /> }))} />
          <SegmentedRadio aria-label="Sample kinds of corner, for a rectangle" className="w-48" value={corner === 'bevel' ? 'bevel' : 'round'} onChange={setCorner} options={(['round', 'bevel'] as const).map(shape => ({ value: shape, label: CORNER_SHAPE_TITLES[shape], tooltip: CORNER_SHAPE_TIPS[shape], icon: <CornerIcon shape={shape} /> }))} />
        </div>
      </Spec>
    </div>
  )
}

/** The small tags that are not the user's own: in their fields as the
 *  stream sidebar shows them, the marks of the streams list, and badges. */
function OtherTagsSpecs() {
  const [plain, setPlain] = useState(['lets play', 'rimworld', 'colony sim'])
  const [title, setTitle] = useState('{tagline} | {topic}')
  return (
    <div className="grid grid-cols-1 wide:grid-cols-2 gap-x-6 gap-y-4">
      <Spec label="YouTube and Twitch tags, in their field">
        <TagChipEditor value={plain} onChange={setPlain} placeholder="Add tag…" />
      </Spec>
      <Spec label="The fields of a template, in a title">
        <TemplateBodyEditor value={title} onSave={setTitle} knownKeys={SAMPLE_KEYS} inapplicableKeys={SAMPLE_INAPPLICABLE} placeholder="Title" />
        <MergeFieldPicker keys={[...SAMPLE_KEYS]} onInsert={key => setTitle(t => `${t} {${key}}`)} />
      </Spec>
      <Spec label="The marks of the streams list">
        <div className="flex flex-wrap items-center gap-1">
          <StreamMark tone="youtube"><Radio size={12} /><Globe size={12} /></StreamMark>
          <StreamMark tone="twitch"><Twitch size={12} /></StreamMark>
          <StreamMark tone="archived"><Archive size={12} /></StreamMark>
          <StreamMark tone="upcoming"><Radio size={12} /><LinkIcon size={12} /></StreamMark>
          <StreamMark tone="live"><Radio size={12} /></StreamMark>
          <StreamMark tone="missing"><AlertTriangle size={12} /></StreamMark>
          <StreamMark tone="none"><Unlink2 size={12} /></StreamMark>
        </div>
      </Spec>
      <Spec label="The badges of videos">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <CategoryBadge category="full" />
          <CategoryBadge category="short" />
          <CategoryBadge category="clip" />
          <CategoryBadge category="combined" />
          <CategoryBadge category="video" />
          <RowChip tone="accent">Linked</RowChip>
          <RowChip tone="amber">Draft</RowChip>
          <RowChip tone="gray">Public</RowChip>
        </div>
      </Spec>
    </div>
  )
}

/** A path that can be typed, one that is picked only, and a name that is
 *  changed in place (a click on it opens the field). */
function PathAndNameSpecs() {
  const [typed, setTyped] = useState('D:\\Streams')
  const [name, setName] = useState('A name to change')
  const [editing, setEditing] = useState(false)
  return (
    <>
      <Spec label="Folder, typed or picked">
        <PathField value={typed} onChange={setTyped} onBrowse={() => {}} aria-label="Sample folder" />
      </Spec>
      <Spec label="Folder, picked only">
        <PathField value="D:\Clips" onBrowse={() => {}} aria-label="Sample folder, picked only" />
      </Spec>
      <Spec label="A name changed in place (click it; “taken” is refused)">
        <div className="flex items-center h-6 w-56">
          {editing
            ? <RenameField value={name} onSave={setName} onClose={() => setEditing(false)} check={n => (n === 'taken' ? 'This name is taken' : null)} inRow aria-label="Sample name" />
            : <button type="button" onClick={() => setEditing(true)} className="text-sm text-primary truncate hover:text-strong">{name}</button>}
        </div>
      </Spec>
    </>
  )
}

/** The cube color picker beside a color field that shares its color, the
 *  way the two will sit together once the picker is the field's popup. */
function ColorCubeSpec() {
  const [color, setColor] = useState('#3b82f6cc')
  const { rgb, alpha } = splitColorAlpha(color, '#3b82f6')
  return (
    <div className="flex flex-wrap items-start gap-6">
      <Spec label="Cube color picker, as the color field's popup shows it">
        <div className="bg-panel border-line menu-shape p-3 w-fit">
          <ColorCube value={rgb} onChange={hex => setColor(joinColorAlpha(hex, alpha))} alpha={alpha} onAlphaChange={a => setColor(joinColorAlpha(rgb, a))} />
        </div>
      </Spec>
      <Spec label="A color field with the same color (its swatch opens the picker)" className="w-56">
        <ColorAlphaField value={color} fallback="#3b82f6" onChange={setColor} showHex />
      </Spec>
    </div>
  )
}
