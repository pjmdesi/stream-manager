// The page the app opens for "View release on GitHub" (APP-76).
//
// The update check's answer names a page for the release. The app opens
// that page only when it is a release page of the app's own repository. For
// anything else it opens the repository's latest release, an address the
// app builds itself. The rule is here, with tests.

/** The page to open for a release. `fromAnswer` is what the update check's
 *  answer gave, `repo` the app's repository as `owner/name`. */
export function releasePage(fromAnswer: unknown, repo: string): string {
  const releases = `/${repo}/releases`
  if (typeof fromAnswer === 'string') {
    try {
      const page = new URL(fromAnswer)
      const onGitHub = page.protocol === 'https:' && page.host === 'github.com' && page.username === '' && page.password === ''
      if (onGitHub && page.pathname.toLowerCase().startsWith(`${releases.toLowerCase()}/`)) return page.href
    } catch {
      // No address: the page below.
    }
  }
  return `https://github.com${releases}/latest`
}
