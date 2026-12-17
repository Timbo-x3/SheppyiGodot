import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Link,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import RefreshIcon from '@mui/icons-material/Refresh';
import { api } from '../api';
import type { GitInfo } from '../types';

interface Props {
  git: GitInfo;
  projectName: string | null;
  onGitUpdate: (git: GitInfo) => void;
  onNotify: (message: string | null) => void;
}

function toBrowserUrl(url: string): string {
  let u = url.trim();
  const scp = u.match(/^git@github\.com:(.+)$/);
  if (scp) u = `https://github.com/${scp[1]}`;
  return u.replace(/\.git$/, '');
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'flex',
        py: 0.75,
        borderBottom: '1px solid',
        borderColor: 'divider',
        '&:last-child': { borderBottom: 'none' },
      }}
    >
      <Typography
        sx={{ width: 170, flexShrink: 0, color: 'text.secondary', fontSize: '0.875rem' }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0, fontSize: '0.875rem' }}>{children}</Box>
    </Box>
  );
}

export function GitStatusCard({ git, projectName, onGitUpdate, onNotify }: Props) {
  const [remoteUrl, setRemoteUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<GitInfo>, successMsg?: string) => {
    setBusy(true);
    try {
      onGitUpdate(await fn());
      if (successMsg) onNotify(successMsg);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Git action failed');
    } finally {
      setBusy(false);
    }
  };

  const refresh = () =>
    projectName && run(() => api.getGit(projectName));

  const init = () =>
    projectName &&
    run(() => api.initGit(projectName), 'Git repository initialized');

  const linkRemote = () => {
    if (!projectName || !remoteUrl.trim()) return;
    const url = remoteUrl.trim();
    run(() => api.setRemote(projectName, url), 'Remote linked').then(() =>
      setRemoteUrl(''),
    );
  };

  const push = () => {
    if (!projectName) return;
    setBusy(true);
    api
      .pushGit(projectName)
      .then((res) => {
        onGitUpdate(res.git);
        onNotify(res.message);
      })
      .catch((e) => onNotify(e instanceof Error ? e.message : 'Push failed'))
      .finally(() => setBusy(false));
  };

  const canPush = git.total_commits !== null && git.total_commits > 0;

  if (!git.is_repo) {
    return (
      <Paper sx={{ p: 2.5, height: '100%' }}>
        <Typography variant="h6" gutterBottom>
          Repository
        </Typography>
        <Chip label="Not linked" color="warning" variant="outlined" sx={{ mb: 2 }} />
        <Alert severity="info" sx={{ mb: 2 }}>
          This project is not a git repository yet. Initialize one to track
          commits, pushes and the remote link.
        </Alert>
        <Button variant="contained" disabled={busy} onClick={init}>
          Initialize git repository
        </Button>
      </Paper>
    );
  }

  return (
    <Paper sx={{ p: 2.5, height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
        <Typography variant="h6" sx={{ flex: 1 }}>
          Repository
        </Typography>
        <Tooltip
          title={
            canPush
              ? 'Push to GitHub — the private repo is created on the first push'
              : 'Commit something first'
          }
        >
          <span>
            <Button
              size="small"
              variant="outlined"
              startIcon={<CloudUploadIcon />}
              disabled={busy || !canPush}
              onClick={push}
              sx={{ mr: 1 }}
            >
              Push
            </Button>
          </span>
        </Tooltip>
        <Tooltip title="Refresh git status">
          <span>
            <IconButton onClick={refresh} disabled={busy}>
              <RefreshIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip
          label={git.has_remote ? 'Linked to remote' : 'Local only'}
          color={git.has_remote ? 'success' : 'warning'}
          variant="outlined"
        />
        {git.branch && (
          <Chip icon={<AccountTreeIcon />} label={git.branch} size="small" />
        )}
        {git.upstream && (
          <Chip
            size="small"
            variant="outlined"
            label={`${git.upstream}${git.ahead ? ` · ↑${git.ahead} to push` : ''}${
              git.behind ? ` · ↓${git.behind} behind` : ''
            }`}
          />
        )}
        {git.dirty_files !== null && git.dirty_files > 0 && (
          <Chip
            size="small"
            color="error"
            variant="outlined"
            label={`${git.dirty_files} uncommitted`}
          />
        )}
      </Stack>

      {!git.has_remote && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mb: 1 }}
        >
          The first push creates a private GitHub repo named “{projectName}”
          and links it as origin.
        </Typography>
      )}

      <Divider sx={{ mb: 1 }} />

      <Row label="Remote">
        {git.remotes.length > 0 ? (
          git.remotes.map((r) => (
            <Box key={r.name}>
              <Link href={toBrowserUrl(r.url)} target="_blank" rel="noreferrer">
                {r.name}: {r.url}
              </Link>
            </Box>
          ))
        ) : (
          <Box>
            <Typography color="text.secondary" sx={{ mb: 1 }}>
              No remote linked yet.
            </Typography>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                placeholder="https://github.com/user/repo.git"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                fullWidth
              />
              <Button
                variant="contained"
                disabled={busy || remoteUrl.trim().length === 0}
                onClick={linkRemote}
              >
                Link
              </Button>
            </Stack>
          </Box>
        )}
      </Row>

      <Row label="Upstream">
        {git.upstream ?? (
          <Typography color="text.secondary" component="span">
            none (branch has no upstream)
          </Typography>
        )}
      </Row>

      <Row label="Total commits">
        {git.total_commits ?? '—'}
      </Row>

      <Row label="First commit">
        {git.first_commit_date ?? '—'}
      </Row>

      <Row label="Last commit">
        {git.last_commit
          ? `${git.last_commit.date.replace('T', ' ').slice(0, 16)} · ${git.last_commit.message}`
          : '—'}
      </Row>

      <Row label="Commits (7 days)">
        {git.commits_7d}
      </Row>

      <Row label="Pushes">
        {git.push_count !== null
          ? `${git.push_count}${git.last_push ? ` · last on ${git.last_push}` : ''}`
          : '—'}
      </Row>
    </Paper>
  );
}