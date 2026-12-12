import { useEffect, useState } from 'react'

/** True on the dev server and in a packaged _DEV build alike (APP-55). The
 *  branch badge's source, a branch other than master, is what tells a _DEV
 *  build apart, since import.meta.env.DEV is false in any packaged build.
 *  Dev Tools and other dev-only UI key off this. */
export function useIsDevBuild(): boolean {
  const [onDevBranch, setOnDevBranch] = useState(false)
  useEffect(() => {
    window.api.getGitBranch?.().then(b => setOnDevBranch(!!b && b !== 'master')).catch(() => {})
  }, [])
  return import.meta.env.DEV || onDevBranch
}
