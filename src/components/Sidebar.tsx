import React, { useState, useEffect, useRef, useMemo } from 'react';
import TreeItem from './TreeItem';
import {
  fetchRepoTree,
  fetchBranches,
  fetchFileContent,
  fetchPullRequests,
  fetchPullRequestFiles,
  buildPrTree,
} from '../adapters/github';
import {
  DEFAULT_GITHUB1S_BASE_URL,
  GITHUB1S_BASE_URL_KEY,
  buildGitHub1sNodeUrl,
  buildGitHub1sSearchUrl,
  buildGitHub1sUrl,
  parseGitHubLocation,
  resolveGitHub1sBaseUrl,
  resolvePullRequestHeadTarget,
} from '../adapters/github1s';
import { TreeNode, GitHubPullRequest } from '../adapters/types';
import { CS, ensureOctoStyles } from './theme';

type RefMode = 'branches' | 'pulls';
interface PersistedUiState {
  isOpen: boolean;
  mode: RefMode;
  docsFilterOn: boolean;
}
const UI_STATE_KEY = 'octoFreeUiState';

// Directories where AI coding agents keep their instructions/skills/rules —
// worth surfacing on their own since they're easy to miss buried in a full tree.
const AGENT_CONFIG_FOLDERS = new Set([
  '.claude',
  '.github',
  '.cursor',
  '.windsurf',
  '.gemini',
  '.opencode',
  '.continue',
  '.aider',
]);
const isMarkdownFile = (name: string) => /\.mdx?$/i.test(name);

// Prunes a tree down to markdown files and whole agent-config folders,
// keeping the folder chain leading to each match so context isn't lost.
function filterDocsAndConfigTree(nodes: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === 'tree') {
      if (AGENT_CONFIG_FOLDERS.has(node.name)) {
        result.push(node);
        continue;
      }
      const filteredChildren = filterDocsAndConfigTree(node.children);
      if (filteredChildren.length > 0) {
        result.push({ ...node, children: filteredChildren });
      }
    } else if (node.type === 'blob' && isMarkdownFile(node.name)) {
      result.push(node);
    }
  }
  return result;
}

// GitHub's PR "Files changed" tab anchors each diff as #diff-<sha256 hex of the file path>
async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface SidebarLocation {
  pathname: string;
  search: string;
  hash: string;
}

interface SidebarProps {
  owner: string;
  repo: string;
  location?: SidebarLocation;
}

