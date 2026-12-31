import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';
import Sidebar from '../Sidebar';

// jsdom lacks TextEncoder and a working SubtleCrypto; the real extension always
// runs on https://github.com, where both are natively available.
if (!(global as any).TextEncoder) {
  (global as any).TextEncoder = TextEncoder;
  (global as any).TextDecoder = TextDecoder;
}
if (!(global as any).crypto?.subtle) {
  Object.defineProperty(global, 'crypto', { value: webcrypto, configurable: true });
}

// Mock chrome API
Object.defineProperty(global, 'chrome', {
  value: {
    storage: {
      sync: {
        get: jest.fn((_keys, cb) => cb({ githubToken: 'mock-token' })),
        set: jest.fn((_obj, cb) => cb?.()),
        remove: jest.fn((_key, cb) => cb?.()),
      },
      local: {
        get: jest.fn((_keys, cb) => cb({})),
        set: jest.fn(),
      },
      onChanged: {
        addListener: jest.fn(),
        removeListener: jest.fn(),
      },
    },
    runtime: {
      sendMessage: jest.fn(),
    },
  },
});

const mockPulls = [
  {
    number: 42,
    title: 'Add cool feature',
    state: 'open',
    head: { ref: 'feature-branch', sha: 'abc', repo: { full_name: 'fork-user/test-repo' } },
    html_url: '',
  },
  {
    number: 43,
    title: 'Second PR',
    state: 'open',
    head: { ref: 'second-branch', sha: 'def', repo: { full_name: 'test-owner/test-repo' } },
    html_url: '',
  },
];

const mockPrFiles = [
  { filename: 'README.md', status: 'modified', additions: 12, deletions: 3, changes: 15 },
];

const mockRepoTree = {
  sha: 'root', url: '', truncated: false,
  tree: [
    { path: 'README.md', mode: '100644', type: 'blob', sha: '1' },
    { path: 'src/index.ts', mode: '100644', type: 'blob', sha: '2' },
    { path: 'src/App.tsx', mode: '100644', type: 'blob', sha: '3' },
    { path: '.claude/settings.json', mode: '100644', type: 'blob', sha: '4' },
    { path: 'docs/guide.md', mode: '100644', type: 'blob', sha: '5' },
    { path: 'agent-skills', mode: '160000', type: 'commit', sha: '6' },
  ],
};

// Mock fetch API, branching on the requested URL (most specific first —
// "/pulls/42/files" also contains "/pulls", so it must be checked before it)
global.fetch = jest.fn((url: string) => {
  if (url.includes('/files')) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve(mockPrFiles) });
  }
  if (url.includes('/pulls')) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve(mockPulls) });
  }
  if (url.includes('/git/trees/')) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve(mockRepoTree) });
  }
  if (url.includes('/branches')) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve([{ name: 'main' }, { name: 'dev' }]) });
  }
  return Promise.resolve({ ok: true, json: () => Promise.resolve([{ name: 'main' }]) });
}) as jest.Mock;

