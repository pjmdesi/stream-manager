# Contributing to Stream Manager

Thanks for your interest in contributing. This is a side project maintained by one person, so please be patient with response times. Contributions of any size are genuinely welcome.

## Reporting bugs

A security flaw is the exception to what follows: report it privately, as [SECURITY.md](SECURITY.md) says.

Open an issue using the **Bug report** template. Please include:

- Stream Manager version (shown at the bottom of the navigation; clicking it opens About)
- Windows version
- Steps to reproduce
- What you expected vs. what happened
- The app log, if you can get it: press **Ctrl+Shift+\`** in the running app, choose Warnings, and press Copy. It holds what the app printed while it ran, and keys, tokens, and the name of your user folder are taken out of it before it is kept. What the dev tools console shows can add to it (**Ctrl+\`**, then the Console tab). The app also logs the jobs its converter ran (Settings, under System, has an Open logs folder button); for a problem with a conversion, archive, clip export or combine, the records around the failure help.

## Requesting features

Open an issue using the **Feature request** template. Describe the workflow problem you're trying to solve, not just the feature you want; that helps me find the right shape for the solution.

Check `_todo.md` first; the feature you want may already be planned.

## Submitting code

1. Fork the repo and create a branch from `dev` (the integration branch; `master` only receives releases and hotfixes).
2. Run the dev environment (see README → Getting Started as a dev).
3. Keep changes focused: one feature or fix per PR.
4. Match the existing code style. TypeScript strict, functional React components, Tailwind for styling.
5. Test your change manually against the affected workflows. Automated tests cover only the shared rules in `src/shared`; run `npm test` if you touch that folder or add a package.
6. Run `npm run lint`. It holds the app's hard rules. One of them: a call to an outside service (YouTube, Twitch, an AI provider) goes through `apiFetch` in `src/main/services/apiLog.ts`, which records it in the user's local network log with keys and tokens left out. A new service starts with its entry in `API_SERVICES` (`src/shared/apiLogRecord.ts`); the style guide in `docs/` has the steps.
7. Open a PR with a clear description of what changed and why.

## Scope

Stream Manager is intentionally Windows-first and OBS-friendly. Cross-platform PRs are welcome but will need to preserve Windows behavior. Big architectural changes (new dependencies, switching frameworks, restructuring the IPC layer) are best discussed in an issue first.

## Code of conduct

Be decent. Don't be a jerk to other contributors. Disagreements about technical decisions are fine; personal attacks are not.
