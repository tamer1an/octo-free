# Spec: GitHub1s Integration — V1

## Objective

Integrate [conwnet/github1s](https://github.com/conwnet/github1s) (VS Code in the browser) into the Octo-Free sidebar so developers browsing a repository on `github.com` can jump directly into the exact corresponding VS Code workspace, file, line range, folder, pull request, commit, or code search in one click—without leaving their current branch/PR context or compromising Octo-Free's strict GitHub-only privacy guarantees.

### Feature Analysis: What We Adopt from GitHub1s vs. What We Exclude

| GitHub1s Capability | Decision | Rationale |
|---|---|---|
| Context-aware URL routing (`tree`, `blob#L..`, `pull/:id`, `pulls`, `commit/:sha`, `commits/:ref`, `search?q=`) | **Adopt** | Directly bridges Octo-Free's tree/PR/branch state and GitHub page URL to `github1s.com` in a single click. |
| Per-file & per-folder quick launch into VS Code Web | **Adopt** | Lets users open any file or directory from the sidebar directly in GitHub1s at the active branch or PR head ref. |
| SPA / Turbo URL context tracking (`turbo:load`, `popstate`, `hashchange`) | **Adopt** | Ensures line highlights (`#L10-L20`), active file/commit context, and repo switches stay accurate during GitHub soft navigations. |
| Code search bridge (`github1s.com/owner/repo/search?q=...`) | **Adopt** | Octo-Free searches filenames only; offering a 1-click "Search code in GitHub1s" link from the search input bridges full-text search with zero API rate-limit or privacy cost. |
| Configurable GitHub1s base URL in Options | **Adopt** | Supports self-hosted GitHub1s (`docs/deployment.md`) or compatible mirrors (e.g. `https://github.dev`), validated to safe `https:` origins. |
| Git submodule tree awareness (`type: 'commit'`) | **Adopt** | Fixes broken file/download rendering on submodule entries (like `agent-skills` in this repo) and avoids generating invalid `/blob/` GitHub1s links for submodules. |
| Third-party search backends (Sourcegraph, searchcode) | **Exclude** | Violates `PRIVACY_POLICY.md` ("relies solely on the official GitHub API") and fails for private repos. |
| Passing `githubToken` across origins to `github1s.com` | **Exclude** | Violates `PRIVACY_POLICY.md` and creates credential exposure risk; users authenticate directly on GitHub1s if needed. |
| Embedded VS Code iframe inside the 300px sidebar | **Exclude** | Breaks GitHub CSP, unusable at 300px width, high memory overhead. |
| Built-in AI chat / GitLab / Bitbucket / npmjs adapters | **Exclude** | Out of scope for a GitHub-only Chrome/Firefox sidebar (`matches: ["https://github.com/*"]`). |

## Tech Stack

- TypeScript 5.3 (`strict: true`, `noUnusedLocals`, `noUnusedParameters`)
- React 18.2 + Vite 5.1 + `@crxjs/vite-plugin` (Chrome MV3)
- `build-firefox.cjs` + `zip-dir.cjs` (Firefox MV3)
- Jest 29 + `@testing-library/react` (unit/component tests), Puppeteer 22 + `puppeteer-core` (browser verification), BackstopJS 6.3 (visual regression)

## Commands

```powershell
# Type-check
npx tsc --noEmit

# Unit & component tests
npm test

# Chrome MV3 production build
npm run build

# Firefox MV3 build & AMO package
npm run build:firefox
npx --yes web-ext@latest lint --source-dir dist-firefox

# Visual regression
npm run test:visual
```

## Project Structure

```text
src/
  adapters/
    github.ts        # GitHub REST API client + tree builders
    github1s.ts      # Pure URL parser, GitHub1s URL builder, base-URL sanitizer/storage helpers
    types.ts         # Shared TypeScript interfaces
  components/
    Sidebar.tsx      # Main sidebar container & header/footer controls
    TreeItem.tsx     # Tree row with folder/file/submodule rendering, download & 1s actions
    __tests__/
      Sidebar.test.tsx
  content/
    index.tsx        # Content script injection & Turbo/popstate SPA navigation handling
  options/
    Options.tsx      # Token + GitHub1s instance URL settings
tests/
  adapters/
    github1s.test.ts # Unit tests for URL parsing, building, and validation
  functional/
    sidebar.test.ts  # Puppeteer real-extension E2E tests
```

## Code Style

- Small, pure, single-purpose helper functions with explicit return types and concise docstrings.
- Validate all external/user inputs at boundaries (`normalizeGitHub1sBaseUrl` rejects non-`https:` schemes except `http://localhost` / `http://127.0.0.1`).
- Native `<a href target="_blank" rel="noopener noreferrer">` for external links (keyboard-focusable, middle-click/copy-link friendly, zero `window.open` opener leaks).
- Follow Octo-Free's "Cartoon Studio" palette (`#1e1535`, `#160f2b`, `#ff9f1c`, `#ffbf69`, `#ff6b6b`, `#f5e6d0`, `#a08c72`).

## Testing Strategy

1. **Unit tests (`tests/adapters/github1s.test.ts`)**: Cover every route type (`root`, `tree`, `blob`, `blob#L10-L20`, `pull`, `pull/files`, `pulls`, `commit`, `commits`, `search`), branch names with slashes, special characters, PR mode priority vs. page URL, and malicious URL rejection (`javascript:`, `data:`, `http://evil.com`).
2. **Component tests (`src/components/__tests__/Sidebar.test.tsx`)**: Verify header `Open in GitHub1s` link updates across branches mode, PR mode, search code-in-1s link, per-item `1s` link, submodule rendering, and custom base URL persistence from `chrome.storage.sync`.
3. **Options tests**: Verify saving, validating, rejecting invalid schemes, and resetting the GitHub1s base URL.
4. **Browser runtime & visual tests**:
   - Chrome MV3 loaded via Puppeteer against live `github.com` + console error checks.
   - Firefox MV3 loaded via `puppeteer-core` WebDriver BiDi + `web-ext lint` (0 errors).
   - BackstopJS visual capture/check (`backstop.json`) against local/live verification.

## Security & Privacy Threat Model

- **Credential leakage**: `githubToken` is NEVER included in any GitHub1s URL, query string, or storage read by third-party origins.
- **Open-redirect / XSS via custom base URL**: `validateGitHub1sBaseUrl` parses with `new URL(...)`, rejects embedded credentials (`user:pass@`) and query/hash strings, allows only `https:` (or `http:` strictly for exact `localhost`, `127.0.0.1`, `[::1]`), and returns structured validation errors in Options; `resolveGitHub1sBaseUrl` falls back to `https://github1s.com` on invalid stored values.
- **Tabnabbing**: Every external link uses `target="_blank"` + `rel="noopener noreferrer"`.
- **Untrusted URL segments**: Repo owners, branch refs, file paths, and search queries are encoded cleanly without `innerHTML` or `eval`.

## Boundaries

- **Always do:** Run `npx tsc --noEmit`, `npm test`, `npm run build`, and `npm run build:firefox` after changes; keep `manifest.json` permissions minimal (`storage` only).
- **Ask first:** Adding runtime dependencies, requesting new browser permissions, or transmitting data to third-party APIs automatically.
- **Never do:** Send `githubToken` to `github1s.com`, commit secrets or generated `dist-firefox/` archives, or break existing Chrome/Firefox builds.

## Success Criteria

1. Sidebar header displays an accessible `"Open in GitHub1s"` (`1s`) link whose `href` dynamically tracks:
   - Active PR (`pull/<number>`) when in Pull Requests mode with a PR selected
   - Active branch (`tree/<branch>`) when the user explicitly switched the branch dropdown away from the URL's ref
   - Active GitHub page context (`blob#L..`, `tree`, `commit`, `commits`, `pulls`, `pull`, `search`) when matching the active branch or on branchless code views (normalized `#L10C5-L20C10` -> `#L10-L20`; non-code subroutes like `/issues` or `/actions` fall back to `tree/<branch>`)
2. Hovering/focusing any file or directory row in the tree reveals a keyboard-accessible `1s` link opening that exact file/folder in GitHub1s at the active branch (or PR head repo + ref/sha for fork PRs); git submodules (`type: 'commit'`) render distinctly (`📦`) and do not produce broken `/blob/` links.
3. Typing in the sidebar search box offers a 1-click `"Search code in GitHub1s"` link (`.../search?q=...`) when a query is present.
4. `Options` lets users configure and validate a custom GitHub1s base URL (or reset to `https://github1s.com`), persisted in `chrome.storage.sync`.
5. Content script updates cleanly on GitHub Turbo/popstate/hash navigation without duplicating `#octo-free-root`.
6. All unit/component tests, TypeScript check, Chrome & Firefox builds, `web-ext lint` (0 errors), and real Chrome + Firefox browser smoke checks pass.

## Out of Scope (Deferred)

- Sourcegraph / searchcode inline results inside the sidebar (privacy policy boundary).
- Inline VS Code diff/blame embedding inside the 300px sidebar.
- GitLab / Bitbucket / npmjs support (manifest is GitHub-only).
