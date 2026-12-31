import { fetchRepoTree } from '../../src/adapters/github';

describe('fetchRepoTree submodule & sorting support', () => {
  it('sorts trees first, blobs second, and submodules (commit) third with deterministic total order', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          sha: 'root',
          url: '',
          truncated: false,
          tree: [
            { path: 'zeta.ts', mode: '100644', type: 'blob', sha: '1', url: '' },
            { path: 'agent-skills', mode: '160000', type: 'commit', sha: '2', url: '' },
            { path: 'alpha.ts', mode: '100644', type: 'blob', sha: '3', url: '' },
            { path: 'src/index.ts', mode: '100644', type: 'blob', sha: '4', url: '' },
            { path: 'a-submodule', mode: '160000', type: 'commit', sha: '5', url: '' },
          ],
        }),
    }) as jest.Mock;

    const tree = await fetchRepoTree('owner', 'repo', 'main');
    expect(tree.map(n => `${n.type}:${n.name}`)).toEqual([
      'tree:src',
      'blob:alpha.ts',
      'blob:zeta.ts',
      'commit:a-submodule',
      'commit:agent-skills',
    ]);
  });
});
