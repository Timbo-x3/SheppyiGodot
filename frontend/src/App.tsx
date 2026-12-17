import { useCallback, useEffect, useState } from 'react';
import {
  AppBar,
  Box,
  Button,
  Container,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Toolbar,
  Typography,
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import DashboardIcon from '@mui/icons-material/Dashboard';
import { api } from './api';
import type { GitInfo, ProjectInfo } from './types';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';

type View = 'dashboard' | 'settings';

const SELECTED_KEY = 'sheppyi.selectedProject';

export default function App() {
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [folderExists, setFolderExists] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [gitInfo, setGitInfo] = useState<GitInfo | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [view, setView] = useState<View>('dashboard');
  const [snack, setSnack] = useState<string | null>(null);

  const refreshProjects = useCallback(async () => {
    try {
      const res = await api.listProjects();
      setFolder(res.folder);
      setFolderExists(res.folder_exists);
      setProjects(res.projects);
      setSelected((prev) => {
        if (prev && res.projects.some((p) => p.name === prev)) return prev;
        const remembered = localStorage.getItem(SELECTED_KEY);
        if (remembered && res.projects.some((p) => p.name === remembered)) {
          return remembered;
        }
        return res.projects[0]?.name ?? null;
      });
      if (res.projects.length === 0) setGitInfo(null);
    } catch (e) {
      setSnack(e instanceof Error ? e.message : 'Failed to load projects');
    }
  }, []);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    if (selected) localStorage.setItem(SELECTED_KEY, selected);
  }, [selected]);

  useEffect(() => {
    if (!selected) {
      setGitInfo(null);
      return;
    }
    let cancelled = false;
    setGitLoading(true);
    api
      .getGit(selected)
      .then((info) => {
        if (!cancelled) setGitInfo(info);
      })
      .catch((e) => {
        if (!cancelled) {
          setGitInfo(null);
          setSnack(e instanceof Error ? e.message : 'Failed to load git status');
        }
      })
      .finally(() => {
        if (!cancelled) setGitLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const currentProject = projects.find((p) => p.name === selected) ?? null;

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="static"
        elevation={0}
        sx={{ borderBottom: '1px solid', borderColor: 'divider' }}
      >
        <Toolbar sx={{ gap: 1.5, flexWrap: 'wrap' }}>
          <Typography variant="h6" noWrap>
            SheppyiGodot
          </Typography>
          <Typography
            variant="body2"
            sx={{
              color: 'text.secondary',
              display: { xs: 'none', md: 'block' },
            }}
          >
            agentic dev hub
          </Typography>

          <FormControl size="small" sx={{ ml: { md: 2 }, minWidth: 240 }}>
            <Select
              displayEmpty
              value={selected ?? ''}
              onChange={(e) => setSelected(e.target.value as string)}
              renderValue={(value) =>
                value ? String(value) : 'Select a project'
              }
            >
              {projects.length === 0 && (
                <MenuItem value="" disabled>
                  No projects found
                </MenuItem>
              )}
              {projects.map((p) => (
                <MenuItem key={p.name} value={p.name}>
                  {p.name}
                  {p.is_godot_project ? ' · Godot' : ''}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ flex: 1 }} />

          <IconButton
            color="inherit"
            onClick={() =>
              setView(view === 'settings' ? 'dashboard' : 'settings')
            }
            title={view === 'settings' ? 'Back to dashboard' : 'Settings'}
          >
            {view === 'settings' ? <DashboardIcon /> : <SettingsIcon />}
          </IconButton>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 3 }}>
        {view === 'settings' ? (
          <SettingsPage
            initialFolder={folder}
            folderExists={folderExists}
            onSaved={(newFolder) => {
              setFolder(newFolder);
              refreshProjects();
            }}
          />
        ) : !selected ? (
          <EmptyState onOpenSettings={() => setView('settings')} />
        ) : (
          <DashboardPage
            project={currentProject}
            git={gitInfo}
            loading={gitLoading}
            onGitUpdate={setGitInfo}
            onNotify={setSnack}
          />
        )}
      </Container>

      <Snackbar
        open={snack !== null}
        autoHideDuration={4500}
        onClose={() => setSnack(null)}
        message={snack ?? ''}
      />
    </Box>
  );
}

function EmptyState({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <Paper sx={{ p: 5, textAlign: 'center' }}>
      <Typography variant="h5" gutterBottom>
        No projects yet
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Point the hub at a folder that contains your projects — every
        subfolder of it becomes a project. Subfolders containing a{' '}
        <code>project.godot</code> are detected as Godot projects.
      </Typography>
      <Button variant="contained" onClick={onOpenSettings}>
        Open settings
      </Button>
    </Paper>
  );
}