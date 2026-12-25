import { Avatar, Badge, Box, Flex, HStack, Text, Tooltip, useColorModeValue } from '@chakra-ui/react';

export const money = (value) => `ETB ${Math.round(Number(value) || 0).toLocaleString()}`;
export const compactMoney = (value) => (Number(value) >= 100000
  ? `ETB ${new window.Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`
  : money(value));
export const percent = (value) => (value === null || value === undefined ? '—' : `${value}%`);
export const plural = (count, word) => `${Number(count).toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
export const ago = (value) => {
  if (!value) return 'Nothing recorded yet';
  const days = Math.floor((Date.now() - new Date(value)) / 86400000);
  if (days <= 0) return 'Recorded in the last day';
  return `Last recorded ${plural(days, 'day')} ago`;
};

export const RECORDING = {
  active: { label: 'Active', icon: '✓', color: 'green', dot: 'emerald.400', hint: 'Recorded on 4 or more of the last 6 working days' },
  irregular: { label: 'Irregular', icon: '!', color: 'orange', dot: 'orange.400', hint: 'Recorded on fewer than 4 of the last 6 working days' },
  inactive: { label: 'Inactive', icon: '✕', color: 'red', dot: 'red.400', hint: 'Recorded nothing in the last 6 working days' },
  building: { label: 'Building history', icon: '…', color: 'gray', dot: 'gray.400', hint: 'Not enough update history yet to judge' },
};

export const useCooColors = () => ({
  pageBg: useColorModeValue('#F4F7FB', '#070B14'),
  surface: useColorModeValue('#FFFFFF', '#0F172A'),
  elevated: useColorModeValue('#F8FAFC', '#162033'),
  glass: useColorModeValue('rgba(255, 255, 255, 0.85)', 'rgba(15, 23, 42, 0.82)'),
  border: useColorModeValue('rgba(226, 232, 240, 0.95)', 'rgba(148, 163, 184, 0.14)'),
  borderStrong: useColorModeValue('gray.300', 'whiteAlpha.200'),
  ink: useColorModeValue('slate.900', 'whiteAlpha.920'),
  muted: useColorModeValue('gray.600', 'gray.400'),
  subtle: useColorModeValue('gray.500', 'gray.500'),
  track: useColorModeValue('gray.100', 'whiteAlpha.100'),
  hover: useColorModeValue('gray.50', 'whiteAlpha.50'),
  bar: useColorModeValue('teal.500', 'teal.300'),
  accent: useColorModeValue('teal.600', 'teal.300'),
  accentSoft: useColorModeValue('teal.50', 'rgba(45, 212, 191, 0.12)'),
  shadow: useColorModeValue(
    '0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px -4px rgba(15, 23, 42, 0.05)',
    '0 1px 2px rgba(0, 0, 0, 0.3), 0 10px 28px -6px rgba(0, 0, 0, 0.45)',
  ),
  shadowHover: useColorModeValue(
    '0 4px 12px rgba(15, 23, 42, 0.06), 0 14px 32px -6px rgba(13, 148, 136, 0.10)',
    '0 8px 24px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(45, 212, 191, 0.18)',
  ),
});

export const Card = ({ interactive, accentTop, children, ...props }) => {
  const { surface, border, shadow, shadowHover } = useCooColors();
  return (
    <Box
      bg={surface}
      border="1px solid"
      borderColor={border}
      borderRadius="xl"
      boxShadow={shadow}
      p={{ base: 4, md: 5 }}
      minW={0}
      position="relative"
      overflow="hidden"
      transition="transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, border-color 0.2s ease"
      _hover={interactive ? { transform: 'translateY(-2px)', boxShadow: shadowHover } : undefined}
      {...props}
    >
      {accentTop && (
        <Box
          position="absolute"
          top={0}
          left={0}
          right={0}
          h="3px"
          bgGradient={accentTop}
          pointerEvents="none"
        />
      )}
      {children}
    </Box>
  );
};

export const Bar = ({ value, max = 100, color, h = '8px' }) => {
  const { track } = useCooColors();
  const defaultGradient = useColorModeValue(
    'linear(to-r, teal.500, cyan.500)',
    'linear(to-r, teal.400, cyan.300)',
  );
  const pct = Math.min(100, max > 0 ? (value / max) * 100 : 0);
  return (
    <Box bg={track} h={h} borderRadius="full" overflow="hidden" aria-hidden="true">
      <Box
        bg={color || undefined}
        bgGradient={color ? undefined : defaultGradient}
        h="100%"
        w={`${pct}%`}
        borderRadius="full"
        transition="width 0.55s cubic-bezier(0.22, 1, 0.36, 1)"
      />
    </Box>
  );
};

export const changePercent = (current, previous) => (previous ? Math.round((current / previous - 1) * 100) : null);

export const Change = ({ current, previous, label }) => {
  const { muted } = useCooColors();
  if (previous === undefined) return null;
  if (!previous) return <Text fontSize="xs" color={muted}>No sales in {label} to compare</Text>;
  const change = changePercent(current, previous);
  const [icon, color] = change > 0 ? ['↑', 'green'] : change < 0 ? ['↓', 'red'] : ['→', 'gray'];
  return (
    <HStack spacing={2} fontSize="xs" flexWrap="wrap">
      <Badge
        colorScheme={color}
        variant="subtle"
        borderRadius="full"
        px={2.5}
        py={0.5}
        fontWeight="700"
        fontVariantNumeric="tabular-nums"
      >
        {icon} {Math.abs(change)}%
      </Badge>
      <Text color={muted}>vs {label}</Text>
    </HStack>
  );
};

// Compact change for rows, where the period is already named above the list.
export const SmallChange = ({ current, previous }) => {
  const change = changePercent(current, previous);
  const { muted } = useCooColors();
  const upColor = useColorModeValue('green.600', 'green.300');
  const downColor = useColorModeValue('red.600', 'red.300');
  if (change === null) return null;
  return (
    <Text
      as="span"
      fontSize="xs"
      fontWeight="600"
      color={change > 0 ? upColor : change < 0 ? downColor : muted}
      whiteSpace="nowrap"
      fontVariantNumeric="tabular-nums"
    >
      {change > 0 ? '↑' : change < 0 ? '↓' : '→'} {Math.abs(change)}%
    </Text>
  );
};

export const StatusBadge = ({ status }) => {
  const { label, icon, color } = RECORDING[status];
  return (
    <Badge
      colorScheme={color}
      variant="subtle"
      borderRadius="full"
      px={2.5}
      py={0.5}
      fontSize="11px"
      fontWeight="700"
      textTransform="none"
      whiteSpace="nowrap"
    >
      {icon} {label}
    </Badge>
  );
};

// One square per working day, filled when the agent recorded something.
export const DayDots = ({ days, flags }) => {
  const { track, muted, bar } = useCooColors();
  const names = days.map((day) => new Date(day).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }));
  const fullDates = days.map((day) => new Date(day).toLocaleDateString('en', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  }));
  return (
    <HStack
      spacing={1.5}
      role="img"
      aria-label={names.map((name, i) => `${name}: ${flags[i] ? 'recorded' : 'nothing'}`).join(', ')}
    >
      {names.map((name, index) => (
        <Tooltip key={days[index]} label={`${fullDates[index]} · ${flags[index] ? 'Recorded' : 'No activity'}`} hasArrow openDelay={150}>
          <Box textAlign="center" w="24px">
            <Box
              h="18px"
              borderRadius="5px"
              bg={flags[index] ? bar : track}
              transition="transform 0.15s ease"
              _hover={{ transform: 'scale(1.08)' }}
            />
            <Text fontSize="10px" fontWeight="600" color={muted} mt="3px">{name.slice(0, 2)}</Text>
          </Box>
        </Tooltip>
      ))}
    </HStack>
  );
};

export const Person = ({ name, detail, detailDisplay }) => {
  const { muted, accentSoft, accent } = useCooColors();
  return (
    <Flex align="center" gap={{ base: 2.5, md: 3 }} minW={0}>
      <Avatar
        name={name}
        size="sm"
        bg={accentSoft}
        color={accent}
        fontWeight="700"
      />
      <Box minW={0}>
        <Text fontWeight="700" fontSize="sm" noOfLines={2} lineHeight="1.3">{name}</Text>
        {detail && (
          <Box display={detailDisplay}>
            <Text fontSize="xs" color={muted} noOfLines={1}>{detail}</Text>
          </Box>
        )}
      </Box>
    </Flex>
  );
};
