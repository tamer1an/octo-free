import {
  DEFAULT_GITHUB1S_BASE_URL,
  parseRepoFromPathname,
  validateGitHub1sBaseUrl,
  resolveGitHub1sBaseUrl,
  parseGitHubLocation,
  buildGitHub1sUrl,
  buildGitHub1sNodeUrl,
  buildGitHub1sSearchUrl,
  resolvePullRequestHeadTarget,
} from '../../src/adapters/github1s';

describe('parseRepoFromPathname', () => {
  it('extracts owner and repo from repository paths', () => {
    expect(parseRepoFromPathname('/tamer1an/octo-free')).toEqual({ owner: 'tamer1an', repo: 'octo-free' });
    expect(parseRepoFromPathname('/facebook/react/blob/main/package.json')).toEqual({ owner: 'facebook', repo: 'react' });
  });

  it('rejects root and reserved GitHub top-level paths', () => {
    expect(parseRepoFromPathname('/')).toBeNull();
    expect(parseRepoFromPathname('/tamer1an')).toBeNull();
    expect(parseRepoFromPathname('/settings/tokens')).toBeNull();
    expect(parseRepoFromPathname('/orgs/google/repositories')).toBeNull();
    expect(parseRepoFromPathname('/marketplace/actions')).toBeNull();
    expect(parseRepoFromPathname('/search')).toBeNull();
    expect(parseRepoFromPathname('/features/copilot')).toBeNull();
  });
});

describe('validateGitHub1sBaseUrl and resolveGitHub1sBaseUrl', () => {
  it('accepts https URLs and normalizes trailing slashes', () => {
    expect(validateGitHub1sBaseUrl('https://github1s.com/')).toEqual({
      valid: true,
      url: 'https://github1s.com',
    });
    expect(validateGitHub1sBaseUrl('https://ide.example.com/github1s/')).toEqual({
      valid: true,
      url: 'https://ide.example.com/github1s',
    });
  });

  it('allows http strictly for localhost, 127.0.0.1, and [::1]', () => {
    expect(validateGitHub1sBaseUrl('http://localhost:8080/')).toEqual({
      valid: true,
      url: 'http://localhost:8080',
    });
    expect(validateGitHub1sBaseUrl('http://127.0.0.1:3000')).toEqual({
      valid: true,
      url: 'http://127.0.0.1:3000',
    });
    expect(validateGitHub1sBaseUrl('http://[::1]:5000')).toEqual({
      valid: true,
      url: 'http://[::1]:5000',
    });
  });

  it('rejects unsafe schemes, non-localhost http, credentials, and query/hash', () => {
    expect(validateGitHub1sBaseUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('data:text/html,<h1>x</h1>').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('http://evil.com').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('http://localhost.evil.com').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('https://user:pass@github1s.com').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('https://github1s.com?q=1').valid).toBe(false);
    expect(validateGitHub1sBaseUrl('https://github1s.com#hash').valid).toBe(false);
  });

  it('falls back to default base URL when stored value is invalid', () => {
    expect(resolveGitHub1sBaseUrl(undefined)).toBe(DEFAULT_GITHUB1S_BASE_URL);
    expect(resolveGitHub1sBaseUrl('javascript:alert(1)')).toBe(DEFAULT_GITHUB1S_BASE_URL);
    expect(resolveGitHub1sBaseUrl('https://github.dev/')).toBe('https://github.dev');
  });
});

