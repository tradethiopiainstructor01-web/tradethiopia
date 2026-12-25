import { useId } from 'react';
import { Box, Text, useColorModeValue, useToken } from '@chakra-ui/react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money, plural, useCooColors } from './cooUi';

const dateLabel = (key, unit, long) => new Date(unit === 'month' ? `${key}-01` : key).toLocaleDateString('en', {
  timeZone: 'UTC',
  month: 'short',
  ...(unit === 'month' ? { year: long ? 'numeric' : undefined } : { day: 'numeric', weekday: long ? 'short' : undefined }),
});

const ChartTooltip = ({ active, payload, unit }) => {
  const { surface, border, muted, accent } = useCooColors();
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <Box
      bg={surface}
      border="1px solid"
      borderColor={border}
      borderRadius="xl"
      px={3.5}
      py={2.5}
      fontSize="sm"
      boxShadow="lg"
    >
      <Text fontSize="xs" fontWeight="600" color={muted} mb={0.5}>{dateLabel(point.key, unit, true)}</Text>
      <Text fontWeight="800" fontSize="md" color={accent} fontVariantNumeric="tabular-nums">{money(point.value)}</Text>
      <Text fontSize="xs" color={muted}>{plural(point.deals, 'deal')}</Text>
    </Box>
  );
};

const SalesChart = ({ points, unit, label, ...props }) => {
  const gradId = useId().replace(/:/g, '');
  const { muted, track } = useCooColors();
  const topToken = useColorModeValue('teal.500', 'teal.300');
  const bottomToken = useColorModeValue('cyan.600', 'teal.500');
  const cursorToken = useColorModeValue('teal.50', 'whiteAlpha.100');
  const [topColor, bottomColor, ink, grid, cursorFill] = useToken('colors', [topToken, bottomToken, muted, track, cursorToken]);

  const total = points.reduce((sum, point) => sum + point.value, 0);
  if (!total) return <Text py={8} textAlign="center" fontSize="sm" color={muted}>No completed sales in these dates.</Text>;

  return (
    <Box role="img" aria-label={`${label}. Total ${money(total)}.`} {...props}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 10, right: 6, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={topColor} stopOpacity={0.95} />
              <stop offset="100%" stopColor={bottomColor} stopOpacity={0.72} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 3" />
          <XAxis
            dataKey="key"
            tickFormatter={(key) => dateLabel(key, unit)}
            tick={{ fontSize: 11, fill: ink }}
            tickLine={false}
            axisLine={{ stroke: grid }}
            minTickGap={20}
          />
          <YAxis
            width={46}
            tick={{ fontSize: 11, fill: ink }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => new window.Intl.NumberFormat('en', { notation: 'compact' }).format(value)}
          />
          <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: cursorFill, opacity: 0.7 }} />
          <Bar
            dataKey="value"
            fill={`url(#${gradId})`}
            radius={[6, 6, 0, 0]}
            maxBarSize={28}
            isAnimationActive
            animationDuration={450}
          />
        </BarChart>
      </ResponsiveContainer>
    </Box>
  );
};

export default SalesChart;