describe('Sidebar Component', () => {
  it('renders correctly and toggles state', () => {
    render(<Sidebar owner="test-owner" repo="test-repo" />);

    // Initially open
    expect(screen.getByText('test-repo')).toBeTruthy();

    // Close it
    const closeBtn = screen.getByText('✕');
    fireEvent.click(closeBtn);

    // Now closed
    expect(screen.getByTitle('Open Github File Tree')).toBeTruthy();
  });

  it('switches the dropdown from branches to pull requests and lists them', async () => {
    render(<Sidebar owner="test-owner" repo="test-repo" />);

    await waitFor(() => expect(screen.getByTitle('Show open pull requests')).toBeTruthy());
    fireEvent.click(screen.getByTitle('Show open pull requests'));

    await waitFor(() => expect(screen.getByText('#42 Add cool feature')).toBeTruthy());
  });

  it('shows a PR-scoped file tree with +/- stat badges and links to the file diff on click', async () => {
    render(<Sidebar owner="test-owner" repo="test-repo" />);

    await waitFor(() => expect(screen.getByTitle('Show open pull requests')).toBeTruthy());
    fireEvent.click(screen.getByTitle('Show open pull requests'));

    // README.md also exists in the (unfiltered) branches-mode tree, so wait on
    // the diff badge specifically — it only renders once the PR-scoped tree has loaded.
    await waitFor(() => expect(screen.getByText('+12')).toBeTruthy());
    expect(screen.getByText('README.md')).toBeTruthy();
    expect(screen.getByText('-3')).toBeTruthy();

    const dispatchSpy = jest.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent');
    fireEvent.click(screen.getByText('README.md'));

    await waitFor(() => expect(dispatchSpy).toHaveBeenCalled());
    const anchor = dispatchSpy.mock.instances[dispatchSpy.mock.instances.length - 1] as unknown as HTMLAnchorElement;
    expect(anchor.getAttribute('href')).toMatch(/^\/test-owner\/test-repo\/pull\/42\/files#diff-[0-9a-f]{64}$/);

    dispatchSpy.mockRestore();
  });

  it('restores a persisted closed state from chrome.storage', async () => {
    (chrome.storage.local.get as jest.Mock).mockImplementationOnce((_keys, cb) =>
      cb({ octoFreeUiState: { isOpen: false, mode: 'branches' } })
    );

    render(<Sidebar owner="test-owner" repo="test-repo" />);

    await waitFor(() => expect(screen.getByTitle('Open Github File Tree')).toBeTruthy());
  });

  it('the eye toggle filters the tree to markdown docs and agent config folders, and updates the footer count', async () => {
    render(<Sidebar owner="test-owner" repo="test-repo" />);

    await waitFor(() => expect(screen.getByText('README.md')).toBeTruthy());
    expect(screen.getByText('src')).toBeTruthy();
    expect(screen.getByText('5 files')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Show only docs & agent config'));

    await waitFor(() => expect(screen.queryByText('src')).toBeFalsy());
    expect(screen.getByText('README.md')).toBeTruthy();
    expect(screen.getByText('docs')).toBeTruthy();
    expect(screen.getByText('.claude')).toBeTruthy();
    expect(screen.getByText('3 docs')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Show full file tree'));
    await waitFor(() => expect(screen.getByText('src')).toBeTruthy());
  });

  it('restores a persisted docs-filter-on state from chrome.storage', async () => {
    (chrome.storage.local.get as jest.Mock).mockImplementationOnce((_keys, cb) =>
      cb({ octoFreeUiState: { isOpen: true, mode: 'branches', docsFilterOn: true } })
    );

    render(<Sidebar owner="test-owner" repo="test-repo" />);

    await waitFor(() => expect(screen.getByText('README.md')).toBeTruthy());
    expect(screen.queryByText('src')).toBeFalsy();
  });

  it('pressing "/" focuses the search input, but not while typing elsewhere', async () => {
    render(<Sidebar owner="test-owner" repo="test-repo" />);

    const search = await screen.findByPlaceholderText(/Search files/) as HTMLInputElement;
    expect(document.activeElement).not.toBe(search);

    fireEvent.keyDown(document, { key: '/' });
    expect(document.activeElement).toBe(search);

    search.blur();
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    fireEvent.keyDown(document, { key: '/' });
    expect(document.activeElement).toBe(other);
    document.body.removeChild(other);
  });

  it('builds contextual header and per-item GitHub1s links across branches, blobs, and PRs', async () => {
    render(
      <Sidebar
        owner="test-owner"
        repo="test-repo"
        location={{ pathname: '/test-owner/test-repo/blob/dev/src/index.ts', search: '', hash: '#L10C2-L20C8' }}
      />
    );

    const headerLink = await screen.findByRole('link', { name: 'Open in GitHub1s' });
    await waitFor(() =>
      expect(headerLink.getAttribute('href')).toBe(
        'https://github1s.com/test-owner/test-repo/blob/dev/src/index.ts#L10-L20'
      )
    );

    // Per-item link for file uses active branch ('dev')
    const file1s = await screen.findByRole('link', { name: 'Open README.md in GitHub1s' });
    expect(file1s.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/blob/dev/README.md');
    expect(file1s.getAttribute('target')).toBe('_blank');
    expect(file1s.getAttribute('rel')).toContain('noopener');

    // Submodule renders without a 1s blob link
    expect(screen.getByText('agent-skills')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open agent-skills in GitHub1s' })).toBeFalsy();

    // Switch to Pull Requests mode -> header link switches to PR #42 and file 1s targets fork repo
    fireEvent.click(screen.getByTitle('Show open pull requests'));
    await waitFor(() =>
      expect(headerLink.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/pull/42')
    );
    await waitFor(() => expect(screen.getByText('+12')).toBeTruthy());
    const prFile1s = screen.getByRole('link', { name: 'Open README.md in GitHub1s' });
    expect(prFile1s.getAttribute('href')).toBe('https://github1s.com/fork-user/test-repo/blob/feature-branch/README.md');
  });

  it('shows a Search code in GitHub1s link when typing in search and respects custom base URL', async () => {
    (chrome.storage.sync.get as jest.Mock).mockImplementation((_keys, cb) =>
      cb({ githubToken: 'mock-token', github1sBaseUrl: 'https://ide.example.com/' })
    );

    render(<Sidebar owner="test-owner" repo="test-repo" />);
    const search = (await screen.findByPlaceholderText(/Search files/)) as HTMLInputElement;

    fireEvent.change(search, { target: { value: 'useEffect' } });
    const search1s = await screen.findByRole('link', { name: /Search code .* in GitHub1s/i });
    expect(search1s.getAttribute('href')).toBe('https://ide.example.com/test-owner/test-repo/search?q=useEffect');
  });

  it('does not trigger file navigation when clicking a row 1s link and reacts to storage.onChanged', async () => {
    (chrome.storage.sync.get as jest.Mock).mockImplementation((_keys, cb) =>
      cb({ githubToken: 'mock-token' })
    );

    render(<Sidebar owner="test-owner" repo="test-repo" />);
    const file1s = await screen.findByRole('link', { name: 'Open README.md in GitHub1s' });

    const dispatchSpy = jest.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent');
    fireEvent.click(file1s);
    expect(dispatchSpy.mock.instances.every(el => el === (file1s as unknown))).toBe(true);
    dispatchSpy.mockRestore();

    const calls = (chrome.storage.onChanged.addListener as jest.Mock).mock.calls;
    const listener = calls[calls.length - 1]?.[0];
    expect(listener).toBeDefined();
    act(() => {
      listener({ github1sBaseUrl: { newValue: 'https://github.dev' } }, 'sync');
    });

    await waitFor(() =>
      expect(file1s.getAttribute('href')).toBe('https://github.dev/test-owner/test-repo/blob/main/README.md')
    );
  });

  it('selects the matching PR from the GitHub URL when switching to Pull Requests mode', async () => {
    render(
      <Sidebar
        owner="test-owner"
        repo="test-repo"
        location={{ pathname: '/test-owner/test-repo/pull/43', search: '', hash: '' }}
      />
    );

    await waitFor(() => expect(screen.getByTitle('Show open pull requests')).toBeTruthy());
    fireEvent.click(screen.getByTitle('Show open pull requests'));

    const headerLink = screen.getByRole('link', { name: 'Open in GitHub1s' });
    await waitFor(() =>
      expect(headerLink.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/pull/43')
    );
  });

  it('switches header 1s link when selecting another branch and resets override on URL navigation', async () => {
    const { rerender } = render(
      <Sidebar
        owner="test-owner"
        repo="test-repo"
        location={{ pathname: '/test-owner/test-repo/blob/main/README.md', search: '', hash: '#L1-L5' }}
      />
    );

    const headerLink = await screen.findByRole('link', { name: 'Open in GitHub1s' });
    await waitFor(() =>
      expect(headerLink.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/blob/main/README.md#L1-L5')
    );

    const branchSelect = await screen.findByLabelText('Select branch');
    fireEvent.change(branchSelect, { target: { value: 'dev' } });
    expect(headerLink.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/tree/dev');

    rerender(
      <Sidebar
        owner="test-owner"
        repo="test-repo"
        location={{ pathname: '/test-owner/test-repo/blob/dev/src/index.ts', search: '', hash: '#L3' }}
      />
    );
    await waitFor(() =>
      expect(headerLink.getAttribute('href')).toBe('https://github1s.com/test-owner/test-repo/blob/dev/src/index.ts#L3')
    );
  });

  it('does not leave pullsLoading stuck when switching back to Branches before PRs resolve', async () => {
    let resolvePulls!: (value: unknown) => void;
    let pullFetchCount = 0;
    const origFetch = global.fetch;
    global.fetch = jest.fn((url: string) => {
      if (url.includes('/pulls') && pullFetchCount++ === 0) {
        return new Promise(res => {
          resolvePulls = res;
        });
      }
      return (origFetch as jest.Mock)(url);
    }) as jest.Mock;

    try {
      render(<Sidebar owner="test-owner" repo="test-repo" />);
      await waitFor(() => expect(screen.getByTitle('Show open pull requests')).toBeTruthy());

      // Start PR fetch, then cancel by switching back to Branches before it resolves
      fireEvent.click(screen.getByTitle('Show open pull requests'));
      await waitFor(() => expect(screen.getByText(/Loading pull requests/)).toBeTruthy());
      fireEvent.click(screen.getByTitle('Show branches'));

      resolvePulls({ ok: true, json: () => Promise.resolve(mockPulls) });

      // Switching back to Pull Requests must re-trigger and finish loading
      fireEvent.click(screen.getByTitle('Show open pull requests'));
      await waitFor(() => expect(screen.getByText('#42 Add cool feature')).toBeTruthy());
    } finally {
      global.fetch = origFetch;
    }
  });
});