describe('parseGitHubLocation', () => {
  it('parses repo root', () => {
    expect(parseGitHubLocation('/tamer1an/octo-free')).toEqual({ kind: 'root' });
  });

  it('parses branch names containing slashes when knownBranches is provided', () => {
    expect(
      parseGitHubLocation(
        '/owner/repo/blob/feature/my-branch/src/Sidebar.tsx',
        '',
        '',
        ['main', 'feature/my-branch']
      )
    ).toEqual({
      kind: 'blob',
      ref: 'feature/my-branch',
      path: 'src/Sidebar.tsx',
      lineHash: '',
    });

    expect(
      parseGitHubLocation(
        '/owner/repo/tree/feature/my-branch/src/components',
        '',
        '',
        ['main', 'feature/my-branch']
      )
    ).toEqual({
      kind: 'tree',
      ref: 'feature/my-branch',
      path: 'src/components',
    });

    expect(
      parseGitHubLocation(
        '/owner/repo/blob/feat/my%231/src/a.ts',
        '',
        '',
        ['main', 'feat/my#1']
      )
    ).toEqual({
      kind: 'blob',
      ref: 'feat/my#1',
      path: 'src/a.ts',
      lineHash: '',
    });
  });

  it('normalizes GitHub line and column range hashes and drops unrelated hashes', () => {
    expect(parseGitHubLocation('/owner/repo/blob/main/src/a.ts', '', '#L10C5-L25C18')).toEqual({
      kind: 'blob',
      ref: 'main',
      path: 'src/a.ts',
      lineHash: '#L10-L25',
    });
    expect(parseGitHubLocation('/owner/repo/blob/main/src/a.ts', '', '#L42')).toEqual({
      kind: 'blob',
      ref: 'main',
      path: 'src/a.ts',
      lineHash: '#L42',
    });
    expect(parseGitHubLocation('/owner/repo/blob/main/README.md', '', '#readme')).toEqual({
      kind: 'blob',
      ref: 'main',
      path: 'README.md',
      lineHash: '',
    });
  });

  it('parses pull, pulls, commit, commits, search, and non-code routes', () => {
    expect(parseGitHubLocation('/owner/repo/pull/42/files', '', '#diff-123')).toEqual({
      kind: 'pull',
      pullNumber: 42,
    });
    expect(parseGitHubLocation('/owner/repo/pulls')).toEqual({ kind: 'pulls' });
    expect(parseGitHubLocation('/owner/repo/commit/abc1234')).toEqual({ kind: 'commit', sha: 'abc1234' });
    expect(parseGitHubLocation('/owner/repo/commits/main')).toEqual({ kind: 'commits', ref: 'main' });
    expect(parseGitHubLocation('/owner/repo/search', '?q=useEffect')).toEqual({
      kind: 'search',
      query: 'useEffect',
    });
    expect(parseGitHubLocation('/owner/repo/issues/12')).toEqual({ kind: 'other' });
    expect(parseGitHubLocation('/owner/repo/actions')).toEqual({ kind: 'other' });
  });
});

describe('buildGitHub1sUrl', () => {
  const base = 'https://github1s.com';

  it('prioritizes selected PR when in pulls mode', () => {
    const url = buildGitHub1sUrl({
      baseUrl: base,
      owner: 'owner',
      repo: 'repo',
      mode: 'pulls',
      branch: 'feature-x',
      selectedPrNumber: 42,
      location: { kind: 'blob', ref: 'main', path: 'README.md', lineHash: '#L1-L5' },
    });
    expect(url).toBe('https://github1s.com/owner/repo/pull/42');
  });

  it('preserves blob path and line numbers when active branch matches page ref', () => {
    const url = buildGitHub1sUrl({
      baseUrl: base,
      owner: 'owner',
      repo: 'repo',
      mode: 'branches',
      branch: 'main',
      selectedPrNumber: null,
      location: { kind: 'blob', ref: 'main', path: 'src/Sidebar.tsx', lineHash: '#L10-L20' },
    });
    expect(url).toBe('https://github1s.com/owner/repo/blob/main/src/Sidebar.tsx#L10-L20');
  });

  it('switches to selected branch tree when user picked a different branch', () => {
    const url = buildGitHub1sUrl({
      baseUrl: base,
      owner: 'owner',
      repo: 'repo',
      mode: 'branches',
      branch: 'dev',
      userSelectedBranch: true,
      selectedPrNumber: null,
      location: { kind: 'blob', ref: 'main', path: 'src/Sidebar.tsx', lineHash: '#L10-L20' },
    });
    expect(url).toBe('https://github1s.com/owner/repo/tree/dev');
  });

  it('preserves branchless routes (commit, pulls, search) unless user switched branch', () => {
    expect(
      buildGitHub1sUrl({
        baseUrl: base,
        owner: 'owner',
        repo: 'repo',
        mode: 'branches',
        branch: 'main',
        selectedPrNumber: null,
        location: { kind: 'commit', sha: 'deadbeef' },
      })
    ).toBe('https://github1s.com/owner/repo/commit/deadbeef');

    expect(
      buildGitHub1sUrl({
        baseUrl: base,
        owner: 'owner',
        repo: 'repo',
        mode: 'branches',
        branch: 'dev',
        userSelectedBranch: true,
        selectedPrNumber: null,
        location: { kind: 'commit', sha: 'deadbeef' },
      })
    ).toBe('https://github1s.com/owner/repo/tree/dev');
  });

  it('falls back to branch tree on non-code pages like issues or actions', () => {
    expect(
      buildGitHub1sUrl({
        baseUrl: base,
        owner: 'owner',
        repo: 'repo',
        mode: 'branches',
        branch: 'feat/my#1',
        selectedPrNumber: null,
        location: { kind: 'other' },
      })
    ).toBe('https://github1s.com/owner/repo/tree/feat/my%231');
  });
});

