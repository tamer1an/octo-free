# Implementation Plan: GitHub1s Integration

Source spec: [docs/specs/SPEC-github1s-integration.md](../docs/specs/SPEC-github1s-integration.md)

## Overview

Integrate `github1s.com` cleanly into Octo-Free by introducing a dedicated, well-tested URL parsing/building adapter (`src/adapters/github1s.ts`), adding GitHub SPA navigation sync in `src/content/index.tsx`, surfacing contextual `1s` launch points in `Sidebar.tsx` and `TreeItem.tsx`, supporting submodule nodes cleanly, and adding an optional validated base-URL setting in `Options.tsx`.

## Architecture Decisions

1. **Pure URL adapter (`src/adapters/github1s.ts`)**: Keep all GitHub route parsing (`parseGitHubLocation`), GitHub1s URL construction (`buildGitHub1sUrl`, `buildGitHub1sSearchUrl`, `buildGitHub1sNodeUrl`), and base-URL sanitization (`normalizeGitHub1sBaseUrl`) out of `Sidebar.tsx` so it is deterministic, zero-mock unit-testable, and keeps `Sidebar.tsx` focused.
2. **Anchor tags (`<a target="_blank" rel="noopener noreferrer">`) over `window.open`**: Preserves native browser behavior (hover URL preview, middle-click, keyboard activation, copy link) and prevents tabnabbing.
3. **Turbo + popstate + hashchange sync**: Track `window.location` in `content/index.tsx` (mounting/updating/unmounting cleanly across GitHub repo vs. non-repo pages) and pass `locationKey` / `pathname` + `search` + `hash` into `Sidebar` so line-range links (`#L10-L20`) and commit/PR context never go stale.
4. **Submodule first-class type (`'commit'`)**: Extend `TreeNode` / `GitHubTreeItem` type union to `'blob' | 'tree' | 'commit'` so submodules render with a distinct package icon (`📦`) rather than broken file download/blob links.

## Task List

### Phase 1: Pure Adapter & Submodule Types (Foundation)
- [ ] Task 1: Add `src/adapters/github1s.ts` with `normalizeGitHub1sBaseUrl`, `parseGitHubLocation`, `buildGitHub1sUrl`, `buildGitHub1sNodeUrl`, `buildGitHub1sSearchUrl`, and unit tests (`tests/adapters/github1s.test.ts`).
- [ ] Task 2: Add `'commit'` submodule type support in `src/adapters/types.ts` and `src/adapters/github.ts`, with unit tests.

### Checkpoint: Foundation
- [ ] `npx tsc --noEmit` and `npm test` pass cleanly.

### Phase 2: Navigation Sync & Sidebar/Tree Integration
- [ ] Task 3: Update `src/content/index.tsx` to handle GitHub Turbo/popstate SPA navigation cleanly (skip reserved non-repo paths, avoid duplicate `#octo-free-root`, pass live location props).
- [ ] Task 4: Integrate GitHub1s controls into `Sidebar.tsx` (header `1s ↗` contextual link, search-in-GitHub1s action, `chrome.storage.sync` base URL loading, and branch/PR/page-context synchronization) and `TreeItem.tsx` (accessible `1s` hover/focus link + submodule icon rendering), with component tests.

### Checkpoint: Core Integration
- [ ] `npx tsc --noEmit`, `npm test`, and `npm run build` pass cleanly.

### Phase 3: Options Configuration & Documentation
- [ ] Task 5: Add validated GitHub1s Instance URL configuration to `src/options/Options.tsx` (and unit tests) + update `README.md` / `PRIVACY_POLICY.md` if needed.
- [ ] Task 6: Update `tests/functional/sidebar.test.ts` and `backstop.json` / browser verification scripts to verify the real built Chrome & Firefox extensions end-to-end.

### Checkpoint: Complete
- [ ] Chrome (`npm run build`) and Firefox (`npm run build:firefox`) builds succeed; `web-ext lint` has 0 errors.
- [ ] Puppeteer Chrome + Firefox runtime tests & Chrome DevTools inspection pass with zero extension console errors.
- [ ] Final 5-axis code review + simplification pass complete.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Branch names containing `/` (e.g. `feat/foo`) in `/owner/repo/blob/feat/foo/src/a.ts` | Medium | Pass known `branches` list into `parseGitHubLocation` to match longest branch prefix first; fall back to first segment if unknown. |
| Malicious URL scheme in Options (`javascript:...`) | High | Enforce `new URL()` validation in `normalizeGitHub1sBaseUrl` allowing `https:` (and `http://localhost` / `127.0.0.1` only), rejecting anything else. |
| GitHub CSS/Turbo conflicts inside `TreeItem` or header layout at 300px width | Medium | Keep `1s` badge compact with `flexShrink: 0` and verify visually in real Chrome & Firefox screenshots. |
| Chrome/Firefox WebExtension CSP or `storage.sync` differences | Low | Test both unpacked Chrome MV3 (`dist/`) and Firefox MV3 (`dist-firefox/`) in real headless/headed browsers. |
