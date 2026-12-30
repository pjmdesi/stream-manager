# Security

Stream Manager holds your YouTube and Twitch sign-ins and your stream key, so a flaw in it matters. This page says how to report one, and how to check that a download is the real thing.

## Reporting a flaw

Please do not open a public issue for a security flaw. Report it privately:

1. Open the [report form](https://github.com/pjmdesi/stream-manager/security/advisories/new). It is also reached from the repository's Security tab, with the button **Report a vulnerability**.
2. Say what you found, how to see it, and which version you used.

The report reaches only me. This is a side project maintained by one person, so an answer can take a few days. I will tell you what I found and what I do about it.

There is no bounty.

## Which versions get fixes

The latest release. The app is one portable exe with no installer, so a fix reaches you with the next download.

## Checking a download

The only official download is the [Releases page](https://github.com/pjmdesi/stream-manager/releases) of this repository. The website's download buttons lead there.

Every release since v2.5.0 is built by a public workflow from its tag: [release.yml](https://github.com/pjmdesi/stream-manager/blob/master/.github/workflows/release.yml). Releases after v2.8.0 cannot be changed once they are published, and their exe carries a proof of origin. With the [GitHub CLI](https://cli.github.com) you can check a downloaded file against it:

```
gh attestation verify "path\to\the downloaded.exe" --repo pjmdesi/stream-manager
```

For a genuine file the answer says `Verification succeeded!` and names this repository and its release workflow as the builder. Any other file is refused: the answer is an error such as `HTTP 404: Not Found`, which means GitHub holds no proof for that file.

## What the app does on the network

[PRINCIPLES.md](https://github.com/pjmdesi/stream-manager/blob/master/docs/PRINCIPLES.md) lists every host the app contacts, and where each of its rules lives in the code.
