import {
  Box,
  Chip,
  List,
  ListItem,
  ListItemText,
  Paper,
  Typography,
} from '@mui/material';
import type { CommitInfo } from '../types';

export function RecentCommits({ commits }: { commits: CommitInfo[] }) {
  return (
    <Paper sx={{ p: 2.5 }}>
      <Typography variant="h6" gutterBottom>
        Recent commits
      </Typography>
      {commits.length === 0 ? (
        <Typography color="text.secondary">
          No commits in this repository yet.
        </Typography>
      ) : (
        <List dense disablePadding>
          {commits.map((c) => (
            <ListItem key={c.hash} divider sx={{ px: 0 }}>
              <ListItemText
                primary={c.message}
                secondary={
                  <Box
                    component="span"
                    sx={{ color: 'text.secondary', fontSize: '0.78rem' }}
                  >
                    {c.author} · {c.date.replace('T', ' ').slice(0, 16)}
                  </Box>
                }
                primaryTypographyProps={{
                  sx: {
                    fontSize: '0.925rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  },
                }}
              />
              <Chip
                label={c.short_hash}
                size="small"
                variant="outlined"
                sx={{ ml: 1, fontFamily: 'monospace', flexShrink: 0 }}
              />
            </ListItem>
          ))}
        </List>
      )}
    </Paper>
  );
}