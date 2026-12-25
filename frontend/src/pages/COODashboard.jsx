import {
  Avatar, Box, Button, Flex, Heading, HStack, Icon, IconButton, Text, Tooltip, useColorMode, useColorModeValue,
} from '@chakra-ui/react';
import {
  FiActivity, FiBarChart2, FiBookOpen, FiCalendar, FiHome, FiLogOut, FiMoon, FiSun, FiUsers,
} from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import COOKpiDashboard from '../components/COOKpiDashboard';
import COOSalesOversight from '../components/coo/COOSalesOversight';
import DepartmentReports from '../components/coo/DepartmentReports';
import DepartmentSummary from '../components/coo/DepartmentSummary';
import { useCooColors } from '../components/coo/cooUi';
import { useUserStore } from '../store/user';

const VIEWS = [
  { key: 'overview', label: 'Overview', title: 'Sales overview', subtitle: 'Commercial velocity, pipeline & alerts', icon: FiHome },
  { key: 'people', label: 'People', title: 'Sales by person', subtitle: 'Individual performance, targets & follow-ups', icon: FiUsers },
  { key: 'trainings', label: 'Trainings', title: 'Sales by training', subtitle: 'Course revenue, demand & top sellers', icon: FiBookOpen },
  { key: 'recording', label: 'Recording', title: 'Recording activity', subtitle: 'Daily CRM hygiene & data completeness', icon: FiActivity },
  { key: 'departments', label: 'Departments', title: 'Departments', subtitle: 'Monthly reports, scorecards & trends', icon: FiBarChart2 },
];

