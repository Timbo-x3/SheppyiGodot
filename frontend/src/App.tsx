import { useCallback, useEffect, useState } from 'react';
import {
  AppBar,
  Box,
  Button,
  Container,
  Drawer,
  FormControl,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Toolbar,
  Typography,
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import DashboardIcon from '@mui/icons-material/Dashboard';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import { api } from './api';
import type { GitInfo, ProjectInfo } from './types';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';

type View = 'dashboard' | 'settings';

const SELECTED_KEY = 'sheppyi.selectedProject';
const DRAWER_WIDTH = 232;

/** Sidebar navigation. Add future pages here. */
const PAGES = [
  { id: 'git', label: 'Git', icon: AccountTreeIcon },
] as const;

type PageId = (typeof PAGES)[number]['id'];

export default function App() {
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [folderExists, setFolderExists] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [gitInfo, setGitInfo] = useState<GitInfo | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [view, setView] = useState<View>('dashboard');
  const [page, setPage] = useState<PageId>('git');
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

      <Box sx={{ display: 'flex', minHeight: 'calc(100vh - 64px)' }}>
        <Drawer
          variant="permanent"
          open
          sx={{
            width: DRAWER_WIDTH,
            flexShrink: 0,
            display: { xs: 'none', sm: 'block' },
            '& .MuiDrawer-paper': {
              width: DRAWER_WIDTH,
              boxSizing: 'border-box',
              // Keep the panel inside the flex row below the app bar
              // instead of the default fixed overlay.
              position: 'relative',
              height: '100%',
              borderRight: '1px solid',
              borderColor: 'divider',
              backgroundImage: 'none',
              bgcolor: 'background.paper',
            },
          }}
        >
          <List sx={{ py: 1 }}>
            {PAGES.map((p) => (
              <ListItemButton
                key={p.id}
                selected={view === 'dashboard' && page === p.id}
                onClick={() => {
                  setPage(p.id);
                  setView('dashboard');
                }}
                sx={{ mx: 1, my: 0.25, borderRadius: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 40 }}>
                  <p.icon fontSize="small" />
                </ListItemIcon>
                <ListItemText
                  primary={p.label}
                  primaryTypographyProps={{ fontSize: 14 }}
                />
              </ListItemButton>
            ))}
          </List>
        </Drawer>

        <Box component="main" sx={{ flex: 1, minWidth: 0 }}>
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
            ) : page === 'git' ? (
              <DashboardPage
                project={currentProject}
                git={gitInfo}
                loading={gitLoading}
                onGitUpdate={setGitInfo}
                onNotify={setSnack}
              />
            ) : null}
          </Container>
        </Box>
      </Box>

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