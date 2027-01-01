import { useState } from 'react';
import {
  Avatar, Box, Flex, Heading, HStack, Icon, IconButton, Text, Tooltip, useColorMode,
} from '@chakra-ui/react';
import {
  FiActivity, FiBarChart2, FiBookOpen, FiCalendar, FiFlag, FiGrid, FiHome, FiLayers, FiLogOut, FiMoon, FiSun, FiUsers,
} from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import COOKpiDashboard from '../components/COOKpiDashboard';
import COOSalesOversight from '../components/coo/COOSalesOversight';
import DepartmentReports from '../components/coo/DepartmentReports';
import DepartmentSummary from '../components/coo/DepartmentSummary';
import CommandCentre from '../components/coo/command/CommandCentre';
import DepartmentDrill from '../components/coo/command/DepartmentDrill';
import OrdersBoard from '../components/coo/command/OrdersBoard';
import { GREEN, useCommandColors } from '../components/coo/command/commandUi';
import { useUserStore } from '../store/user';

const SECTIONS = [
  {
    label: 'Command',
    items: [
      { key: 'command', label: 'Command centre', short: 'Command', title: 'Command centre', subtitle: 'Every department’s health, gaps and risks at a glance', icon: FiGrid },
      { key: 'dept', label: 'Departments', short: 'Depts', title: 'Department drill-down', subtitle: 'Status of the work, people, overdue items and risks', icon: FiLayers },
      { key: 'orders', label: 'Plans & orders', short: 'Orders', title: 'Plans & orders', subtitle: 'What you asked each department to do, and how far they are', icon: FiFlag },
    ],
  },
  {
    label: 'Sales',
    items: [
      { key: 'overview', label: 'Sales overview', short: 'Sales', title: 'Sales overview', subtitle: 'Commercial velocity, pipeline & alerts', icon: FiHome },
      { key: 'people', label: 'Sales by person', title: 'Sales by person', subtitle: 'Individual performance, targets & follow-ups', icon: FiUsers },
      { key: 'trainings', label: 'Sales by training', title: 'Sales by training', subtitle: 'Course revenue, demand & top sellers', icon: FiBookOpen },
      { key: 'recording', label: 'Recording activity', title: 'Recording activity', subtitle: 'Daily CRM hygiene & data completeness', icon: FiActivity },
    ],
  },
  {
    label: 'Reports',
    items: [
      { key: 'departments', label: 'Monthly reports', short: 'Reports', title: 'Department reports', subtitle: 'Monthly reports, scorecards & trends', icon: FiBarChart2 },
    ],
  },
];
const VIEWS = SECTIONS.flatMap((s) => s.items);
const DOCK = ['command', 'dept', 'orders', 'overview', 'departments'];
const SALES_VIEWS = ['overview', 'people', 'trainings', 'recording'];

const NavItem = ({ item, active, onClick }) => (
  <Flex
    as="button"
    type="button"
    onClick={onClick}
    align="center"
    gap={3}
    px={3}
    py={2}
    mx={2}
    borderRadius="lg"
    bg={active ? GREEN.active : 'transparent'}
    color={active ? 'white' : GREEN.nav}
    fontSize="13px"
    fontWeight={active ? '600' : '500'}
    transition="all 0.15s ease"
    _hover={{ bg: active ? GREEN.hover : GREEN.navHover, color: 'white' }}
    aria-current={active ? 'page' : undefined}
  >
    <Icon as={item.icon} boxSize="17px" flexShrink={0} />
    <Text noOfLines={1}>{item.label}</Text>
  </Flex>
);

