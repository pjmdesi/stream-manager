import type { AppConfig } from '../../../shared/config'

/** Everything that keeps a notice or a prompt away once the user has seen
 *  it or has told it not to show again, in one list, so the reset in the
 *  dev tools cannot miss one. It covered two of the seven until 2026-12-28:
 *  the Player's multi-track prompt stayed away after a reset.
 *
 *  A new flag of this kind goes in HERE, and the place that sets it takes
 *  its key from here. */

/** The ones that are settings, at the value a fresh install has. */
export const NOTICE_SETTINGS_RESET = {
  /** The notice before the first archive. */
  archiveNoticeAcknowledged: false,
  /** The pulse on the sidebar's "How to use" link. */
  hasOpenedHelp: false,
  /** The Player's multi-track prompt ("Don't show this again"). */
  skipClipMergeWarning: false,
  /** The offer to rename a game tag after a push to Twitch ("Don't ask
   *  again"). */
  twitchSkipCategoryRenamePrompt: false,
  /** The prompt after a stream ends: its Always and its Never both stop it
   *  from asking. */
  autoUpdateTwitchAfterStream: 'ask',
  /** The notice that the relay takes a stream from this PC only (INTG-1).
   *  The one flag here that a fresh install does not have at this value: a
   *  new user is never told, since nothing changed for them. The reset
   *  brings the notice back all the same, so that it can be looked at. */
  streamRelayLocalNoticeDue: true,
} satisfies Partial<AppConfig>

/** The YouTube import prompt of an empty library, once "Start fresh" has
 *  sent it away. */
export const IMPORT_PROMPT_DISMISSED_KEY = 'importPromptDismissed'
/** The pulse on the theme editor's button to the Elements page, once the
 *  button has been used. */
export const ELEMENTS_SEEN_KEY = 'sm.themeEditor.elementsSeen'

/** The ones the window keeps in its own storage. */
const STORAGE_KEYS = [IMPORT_PROMPT_DISMISSED_KEY, ELEMENTS_SEEN_KEY]

/** Sent on the window after a reset. A part that read its flag from the
 *  window's storage when it mounted reads it again on this; the settings
 *  need no such thing, the store follows `config:changed`. */
export const NOTICES_RESET_EVENT = 'sm:notices-reset'

/** Brings every one of them back, as a fresh install would show them. */
export async function resetOneTimeNotices(): Promise<void> {
  await window.api.setConfig(NOTICE_SETTINGS_RESET)
  for (const key of STORAGE_KEYS) localStorage.removeItem(key)
  window.dispatchEvent(new Event(NOTICES_RESET_EVENT))
}
