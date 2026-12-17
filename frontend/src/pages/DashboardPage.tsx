import { Alert, Box, CircularProgress, Typography } from '@mui/material';
import type { GitInfo, ProjectInfo } from '../types';
import { GitStatusCard } from '../components/GitStatusCard';
import { CommitActivityChart } from '../components/CommitActivityChart';
import { RecentCommits } from '../components/RecentCommits';

interface Props {
  project: ProjectInfo | null;
  git: GitInfo | null;
  loading: boolean;
  onGitUpdate: (git: GitInfo) => void;
  onNotify: (message: string | null) => void;
}

export function DashboardPage({
  project,
  git,
  loading,
  onGitUpdate,
  onNotify,
}: Props) {
  return (
    <Box>
      <Box sx={{ mb: 2.5 }}>
        <Typography variant="h5">
          {project?.name ?? '—'}
          {project?.is_godot_project && project.godot_version
            ? ` · Godot ${project.godot_version}`
            : ''}
        </Typography>
        {project && (
          <Typography variant="body2" color="text.secondary">
            {project.path}
          </Typography>
        )}
      </Box>

      {loading && !git ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : !git ? (
        <Alert severity="info">
          No git status available for this project yet.
        </Alert>
      ) : git.is_repo ? (
        <Box
          sx={{
            display: 'flex',
            gap: 2,
            flexWrap: 'wrap',
            alignItems: 'stretch',
          }}
        >
          <Box sx={{ flex: '1 1 440px', minWidth: 0 }}>
            <GitStatusCard
              git={git}
              projectName={project?.name ?? null}
              onGitUpdate={onGitUpdate}
              onNotify={onNotify}
            />
          </Box>
          <Box sx={{ flex: '1 1 440px', minWidth: 0 }}>
            <CommitActivityChart
              data={git.commits_30d}
              commits7d={git.commits_7d}
            />
          </Box>
          <Box sx={{ flex: '1 1 100%', minWidth: 0 }}>
            <RecentCommits commits={git.recent_commits} />
          </Box>
        </Box>
      ) : (
        <GitStatusCard
          git={git}
          projectName={project?.name ?? null}
          onGitUpdate={onGitUpdate}
          onNotify={onNotify}
        />
      )}
    </Box>
  );
}