const Sidebar: React.FC<SidebarProps> = ({ owner, repo, location }) => {
  const [isOpen, setIsOpenState] = useState(true);
  const [mode, setModeState] = useState<RefMode>('branches');
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [branch, setBranch] = useState('main');
  const [branches, setBranches] = useState<string[]>([]);
  const [savedBranch, setSavedBranch] = useState('main');
  const [userSelectedBranch, setUserSelectedBranch] = useState(false);
  const [pulls, setPulls] = useState<GitHubPullRequest[]>([]);
  const [pullsLoading, setPullsLoading] = useState(false);
  const [pullsError, setPullsError] = useState('');
  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPrivateHint, setIsPrivateHint] = useState(false);
  const [docsFilterOn, setDocsFilterOnState] = useState(false);
  const [github1sBaseUrl, setGithub1sBaseUrl] = useState(DEFAULT_GITHUB1S_BASE_URL);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const uiStateRef = useRef<PersistedUiState>({ isOpen: true, mode: 'branches', docsFilterOn: false });
  const userSelectedBranchRef = useRef(false);

  const effectiveLocation: SidebarLocation = location ?? {
    pathname: `/${owner}/${repo}`,
    search: '',
    hash: '',
  };
  const latestLocationRef = useRef<SidebarLocation>(effectiveLocation);
  latestLocationRef.current = effectiveLocation;

  const parsedLocation = useMemo(
    () => parseGitHubLocation(effectiveLocation.pathname, effectiveLocation.search, effectiveLocation.hash, branches),
    [effectiveLocation.pathname, effectiveLocation.search, effectiveLocation.hash, branches]
  );

  const persistUiPatch = (patch: Partial<PersistedUiState>) => {
    uiStateRef.current = { ...uiStateRef.current, ...patch };
    chrome.storage.local.set({ [UI_STATE_KEY]: uiStateRef.current });
  };

  const setIsOpen = (next: boolean) => {
    setIsOpenState(next);
    persistUiPatch({ isOpen: next });
  };

  const setDocsFilterOn = (next: boolean) => {
    setDocsFilterOnState(next);
    persistUiPatch({ docsFilterOn: next });
  };

  useEffect(() => {
    ensureOctoStyles();
  }, []);

  useEffect(() => {
    chrome.storage.local.get([UI_STATE_KEY], result => {
      const saved: Partial<PersistedUiState> = result?.[UI_STATE_KEY] || {};
      uiStateRef.current = { ...uiStateRef.current, ...saved };
      if (typeof saved.isOpen === 'boolean') setIsOpenState(saved.isOpen);
      if (saved.mode) setModeState(saved.mode);
      if (typeof saved.docsFilterOn === 'boolean') setDocsFilterOnState(saved.docsFilterOn);
    });
  }, []);

  useEffect(() => {
    chrome.storage.sync.get([GITHUB1S_BASE_URL_KEY], result => {
      setGithub1sBaseUrl(resolveGitHub1sBaseUrl(result?.[GITHUB1S_BASE_URL_KEY]));
    });

    const storageEvents = chrome.storage?.onChanged;
    if (!storageEvents?.addListener) return;

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName === 'sync' && changes[GITHUB1S_BASE_URL_KEY]) {
        setGithub1sBaseUrl(resolveGitHub1sBaseUrl(changes[GITHUB1S_BASE_URL_KEY].newValue));
      }
    };
    storageEvents.addListener(handleStorageChange);
    return () => storageEvents.removeListener(handleStorageChange);
  }, []);

  // "/" focuses our search in capture phase so GitHub's bubble-phase listener doesn't steal focus.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      const isTyping =
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || (active as HTMLElement).isContentEditable);
      if (isTyping) return;
      e.preventDefault();
      e.stopPropagation();
      searchInputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen]);

  // Reset manual branch override when the browser navigates to a new GitHub URL.
  useEffect(() => {
    userSelectedBranchRef.current = false;
    setUserSelectedBranch(false);
    if ((parsedLocation.kind === 'blob' || parsedLocation.kind === 'tree') && parsedLocation.ref) {
      if (branches.includes(parsedLocation.ref)) {
        setBranch(parsedLocation.ref);
        setSavedBranch(parsedLocation.ref);
      }
    }
  }, [effectiveLocation.pathname]);

  const switchToBranches = () => {
    setModeState('branches');
    persistUiPatch({ mode: 'branches' });
    setBranch(savedBranch);
  };

  const switchToPulls = () => {
    setModeState('pulls');
    persistUiPatch({ mode: 'pulls' });
    setSavedBranch(branch);
    if (pulls.length > 0) {
      const urlPr = parsedLocation.kind === 'pull' ? pulls.find(p => p.number === parsedLocation.pullNumber) : undefined;
      const chosen = urlPr ?? pulls[0];
      setSelectedPrNumber(chosen.number);
      setBranch(chosen.head.ref);
    }
  };

  useEffect(() => {
    if (mode !== 'pulls' || pulls.length > 0 || pullsLoading) return;
    let cancelled = false;
    setPullsLoading(true);
    chrome.storage.sync.get(['githubToken'], async result => {
      try {
        const data = await fetchPullRequests(owner, repo, result.githubToken);
        if (cancelled) return;
        setPulls(data);
        setPullsError('');
        if (data.length > 0) {
          const urlPr = parsedLocation.kind === 'pull' ? data.find(p => p.number === parsedLocation.pullNumber) : undefined;
          const chosen = urlPr ?? data[0];
          setSelectedPrNumber(chosen.number);
          setBranch(chosen.head.ref);
        }
      } catch (e: any) {
        if (!cancelled) setPullsError(e.message || 'Failed to fetch pull requests');
      } finally {
        if (!cancelled) setPullsLoading(false);
      }
    });
    return () => {
      cancelled = true;
      setPullsLoading(false);
    };
  }, [mode, owner, repo]);

  const handleSelectPull = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const number = Number(e.target.value);
    const pr = pulls.find(p => p.number === number);
    if (!pr) return;
    setSelectedPrNumber(number);
    setBranch(pr.head.ref);
  };

  useEffect(() => {
    let cancelled = false;
    chrome.storage.sync.get(['githubToken'], async result => {
      try {
        const branchData = await fetchBranches(owner, repo, result.githubToken);
        if (cancelled) return;
        const branchNames = branchData.map(b => b.name);
        setBranches(branchNames);

        const currentLoc = latestLocationRef.current;
        const initialLoc = parseGitHubLocation(
          currentLoc.pathname,
          currentLoc.search,
          currentLoc.hash,
          branchNames
        );
        const urlRef =
          (initialLoc.kind === 'blob' || initialLoc.kind === 'tree') && branchNames.includes(initialLoc.ref)
            ? initialLoc.ref
            : undefined;
        const defaultBranch =
          urlRef ??
          (branchNames.includes('master')
            ? 'master'
            : branchNames.includes('main')
              ? 'main'
              : branchNames[0]);
        if (defaultBranch && !userSelectedBranchRef.current) {
          setBranch(defaultBranch);
          setSavedBranch(defaultBranch);
        }
      } catch (e) {
        console.error('Failed to load branches', e);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [owner, repo]);

  useEffect(() => {
    if (mode !== 'branches' || !branch) return;
    let cancelled = false;
    setLoading(true);
    chrome.storage.sync.get(['githubToken'], async result => {
      try {
        const data = await fetchRepoTree(owner, repo, branch, result.githubToken);
        if (cancelled) return;
        setTree(data);
        setError('');
        setIsPrivateHint(false);
      } catch (err: any) {
        if (cancelled) return;
        setError(err.message || 'Failed to fetch repo tree');
        setIsPrivateHint(!!err.isPrivateRepoHint || !!err.isAuthError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [owner, repo, branch, mode]);

  useEffect(() => {
    if (mode !== 'pulls' || selectedPrNumber == null) return;
    let cancelled = false;
    setLoading(true);
    chrome.storage.sync.get(['githubToken'], async result => {
      try {
        const files = await fetchPullRequestFiles(owner, repo, selectedPrNumber, result.githubToken);
        if (cancelled) return;
        setTree(buildPrTree(files));
        setError('');
        setIsPrivateHint(false);
      } catch (err: any) {
        if (cancelled) return;
        setError(err.message || 'Failed to fetch pull request files');
        setIsPrivateHint(!!err.isPrivateRepoHint || !!err.isAuthError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [owner, repo, mode, selectedPrNumber]);

  const activePr = useMemo(
    () => (mode === 'pulls' && selectedPrNumber != null ? pulls.find(p => p.number === selectedPrNumber) : undefined),
    [mode, pulls, selectedPrNumber]
  );

  const nodeTarget = useMemo(() => {
    if (mode === 'pulls' && activePr) {
      return resolvePullRequestHeadTarget(owner, repo, activePr);
    }
    return { owner, repo, ref: branch };
  }, [mode, activePr, owner, repo, branch]);

  const headerGithub1sUrl = useMemo(
    () =>
      buildGitHub1sUrl({
        baseUrl: github1sBaseUrl,
        owner,
        repo,
        mode,
        branch,
        userSelectedBranch,
        selectedPrNumber,
        location: parsedLocation,
      }),
    [github1sBaseUrl, owner, repo, mode, branch, userSelectedBranch, selectedPrNumber, parsedLocation]
  );

  const handleNodeClick = async (node: TreeNode) => {
    if (node.type !== 'blob') return;
    const url =
      mode === 'pulls' && selectedPrNumber != null
        ? `/${owner}/${repo}/pull/${selectedPrNumber}/files#diff-${await sha256Hex(node.path)}`
        : `/${owner}/${repo}/blob/${branch}/${node.path}`;
    const link = document.createElement('a');
    link.href = url;
    document.body.appendChild(link);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    document.body.removeChild(link);
  };

  const handleDownloadFile = async (e: React.MouseEvent, node: TreeNode) => {
    e.stopPropagation();
    if (node.type !== 'blob') return;
    chrome.storage.sync.get(['githubToken'], async result => {
      try {
        const blob = await fetchFileContent(nodeTarget.owner, nodeTarget.repo, node.path, nodeTarget.ref, result.githubToken);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = node.name;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } catch (err) {
        console.error('Failed to download file', err);
      }
    });
  };

  const renderTree = (nodes: TreeNode[]) =>
    nodes.map(node => (
      <TreeItem
        key={node.path}
        label={node.name}
        nodeType={node.type}
        additions={node.additions}
        deletions={node.deletions}
        github1sUrl={buildGitHub1sNodeUrl({
          baseUrl: github1sBaseUrl,
          owner: nodeTarget.owner,
          repo: nodeTarget.repo,
          ref: nodeTarget.ref,
          path: node.path,
          type: node.type,
        })}
        onClick={() => handleNodeClick(node)}
        onIconClick={e => handleDownloadFile(e, node)}
      >
        {node.children && node.children.length > 0 ? renderTree(node.children) : null}
      </TreeItem>
    ));

  const displayedTree = useMemo(
    () => (docsFilterOn ? filterDocsAndConfigTree(tree) : tree),
    [tree, docsFilterOn]
  );

  const allFiles = useMemo(() => {
    const files: TreeNode[] = [];
    const collect = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.type === 'blob') files.push(n);
        if (n.children) collect(n.children);
      }
    };
    collect(displayedTree);
    return files;
  }, [displayedTree]);

  if (!isOpen) {
    return (
      <button
        type="button"
        style={{
          pointerEvents: 'auto',
          position: 'fixed',
          bottom: '28px',
          left: '28px',
          width: '56px',
          height: '56px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          cursor: 'pointer',
          background: `linear-gradient(135deg, ${CS.orange}, ${CS.coral})`,
          color: '#fff',
          border: 'none',
          borderRadius: '50%',
          fontFamily: CS.font,
          fontSize: '26px',
          boxShadow: `0 6px 24px rgba(255,100,30,0.55), ${CS.glow}`,
          transition: 'transform 0.18s ease, box-shadow 0.18s ease',
          zIndex: 2147483647,
          animation: 'octo-pop 0.25s ease',
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLButtonElement).style.transform = 'scale(1.12)';
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLButtonElement).style.transform = 'scale(1)';
        }}
        onClick={() => setIsOpen(true)}
        title="Open Github File Tree"
      >
        🐙
      </button>
    );
  }

  const trimmedSearch = searchQuery.trim();

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchQuery(value);
    const matchedFile = allFiles.find(f => f.path === value);
    if (matchedFile) {
      handleNodeClick(matchedFile);
      setSearchQuery('');
    }
  };

  return (
    <div
      style={{
        pointerEvents: 'auto',
        width: '300px',
        height: '100vh',
        backgroundColor: CS.bg,
        color: CS.text,
        fontFamily: CS.font,
        borderRight: `1px solid ${CS.border}`,
        boxShadow: '4px 0 32px rgba(0,0,0,0.6)',
        display: 'flex',
        flexDirection: 'column',
        animation: 'octo-pop 0.2s ease',
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          background: `linear-gradient(160deg, #2a1a50 0%, ${CS.bgHeader} 100%)`,
          padding: '18px 16px 14px',
          borderBottom: `1px solid ${CS.border}`,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span style={{ fontSize: '22px', flexShrink: 0 }}>🐙</span>
            <span
              style={{
                fontFamily: CS.fontHead,
                fontSize: '17px',
                fontWeight: 400,
                color: CS.orange,
                letterSpacing: '0.3px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {repo}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <a
              href={headerGithub1sUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open in GitHub1s"
              title="Open current view in GitHub1s (VS Code)"
              className="octo-1s-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
                background: 'rgba(255,159,28,0.14)',
                color: CS.amber,
                border: `1px solid ${CS.border}`,
                borderRadius: '8px',
                padding: '4px 9px',
                minHeight: '26px',
                fontWeight: 800,
                fontSize: '12px',
                fontFamily: CS.font,
                lineHeight: '1.6',
                textDecoration: 'none',
                transition: 'color 0.15s, background 0.15s',
              }}
            >
              1s ↗
            </a>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close sidebar"
              style={{
                flexShrink: 0,
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.07)',
                color: CS.muted,
                border: `1px solid ${CS.border}`,
                borderRadius: '8px',
                padding: '4px 10px',
                fontWeight: 700,
                fontSize: '13px',
                fontFamily: CS.font,
                lineHeight: '1.6',
                transition: 'color 0.15s, background 0.15s',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.color = '#fff';
                (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,100,50,0.25)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.color = CS.muted;
                (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.07)';
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Branch / PR mode toggle */}
        {branches.length > 0 && (
          <>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
              {(['branches', 'pulls'] as RefMode[]).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => (m === 'branches' ? switchToBranches() : switchToPulls())}
                  title={m === 'branches' ? 'Show branches' : 'Show open pull requests'}
                  style={{
                    flex: 1,
                    cursor: 'pointer',
                    background: mode === m ? `linear-gradient(135deg, ${CS.orange}, ${CS.coral})` : 'rgba(255,255,255,0.05)',
                    color: mode === m ? '#fff' : CS.muted,
                    border: `1px solid ${CS.border}`,
                    borderRadius: '10px',
                    fontFamily: CS.font,
                    fontWeight: 700,
                    fontSize: '12px',
                    padding: '6px 8px',
                    transition: 'background 0.15s, color 0.15s',
                  }}
                >
                  {m === 'branches' ? '⎇ Branches' : '⇄ Pull Requests'}
                </button>
              ))}
            </div>

            {mode === 'branches' ? (
              <div style={{ marginBottom: '10px', position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '13px',
                    pointerEvents: 'none',
                    color: CS.orange,
                  }}
                >
                  ⎇
                </span>
                <select
                  value={branch}
                  onChange={e => {
                    userSelectedBranchRef.current = true;
                    setUserSelectedBranch(true);
                    setBranch(e.target.value);
                    setSavedBranch(e.target.value);
                  }}
                  aria-label="Select branch"
                  className="octo-branch-select"
                  style={{
                    width: '100%',
                    background: 'rgba(255,255,255,0.05)',
                    color: CS.text,
                    border: `1px solid ${CS.border}`,
                    borderRadius: '10px',
                    fontFamily: CS.font,
                    fontSize: '13px',
                    fontWeight: 600,
                    padding: '7px 10px 7px 28px',
                    outline: 'none',
                    cursor: 'pointer',
                    appearance: 'none',
                    WebkitAppearance: 'none',
                  }}
                >
                  {branches.map(b => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div style={{ marginBottom: '10px', position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '13px',
                    pointerEvents: 'none',
                    color: CS.orange,
                  }}
                >
                  ⇄
                </span>
                {pullsLoading && (
                  <div style={{ color: CS.muted, fontSize: '12px', fontWeight: 600, padding: '4px 2px' }}>
                    Loading pull requests…
                  </div>
                )}
                {!pullsLoading && pullsError && (
                  <div style={{ color: CS.coral, fontSize: '12px', fontWeight: 600, padding: '4px 2px' }}>{pullsError}</div>
                )}
                {!pullsLoading && !pullsError && pulls.length === 0 && (
                  <div style={{ color: CS.muted, fontSize: '12px', fontWeight: 600, padding: '4px 2px' }}>
                    No open pull requests
                  </div>
                )}
                {!pullsLoading && !pullsError && pulls.length > 0 && (
                  <select
                    value={selectedPrNumber ?? ''}
                    onChange={handleSelectPull}
                    aria-label="Select pull request"
                    className="octo-branch-select"
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.05)',
                      color: CS.text,
                      border: `1px solid ${CS.border}`,
                      borderRadius: '10px',
                      fontFamily: CS.font,
                      fontSize: '13px',
                      fontWeight: 600,
                      padding: '7px 10px 7px 28px',
                      outline: 'none',
                      cursor: 'pointer',
                      appearance: 'none',
                      WebkitAppearance: 'none',
                    }}
                  >
                    {pulls.map(pr => (
                      <option key={pr.number} value={pr.number}>
                        #{pr.number} {pr.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </>
        )}

        {/* Search */}
        <div style={{ position: 'relative' }}>
          <span
            style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '13px',
              pointerEvents: 'none',
              color: CS.muted,
            }}
          >
            🔍
          </span>
          <input
            ref={searchInputRef}
            type="search"
            list="octo-free-files"
            value={searchQuery}
            onChange={handleSearch}
            placeholder="Search files… (press /)"
            aria-label="Search files"
            style={{
              width: '100%',
              background: 'rgba(255,255,255,0.05)',
              color: CS.text,
              border: `1px solid ${CS.border}`,
              borderRadius: '10px',
              fontFamily: CS.font,
              fontSize: '13px',
              fontWeight: 600,
              padding: '7px 10px 7px 30px',
              outline: 'none',
            }}
            onFocus={e => {
              e.currentTarget.style.borderColor = CS.orange;
              e.currentTarget.style.boxShadow = CS.glow;
            }}
            onBlur={e => {
              e.currentTarget.style.borderColor = CS.border;
              e.currentTarget.style.boxShadow = 'none';
            }}
          />
          <datalist id="octo-free-files">
            {allFiles.map(f => (
              <option key={f.path} value={f.path} />
            ))}
          </datalist>
        </div>

        {trimmedSearch && (
          <a
            href={buildGitHub1sSearchUrl(github1sBaseUrl, owner, repo, trimmedSearch)}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '6px',
              padding: '5px 9px',
              borderRadius: '8px',
              background: 'rgba(255,159,28,0.1)',
              border: `1px solid ${CS.border}`,
              color: CS.amber,
              fontSize: '11px',
              fontWeight: 700,
              textDecoration: 'none',
              overflow: 'hidden',
              gap: '6px',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Search code &ldquo;{trimmedSearch}&rdquo; in GitHub1s
            </span>
            <span style={{ flexShrink: 0 }}>↗</span>
          </a>
        )}
      </div>

      {/* ── Tree ── */}
      <div className="octo-tree-scroll" style={{ padding: '10px 8px', flex: 1, overflowY: 'auto' }}>
        {loading && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '20px 12px',
              color: CS.amber,
              fontWeight: 700,
              fontSize: '14px',
            }}
          >
            <span style={{ display: 'inline-block', animation: 'octo-spin 1s linear infinite', fontSize: '18px' }}>⚙️</span>
            Loading…
          </div>
        )}

        {error && (
          <div
            style={{
              margin: '12px 8px',
              padding: '14px 16px',
              background: 'rgba(255,80,80,0.08)',
              border: '1px solid rgba(255,80,80,0.25)',
              borderRadius: CS.radius,
            }}
          >
            <p style={{ margin: '0 0 10px', color: CS.coral, fontWeight: 700, fontSize: '13px', lineHeight: 1.5 }}>{error}</p>
            {isPrivateHint && (
              <button
                type="button"
                onClick={() => chrome.runtime.sendMessage({ action: 'openOptions' })}
                style={{
                  padding: '8px 16px',
                  background: `linear-gradient(135deg, ${CS.orange}, ${CS.coral})`,
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  fontFamily: CS.fontHead,
                  fontWeight: 400,
                  fontSize: '14px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(255,100,30,0.4)',
                  letterSpacing: '0.3px',
                }}
              >
                🔑 Add GitHub Token
              </button>
            )}
          </div>
        )}

        {!loading && !error && docsFilterOn && displayedTree.length === 0 && (
          <div
            role="status"
            style={{ padding: '24px 14px', textAlign: 'center', color: CS.muted, fontSize: '13px', fontWeight: 600, lineHeight: 1.5 }}
          >
            👁️ No markdown docs or agent config folders found in this repo.
          </div>
        )}

        {!loading && !error && renderTree(displayedTree)}
      </div>

      {/* ── Footer ── */}
      <div
        style={{
          padding: '10px 16px',
          borderTop: `1px solid ${CS.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          background: CS.bgHeader,
        }}
      >
        <span style={{ fontSize: '11px', color: CS.muted, fontWeight: 600 }}>
          {allFiles.length} {docsFilterOn ? 'docs' : 'files'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => setDocsFilterOn(!docsFilterOn)}
            title={docsFilterOn ? 'Show full file tree' : 'Show only docs & agent config'}
            aria-label={docsFilterOn ? 'Show full file tree' : 'Show only docs & agent config'}
            aria-pressed={docsFilterOn}
            style={{
              background: docsFilterOn ? 'rgba(255,160,50,0.18)' : 'transparent',
              border: docsFilterOn ? `1px solid ${CS.border}` : '1px solid transparent',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '16px',
              opacity: docsFilterOn ? 1 : 0.55,
              transition: 'opacity 0.15s, background 0.15s',
              padding: '2px 4px',
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLButtonElement).style.opacity = '1';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.opacity = docsFilterOn ? '1' : '0.55';
            }}
          >
            👁️
          </button>
          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ action: 'openOptions' })}
            title="Token & GitHub1s settings"
            aria-label="Token & GitHub1s settings"
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontSize: '16px',
              opacity: 0.55,
              transition: 'opacity 0.15s',
              padding: '2px 4px',
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLButtonElement).style.opacity = '1';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.opacity = '0.55';
            }}
          >
            ⚙️
          </button>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
