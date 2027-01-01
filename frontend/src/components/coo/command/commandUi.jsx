import {
  Badge, Box, CircularProgress, CircularProgressLabel, Flex, HStack, Icon, Progress, Text, useColorModeValue,
} from '@chakra-ui/react';

/* Forest-green palette shared with the IT and HR dashboards. */
export const GREEN = {
  sidebar: '#1a2e22',
  panel: '#142319',
  active: '#2d6a4f',
  hover: '#3a7d5c',
  accent: '#2d6a4f',
  soft: '#e8f3ec',
  label: 'rgba(255,255,255,0.35)',
  nav: 'rgba(255,255,255,0.65)',
  navHover: 'rgba(255,255,255,0.08)',
};

export const HEALTH = {
  good: { label: 'On track', color: 'green', ring: '#2f855a' },
  watch: { label: 'Watch', color: 'orange', ring: '#dd6b20' },
  at_risk: { label: 'At risk', color: 'red', ring: '#c53030' },
};

export const SEVERITY = {
  high: { label: 'High', color: 'red' },
  medium: { label: 'Medium', color: 'orange' },
  low: { label: 'Low', color: 'gray' },
};

export const DIRECTIVE_STATUS = {
  issued: { label: 'Waiting for manager', color: 'purple' },
  acknowledged: { label: 'Taken on', color: 'blue' },
  in_progress: { label: 'In progress', color: 'orange' },
  done: { label: 'Done', color: 'green' },
  cancelled: { label: 'Cancelled', color: 'gray' },
};

export const ITEM_STATUS = {
  todo: { label: 'To do', color: 'gray' },
  doing: { label: 'Doing', color: 'blue' },
  done: { label: 'Done', color: 'green' },
  blocked: { label: 'Blocked', color: 'red' },
};

export const PRIORITY = {
  low: { label: 'Low', color: 'gray' },
  normal: { label: 'Normal', color: 'blue' },
  medium: { label: 'Medium', color: 'blue' },
  high: { label: 'High', color: 'orange' },
  urgent: { label: 'Urgent', color: 'red' },
};

export const shortDate = (value) => (value
  ? new Date(value).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
  : 'No due date');

export const daysLate = (value) => {
  if (!value) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(value)) / 86400000));
};

export const useCommandColors = () => ({
  page: useColorModeValue('#f4f7f5', '#0b1410'),
  surface: useColorModeValue('#ffffff', '#13201a'),
  raised: useColorModeValue('#f8faf9', '#182a21'),
  border: useColorModeValue('#e3ebe6', 'rgba(255,255,255,0.08)'),
  muted: useColorModeValue('gray.600', 'gray.400'),
  ink: useColorModeValue('#142319', 'whiteAlpha.900'),
  accent: useColorModeValue(GREEN.accent, '#74c69d'),
  soft: useColorModeValue(GREEN.soft, 'rgba(116,198,157,0.12)'),
  shadow: useColorModeValue('0 1px 2px rgba(20,35,25,0.05), 0 8px 24px -12px rgba(20,35,25,0.18)', '0 10px 28px -8px rgba(0,0,0,0.5)'),
});

export const Panel = ({ title, icon, action, children, ...props }) => {
  const c = useCommandColors();
  return (
    <Box bg={c.surface} border="1px solid" borderColor={c.border} borderRadius="xl" boxShadow={c.shadow} minW={0} {...props}>
      {(title || action) && (
        <Flex align="center" gap={2} px={5} pt={4} pb={3} borderBottom="1px solid" borderColor={c.border}>
          {icon && (
            <Flex w="28px" h="28px" borderRadius="lg" bg={c.soft} color={c.accent} align="center" justify="center">
              <Icon as={icon} boxSize={4} />
            </Flex>
          )}
          <Text fontWeight="700" fontSize="sm" color={c.ink} mr="auto">{title}</Text>
          {action}
        </Flex>
      )}
      <Box p={5}>{children}</Box>
    </Box>
  );
};

export const StatTile = ({ label, value, hint, icon, tone = 'green', onClick }) => {
  const c = useCommandColors();
  const toneBg = useColorModeValue(`${tone}.50`, `rgba(255,255,255,0.05)`);
  const toneFg = useColorModeValue(`${tone}.600`, `${tone}.300`);
  return (
    <Flex
      as={onClick ? 'button' : 'div'}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      textAlign="left"
      bg={c.surface}
      border="1px solid"
      borderColor={c.border}
      borderRadius="xl"
      boxShadow={c.shadow}
      p={4}
      gap={3}
      align="center"
      minW={0}
      transition="transform .15s ease, box-shadow .15s ease"
      _hover={onClick ? { transform: 'translateY(-2px)' } : undefined}
    >
      {icon && (
        <Flex w="42px" h="42px" borderRadius="xl" bg={toneBg} color={toneFg} align="center" justify="center" flexShrink={0}>
          <Icon as={icon} boxSize={5} />
        </Flex>
      )}
      <Box minW={0}>
        <Text fontSize="11px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={c.muted} noOfLines={1}>{label}</Text>
        <Text fontSize="2xl" fontWeight="800" lineHeight="1.15" color={c.ink}>{value}</Text>
        {hint && <Text fontSize="xs" color={c.muted} noOfLines={1}>{hint}</Text>}
      </Box>
    </Flex>
  );
};

export const HealthRing = ({ health, size = '64px' }) => {
  const meta = HEALTH[health?.level] || HEALTH.good;
  const track = useColorModeValue('#edf2ee', 'rgba(255,255,255,0.08)');
  return (
    <CircularProgress value={health?.score ?? 0} color={meta.ring} trackColor={track} size={size} thickness="9px" capIsRound>
      <CircularProgressLabel fontWeight="800" fontSize="sm">{health?.score ?? '—'}</CircularProgressLabel>
    </CircularProgress>
  );
};

export const HealthBadge = ({ level }) => {
  const meta = HEALTH[level] || HEALTH.good;
  return <Badge colorScheme={meta.color} borderRadius="full" px={2} textTransform="none">{meta.label}</Badge>;
};

export const StatusBadge = ({ map, value }) => {
  const meta = map[value] || { label: value || '—', color: 'gray' };
  return <Badge colorScheme={meta.color} borderRadius="full" px={2} textTransform="none" fontWeight="600">{meta.label}</Badge>;
};

export const ProgressLine = ({ value, label }) => (
  <Box>
    <HStack justify="space-between" mb={1}>
      <Text fontSize="xs" color="gray.500">{label || 'Progress'}</Text>
      <Text fontSize="xs" fontWeight="700">{value ?? 0}%</Text>
    </HStack>
    <Progress value={value ?? 0} size="sm" borderRadius="full" colorScheme={value >= 100 ? 'green' : value >= 50 ? 'teal' : 'orange'} />
  </Box>
);

export const Empty = ({ children }) => (
  <Text fontSize="sm" color="gray.500" textAlign="center" py={6}>{children}</Text>
);
