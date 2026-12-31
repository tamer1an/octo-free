export interface GitHubTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
  url: string;
}

export interface GitHubTreeResponse {
  sha: string;
  url: string;
  tree: GitHubTreeItem[];
  truncated: boolean;
}

export interface TreeNode {
  name: string;
  path: string;
  type: 'blob' | 'tree' | 'commit';
  children: TreeNode[];
  additions?: number;
  deletions?: number;
}

export interface GitHubBranch {
  name: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  state: string;
  head: { ref: string; sha: string; repo?: { full_name: string } | null };
  html_url: string;
}

export interface GitHubPullRequestFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
}
