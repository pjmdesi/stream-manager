import { app } from 'electron'
import fs from 'fs'
import { join } from 'path'

/** True on the dev server (electron-vite sets ELECTRON_RENDERER_URL) or when
 *  NODE_ENV says so. A packaged build is never dev. */
export const isDev = process.env['NODE_ENV'] === 'development' || !!process.env['ELECTRON_RENDERER_URL']

/** The app icon: the repo's resources/ on the dev server, Electron's
 *  resourcesPath in a packaged build. Used by the main window, the tray and
 *  the popout player. */
export const iconPath = isDev
  ? join(__dirname, '../../resources/icon.png')
  : join(process.resourcesPath, 'icon.png')

/** Branch label for non-release runs, so the sidebar can flag a build that
 *  isn't the RC. Dev runs read .git/HEAD from the project root. Packaged
 *  builds carry no .git, but _DEV builds ship a dev-branch.txt marker
 *  (written by scripts/dist.cjs into extraResources) naming the branch they
 *  were built from. Release builds are packaged from master WITHOUT the
 *  marker, so the badge remains impossible in a release. */
export function getGitBranch(): string | null {
  try {
    if (app.isPackaged) {
      const marker = join(process.resourcesPath, 'dev-branch.txt')
      if (!fs.existsSync(marker)) return null
      return fs.readFileSync(marker, 'utf8').trim() || null
    }
    const head = fs.readFileSync(join(app.getAppPath(), '.git', 'HEAD'), 'utf8').trim()
    const m = head.match(/^ref: refs\/heads\/(.+)$/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/** True in a run that is not a release: an unpackaged run, or a packaged
 *  _DEV build (it carries the dev-branch.txt marker). The Settings page
 *  shows its Dev Tools section by the same rule (the dev server, or a branch
 *  other than master), so a handler that only Dev Tools calls registers
 *  under this and not under app.isPackaged alone. `Reset onboarding` was
 *  registered for unpackaged runs only, so its button did nothing in a _DEV
 *  build, where the section shows. */
export function isDevBuild(): boolean {
  if (!app.isPackaged) return true
  const branch = getGitBranch()
  return !!branch && branch !== 'master'
}
