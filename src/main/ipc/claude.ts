import { ipcMain } from 'electron'
import { getConfig, getConfigDecrypted } from './store'
import { apiFetch } from '../services/apiLog'

const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_MODELS_API = 'https://api.anthropic.com/v1/models'
// Fallback when the user hasn't picked a model yet. Sonnet 4.6 is a much
// stronger default than the old Haiku hardcode for metadata/tag generation
// while staying inexpensive; users can switch to any model their account
// has access to via the Integrations → Claude AI dropdown.
const DEFAULT_MODEL = 'claude-sonnet-4-6'

// When the user's cursor is mid-field, generate text to insert at that position.
// When the field is empty (no prefix or suffix), generate the full content.
//
// For tag fields, `prefix` is just whatever the user has typed into the
// add-tag input — NOT the existing chips. The existing chip list comes
// in via context (`currentYtTags` / `currentTwitchTags`) and is the
// source of truth for "what tags already exist." We thread it into the
// prompt explicitly so Claude can avoid duplicating chips.
function buildInstruction(
  field: string,
  prefix: string,
  suffix: string,
  ctx: { currentYtTags?: string[]; currentTwitchTags?: string[]; previousTaglines?: string[]; rejectedSuggestions?: string[] },
): string {
  const hasCursor = prefix !== '' || suffix !== ''
  // Suggestions the user explicitly dismissed for THIS field on THIS stream
  // (renderer-side memory, gated on the "Prevent repeat suggestions"
  // setting). Appended to every field's instruction so a re-request stops
  // serving the same idea back.
  const rejectedText = ctx.rejectedSuggestions?.length
    ? ` The user has already REJECTED these earlier suggestions for this exact field — do not repeat or closely paraphrase any of them; offer something meaningfully different: ${ctx.rejectedSuggestions.map(t => `"${t}"`).join(', ')}.`
    : ''
  const ytExisting = ctx.currentYtTags?.length
    ? `Existing YouTube tags (do NOT suggest any of these): ${ctx.currentYtTags.join(', ')}.`
    : ''
  const twExisting = ctx.currentTwitchTags?.length
    ? `Existing Twitch tags (do NOT suggest any of these): ${ctx.currentTwitchTags.join(', ')}.`
    : ''
  const prevTaglinesText = ctx.previousTaglines?.length
    ? `Previous taglines in this series (do NOT repeat or closely paraphrase any of these): ${ctx.previousTaglines.map(t => `"${t}"`).join(', ')}.`
    : ''

  if (!hasCursor) {
    // Empty field — generate from scratch
    const full: Record<string, string> = {
      title: 'Generate a YouTube video title for this stream. Keep it under 70 characters, make it engaging and specific to the content. Return ONLY the title text — no quotes, no explanation.',
      description: 'Write a YouTube video description for this stream. 2–4 sentences, informative and engaging. Return ONLY the description text.',
      tagline: `Generate a short catchy tagline for this stream — 3 to 8 words that capture what happens or the vibe of the session. The tagline substitutes into a title template's {tagline} slot, so it should sit naturally inside a longer title. Ground the suggestion in the topic/game, description, and existing tags when those are present. ${prevTaglinesText} Return ONLY the tagline text — no quotes, no explanation, no trailing punctuation.`.trim(),
      tags: `Generate YouTube tags for this stream as a comma-separated list. Include 8–12 relevant tags covering the game, genre, and stream type. ${ytExisting} Return ONLY the comma-separated tags.`.trim(),
      'twitch-tags': `Generate Twitch channel tags for this stream as a comma-separated list. Twitch rules: alphanumeric only (no spaces, no punctuation), up to 25 characters per tag, maximum 10 tags total. Pick the most relevant tags covering the game, genre, and stream type. ${twExisting} Return ONLY the comma-separated tags.`.trim(),
    }
    return (full[field] ?? `Generate the ${field} for this stream. Return ONLY the value.`) + rejectedText
  }

  // Cursor is inside existing text — generate what belongs at that position
  const inline: Record<string, string> = {
    title: `Continue or complete this stream title. Text before cursor: "${prefix}". Text after cursor: "${suffix}". Return ONLY the text to insert at the cursor — no surrounding context, no quotes.`,
    description: `Insert text at the cursor position in this stream description.\nText before cursor:\n${prefix}\nText after cursor:\n${suffix}\nReturn ONLY the text to insert. Do not repeat the prefix or suffix.`,
    tagline: `Complete this tagline. Text before cursor: "${prefix}". Text after cursor: "${suffix}". A tagline is a short catchy phrase (3–8 words total when combined) that substitutes into a title template's {tagline} slot. ${prevTaglinesText} Return ONLY the text to insert at the cursor — no quotes, no surrounding context.`.trim(),
    tags: `Suggest 1–4 additional YouTube tags. The user is currently typing: "${prefix}". ${ytExisting} Return ONLY a comma-separated list of new tags — no duplicates of existing tags, no leading comma.`.trim(),
    'twitch-tags': `Suggest 1–4 additional Twitch channel tags. The user is currently typing: "${prefix}". ${twExisting} Twitch rules: alphanumeric only (no spaces, no punctuation), up to 25 characters per tag, maximum 10 tags total — stay within the remaining budget. Return ONLY a comma-separated list of new tags — no duplicates of existing tags, no leading comma.`.trim(),
  }
  return (inline[field] ?? `Insert text at the cursor in the ${field} field. Text before: "${prefix}". Text after: "${suffix}". Return ONLY the inserted text.`) + rejectedText
}

