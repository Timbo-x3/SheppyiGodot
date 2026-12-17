import { Box, Paper, Tooltip, Typography } from '@mui/material';
import type { DayCount } from '../types';

interface Props {
  data: DayCount[];
  commits7d: number;
}

export function CommitActivityChart({ data, commits7d }: Props) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total30 = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <Paper sx={{ p: 2.5, height: '100%' }}>
      <Typography variant="h6" gutterBottom>
        Commit activity
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {total30} commit{total30 === 1 ? '' : 's'} in the last 30 days ·{' '}
        {commits7d} in the last 7 days
      </Typography>

      {data.length === 0 ? (
        <Typography color="text.secondary">No commit data.</Typography>
      ) : (
        <>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: '3px',
              height: 120,
            }}
          >
            {data.map((d) => (
              <Tooltip
                key={d.date}
                title={`${d.count} commit${d.count === 1 ? '' : 's'} on ${d.date}`}
              >
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 4,
                    borderRadius: '3px 3px 0 0',
                    height: d.count === 0 ? 3 : `${Math.max(6, (d.count / max) * 100)}%`,
                    bgcolor: d.count === 0 ? 'action.hover' : 'primary.main',
                    transition: 'opacity 0.15s',
                    '&:hover': { opacity: 0.8 },
                  }}
                />
              </Tooltip>
            ))}
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {data[0].date}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {data[data.length - 1].date}
            </Typography>
          </Box>
        </>
      )}
    </Paper>
  );
}