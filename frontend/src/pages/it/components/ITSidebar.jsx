import React from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Text,
  Tooltip,
  VStack,
} from '@chakra-ui/react';
import {
  FiAward,
  FiZap,
  FiRepeat,
  FiCheckSquare,
  FiBarChart2,
  FiCheckCircle,
  FiInbox,
  FiChevronLeft,
  FiClipboard,
  FiFileText,
  FiRefreshCw,
  FiImage,
  FiFolder,
  FiGrid,
  FiLogOut,
  FiMenu,
  FiPlus,
  FiUser,
  FiUsers,
  FiList,
  FiBell,
  FiShield,
} from 'react-icons/fi';
import { HiOutlineSparkles } from 'react-icons/hi';
import { useAssistantStore } from '../../../assistant/assistantStore';

/* ─── Classic Forest-Green Palette (exact match to HR Sidebar) ─── */
const SIDEBAR_BG = '#1a2e22';
const SIDEBAR_PANEL = '#142319';
const ACTIVE_BG = '#2d6a4f';
const ACTIVE_TEXT = '#ffffff';
const SECTION_LABEL = 'rgba(255,255,255,0.35)';
const NAV_TEXT = 'rgba(255,255,255,0.65)';
const NAV_HOVER_BG = 'rgba(255,255,255,0.08)';
const BTN_HOVER_BG = '#3a7d5c';

const SectionLabel = ({ label, isCollapsed }) => {
  if (isCollapsed) return <Box my={2} mx={2} h="1px" bg="rgba(255,255,255,0.08)" />;
  return (
    <Text
      px={4}
      pt={4}
      pb={1.5}
      fontSize="10px"
      fontWeight="700"
      textTransform="uppercase"
      letterSpacing="0.12em"
      color={SECTION_LABEL}
    >
      {label}
    </Text>
  );
};

function SidebarItem({ label, icon: IconComponent, isActive, onClick, isCollapsed, badgeCount, badgeColor = 'blue' }) {
  return (
    <Tooltip label={label} placement="right" hasArrow isDisabled={!isCollapsed}>
      <Flex
        as="button"
        type="button"
        onClick={onClick}
        align="center"
        justify={isCollapsed ? 'center' : 'space-between'}
        px={isCollapsed ? 0 : 3}
        py={2}
        mx={isCollapsed ? 1 : 2}
        w={isCollapsed ? 'calc(100% - 8px)' : 'calc(100% - 16px)'}
        borderRadius="lg"
        bg={isActive ? ACTIVE_BG : 'transparent'}
        color={isActive ? ACTIVE_TEXT : NAV_TEXT}
        fontWeight={isActive ? '700' : '500'}
        fontSize="13px"
        transition="all 0.15s ease"
        _hover={{ bg: isActive ? ACTIVE_BG : NAV_HOVER_BG, color: ACTIVE_TEXT }}
        cursor="pointer"
      >
        <HStack spacing={3} minW={0} justify={isCollapsed ? 'center' : 'flex-start'}>
          <Icon as={IconComponent} boxSize="17px" flexShrink={0} />
          {!isCollapsed && <Text noOfLines={1}>{label}</Text>}
        </HStack>
        {!isCollapsed && badgeCount > 0 && (
          <Badge
            colorScheme={badgeColor}
            borderRadius="full"
            fontSize="10px"
            px={1.5}
            variant={isActive ? 'solid' : 'subtle'}
          >
            {badgeCount}
          </Badge>
        )}
      </Flex>
    </Tooltip>
  );
}

