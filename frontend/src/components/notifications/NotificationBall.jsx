import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Menu,
  MenuButton,
  MenuList,
  Portal,
  Spinner,
  Text,
  Tooltip,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { BsBell } from 'react-icons/bs';
import {
  FiCheck,
  FiCheckCircle,
  FiFileText,
  FiInbox,
  FiLayers,
  FiUserCheck,
  FiClock,
  FiRefreshCw,
} from 'react-icons/fi';
import { io } from 'socket.io-client';
import { useNavigate } from 'react-router-dom';
import {
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../../services/notificationService';
import { useUserStore } from '../../store/user';

const socketBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const CATEGORY_TABS = [
  { id: 'all', label: 'All', icon: FiLayers },
  { id: 'onboarding', label: 'Onboarding', icon: FiUserCheck },
  { id: 'documents', label: 'Documents', icon: FiFileText },
  { id: 'requests', label: 'Requests', icon: FiInbox },
  { id: 'tasks', label: 'Tasks & IT', icon: FiCheckCircle },
  { id: 'general', label: 'General', icon: FiClock },
];

const formatTimeAgo = (value) => {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.max(0, Math.floor(diff / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const normalizeCategory = (item) => {
  const cat = String(item.category || '').toLowerCase();
  const type = String(item.type || '').toLowerCase();
  const text = String(item.text || item.title || '').toLowerCase();
  const meta = item.metadata || {};

  if (
    cat === 'risk document' ||
    type === 'risk document' ||
    meta.isRiskDocument ||
    meta.isHazard ||
    cat === 'document' ||
    cat === 'compliance' ||
    text.includes('license') ||
    text.includes('risk document')
  ) {
    return 'documents';
  }

  if (
    cat === 'requests' ||
    cat === 'request' ||
    type === 'request' ||
    cat === 'leave' ||
    type === 'leave' ||
    text.includes('leave') ||
    text.includes('request') ||
    text.includes('handover') ||
    text.includes('approval')
  ) {
    return 'requests';
  }

  if (
    cat === 'onboarding' ||
    type === 'onboarding' ||
    cat === 'verification' ||
    type === 'verification' ||
    text.includes('verification') ||
    text.includes('onboarding') ||
    text.includes('personal info') ||
    text.includes('personal information') ||
    meta.workflow === 'employee-personal-information'
  ) {
    return 'onboarding';
  }

  if (
    cat === 'task' ||
    cat === 'project' ||
    type === 'task' ||
    type === 'comment' ||
    type === 'reminder' ||
    item.itTaskId ||
    item.taskId
  ) {
    return 'tasks';
  }

  return 'general';
};

const getCategoryBadgeConfig = (item) => {
  const normCat = normalizeCategory(item);
  const rawCat = (item.category || item.type || 'general').toLowerCase();

  if (
    item.type === 'risk document' ||
    item.category === 'risk document' ||
    item.metadata?.isRiskDocument ||
    item.metadata?.isHazard
  ) {
    return {
      label: 'RISK DOCUMENT',
      colorScheme: 'red',
      bg: 'red.500',
      color: 'white',
      border: 'none',
      boxShadow: '0 0 6px rgba(239, 68, 68, 0.4)',
    };
  }

  switch (normCat) {
    case 'onboarding':
      return {
        label: 'ONBOARDING',
        colorScheme: 'teal',
        bg: 'teal.50',
        color: 'teal.700',
        border: '1px solid',
        borderColor: 'teal.200',
      };
    case 'documents':
      return {
        label: 'DOCUMENT',
        colorScheme: 'cyan',
        bg: 'cyan.50',
        color: 'cyan.700',
        border: '1px solid',
        borderColor: 'cyan.200',
      };
    case 'requests':
      return {
        label: rawCat === 'leave' ? 'LEAVE REQUEST' : 'REQUEST',
        colorScheme: 'orange',
        bg: 'orange.50',
        color: 'orange.700',
        border: '1px solid',
        borderColor: 'orange.200',
      };
    case 'tasks':
      return {
        label: item.type === 'comment' ? 'COMMENT' : item.type === 'reminder' ? 'REMINDER' : 'TASK',
        colorScheme: 'blue',
        bg: 'blue.50',
        color: 'blue.700',
        border: '1px solid',
        borderColor: 'blue.200',
      };
    default:
      return {
        label: (item.category || item.type || 'GENERAL').toUpperCase(),
        colorScheme: 'gray',
        bg: 'gray.100',
        color: 'gray.700',
        border: '1px solid',
        borderColor: 'gray.200',
      };
  }
};

const buildNotificationLink = (item, currentUser = null) => {
  if (item.type === 'risk document' || item.category === 'risk document' || item.metadata?.isRiskDocument) {
    return item.link || '/documentlist';
  }

  const role = String(currentUser?.role || currentUser?.displayRole || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isCS = ['customerservice', 'customersuccessmanager', 'cs', 'csmanager'].includes(role);
  const isIT = ['admin', 'itmanager', 'itadmin', 'it', 'itstaff', 'itteamleader', 'itleader', 'itofficer'].includes(role);
  const isTicket = item.metadata?.isTicket || item.type === 'ticket' || item.link?.includes('tab=tickets');

  if (item.itTaskId) {
    if (isCS) {
      return `/cdashboard?section=it-requests&task=${item.itTaskId}${item.commentId ? `&comment=${item.commentId}` : ''}`;
    }
    if (isTicket) {
      return `/it?tab=tickets&task=${item.itTaskId}${item.commentId ? `&comment=${item.commentId}` : ''}`;
    }
    if (item.link && item.link.startsWith('/it')) {
      return item.link;
    }
    return `/it?tab=projects&task=${item.itTaskId}${item.commentId ? `&comment=${item.commentId}` : ''}`;
  }

  if (item.link && item.link.startsWith('/cdashboard') && (isIT || !isCS)) {
    try {
      const parsed = new URL(item.link, window.location.origin);
      const taskId = parsed.searchParams.get('task') || parsed.searchParams.get('taskId');
      const commentId = parsed.searchParams.get('comment') || parsed.searchParams.get('commentId');
      if (taskId) {
        return `/it?tab=${isTicket ? 'tickets' : 'projects'}&task=${taskId}${commentId ? `&comment=${commentId}` : ''}`;
      }
    } catch (_) {}
  }

  if (item.link && item.link.startsWith('/it') && isCS) {
    try {
      const parsed = new URL(item.link, window.location.origin);
      const taskId = parsed.searchParams.get('task') || parsed.searchParams.get('taskId');
      const commentId = parsed.searchParams.get('comment') || parsed.searchParams.get('commentId');
      if (taskId) {
        return `/cdashboard?section=it-requests&task=${taskId}${commentId ? `&comment=${commentId}` : ''}`;
      }
    } catch (_) {}
  }

  if (item.category === 'onboarding' || item.type === 'onboarding' || item.type === 'verification') {
    if (item.metadata?.employeeId || item.metadata?.userId) {
      const empId = item.metadata.employeeId || item.metadata.userId;
      return `/users?userId=${empId}&tab=2`;
    }
  }

  return item.link || '';
};

const appendNotificationContext = (link, item) => {
  if (!link) return '';
  try {
    const url = new URL(link, window.location.origin);
    const title = getNotificationTitle(item);
    const detail = getNotificationDetail(item);
    const preview = getCommentPreview(item);
    url.searchParams.set('notification', item._id || item.id || '');
    url.searchParams.set('noticeType', item.type || 'notification');
    if (title) url.searchParams.set('noticeTitle', title);
    if (item.text) url.searchParams.set('noticeText', item.text);
    if (detail) url.searchParams.set('noticeDetail', detail);
    if (preview) url.searchParams.set('noticePreview', preview);
    if (item.createdAt) url.searchParams.set('noticeTime', item.createdAt);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch (error) {
    return link;
  }
};

const WORKFLOW_TITLES = {
  assigned: 'Assigned to you',
  in_progress: 'Work started',
  submitted: 'Submitted for review',
  approved: 'Approved',
  completed: 'Marked done',
  rejected: 'Returned for changes',
  pending: 'Moved back to to-do',
};

// "internal / General" says nothing; keep only a real place such as a project name.
const usefulLocation = (value) => {
  const v = String(value || '').trim();
  if (!v || /^(internal|external|it)\s*\/\s*(general|project workspace)?$/i.test(v)) return '';
  return v;
};

const categoryWord = (label = '') => (label.length <= 3 ? label.toUpperCase() : label.charAt(0) + label.slice(1).toLowerCase());

const getNotificationTitle = (item) => {
  if (item.metadata?.workflowStatus && /workflow changed|status update/i.test(item.metadata?.title || '')) {
    return WORKFLOW_TITLES[item.metadata.workflowStatus] || item.metadata.title;
  }
  if (item.type === 'risk document' || item.category === 'risk document' || item.metadata?.isRiskDocument) {
    return item.metadata?.title || 'Risk Document: License Renewal Alert';
  }
  if (['comment', 'task', 'reminder'].includes(item.type)) {
    return item.metadata?.title || (item.type === 'reminder' ? 'Task reminder' : item.type === 'task' ? 'IT task update' : 'New task comment');
  }
  if (item.category === 'onboarding' || item.type === 'onboarding') {
    return item.metadata?.title || item.title || 'Employee Verification Pending';
  }
  if (item.category === 'requests' || item.category === 'request' || item.type === 'request') {
    return item.metadata?.title || item.title || (item.metadata?.employeeName ? `Request: ${item.metadata.employeeName}` : 'Employee Request');
  }
  return item.title || item.text || item.message || 'Notification';
};

const getNotificationDetail = (item) => {
  if (item.type === 'risk document' || item.category === 'risk document' || item.metadata?.isRiskDocument) {
    return item.text || '';
  }
  if (['comment', 'task', 'reminder'].includes(item.type)) {
    const taskTitle = item.metadata?.taskTitle || '';
    const author = item.metadata?.authorName || item.metadata?.actorName ? `by ${item.metadata.authorName || item.metadata.actorName}` : '';
    const reminder = item.metadata?.reminderTitle ? `Reminder: ${item.metadata.reminderTitle}` : '';
    if (!taskTitle && !reminder) return item.text || '';
    return [taskTitle, reminder, author].filter(Boolean).join(' · ');
  }
  if (item.category === 'requests' || item.category === 'request' || item.type === 'request') {
    const emp = item.metadata?.employeeName ? `From: ${item.metadata.employeeName}` : '';
    const dept = item.metadata?.department ? `Dept: ${item.metadata.department}` : '';
    const ref = item.metadata?.requestNumber ? `Ref: ${item.metadata.requestNumber}` : '';
    const extra = [emp, dept, ref].filter(Boolean).join(' • ');
    if (extra && item.text) return `${item.text} (${extra})`;
    return item.text || item.metadata?.message || '';
  }
  if (item.title && item.text && item.title !== item.text) {
    return item.text;
  }
  return item.metadata?.message || '';
};

const getCommentPreview = (item) =>
  String(item.metadata?.commentPreview || '')
    .replace(/\s+/g, ' ')
    .trim();

const shouldKeepVisible = (item) => item.type === 'reminder' && item.metadata?.keepVisible;

export default function NotificationBall({ extraNotifications = [], iconColor }) {
  const currentUser = useUserStore((state) => state.currentUser);
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState('all');
  const toast = useToast();

  const muted = useColorModeValue('gray.500', 'gray.400');
  const buttonBg = useColorModeValue('white', 'whiteAlpha.100');
  const buttonBorder = useColorModeValue('gray.200', 'whiteAlpha.200');
  const menuBg = useColorModeValue('white', 'gray.900');
  const itemBorder = useColorModeValue('gray.100', 'whiteAlpha.100');

  const loadNotifications = async () => {
    if (!currentUser?.token) return;
    setLoading(true);
    try {
      const data = await getNotifications();
      setNotifications(Array.isArray(data) ? data : []);
    } catch (error) {
      toast({
        title: 'Notifications unavailable',
        description: error.response?.data?.message || error.message,
        status: 'error',
        duration: 2500,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 25000);
    window.addEventListener('notifications:refresh', loadNotifications);
    return () => {
      clearInterval(interval);
      window.removeEventListener('notifications:refresh', loadNotifications);
    };
  }, [currentUser?.token]);

  useEffect(() => {
    if (!currentUser?._id) return undefined;
    const socket = io(socketBaseUrl, { transports: ['polling', 'websocket'] });
    socket.on('connect', () => {
      socket.emit('registerUser', currentUser._id);
    });
    socket.on('newNotification', (notification) => {
      setNotifications((current) => [
        {
          _id: notification.id || notification._id,
          text: notification.text,
          read: notification.read ?? false,
          type: notification.type || 'general',
          category: notification.category || 'general',
          documentId: notification.documentId || notification.metadata?.documentId,
          itTaskId: notification.itTaskId,
          commentId: notification.commentId,
          link: notification.link,
          metadata: notification.metadata,
          createdAt: notification.createdAt || new Date().toISOString(),
        },
        ...current.filter(
          (item) =>
            (notification.documentId && String(item.documentId || item.metadata?.documentId) !== String(notification.documentId)) ||
            (notification._id && String(item._id || item.id) !== String(notification._id))
        ),
      ]);
    });
    socket.on('notification:resolved', ({ documentId }) => {
      setNotifications((current) =>
        current.filter((n) => {
          const itemDocId = n.documentId || n.metadata?.documentId;
          if (documentId && String(itemDocId) === String(documentId)) {
            return false;
          }
          return true;
        })
      );
    });
    return () => socket.close();
  }, [currentUser?._id]);

  const combined = useMemo(() => {
    const map = new Map();
    notifications.forEach((item) => {
      const key = item._id || item.id || (item.documentId ? `doc-${item.documentId}` : null) || item.text;
      if (key) map.set(String(key), item);
    });
    extraNotifications.forEach((item) => {
      const key = item._id || item.id || (item.documentId ? `doc-${item.documentId}` : null) || item.text;
      if (key && !map.has(String(key))) {
        map.set(String(key), { ...item, read: item.read ?? false, local: true });
      }
    });
    return Array.from(map.values()).filter((item) => !item.read || shouldKeepVisible(item));
  }, [extraNotifications, notifications]);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts = { all: combined.length, onboarding: 0, documents: 0, requests: 0, tasks: 0, general: 0 };
    combined.forEach((item) => {
      const cat = normalizeCategory(item);
      if (counts[cat] !== undefined) {
        counts[cat] += 1;
      } else {
        counts.general += 1;
      }
    });
    return counts;
  }, [combined]);

  // Filtered by active tab
  const filteredNotifications = useMemo(() => {
    if (activeCategory === 'all') return combined;
    return combined.filter((item) => normalizeCategory(item) === activeCategory);
  }, [combined, activeCategory]);

  const unreadCount = combined.filter((item) => !item.read).length;
  const hasUnreadRisk = combined.some(
    (item) =>
      !item.read &&
      (item.type === 'risk document' ||
        item.category === 'risk document' ||
        item.metadata?.isRiskDocument ||
        item.metadata?.isHazard)
  );

  const markOneRead = async (item, e = null) => {
    if (e) e.stopPropagation();
    if (item.local || item.read) {
      setNotifications((current) => current.filter((n) => (n._id || n.id) !== (item._id || item.id)));
      return item;
    }
    try {
      const updated = await markNotificationAsRead(item._id || item.id);
      setNotifications((current) =>
        shouldKeepVisible(updated)
          ? current.map((notification) => (notification._id === updated._id ? updated : notification))
          : current.filter((notification) => notification._id !== updated._id)
      );
      return updated;
    } catch (error) {
      toast({ title: 'Unable to mark notification read', status: 'error', duration: 1800 });
      return item;
    }
  };

  const openNotification = async (item) => {
    await markOneRead(item);
    const link = buildNotificationLink(item, currentUser);
    if (link) {
      navigate(appendNotificationContext(link, item));
    }
  };

  const markAllRead = async () => {
    try {
      if (activeCategory === 'all') {
        await markAllNotificationsAsRead();
        setNotifications((current) =>
          current
            .map((item) => ({ ...item, read: true }))
            .filter(shouldKeepVisible)
        );
      } else {
        const itemsToMark = filteredNotifications.filter((item) => !item.local && !item.read);
        await Promise.all(itemsToMark.map((item) => markNotificationAsRead(item._id || item.id)));
        setNotifications((current) =>
          current
            .map((item) => {
              if (normalizeCategory(item) === activeCategory) {
                return { ...item, read: true };
              }
              return item;
            })
            .filter(shouldKeepVisible)
        );
      }
      toast({
        title: 'Marked as read',
        status: 'success',
        duration: 1500,
        isClosable: true,
      });
    } catch (error) {
      toast({ title: 'Unable to mark all read', status: 'error', duration: 1800 });
    }
  };

  const visibleTabs = CATEGORY_TABS.filter((tab) => tab.id === 'all' || tab.id === activeCategory || categoryCounts[tab.id] > 0);
  const headingColor = useColorModeValue('gray.900', 'white');
  const defaultIcon = useColorModeValue('#4A5568', '#CBD5E0');
  const bellColor = iconColor || defaultIcon;
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const unreadRowBg = useColorModeValue('rgba(49, 151, 149, 0.05)', 'rgba(49, 151, 149, 0.08)');
  const riskRowBg = useColorModeValue('red.50', 'rgba(239, 68, 68, 0.12)');
  const tabActive = useColorModeValue('teal.700', 'teal.200');
  const tabIdle = useColorModeValue('gray.600', 'gray.400');
  const panelBorder = useColorModeValue('gray.200', 'gray.700');
  const riskTitle = useColorModeValue('red.800', 'red.200');
  const riskText = useColorModeValue('red.700', 'red.300');

  return (
    <Menu placement="bottom-end" isLazy>
      <Tooltip label="Notifications">
        <MenuButton
          as={IconButton}
          icon={
            <Box position="relative">
              <BsBell color={hasUnreadRisk ? '#EF4444' : bellColor} size={18} />
              {unreadCount > 0 && (
                <Badge
                  position="absolute"
                  top="-8px"
                  right="-10px"
                  bg={hasUnreadRisk ? 'red.600' : 'teal.600'}
                  color="white"
                  borderRadius="full"
                  minW="16px"
                  h="16px"
                  display="flex"
                  alignItems="center"
                  justifyContent="center"
                  fontSize="10px"
                  fontWeight="700"
                  px={1}
                  boxShadow="0 0 0 2px white"
                  animation={hasUnreadRisk ? 'hazardPulse 1.3s infinite' : 'none'}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Badge>
              )}
            </Box>
          }
          variant="ghost"
          aria-label="Notifications"
          size="sm"
          border="1px solid"
          borderColor={hasUnreadRisk ? 'red.300' : buttonBorder}
          bg={buttonBg}
          borderRadius="md"
          sx={{
            '@keyframes hazardPulse': {
              '0%': { transform: 'scale(1)', opacity: 1 },
              '50%': { transform: 'scale(1.15)', opacity: 0.6 },
              '100%': { transform: 'scale(1)', opacity: 1 },
            },
          }}
          _hover={{ bg: rowHover }}
        />
      </Tooltip>

      <Portal>
        <MenuList
          p={0}
          w="380px"
          maxW="calc(100vw - 24px)"
          overflow="hidden"
          zIndex="9999"
          bg={menuBg}
          borderRadius="8px"
          border="1px solid"
          borderColor={panelBorder}
          boxShadow="0 12px 32px -8px rgba(15, 23, 42, 0.18)"
        >
          {/* Header */}
          <Flex px={3.5} pt={3} pb={2} justify="space-between" align="center">
            <HStack spacing={2}>
              <Text fontWeight="700" fontSize="14px" color={headingColor}>Notifications</Text>
              {unreadCount > 0 && (
                <Text fontSize="12px" color={muted}>{unreadCount} unread</Text>
              )}
              {hasUnreadRisk && (
                <Badge colorScheme="red" variant="solid" fontSize="9px" borderRadius="4px">Hazard</Badge>
              )}
            </HStack>
            <HStack spacing={0.5}>
              <Tooltip label="Refresh">
                <IconButton
                  size="xs"
                  variant="ghost"
                  aria-label="Refresh"
                  icon={loading ? <Spinner size="xs" /> : <Icon as={FiRefreshCw} />}
                  onClick={loadNotifications}
                  borderRadius="4px"
                />
              </Tooltip>
              <Button
                size="xs"
                variant="ghost"
                colorScheme="teal"
                onClick={markAllRead}
                isDisabled={!filteredNotifications.length}
                borderRadius="4px"
                fontWeight="600"
              >
                Mark all read
              </Button>
            </HStack>
          </Flex>

          {/* Category tabs: only the ones with something in them */}
          {visibleTabs.length > 1 && (
            <HStack px={3.5} spacing={3} borderBottom="1px solid" borderColor={itemBorder} overflowX="auto"
              sx={{ '&::-webkit-scrollbar': { display: 'none' }, scrollbarWidth: 'none' }}>
              {visibleTabs.map((tab) => {
                const isActive = activeCategory === tab.id;
                const count = categoryCounts[tab.id] || 0;
                return (
                  <Box
                    key={tab.id}
                    as="button"
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    py={1.5}
                    fontSize="12px"
                    fontWeight={isActive ? '700' : '500'}
                    color={isActive ? tabActive : tabIdle}
                    borderBottom="2px solid"
                    borderColor={isActive ? 'teal.500' : 'transparent'}
                    whiteSpace="nowrap"
                    mb="-1px"
                  >
                    {tab.label}{count > 0 ? ` ${count}` : ''}
                  </Box>
                );
              })}
            </HStack>
          )}

          {/* List */}
          <Box maxH="420px" overflowY="auto">
            {filteredNotifications.length === 0 ? (
              <Box py={8} px={4} textAlign="center">
                <Icon as={FiInbox} boxSize={5} color={muted} />
                <Text fontWeight="600" fontSize="13px" mt={2} color={headingColor}>You&apos;re all caught up</Text>
                <Text fontSize="12px" color={muted} mt={0.5}>New updates will show here.</Text>
              </Box>
            ) : (
              filteredNotifications.map((item, index) => {
                const link = buildNotificationLink(item, currentUser);
                const canOpen = Boolean(link);
                const title = getNotificationTitle(item);
                const detail = getNotificationDetail(item);
                const preview = getCommentPreview(item);
                const isRiskDoc = item.type === 'risk document' || item.category === 'risk document'
                  || item.metadata?.isRiskDocument || item.metadata?.isHazard;
                const badgeConfig = getCategoryBadgeConfig(item);
                const where = usefulLocation(item.metadata?.taskLocation);
                return (
                  <Flex
                    key={item._id || item.id || `${item.text}-${index}`}
                    role="group"
                    gap={2.5}
                    px={3.5}
                    py={2.5}
                    borderBottom="1px solid"
                    borderColor={itemBorder}
                    bg={!item.read ? (isRiskDoc ? riskRowBg : unreadRowBg) : 'transparent'}
                    cursor={canOpen ? 'pointer' : 'default'}
                    onClick={() => (canOpen ? openNotification(item) : undefined)}
                    _hover={{ bg: rowHover }}
                  >
                    <Box
                      w="7px"
                      h="7px"
                      mt="6px"
                      borderRadius="full"
                      flexShrink={0}
                      bg={isRiskDoc ? 'red.500' : !item.read ? 'teal.500' : 'transparent'}
                    />
                    <Box flex="1" minW={0}>
                      <Text fontSize="13px" fontWeight={item.read ? '500' : '600'} lineHeight="1.35" noOfLines={2}
                        color={isRiskDoc ? riskTitle : headingColor}>
                        {title}
                      </Text>
                      {detail && (
                        <Text fontSize="12px" color={isRiskDoc ? riskText : muted} mt={0.5} lineHeight="1.4" noOfLines={2}>
                          {detail}
                        </Text>
                      )}
                      {item.type === 'comment' && preview && (
                        <Text fontSize="12px" color={muted} mt={0.5} fontStyle="italic" noOfLines={2}>&quot;{preview}&quot;</Text>
                      )}
                      <Text fontSize="11px" color={muted} mt={1}>
                        {[categoryWord(badgeConfig.label), where, formatTimeAgo(item.createdAt)].filter(Boolean).join(' · ')}
                        {shouldKeepVisible(item) && item.read ? ' · reminder on' : ''}
                      </Text>
                    </Box>
                    {!item.read && (
                      <Tooltip label="Mark as read">
                        <IconButton
                          size="xs"
                          variant="ghost"
                          aria-label="Mark as read"
                          icon={<Icon as={FiCheck} />}
                          onClick={(e) => markOneRead(item, e)}
                          borderRadius="4px"
                          flexShrink={0}
                          opacity={0.6}
                          _groupHover={{ opacity: 1 }}
                        />
                      </Tooltip>
                    )}
                  </Flex>
                );
              })
            )}
          </Box>
        </MenuList>
      </Portal>
    </Menu>
  );
}
