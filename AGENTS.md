# Contributor instructions

At task start, read the [FScriptLang Playbook](https://github.com/FScriptLang/Playbook/blob/main/AGENTS.md)
for organization ownership, dependencies, change impact, and release prerequisites.
Use the sibling `../Playbook/AGENTS.md` checkout when available, or the linked
GitHub source otherwise. This file remains the authority for this repository's
implementation and validation procedures.

- This repository owns the `MagnusOpera.fscript` VS Code extension. Preserve
  its marketplace identity and Magnus Opera branding.
- Run `npm test`, `npm run prepare:server`, `npm run package`, and the VSIX
  inspection command documented in CONTRIBUTING.md before submitting changes.
- Add regression tests for client, grammar, packaging, and publishing changes.
- Declare the minimum released LSP version (no upper bound) and default runtime in
  `language-server.json`; acquire verified GitHub Release assets at runtime.
- Keep Language/Runtime assembly versions aligned with the LSP's selected language
  packages; server and language versions are independent.
- Do not bundle server binaries or build FScript source while packaging a VSIX.
- Keep server implementation, tests, and releases in FScriptLang/LanguageServer;
  language, runtime, and CLI/DAP implementations belong to FScriptLang/FScript.
  Do not maintain duplicate implementations here.
- Keep Unreleased at the top of CHANGELOG. New extension releases require a
  `### [vX.Y.Z]` section and matching package version before tagging.
- Keep `.github/workflows/release.yml` as the Marketplace Trusted Publishing
  identity. Publish with `vsce --oidc` and job-scoped `id-token: write`; no
  Marketplace token. Only Open VSX uses the owner-provided `OPEN_VSX_TOKEN`.
- Main pushes and pull requests must never publish to marketplaces. Publication
  uses extension tags or an explicit existing tag supplied for a retry.
- Never create or push a release tag or publish a package unless requested.
- Do not commit generated server binaries, .build checkouts, dist, node_modules,
  test results, or VSIX output. Leave registry secret setup to the owner.
- Pull-request builds must not inherit secrets, request write/OIDC permissions, or use publishing environments. Publishing jobs use the restricted `release` environment; bind Marketplace Trusted Publishing to that environment. Keep Open VSX credentials only in that environment.

## Ownership and release order

- Keep client and grammar changes, their tests, documentation, and release notes
  here. A TextMate-only fix does not require a FScript commit or language
  release. Coordinate an FScript change only if the language, runtime, CLI,
  or debug adapter also needs a change; server changes belong to LanguageServer.
- Before pushing, fetch and verify the intended commits in all affected repositories.
  Open a PR only when asked. Extension-only releases can advance independently.
- For a coordinated release, publish language packages before LSP releases that adopt them.
  Publish LanguageServer assets before raising `minimumVersion` in `language-server.json`. Complete
  local tests, acquisition configuration, packaging, VSIX inspection, and a real
  editor smoke test against the intended server before pushing an extension tag.
- Confirm the tag workflow publishes the VSIX to GitHub, VS Code Marketplace,
  and Open VSX. Keep pushed tags immutable. For a Marketplace-only failure,
  retry the existing GitHub release VSIX with `marketplace_only` from the
  corrected workflow revision. Distinguish a publishing tool error from a
  Trusted Publishing policy failure.
