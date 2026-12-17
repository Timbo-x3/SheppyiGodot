import type {
  GitInfo,
  ProjectsResponse,
  PushResponse,
  SettingsResponse,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // body was not JSON — keep the status message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getSettings: () => request<SettingsResponse>('/api/settings'),

  saveSettings: (projectFolder: string) =>
    request<SettingsResponse>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ project_folder: projectFolder }),
    }),

  listProjects: () => request<ProjectsResponse>('/api/projects'),

  getGit: (project: string) =>
    request<GitInfo>(`/api/projects/${encodeURIComponent(project)}/git`),

  initGit: (project: string) =>
    request<GitInfo>(`/api/projects/${encodeURIComponent(project)}/git/init`, {
      method: 'POST',
    }),

  setRemote: (project: string, url: string) =>
    request<GitInfo>(`/api/projects/${encodeURIComponent(project)}/git/remote`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  pushGit: (project: string) =>
    request<PushResponse>(`/api/projects/${encodeURIComponent(project)}/git/push`, {
      method: 'POST',
    }),
};
