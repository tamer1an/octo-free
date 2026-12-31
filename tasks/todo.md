# Task Checklist: GitHub1s Integration

- [x] Task 1: Implement `src/adapters/github1s.ts` (URL parser, builder, base URL validator) with TDD tests in `tests/adapters/github1s.test.ts`
  - Acceptance: Parses `tree`, `blob#L..`, `pull`, `pulls`, `commit`, `commits`, `search`; handles branches with slashes; rejects unsafe URL schemes; encodes paths/refs cleanly.
  - Verify: `npm test -- tests/adapters/github1s.test.ts` and `npx tsc --noEmit`
  - Files: `src/adapters/github1s.ts`, `tests/adapters/github1s.test.ts`

- [x] Task 2: Support git submodule (`type: 'commit'`) in `src/adapters/types.ts` and `src/adapters/github.ts`
  - Acceptance: Submodule entries from GitHub Trees API preserve `type: 'commit'` and sort properly alongside files/folders.
  - Verify: `npm test` and `npx tsc --noEmit`
  - Files: `src/adapters/types.ts`, `src/adapters/github.ts`

- [x] Checkpoint 1: Foundation — `npx tsc --noEmit` and `npm test` pass.

- [x] Task 3: Add Turbo/popstate SPA navigation handling and reserved-path guard in `src/content/index.tsx`
  - Acceptance: Single `#octo-free-root` instance; updates repo & URL context on `turbo:load`/`popstate`/`hashchange`; does not inject on non-repo GitHub pages like `/settings/tokens`.
  - Verify: `npx tsc --noEmit`, unit tests for route matching, and live Chrome verification
  - Files: `src/content/index.tsx`, `src/adapters/github1s.ts`

- [x] Task 4: Add contextual GitHub1s launch button, search-code bridge, and per-item `1s` links in `Sidebar.tsx` and `TreeItem.tsx`
  - Acceptance: Header `1s` link reflects PR mode, branch mode, or active page context (`#L..`, commit, etc.); search input offers "Search code in GitHub1s" when query is non-empty; `TreeItem` shows accessible `1s` link for blobs/trees and `📦` for submodules; base URL updates reactively from `chrome.storage.sync`.
  - Verify: `npm test -- src/components/__tests__/Sidebar.test.tsx`, `npx tsc --noEmit`, `npm run build`
  - Files: `src/components/Sidebar.tsx`, `src/components/TreeItem.tsx`, `src/components/__tests__/Sidebar.test.tsx`

- [x] Checkpoint 2: Core Integration — `npx tsc --noEmit`, `npm test`, `npm run build` pass.

- [x] Task 5: Add GitHub1s Instance URL configuration to `src/options/Options.tsx` with tests and update `README.md`
  - Acceptance: Valid `https:` URLs save to `chrome.storage.sync` (`github1sBaseUrl`), invalid schemes (`javascript:`, `http://evil.com`) show inline error without saving, Reset restores `https://github1s.com`.
  - Verify: `npm test`, `npx tsc --noEmit`
  - Files: `src/options/Options.tsx`, `src/options/__tests__/Options.test.tsx`, `README.md`

- [ ] Task 6: Browser E2E, Firefox build/lint, BackstopJS, and 5-axis code review
  - Acceptance: Real Chrome MV3 (`dist/`) + Firefox MV3 (`dist-firefox/`) mount on `github.com` with zero extension console errors; `web-ext lint` has 0 errors; `tests/functional/sidebar.test.ts` passes; visual check/screenshots verified.
  - Verify: `npm test`, `npm run test:e2e`, `npm run build`, `npm run build:firefox`, `npx --yes web-ext@latest lint --source-dir dist-firefox`, `npm run test:visual`
  - Files: `tests/functional/sidebar.test.ts`, `backstop.json`

- [ ] Checkpoint 3: Complete — All acceptance criteria and Definition of Done verified.
