import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import { api } from '../api';

interface Props {
  initialFolder: string | null;
  folderExists: boolean;
  onSaved: (folder: string) => void;
}

export function SettingsPage({ initialFolder, folderExists, onSaved }: Props) {
  const [folder, setFolder] = useState(initialFolder ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setFolder(initialFolder ?? '');
  }, [initialFolder]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await api.saveSettings(folder.trim());
      const newFolder = res.project_folder ?? folder.trim();
      setFolder(newFolder);
      setSaved(true);
      onSaved(newFolder);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper sx={{ p: 3, maxWidth: 760 }}>
      <Typography variant="h5" gutterBottom>
        Settings
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        The project folder is scanned for projects — every subfolder of it
        becomes a project. Subfolders containing a <code>project.godot</code>{' '}
        are detected as Godot projects.
      </Typography>

      <TextField
        fullWidth
        label="Project folder"
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        helperText="Absolute path (or ~ for your home directory), e.g. R:\Game Dev\Godot\Projects"
        sx={{ mb: 2 }}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {saved && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Settings saved — the project list has been refreshed.
        </Alert>
      )}
      {folder.trim() !== '' && !folderExists && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          The configured folder does not currently exist on disk.
        </Alert>
      )}

      <Button
        variant="contained"
        startIcon={<SaveIcon />}
        disabled={saving || folder.trim().length === 0}
        onClick={save}
      >
        Save settings
      </Button>
    </Paper>
  );
}