describe('buildGitHub1sNodeUrl and buildGitHub1sSearchUrl', () => {
  it('builds blob and tree URLs for nodes and returns null for submodules', () => {
    expect(
      buildGitHub1sNodeUrl({
        baseUrl: 'https://github1s.com',
        owner: 'owner',
        repo: 'repo',
        ref: 'main',
        path: 'docs/my file.md',
        type: 'blob',
      })
    ).toBe('https://github1s.com/owner/repo/blob/main/docs/my%20file.md');

    expect(
      buildGitHub1sNodeUrl({
        baseUrl: 'https://github1s.com',
        owner: 'owner',
        repo: 'repo',
        ref: 'main',
        path: 'src/components',
        type: 'tree',
      })
    ).toBe('https://github1s.com/owner/repo/tree/main/src/components');

    expect(
      buildGitHub1sNodeUrl({
        baseUrl: 'https://github1s.com',
        owner: 'owner',
        repo: 'repo',
        ref: 'main',
        path: 'agent-skills',
        type: 'commit',
      })
    ).toBeNull();
  });

  it('supports fork PR target repo and deleted-fork sha fallback', () => {
    expect(
      buildGitHub1sNodeUrl({
        baseUrl: 'https://github1s.com',
        owner: 'fork-user',
        repo: 'repo',
        ref: 'patch-1',
        path: 'README.md',
        type: 'blob',
      })
    ).toBe('https://github1s.com/fork-user/repo/blob/patch-1/README.md');
  });

  it('builds search URL with encoded query', () => {
    expect(buildGitHub1sSearchUrl('https://github1s.com', 'owner', 'repo', 'foo bar')).toBe(
      'https://github1s.com/owner/repo/search?q=foo%20bar'
    );
  });

  it('resolves fork PR head repo and deleted-fork sha fallback', () => {
    expect(
      resolvePullRequestHeadTarget('base-owner', 'repo', {
        number: 1,
        title: 'Fork PR',
        state: 'open',
        html_url: '',
        head: { ref: 'main', sha: 'deadbeef', repo: { full_name: 'fork-user/repo' } },
      })
    ).toEqual({ owner: 'fork-user', repo: 'repo', ref: 'main' });

    expect(
      resolvePullRequestHeadTarget('base-owner', 'repo', {
        number: 2,
        title: 'Deleted fork PR',
        state: 'open',
        html_url: '',
        head: { ref: 'patch-1', sha: 'cafebabe', repo: null },
      })
    ).toEqual({ owner: 'base-owner', repo: 'repo', ref: 'cafebabe' });
  });
});
