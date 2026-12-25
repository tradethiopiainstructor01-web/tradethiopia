import React from 'react';
import { Box } from '@chakra-ui/react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';

export default function Sparkline({ data, color = '#2563eb' }) {
  if (!data || data.length === 0) return null;
  const gradientId = `it-sparkline-${color.replace('#', '')}`;

  return (
    <Box w="70px" h="32px">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, bottom: 2, left: 2, right: 2 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.25} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.5} fillOpacity={1} fill={`url(#${gradientId})`} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}
