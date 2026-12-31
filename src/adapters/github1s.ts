import { GitHubPullRequest, TreeNode } from './types';

export const DEFAULT_GITHUB1S_BASE_URL = 'https://github1s.com';
export const GITHUB1S_BASE_URL_KEY = 'github1sBaseUrl';

const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const RESERVED_GITHUB_PATHS = new Set([
  'about',
  'account',
  'apps',
  'codespaces',
  'collections',
  'contact',
  'customer-stories',
  'enterprise',
  'events',
  'explore',
  'features',
  'followers',
  'following',
  'gist',
  'import',
  'issues',
  'login',
  'logout',
  'marketplace',
  'new',
  'notifications',
  'organizations',
  'orgs',
  'packages',
  'pricing',
  'projects',
  'pulls',
  'repositories',
  'resources',
  'search',
  'security',
  'settings',
  'signup',
  'site',
  'solutions',
  'sponsors',
  'stars',
  'team',
  'topics',
  'trending',
  'users',
  'watching',
]);

export type GitHubPageContext =
  | { kind: 'root' }
  | { kind: 'tree'; ref: string; path: string }
  | { kind: 'blob'; ref: string; path: string; lineHash: string }
  | { kind: 'pull'; pullNumber: number }
  | { kind: 'pulls' }
  | { kind: 'commit'; sha: string }
  | { kind: 'commits'; ref?: string }
  | { kind: 'search'; query: string }
  | { kind: 'other' };

export type BaseUrlValidationResult =
  | { valid: true; url: string }
  | { valid: false; error: string };

/**
 * Extracts `{ owner, repo }` from a GitHub pathname, returning `null` for
 * root or non-repository GitHub routes (settings, orgs, marketplace, etc.).
 */
export function parseRepoFromPathname(pathname: string): { owner: string; repo: string } | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  if (RESERVED_GITHUB_PATHS.has(parts[0].toLowerCase())) return null;
  return { owner: parts[0], repo: parts[1] };
}

/**
 * Validates a user-configured GitHub1s base URL for Options input.
 * Allows `https:` URLs (and `http:` strictly for localhost / loopback).
 */
export function validateGitHub1sBaseUrl(raw: string): BaseUrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'URL cannot be empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid URL (e.g. https://github1s.com).' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL must not contain embedded credentials.' };
  }

  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp = parsed.protocol === 'http:' && LOCALHOST_HOSTS.has(parsed.hostname.toLowerCase());
  if (!isHttps && !isLocalHttp) {
    return { valid: false, error: 'Only https:// URLs (or http://localhost for local dev) are allowed.' };
  }

  if (parsed.search || parsed.hash) {
    return { valid: false, error: 'Base URL must not include query parameters or fragments.' };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { valid: true, url: `${parsed.origin}${cleanPath}` };
}

/**
 * Returns a sanitized GitHub1s base URL, falling back to `https://github1s.com`
 * when the stored value is missing or invalid.
 */
export function resolveGitHub1sBaseUrl(raw?: string): string {
  if (!raw) return DEFAULT_GITHUB1S_BASE_URL;
  const result = validateGitHub1sBaseUrl(raw);
  return result.valid ? result.url : DEFAULT_GITHUB1S_BASE_URL;
}

