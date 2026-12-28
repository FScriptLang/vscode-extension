# Contributing

## Development

Extension development and packaging require Node.js 24, without a .NET SDK or
FScript source checkout:

```sh
npm ci
npm test
npm run prepare:server
npm run package
node scripts/verify-vsix.mjs "fscript-$(node -p 'require("./package.json").version').vsix"
```

`prepare:server` validates `language-server.json`; packaging never downloads or
bundles a server. F5 acquires a released compatible server into VS Code's global
extension storage and acquires its .NET runtime through the .NET Install Tool,
with PATH fallback. First use requires network access. Subsequent activations
start the cached server and check GitHub Releases in the background.

To prefetch a released server for inspection, run
`npm run prepare:server -- --download` (optionally followed by `X.Y.Z`). This
uses `.build/language-servers/FScriptLang/LanguageServer`, not the running extension's global cache.
To test unpublished changes, set `fscript.server.path` to build outputs in your
LanguageServer checkout and `fscript.cli.path` to your FScript CLI. No implicit
local source build occurs. Build both repositories and the FScript SDK provider
fixtures before the real editor smoke test:

```sh
FSCRIPT_SOURCE=/absolute/path/to/FScript FSCRIPT_LSP_SOURCE=/absolute/path/to/LanguageServer npm run test:vscode
```

Set `FSCRIPT_NEXT_INTEROP=1` with a Next CLI and server built against matching
language packages to also test scoped .NET readers and named argument navigation.
Set `VSCODE_EXECUTABLE` if necessary; Linux needs a display or Xvfb. Add
`FSCRIPT_MANAGED_SERVER_VERSION=X.Y.Z` to exercise real release acquisition in
the isolated editor host instead of a custom local server.
`npm test` covers acquisition, update prompts, activation, configuration,
debugger routing, grammar, and packaging.

## Language-server releases and compatibility

[FScriptLang/LanguageServer](https://github.com/FScriptLang/LanguageServer)
owns the server implementation, tests, and independent canonical `vX.Y.Z` releases:

- `fscript-lsp-X.Y.Z-dotnet.zip`: a portable managed server and all dependencies.
- `fscript-lsp-X.Y.Z.json`: schema 2 metadata containing source repository,
  LSP version, FScript engine version, source revision, required runtime, and SHA-256.

`language-server.json` declares `minimumVersion`, with no upper bound. The initial
minimum `0.1.0` is a lower bound for the new independent release stream, not a
reserved initial release version. Publish a LanguageServer release meeting it
before releasing this extension change. Historical FScript-owned server assets
remain available to older extensions. New caches are scoped by repository.
The selected server's manifest determines .NET runtime acquisition. Each server
packages exact Language/Runtime dependencies; its version need not match theirs.

Startup selects the newest healthy cached supported server, or installs the
newest supported stable release if none is cached. Update checks ignore drafts,
pre-releases, noncanonical tags, and releases without both assets. A compatible
update is offered, never installed silently over an existing server. A user-level
`fscript.server.version` pin selects an exact supported version and suppresses
server upgrade offers; older cached installations remain available for rollback.
Clear the pin to resume upgrades. Downloads verify the checksum and distribution
before an atomic installation. Failed downloads leave prior versions usable.
Automatic update-check failures only log; the explicit update command reports
failures. The extension runs acquisition on its own host, including SSH/WSL and
containers. Server updates never install or update the user's CLI.

## Extension release

The extension retains `MagnusOpera.fscript`. FScript publishes language binaries;
this repository publishes the VSIX independently.

1. Publish language packages before an LSP release adopting them. Publish the
   LanguageServer assets before raising `minimumVersion` in `language-server.json`.
   Validate the downloaded server and selected CLI together in the real editor smoke test.
2. Set `fscriptReleaseChannel` to `stable` or `next`, choose a distinct numeric
   extension version, and follow [channel ordering](docs/release-channels.md).
3. Add `### [vX.Y.Z]` release notes, retaining Unreleased above, and run the
   development checks above. Tag and push only when requested.

Main and pull requests only build and test. The tag workflow validates, builds,
inspects, and publishes one VSIX to GitHub, Marketplace, and Open VSX. Marketplace
uses GitHub OIDC Trusted Publishing bound to `FScriptLang/vscode-extension`,
`.github/workflows/release.yml`, and the restricted `release` environment, with
job-scoped `id-token: write` and `vsce publish --oidc`. Only Open VSX uses the
`OPEN_VSX_TOKEN` secret, held in that environment. Restrict its deployment rules
to `main` and `v*` tags. PRs receive neither publishing secrets nor OIDC access.

Manual retries select an existing immutable extension tag. For Marketplace-only
failure, use `marketplace_only` to republish its existing GitHub release VSIX
with the corrected workflow revision. Published versions and tags stay immutable.
Historical changelog entries remain; new notes describe extension changes only.