// 1024 rather than 512: on models where thinking is on by default (e.g.
// Sonnet 5), thinking tokens count against max_tokens — too small a budget
// can starve the visible text entirely and come back empty.
async function callAnthropic(apiKey: string, model: string, system: string, userMessage: string, maxTokens = 1024): Promise<Response> {
  return apiFetch('claude', ANTHROPIC_API, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userMessage }],
    }),
  })
}

export function registerClaudeIPC() {
  ipcMain.handle('claude:generate', async (_, { field, context }: { field: string; context: Record<string, unknown> }) => {
    // getConfigDecrypted, not a raw store read — the API key is encrypted
    // at rest and only that path decrypts it.
    const config = getConfigDecrypted()
    const apiKey = config.claudeApiKey?.trim()
    if (!apiKey) throw new Error('No Claude API key configured')

    const prefix = String(context.prefix ?? '')
    const suffix = String(context.suffix ?? '')
    const currentYtTags = Array.isArray(context.currentYtTags) ? context.currentYtTags as string[] : undefined
    const currentTwitchTags = Array.isArray(context.currentTwitchTags) ? context.currentTwitchTags as string[] : undefined
    const previousTaglines = Array.isArray(context.previousTaglines) ? context.previousTaglines as string[] : undefined
    const rejectedSuggestions = Array.isArray(context.rejectedSuggestions) ? context.rejectedSuggestions as string[] : undefined
    const instruction = buildInstruction(field, prefix, suffix, { currentYtTags, currentTwitchTags, previousTaglines, rejectedSuggestions })

    const system = [
      'You are a streaming metadata assistant. Help create YouTube metadata for stream recordings.',
      config.claudeSystemPrompt?.trim() ? `User preferences: ${config.claudeSystemPrompt.trim()}` : '',
      'Always respond with ONLY the requested content — no labels, no markdown, no explanation.',
    ].filter(Boolean).join('\n\n')

    // Strip prefix/suffix from the context object sent as background info
    const { prefix: _p, suffix: _s, ...streamContext } = context
    const userMessage = `Stream context:\n${JSON.stringify(streamContext, null, 2)}\n\nTask: ${instruction}`

    const model = config.claudeModel?.trim() || DEFAULT_MODEL
    const res = await callAnthropic(apiKey, model, system, userMessage)
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { error?: { message?: string } }
      throw new Error(err.error?.message ?? `Anthropic API error ${res.status}`)
    }

    const data = await res.json() as {
      content?: Array<{ type?: string; text?: string }>
      stop_reason?: string
    }

    // A refusal is a successful HTTP response with no usable text — surface
    // it instead of letting it read as "nothing happened."
    if (data.stop_reason === 'refusal') {
      throw new Error('Claude declined this request (safety filter). Try again or switch models in Integrations.')
    }

    // Some models emit a thinking block before the text block, so take the
    // first non-empty text block rather than content[0].
    const text = data.content?.find(b => b.type === 'text' && b.text?.trim())?.text?.trim()
    if (!text) {
      throw new Error(
        data.stop_reason === 'max_tokens'
          ? 'Claude hit the token limit before producing any text. Try again or switch models in Integrations.'
          : 'Claude returned an empty response. Try again or switch models in Integrations.'
      )
    }
    return text
  })

  ipcMain.handle('claude:testKey', async (_, apiKey: string) => {
    try {
      const model = getConfig().claudeModel.trim() || DEFAULT_MODEL
      const res = await callAnthropic(apiKey.trim(), model, 'You are a test.', 'Reply with just "ok".', 5)
      if (res.ok) return { valid: true }
      const err = await res.json().catch(() => ({})) as { error?: { message?: string } }
      return { valid: false, error: err.error?.message ?? `Error ${res.status}` }
    } catch (e: unknown) {
      return { valid: false, error: e instanceof Error ? e.message : 'Network error' }
    }
  })

  // List the models the connected account actually has access to, so the
  // settings dropdown only offers valid choices (free vs. paid tiers differ).
  // Returns newest-first as the API already orders them. The API key is
  // passed directly (may be unsaved/just-typed in the settings field).
  ipcMain.handle('claude:listModels', async (_, apiKey: string) => {
    const key = apiKey?.trim()
    if (!key) return { ok: false as const, error: 'No API key' }
    try {
      const res = await apiFetch('claude', `${ANTHROPIC_MODELS_API}?limit=1000`, {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: { message?: string } }
        return { ok: false as const, error: err.error?.message ?? `Error ${res.status}` }
      }
      const data = await res.json() as { data?: Array<{ id?: string; display_name?: string }> }
      const models = (data.data ?? [])
        .filter(m => typeof m.id === 'string')
        .map(m => ({ id: m.id as string, displayName: m.display_name ?? (m.id as string) }))
      return { ok: true as const, models }
    } catch (e: unknown) {
      return { ok: false as const, error: e instanceof Error ? e.message : 'Network error' }
    }
  })
}