function encodePathSegments(value: string): string {
  return value
    .split('/')
    .filter(Boolean)
    .map(seg => {
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
}

function normalizeLineHash(hash: string): string {
  const match = hash.match(/^#L(\d+)(?:C\d+)?(?:-L(\d+)(?:C\d+)?)?$/i);
  if (!match) return '';
  return match[2] ? `#L${match[1]}-L${match[2]}` : `#L${match[1]}`;
}

function splitRefAndPath(segments: string[], knownBranches: string[]): { ref: string; path: string } {
  if (segments.length === 0) return { ref: '', path: '' };
  const joined = segments.join('/');

  if (knownBranches.length > 0) {
    // Match longest known branch first so `feat/foo` beats `feat` when both exist.
    // Compare both raw and percent-encoded forms since GitHub pathnames encode `#`, spaces, etc.
    const sorted = [...knownBranches].sort((a, b) => b.length - a.length);
    for (const branch of sorted) {
      const encoded = encodePathSegments(branch);
      if (joined === branch || joined === encoded) {
        return { ref: branch, path: '' };
      }
      if (joined.startsWith(`${branch}/`)) {
        return { ref: branch, path: joined.slice(branch.length + 1) };
      }
      if (joined.startsWith(`${encoded}/`)) {
        return { ref: branch, path: joined.slice(encoded.length + 1) };
      }
    }
  }

  return {
    ref: segments[0],
    path: segments.slice(1).join('/'),
  };
}

/**
 * Parses a GitHub repository URL into a structured context matching GitHub1s routes.
 */
export function parseGitHubLocation(
  pathname: string,
  search: string = '',
  hash: string = '',
  knownBranches: string[] = []
): GitHubPageContext {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return { kind: 'other' };
  if (parts.length === 2) return { kind: 'root' };

  const subroute = parts[2];
  const rest = parts.slice(3);

  switch (subroute) {
    case 'tree': {
      const { ref, path } = splitRefAndPath(rest, knownBranches);
      return { kind: 'tree', ref, path };
    }
    case 'blob': {
      const { ref, path } = splitRefAndPath(rest, knownBranches);
      return { kind: 'blob', ref, path, lineHash: normalizeLineHash(hash) };
    }
    case 'pull': {
      if (rest[0] && /^\d+$/.test(rest[0])) {
        return { kind: 'pull', pullNumber: Number(rest[0]) };
      }
      return { kind: 'other' };
    }
    case 'pulls':
      return { kind: 'pulls' };
    case 'commit':
      return rest[0] ? { kind: 'commit', sha: rest[0] } : { kind: 'other' };
    case 'commits':
      return { kind: 'commits', ref: rest.length > 0 ? rest.join('/') : undefined };
    case 'search': {
      const query = new URLSearchParams(search).get('q') ?? '';
      return { kind: 'search', query };
    }
    default:
      return { kind: 'other' };
  }
}

export interface BuildGitHub1sUrlParams {
  baseUrl?: string;
  owner: string;
  repo: string;
  mode: 'branches' | 'pulls';
  branch: string;
  userSelectedBranch?: boolean;
  selectedPrNumber: number | null;
  location: GitHubPageContext;
}

/**
 * Builds the contextual GitHub1s URL for the sidebar's main action button.
 */
export function buildGitHub1sUrl(params: BuildGitHub1sUrlParams): string {
  const base = resolveGitHub1sBaseUrl(params.baseUrl);
  const repoPrefix = `${base}/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`;

  if (params.mode === 'pulls' && params.selectedPrNumber != null) {
    return `${repoPrefix}/pull/${params.selectedPrNumber}`;
  }

  const encodedBranch = params.branch ? encodePathSegments(params.branch) : '';
  const fallbackTree = encodedBranch ? `${repoPrefix}/tree/${encodedBranch}` : repoPrefix;

  if (params.userSelectedBranch) {
    return fallbackTree;
  }

  const loc = params.location;
  switch (loc.kind) {
    case 'blob': {
      if (!loc.ref || !loc.path) return fallbackTree;
      if (params.branch && loc.ref !== params.branch) return fallbackTree;
      return `${repoPrefix}/blob/${encodePathSegments(loc.ref)}/${encodePathSegments(loc.path)}${loc.lineHash}`;
    }
    case 'tree': {
      if (!loc.ref) return fallbackTree;
      if (params.branch && loc.ref !== params.branch) return fallbackTree;
      const suffix = loc.path ? `/${encodePathSegments(loc.path)}` : '';
      return `${repoPrefix}/tree/${encodePathSegments(loc.ref)}${suffix}`;
    }
    case 'pull':
      return `${repoPrefix}/pull/${loc.pullNumber}`;
    case 'pulls':
      return `${repoPrefix}/pulls`;
    case 'commit':
      return `${repoPrefix}/commit/${encodePathSegments(loc.sha)}`;
    case 'commits':
      return loc.ref ? `${repoPrefix}/commits/${encodePathSegments(loc.ref)}` : `${repoPrefix}/commits`;
    case 'search':
      return loc.query
        ? `${repoPrefix}/search?q=${encodeURIComponent(loc.query)}`
        : `${repoPrefix}/search`;
    case 'root':
    case 'other':
    default:
      return fallbackTree;
  }
}

export interface BuildGitHub1sNodeUrlParams {
  baseUrl?: string;
  owner: string;
  repo: string;
  ref: string;
  path: string;
  type: TreeNode['type'];
}

/**
 * Builds a GitHub1s URL for a specific file (`blob`) or folder (`tree`).
 * Returns `null` for git submodules (`commit`) which are external repo pointers.
 */
export function buildGitHub1sNodeUrl(params: BuildGitHub1sNodeUrlParams): string | null {
  if (params.type === 'commit' || !params.ref || !params.path) {
    return null;
  }
  const base =
    params.baseUrl === DEFAULT_GITHUB1S_BASE_URL
      ? DEFAULT_GITHUB1S_BASE_URL
      : resolveGitHub1sBaseUrl(params.baseUrl);
  const route = params.type === 'tree' ? 'tree' : 'blob';
  return `${base}/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${route}/${encodePathSegments(params.ref)}/${encodePathSegments(params.path)}`;
}

/**
 * Builds a GitHub1s code-search URL for the given query.
 */
export function buildGitHub1sSearchUrl(
  baseUrl: string | undefined,
  owner: string,
  repo: string,
  query: string
): string {
  const base = resolveGitHub1sBaseUrl(baseUrl);
  const trimmed = query.trim();
  const baseSearch = `${base}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/search`;
  return trimmed ? `${baseSearch}?q=${encodeURIComponent(trimmed)}` : baseSearch;
}

/**
 * Resolves the repository + ref where a PR's head files actually live,
 * handling cross-repository fork PRs and deleted-fork SHA fallbacks.
 */
export function resolvePullRequestHeadTarget(
  baseOwner: string,
  baseRepo: string,
  pr?: GitHubPullRequest
): { owner: string; repo: string; ref: string } {
  if (!pr) {
    return { owner: baseOwner, repo: baseRepo, ref: '' };
  }
  const fullName = pr.head.repo?.full_name;
  if (fullName && fullName.includes('/')) {
    const [headOwner, headRepo] = fullName.split('/');
    return { owner: headOwner, repo: headRepo, ref: pr.head.ref };
  }
  // Fork repo deleted (head.repo === null): fall back to commit SHA on base repo.
  return {
    owner: baseOwner,
    repo: baseRepo,
    ref: pr.head.repo === null ? pr.head.sha : pr.head.ref,
  };
}