const COODashboard = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const currentUser = useUserStore((state) => state.currentUser);
  const clearUser = useUserStore((state) => state.clearUser);
  const { colorMode, toggleColorMode } = useColorMode();
  const c = useCommandColors();
  const [composeOrder, setComposeOrder] = useState(false);

  // Older links say "kpis".
  const asked = params.get('view') === 'kpis' ? 'departments' : params.get('view');
  const view = VIEWS.find((item) => item.key === asked) || VIEWS[0];
  const displayName = currentUser?.fullName || currentUser?.username || currentUser?.name || 'Chief Operating Officer';
  const myId = currentUser?._id || currentUser?.id;

  // Kept in the address so the phone's back button returns to the previous screen.
  const openView = (key, extra = {}) => {
    setParams({ view: key, ...extra });
    window.scrollTo(0, 0);
  };
  const openDepartment = (name) => openView('dept', { d: name });
  const openOrders = (compose) => { setComposeOrder(Boolean(compose)); openView('orders'); };

  const logout = () => {
    clearUser();
    navigate('/login', { replace: true });
  };

  const content = () => {
    if (view.key === 'command') return <CommandCentre onOpenDepartment={openDepartment} onOpenOrders={openOrders} />;
    if (view.key === 'dept') return <DepartmentDrill department={params.get('d')} onDepartment={openDepartment} myId={myId} />;
    if (view.key === 'orders') {
      return <OrdersBoard myId={myId} composeOnOpen={composeOrder} onComposeHandled={() => setComposeOrder(false)} />;
    }
    if (view.key === 'departments') {
      return (
        <>
          <DepartmentReports />
          <Heading as="h2" size="md" mt={8} mb={4}>Department figures</Heading>
          <DepartmentSummary />
          <Box mx={{ base: -3, md: -6 }}><COOKpiDashboard /></Box>
        </>
      );
    }
    return <COOSalesOversight view={view.key} onView={openView} />;
  };

  return (
    <Box minH="100vh" bg={c.page} pl={{ lg: '248px' }} pb={{ base: 'calc(84px + env(safe-area-inset-bottom))', lg: 10 }}>
      {/* Forest-green sidebar, the same as the IT and HR dashboards */}
      <Flex
        as="aside"
        display={{ base: 'none', lg: 'flex' }}
        direction="column"
        position="fixed"
        top={0}
        bottom={0}
        left={0}
        w="248px"
        bg={GREEN.sidebar}
        color="white"
        zIndex={15}
        boxShadow="4px 0 24px rgba(0,0,0,0.12)"
      >
        <Flex align="center" gap={3} px={4} py={5} bg={GREEN.panel}>
          <Flex w="38px" h="38px" borderRadius="lg" bg={GREEN.active} align="center" justify="center" fontWeight="800" fontSize="sm">
            TE
          </Flex>
          <Box minW={0}>
            <Text fontWeight="700" fontSize="sm" noOfLines={1}>TradEthiopia</Text>
            <Text fontSize="11px" color={GREEN.nav} noOfLines={1}>COO · Operations</Text>
          </Box>
        </Flex>

        <Box as="nav" aria-label="Dashboard sections" flex={1} overflowY="auto" pb={4}>
          {SECTIONS.map((section) => (
            <Box key={section.label}>
              <Text px={5} pt={4} pb={1.5} fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.12em" color={GREEN.label}>
                {section.label}
              </Text>
              <Flex direction="column" gap={0.5}>
                {section.items.map((item) => (
                  <NavItem key={item.key} item={item} active={view.key === item.key}
                    onClick={() => (item.key === 'orders' ? openOrders(false) : openView(item.key))} />
                ))}
              </Flex>
            </Box>
          ))}
        </Box>

        <Box px={3} py={3} bg={GREEN.panel}>
          <Flex align="center" gap={2.5} px={2} py={2}>
            <Avatar name={displayName} size="sm" bg={GREEN.active} color="white" />
            <Box minW={0} flex={1}>
              <Text fontSize="xs" fontWeight="700" noOfLines={1}>{displayName}</Text>
              <Text fontSize="11px" color={GREEN.nav} noOfLines={1}>Chief Operating Officer</Text>
            </Box>
            <Tooltip label="Log out" hasArrow>
              <IconButton aria-label="Log out" icon={<FiLogOut />} size="sm" variant="ghost" color={GREEN.nav}
                _hover={{ bg: GREEN.navHover, color: 'red.300' }} onClick={logout} />
            </Tooltip>
          </Flex>
        </Box>
      </Flex>

      {/* Header */}
      <Flex
        as="header"
        bg={c.surface}
        px={{ base: 4, md: 6 }}
        py={3.5}
        gap={3}
        align="center"
        borderBottom="1px solid"
        borderColor={c.border}
        position="sticky"
        top={0}
        zIndex={10}
      >
        <Box mr="auto" minW={0}>
          <Text display={{ lg: 'none' }} fontSize="11px" fontWeight="700" letterSpacing="0.06em" textTransform="uppercase" color={c.accent}>
            TradEthiopia · COO
          </Text>
          <Heading as="h1" size="md" fontWeight="800" letterSpacing="-0.02em" color={c.ink} noOfLines={1}>{view.title}</Heading>
          <Text display={{ base: 'none', md: 'block' }} fontSize="xs" color={c.muted} mt={0.5} noOfLines={1}>{view.subtitle}</Text>
        </Box>
        <HStack spacing={2}>
          <HStack display={{ base: 'none', md: 'flex' }} spacing={2} px={3} py={1.5} borderRadius="full" bg={c.soft} color={c.accent} fontSize="xs" fontWeight="600">
            <Icon as={FiCalendar} boxSize={3.5} />
            <Text>{new Date().toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</Text>
          </HStack>
          <Tooltip label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} hasArrow>
            <IconButton aria-label={colorMode === 'dark' ? 'Use light colours' : 'Use dark colours'} icon={colorMode === 'dark' ? <FiSun /> : <FiMoon />}
              variant="ghost" size="sm" borderRadius="full" onClick={toggleColorMode} />
          </Tooltip>
          <IconButton display={{ lg: 'none' }} aria-label="Log out" title="Log out" icon={<FiLogOut />} variant="ghost" size="sm" borderRadius="full" onClick={logout} />
        </HStack>
      </Flex>

      {SALES_VIEWS.includes(view.key) && (
        <Flex display={{ base: 'flex', lg: 'none' }} gap={2} px={3} pt={3} overflowX="auto">
          {VIEWS.filter((v) => SALES_VIEWS.includes(v.key)).map((v) => (
            <Box key={v.key} as="button" type="button" onClick={() => openView(v.key)} flexShrink={0} px={3} py={1.5} borderRadius="full" fontSize="xs" fontWeight="600"
              bg={v.key === view.key ? GREEN.active : c.surface} color={v.key === view.key ? 'white' : c.ink} border="1px solid" borderColor={c.border}>
              {v.label}
            </Box>
          ))}
        </Flex>
      )}

      <Box as="main" maxW="1480px" mx="auto" p={{ base: 3, md: 6 }}>
        {content()}
      </Box>

      {/* Phone dock */}
      <Flex
        as="nav"
        aria-label="Dashboard sections"
        display={{ base: 'flex', lg: 'none' }}
        position="fixed"
        bottom={0}
        left={0}
        right={0}
        zIndex={20}
        bg={GREEN.sidebar}
        pb="env(safe-area-inset-bottom)"
      >
        {DOCK.map((key) => {
          const item = VIEWS.find((v) => v.key === key);
          const active = view.key === key || (key === 'overview' && SALES_VIEWS.includes(view.key));
          return (
            <Flex key={key} as="button" type="button" flex={1} minW={0} h="64px" direction="column" align="center" justify="center" gap={1}
              position="relative" color={active ? 'white' : GREEN.nav} aria-current={active ? 'page' : undefined}
              onClick={() => (key === 'orders' ? openOrders(false) : openView(key))}>
              {active && <Box position="absolute" top={0} w="28px" h="3px" borderBottomRadius="full" bg="#74c69d" />}
              <Icon as={item.icon} boxSize={5} />
              <Text fontSize="11px" fontWeight={active ? '700' : '500'}>{item.short || item.label}</Text>
            </Flex>
          );
        })}
      </Flex>
    </Box>
  );
};

export default COODashboard;