export default function ITSidebar({
  activeSection,
  setActiveSection,
  onNewProject,
  handleLogout,
  isCollapsed = false,
  setIsCollapsed,
  badges = {},
  currentUser,
  personaLabel,
  isOfficer = false,
  isLeader = false,
  canCreateProject = true,
}) {
  const userPhoto = currentUser?.photoUrl || currentUser?.photo || currentUser?.photoURL;
  const safePhoto =
    userPhoto &&
    typeof userPhoto === 'string' &&
    userPhoto.trim() !== '' &&
    userPhoto !== 'null' &&
    userPhoto !== 'undefined'
      ? userPhoto
      : undefined;
  const displayName = currentUser?.fullName || currentUser?.username || 'IT Workspace';
  // Only the IT Manager manages the AI assistant (the server decides who that is).
  const isAssistantManager = useAssistantStore((s) => Boolean(s.status?.isManager));

  return (
    <Box
      as="nav"
      w={{ base: '60px', lg: isCollapsed ? '60px' : '220px' }}
      minW={{ base: '60px', lg: isCollapsed ? '60px' : '220px' }}
      h="100vh"
      position="fixed"
      left={0}
      top={0}
      bg={SIDEBAR_BG}
      transition="width 0.25s cubic-bezier(0.4, 0, 0.2, 1)"
      zIndex={25}
      overflowY="auto"
      overflowX="hidden"
      display="flex"
      flexDirection="column"
      css={{
        '&::-webkit-scrollbar': { width: '4px' },
        '&::-webkit-scrollbar-track': { background: 'transparent' },
        '&::-webkit-scrollbar-thumb': { background: 'rgba(255,255,255,0.12)', borderRadius: '4px' },
      }}
    >
      {/* ─── Header / User Block & Collapse Toggle (matches HR Sidebar) ─── */}
      <Flex
        align="center"
        justify={{ base: 'center', lg: isCollapsed ? 'center' : 'space-between' }}
        px={{ base: 2, lg: isCollapsed ? 2 : 4 }}
        py={3.5}
        borderBottom="1px solid rgba(255,255,255,0.06)"
        gap={2}
      >
        <HStack
          spacing={2.5}
          minW={0}
          cursor="pointer"
          onClick={() => setActiveSection('profile')}
          _hover={{ opacity: 0.9 }}
        >
          <Avatar
            w="34px"
            h="34px"
            name={displayName}
            src={safePhoto}
            ignoreFallback={!safePhoto}
            bg={ACTIVE_BG}
            color="white"
            fontSize="xs"
            flexShrink={0}
          />
          {!isCollapsed && (
            <Box minW={0} display={{ base: 'none', lg: 'block' }}>
              <Text fontSize="13px" fontWeight="700" color="white" noOfLines={1} lineHeight="1.2">
                {displayName}
              </Text>
              <Text fontSize="10px" color={SECTION_LABEL} noOfLines={1} mt={0.5}>
                {personaLabel || 'IT Department'}
              </Text>
            </Box>
          )}
        </HStack>

        <IconButton
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          icon={<Icon as={isCollapsed ? FiMenu : FiChevronLeft} boxSize={4} />}
          size="xs"
          variant="ghost"
          color="whiteAlpha.700"
          _hover={{ bg: NAV_HOVER_BG, color: 'white' }}
          display={{ base: 'none', lg: 'inline-flex' }}
          onClick={() => setIsCollapsed?.((v) => !v)}
        />
      </Flex>

      {/* ─── Quick New Project CTA ─── */}
      {!isOfficer && canCreateProject && (
      <Box px={isCollapsed ? 1.5 : 3} pt={3.5} pb={1}>
        <Tooltip label="New project" placement="right" hasArrow isDisabled={!isCollapsed}>
          <Button
            leftIcon={<FiPlus />}
            w="full"
            size="sm"
            bg={ACTIVE_BG}
            color="white"
            borderRadius="lg"
            fontSize="xs"
            fontWeight="700"
            justifyContent={isCollapsed ? 'center' : 'flex-start'}
            iconSpacing={isCollapsed ? 0 : 2}
            px={isCollapsed ? 0 : 3}
            _hover={{ bg: BTN_HOVER_BG }}
            onClick={onNewProject}
          >
            {!isCollapsed && <Text display={{ base: 'none', lg: 'inline' }}>New project</Text>}
          </Button>
        </Tooltip>
      </Box>
      )}

      {/* ─── Navigation Sections ─── */}
      <VStack spacing={0.5} align="stretch" flex="1" pb={4}>
        <SectionLabel label="Workspace" isCollapsed={isCollapsed} />
        <SidebarItem
          label={isOfficer ? 'My dashboard' : 'Overview'}
          icon={FiGrid}
          isActive={activeSection === 'dashboard'}
          onClick={() => setActiveSection('dashboard')}
          isCollapsed={isCollapsed}
          badgeCount={badges.dashboard?.count || 0}
          badgeColor={badges.dashboard?.color || 'red'}
        />
        <SidebarItem
          label="My day"
          icon={FiCheckCircle}
          isActive={activeSection === 'mywork'}
          onClick={() => setActiveSection('mywork')}
          isCollapsed={isCollapsed}
          badgeCount={badges.mywork?.count || 0}
          badgeColor={badges.mywork?.color || 'blue'}
        />
        {!isOfficer && (
          <SidebarItem
            label="Side tasks"
            icon={FiZap}
            isActive={activeSection === 'sidetasks'}
            onClick={() => setActiveSection('sidetasks')}
            isCollapsed={isCollapsed}
            badgeCount={badges.sidetasks?.count || 0}
            badgeColor={badges.sidetasks?.color || 'purple'}
          />
        )}
        <SidebarItem
          label={isOfficer ? 'My requests' : 'Requests'}
          icon={FiInbox}
          isActive={activeSection === 'requests'}
          onClick={() => setActiveSection('requests')}
          isCollapsed={isCollapsed}
          badgeCount={badges.requests?.count || 0}
          badgeColor={badges.requests?.color || 'red'}
        />
        <SidebarItem
          label="Projects"
          icon={FiFolder}
          isActive={activeSection === 'projects'}
          onClick={() => setActiveSection('projects')}
          isCollapsed={isCollapsed}
          badgeCount={badges.projects?.count || 0}
          badgeColor="green"
        />

        {isOfficer ? (
          <>
            <SectionLabel label="My work" isCollapsed={isCollapsed} />
            <SidebarItem
              label="Recurring duties"
              icon={FiRepeat}
              isActive={activeSection === 'duties'}
              onClick={() => setActiveSection('duties')}
              isCollapsed={isCollapsed}
            />
            <SidebarItem
              label="Templates & checklists"
              icon={FiCheckSquare}
              isActive={activeSection === 'templates'}
              onClick={() => setActiveSection('templates')}
              isCollapsed={isCollapsed}
            />
            <SidebarItem
              label="My performance"
              icon={FiAward}
              isActive={activeSection === 'performance' || activeSection === 'reviews'}
              onClick={() => setActiveSection('performance')}
              isCollapsed={isCollapsed}
            />
          </>
        ) : (
          <>
        <SectionLabel label="Operations" isCollapsed={isCollapsed} />
        <SidebarItem
          label="Team"
          icon={FiUsers}
          isActive={activeSection === 'team'}
          onClick={() => setActiveSection('team')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="Team performance"
          icon={FiAward}
          isActive={activeSection === 'performance' || activeSection === 'reviews'}
          onClick={() => setActiveSection('performance')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="Recurring duties"
          icon={FiRepeat}
          isActive={activeSection === 'duties'}
          onClick={() => setActiveSection('duties')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="Templates & checklists"
          icon={FiCheckSquare}
          isActive={activeSection === 'templates'}
          onClick={() => setActiveSection('templates')}
          isCollapsed={isCollapsed}
        />
        {!isLeader && (
          <>
        <SidebarItem
          label="Department KPIs"
          icon={FiBarChart2}
          isActive={activeSection === 'kpis'}
          onClick={() => setActiveSection('kpis')}
          isCollapsed={isCollapsed}
          badgeCount={badges.kpis?.count || 0}
          badgeColor={badges.kpis?.color || 'orange'}
        />
        <SidebarItem
          label="Reports"
          icon={FiFileText}
          isActive={activeSection === 'reports'}
          onClick={() => setActiveSection('reports')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="Fresh start"
          icon={FiRefreshCw}
          isActive={activeSection === 'fresh-start'}
          onClick={() => setActiveSection('fresh-start')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="System logs"
          icon={FiList}
          isActive={activeSection === 'system-logs'}
          onClick={() => setActiveSection('system-logs')}
          isCollapsed={isCollapsed}
        />
          </>
        )}
        <SidebarItem
          label="Alert check"
          icon={FiBell}
          isActive={activeSection === 'alert-check'}
          onClick={() => setActiveSection('alert-check')}
          isCollapsed={isCollapsed}
        />
          </>
        )}

        {isAssistantManager && (
          <SidebarItem
            label="Login page"
            icon={FiImage}
            isActive={activeSection === 'login-design'}
            onClick={() => setActiveSection('login-design')}
            isCollapsed={isCollapsed}
          />
        )}
        {!isOfficer && !isLeader && (
          <SidebarItem
            label="Roles & privileges"
            icon={FiShield}
            isActive={activeSection === 'privileges'}
            onClick={() => setActiveSection('privileges')}
            isCollapsed={isCollapsed}
          />
        )}
        {isAssistantManager && (
          <SidebarItem
            label="AI assistant"
            icon={HiOutlineSparkles}
            isActive={activeSection === 'ai-settings'}
            onClick={() => setActiveSection('ai-settings')}
            isCollapsed={isCollapsed}
          />
        )}

        <SectionLabel label="Account" isCollapsed={isCollapsed} />
        <SidebarItem
          label="Profile"
          icon={FiUser}
          isActive={activeSection === 'profile'}
          onClick={() => setActiveSection('profile')}
          isCollapsed={isCollapsed}
        />
        <SidebarItem
          label="Employee Requests"
          icon={FiClipboard}
          isActive={activeSection === 'employee-requests'}
          onClick={() => setActiveSection('employee-requests')}
          isCollapsed={isCollapsed}
        />
      </VStack>

      {/* ─── Bottom Workspace Card (mirrors HR Support Card) ─── */}
      {!isCollapsed ? (
        <Box
          mx={3}
          mb={4}
          p={3}
          bg={SIDEBAR_PANEL}
          borderRadius="xl"
          border="1px solid rgba(255,255,255,0.06)"
          display={{ base: 'none', lg: 'block' }}
        >
          <Text fontSize="xs" fontWeight="700" color="white" mb={0.5}>
            {isOfficer ? 'IT Officer' : 'IT Command'}
          </Text>
          <Text fontSize="10px" color={SECTION_LABEL} mb={2.5}>
            Signed in as {currentUser?.role || 'IT'}
          </Text>
          <Button
            w="full"
            size="xs"
            variant="outline"
            borderColor="rgba(255,255,255,0.14)"
            color="whiteAlpha.800"
            borderRadius="lg"
            fontSize="11px"
            fontWeight="600"
            leftIcon={<FiLogOut />}
            _hover={{ bg: 'rgba(239, 68, 68, 0.16)', borderColor: 'red.400', color: 'red.200' }}
            onClick={handleLogout}
          >
            Sign out
          </Button>
        </Box>
      ) : (
        <Flex justify="center" pb={4}>
          <Tooltip label="Sign out" placement="right" hasArrow>
            <IconButton
              aria-label="Sign out"
              icon={<FiLogOut />}
              size="sm"
              variant="ghost"
              color="whiteAlpha.700"
              _hover={{ bg: 'rgba(239, 68, 68, 0.16)', color: 'red.300' }}
              onClick={handleLogout}
            />
          </Tooltip>
        </Flex>
      )}
    </Box>
  );
}