const COODashboard = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const currentUser = useUserStore((state) => state.currentUser);
  const clearUser = useUserStore((state) => state.clearUser);
  const { colorMode, toggleColorMode } = useColorMode();
  const { pageBg, surface, glass, border, muted, accent, accentSoft, hover } = useCooColors();
  const activeBg = useColorModeValue('teal.50', 'rgba(45, 212, 191, 0.14)');
  const activeText = useColorModeValue('teal.700', 'teal.200');
  const brandGradient = useColorModeValue(
    'linear(to-br, teal.500, cyan.600)',
    'linear(to-br, teal.400, cyan.500)',
  );
  const pillBg = useColorModeValue('gray.100', 'whiteAlpha.100');
  // Older links say "kpis".
  const asked = params.get('view') === 'kpis' ? 'departments' : params.get('view');
  const view = VIEWS.find((item) => item.key === asked) || VIEWS[0];
  const displayName = currentUser?.username || currentUser?.name || 'Chief Operating Officer';

  // Kept in the address so the phone's back button returns to the previous screen.
  const openView = (key) => {
    if (key === view.key) return;
    setParams({ view: key });
    window.scrollTo(0, 0);
  };

  const logout = () => {
    clearUser();
    navigate('/login', { replace: true });
  };

  return (
    <Box
      minH="100vh"
      bg={pageBg}
      pl={{ lg: '256px' }}
      pb={{ base: 'calc(84px + env(safe-area-inset-bottom))', lg: 10 }}
    >
      {/* Desktop Executive Sidebar */}
      <Flex
        as="aside"
        display={{ base: 'none', lg: 'flex' }}
        direction="column"
        position="fixed"
        top={0}
        bottom={0}
        left={0}
        w="256px"
        px={4}
        py={5}
        bg={surface}
        borderRight="1px solid"
        borderColor={border}
        zIndex={15}
      >
        {/* Brand Lockup */}
        <Flex align="center" gap={3} px={2} mb={7}>
          <Flex
            w="40px"
            h="40px"
            borderRadius="xl"
            bgGradient={brandGradient}
            color="white"
            align="center"
            justify="center"
            fontWeight="800"
            fontSize="sm"
            letterSpacing="0.04em"
            boxShadow="0 6px 16px -4px rgba(13, 148, 136, 0.45)"
            flexShrink={0}
          >
            TE
          </Flex>
          <Box minW={0}>
            <Text fontWeight="800" fontSize="sm" letterSpacing="-0.01em" noOfLines={1}>
              TradEthiopia
            </Text>
            <HStack spacing={1.5}>
              <Box w="6px" h="6px" borderRadius="full" bg="green.400" />
              <Text fontSize="11px" fontWeight="600" color={muted} noOfLines={1}>
                COO Executive Suite
              </Text>
            </HStack>
          </Box>
        </Flex>

        <Text
          px={3}
          mb={2}
          fontSize="10px"
          fontWeight="800"
          letterSpacing="0.12em"
          textTransform="uppercase"
          color={muted}
        >
          Workspace
        </Text>

        <Flex as="nav" aria-label="Dashboard sections" direction="column" gap={1.5}>
          {VIEWS.map((item) => {
            const active = view.key === item.key;
            return (
              <Flex
                key={item.key}
                as="button"
                type="button"
                align="center"
                gap={3}
                px={3}
                py={2.5}
                borderRadius="xl"
                position="relative"
                bg={active ? activeBg : 'transparent'}
                color={active ? activeText : muted}
                fontWeight={active ? '700' : '600'}
                fontSize="sm"
                transition="all 0.18s ease"
                _hover={{ bg: active ? activeBg : hover, color: active ? activeText : undefined }}
                _focusVisible={{ boxShadow: '0 0 0 2px var(--chakra-colors-teal-400)', outline: 'none' }}
                aria-current={active ? 'page' : undefined}
                onClick={() => openView(item.key)}
              >
                {active && (
                  <Box
                    position="absolute"
                    left={0}
                    top="20%"
                    bottom="20%"
                    w="3px"
                    borderRightRadius="full"
                    bg={accent}
                  />
                )}
                <Flex
                  w="30px"
                  h="30px"
                  borderRadius="lg"
                  align="center"
                  justify="center"
                  bg={active ? surface : 'transparent'}
                  boxShadow={active ? 'xs' : 'none'}
                  flexShrink={0}
                >
                  <Icon as={item.icon} boxSize={4} />
                </Flex>
                <Text noOfLines={1}>{item.label}</Text>
              </Flex>
            );
          })}
        </Flex>

        {/* Executive Footer */}
        <Box mt="auto" pt={4} borderTop="1px solid" borderColor={border}>
          <Flex align="center" gap={2.5} px={2} py={2} mb={2}>
            <Avatar name={displayName} size="sm" bg={accentSoft} color={accent} fontWeight="700" />
            <Box minW={0} flex={1}>
              <Text fontSize="xs" fontWeight="700" noOfLines={1}>{displayName}</Text>
              <Text fontSize="11px" color={muted} noOfLines={1}>Executive Access</Text>
            </Box>
          </Flex>
          <Button
            w="100%"
            size="sm"
            justifyContent="flex-start"
            leftIcon={<Icon as={FiLogOut} boxSize={4} />}
            iconSpacing={2.5}
            px={3}
            variant="ghost"
            color={muted}
            _hover={{ bg: hover, color: 'red.500' }}
            onClick={logout}
          >
            Log out
          </Button>
        </Box>
      </Flex>

      {/* Sticky Glassmorphic Header */}
      <Flex
        as="header"
        bg={glass}
        backdropFilter="blur(14px)"
        px={{ base: 4, md: 6 }}
        py={3.5}
        gap={3}
        align="center"
        borderBottom="1px solid"
        borderColor={border}
        position="sticky"
        top={0}
        zIndex={10}
      >
        <Box mr="auto" minW={0}>
          <Text display={{ lg: 'none' }} fontSize="11px" fontWeight="700" letterSpacing="0.06em" textTransform="uppercase" color={accent}>
            TradEthiopia Group
          </Text>
          <Heading as="h1" size="md" fontWeight="800" letterSpacing="-0.02em" noOfLines={1}>
            {view.title}
          </Heading>
          <Text display={{ base: 'none', md: 'block' }} fontSize="xs" color={muted} mt={0.5} noOfLines={1}>
            {view.subtitle}
          </Text>
        </Box>

        <HStack spacing={2}>
          <HStack
            display={{ base: 'none', md: 'flex' }}
            spacing={2}
            px={3}
            py={1.5}
            borderRadius="full"
            bg={pillBg}
            fontSize="xs"
            fontWeight="600"
            color={muted}
          >
            <Icon as={FiCalendar} boxSize={3.5} />
            <Text>
              {new Date().toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
            </Text>
          </HStack>

          <Tooltip label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} hasArrow>
            <IconButton
              aria-label={colorMode === 'dark' ? 'Use light colours' : 'Use dark colours'}
              icon={colorMode === 'dark' ? <FiSun /> : <FiMoon />}
              variant="ghost"
              size="sm"
              borderRadius="full"
              onClick={toggleColorMode}
            />
          </Tooltip>

          <IconButton
            display={{ lg: 'none' }}
            aria-label="Log out"
            title="Log out"
            icon={<FiLogOut />}
            variant="ghost"
            size="sm"
            borderRadius="full"
            onClick={logout}
          />
        </HStack>
      </Flex>

      {view.key === 'departments' ? (
        <Box maxW="1480px" mx="auto">
          <Box px={{ base: 3, md: 9 }} pt={{ base: 4, md: 6 }}>
            <DepartmentReports />
            <Heading as="h2" size="md" mt={8} mb={4}>Department figures</Heading>
            <DepartmentSummary />
          </Box>
          <COOKpiDashboard />
        </Box>
      ) : (
        <Box as="main" maxW="1440px" mx="auto" p={{ base: 3, md: 6 }}>
          <COOSalesOversight view={view.key} onView={openView} />
        </Box>
      )}

      {/* Mobile Bottom Dock */}
      <Flex
        as="nav"
        aria-label="Dashboard sections"
        display={{ base: 'flex', lg: 'none' }}
        position="fixed"
        bottom={0}
        left={0}
        right={0}
        zIndex={20}
        bg={glass}
        backdropFilter="blur(16px)"
        borderTop="1px solid"
        borderColor={border}
        pb="env(safe-area-inset-bottom)"
      >
        {VIEWS.map((item) => {
          const active = view.key === item.key;
          return (
            <Flex
              key={item.key}
              as="button"
              type="button"
              flex={1}
              minW={0}
              h="64px"
              direction="column"
              align="center"
              justify="center"
              gap={1}
              position="relative"
              color={active ? activeText : muted}
              aria-current={active ? 'page' : undefined}
              onClick={() => openView(item.key)}
            >
              {active && (
                <Box
                  position="absolute"
                  top={0}
                  w="28px"
                  h="3px"
                  borderBottomRadius="full"
                  bg={accent}
                />
              )}
              <Icon as={item.icon} boxSize={5} />
              <Text fontSize="11px" fontWeight={active ? '700' : '500'}>{item.label}</Text>
            </Flex>
          );
        })}
      </Flex>
    </Box>
  );
};

export default COODashboard;
