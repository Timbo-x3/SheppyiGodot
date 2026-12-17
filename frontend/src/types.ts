// Mirrors the JSON shapes produced by the Rust backend.

export interface SettingsResponse {
  project_folder: string | null;
  project_folder_exists: boolean;
}

export interface ProjectInfo {
  name: string;
  path: string;
  is_godot_project: boolean;
  godot_version: string | null;
}

export interface ProjectsResponse {
  folder: string | null;
  folder_exists: boolean;
  projects: ProjectInfo[];
}

export interface RemoteInfo {
  name: string;
  url: string;
}

export interface CommitInfo {
  hash: string;
  short_hash: string;
  author: string;
  date: string;
  message: string;
}

export interface DayCount {
  date: string;
  count: number;
}

export interface PushResponse {
  git: GitInfo;
  message: string;
}

export interface GitInfo {
  is_repo: boolean;
  branch: string | null;
  has_remote: boolean;
  remotes: RemoteInfo[];
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  total_commits: number | null;
  first_commit_date: string | null;
  last_commit: CommitInfo | null;
  recent_commits: CommitInfo[];
  commits_30d: DayCount[];
  commits_7d: number;
  dirty_files: number | null;
  push_count: number | null;
  last_push: string | null;
}
