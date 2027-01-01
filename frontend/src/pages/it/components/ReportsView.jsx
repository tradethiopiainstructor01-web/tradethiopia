import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  Collapse,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  Heading,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  Progress,
  Select,
  SimpleGrid,
  Spinner,
  Table,
  TableContainer,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip,
  Tr,
  VStack,
  useColorMode,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  FiAlertCircle,
  FiAlertTriangle,
  FiArrowDownRight,
  FiArrowUpRight,
  FiChevronDown,
  FiChevronRight,
  FiDownload,
  FiHelpCircle,
  FiInfo,
  FiSearch,
  FiSend,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import {
  buildUserLookup,
  formatDate,
  getAssigneeNames,
  getTaskTitle,
  isActiveTeamMember,
  isCompletedTask,
  displayNameForUser,
} from '../utils/itProject';
import { getIssueKey, idOf } from '../utils/itIssue';
import {
  CATEGORY_BY_ID,
  PERIODS,
  UNCATEGORIZED,
  WORK_CATEGORIES,
  buildCategoryReport,
  categoryColor,
  explainCategory,
  resolveCategory,
} from '../utils/itCategories';

const BRAND = '#2d6a4f';
const TONE = {
  info: { icon: FiInfo, color: 'blue.400' },
  warn: { icon: FiAlertTriangle, color: 'orange.400' },
  bad: { icon: FiAlertCircle, color: 'red.400' },
};
const fmtPct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

function Card({ children, ...rest }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  return <Box bg={bg} border="1px solid" borderColor={border} borderRadius="2xl" p={4} boxShadow="xs" {...rest}>{children}</Box>;
}

function Delta({ value, suffix = ' pts' }) {
  const color = useColorModeValue('gray.600', 'gray.300');
  if (value === null || value === undefined || Math.abs(value) < 1) return null;
  const up = value > 0;
  return (
    <HStack spacing={0.5} fontSize="11px" fontWeight="700" color={color}>
      <Icon as={up ? FiArrowUpRight : FiArrowDownRight} />
      <Text>{up ? '+' : '−'}{Math.round(Math.abs(value))}{suffix}</Text>
    </HStack>
  );
}

function StatTile({ label, value, sub }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Card py={3}>
      <Text fontSize="11px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="2xl" fontWeight="800" lineHeight="1.2">{value}</Text>
      {sub && <Text fontSize="11px" color={muted}>{sub}</Text>}
    </Card>
  );
}

// 100% stacked bar: one segment per category, 2px surface gaps, hover tooltips.
function ShareBar({ categories, isDark, onSelect, height = '28px' }) {
  const emptyBg = useColorModeValue('gray.100', 'whiteAlpha.100');
  const visible = categories.filter((c) => c.sharePct > 0);
  if (!visible.length) return <Box h={height} borderRadius="md" bg={emptyBg} />;
  return (
    <Flex h={height} gap="2px" w="full">
      {visible.map((c, i) => (
        <Tooltip key={c.id} hasArrow label={`${c.label}: ${fmtPct(c.sharePct)} · ${c.count} item${c.count === 1 ? '' : 's'}`}>
          <Box
            flex={`${c.sharePct} 0 0`}
            minW="4px"
            bg={categoryColor(c, isDark)}
            borderLeftRadius={i === 0 ? '4px' : 0}
            borderRightRadius={i === visible.length - 1 ? '4px' : 0}
            cursor={onSelect ? 'pointer' : 'default'}
            transition="filter 0.15s"
            _hover={{ filter: 'brightness(1.1)' }}
            onClick={onSelect ? () => onSelect(c.id) : undefined}
            role="img"
            aria-label={`${c.label} ${fmtPct(c.sharePct)}`}
          />
        </Tooltip>
      ))}
    </Flex>
  );
}

function BarList({ rows, total, color }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const track = useColorModeValue('gray.100', 'whiteAlpha.100');
  return (
    <VStack align="stretch" spacing={1.5}>
      {rows.slice(0, 6).map((r) => (
        <Box key={r.name}>
          <HStack justify="space-between" fontSize="12px">
            <Text noOfLines={1} textTransform="capitalize">{r.name}</Text>
            <Text color={muted}>{r.count} · {fmtPct((r.count / (total || 1)) * 100)}</Text>
          </HStack>
          <Box h="6px" bg={track} borderRadius="full" mt={0.5}>
            <Box h="6px" w={`${(r.count / (total || 1)) * 100}%`} bg={color} borderRadius="full" />
          </Box>
        </Box>
      ))}
    </VStack>
  );
}

function TaskRow({ t, right, selectable, rowHover, muted, onOpen, onToggle, picked }) {
  return (
    <HStack px={2} py={1.5} borderRadius="md" _hover={{ bg: rowHover }} cursor="pointer" fontSize="13px"
      onClick={() => (selectable ? onToggle(t._id) : onOpen(t._id))}>
      {selectable && <Checkbox isChecked={picked.includes(t._id)} pointerEvents="none" />}
      {getIssueKey(t) && <Text fontSize="11px" color={muted} flexShrink={0}>{getIssueKey(t)}</Text>}
      <Text flex="1" noOfLines={1}>{getTaskTitle(t)}</Text>
      {right}
    </HStack>
  );
}

function CategoryDetail({ category, report, isDark, onClose, assigneesOf, projectsById, onCategorize }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const [picked, setPicked] = useState([]);
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const headerBorder = useColorModeValue('gray.100', 'gray.700');
  const color = categoryColor(category, isDark);
  const why = explainCategory(category, report);
  const isUnc = category.id === UNCATEGORIZED.id;
  const needsReview = isUnc ? category.tasks : category.tasks.filter((t) => resolveCategory(t, projectsById).source === 'auto');
  const recentDone = category.tasks.filter(isCompletedTask)
    .sort((a, b) => new Date(b.resolvedAt || b.updatedAt) - new Date(a.resolvedAt || a.updatedAt)).slice(0, 5);

  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const apply = async () => {
    setSaving(true);
    await onCategorize(picked, target);
    setSaving(false);
    setPicked([]);
  };

  const rowProps = { rowHover, muted, onOpen: (id) => ws.openIssue?.(id), onToggle: togglePick, picked };

  return (
    <Drawer isOpen onClose={onClose} placement="right" size="md">
      <DrawerOverlay bg="blackAlpha.400" />
      <DrawerContent>
        <DrawerCloseButton />
        <DrawerHeader borderBottom="1px solid" borderColor={headerBorder}>
          <HStack>
            <Box w="12px" h="12px" borderRadius="3px" bg={color} />
            <Text>{category.label}</Text>
            <Text color={muted} fontWeight="600">{fmtPct(category.sharePct)}</Text>
          </HStack>
          <Text fontSize="12px" color={muted} fontWeight="500">{category.hint}</Text>
        </DrawerHeader>
        <DrawerBody py={4}>
          <VStack align="stretch" spacing={5}>
            <Box>
              <HStack mb={2}><Icon as={FiHelpCircle} color={color} /><Text fontWeight="800" fontSize="sm">Why {fmtPct(category.sharePct)}?</Text></HStack>
              <VStack align="stretch" spacing={1.5}>
                {why.map((line) => (
                  <HStack key={line} align="flex-start" spacing={2}>
                    <Box w="5px" h="5px" borderRadius="full" bg={color} mt="7px" flexShrink={0} />
                    <Text fontSize="13px">{line}</Text>
                  </HStack>
                ))}
              </VStack>
            </Box>

            {category.count > 0 && (
              <SimpleGrid columns={3} spacing={2}>
                <Box><Text fontSize="11px" color={muted}>Finished</Text><Text fontWeight="800">{fmtPct(category.completionPct)}</Text></Box>
                <Box><Text fontSize="11px" color={muted}>On time</Text><Text fontWeight="800">{fmtPct(category.onTimePct)}</Text></Box>
                <Box><Text fontSize="11px" color={muted}>Overdue</Text><Text fontWeight="800">{category.overdue.length}</Text></Box>
              </SimpleGrid>
            )}

            {category.count > 0 && (
              <SimpleGrid columns={2} spacing={4}>
                <Box><Text fontSize="12px" fontWeight="700" mb={2}>By kind of work</Text><BarList rows={category.byType} total={category.count} color={color} /></Box>
                <Box><Text fontSize="12px" fontWeight="700" mb={2}>By project</Text><BarList rows={category.byProject} total={category.count} color={color} /></Box>
              </SimpleGrid>
            )}

            {category.people.length > 0 && (
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={2}>People</Text>
                <HStack spacing={3} flexWrap="wrap">
                  {category.people.slice(0, 8).map(([name, n]) => (
                    <HStack key={name} spacing={1.5}><Avatar size="xs" name={name} /><Text fontSize="12px">{name} <Text as="span" color={muted}>({n})</Text></Text></HStack>
                  ))}
                </HStack>
              </Box>
            )}

            {category.overdue.length > 0 && (
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>Overdue ({category.overdue.length})</Text>
                {category.overdue.slice(0, 8).map((t) => (
                  <TaskRow key={t._id} {...rowProps} t={t} right={<Text fontSize="11px" color="red.400" flexShrink={0}>due {formatDate(t.endDate)}</Text>} />
                ))}
              </Box>
            )}

            {recentDone.length > 0 && (
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>Recently finished</Text>
                {recentDone.map((t) => (
                  <TaskRow key={t._id} {...rowProps} t={t} right={<Text fontSize="11px" color={muted} flexShrink={0}>{assigneesOf(t)[0] || ''}</Text>} />
                ))}
              </Box>
            )}

            {needsReview.length > 0 && (
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>
                  {isUnc ? `Give these ${needsReview.length} items a category` : `Detected automatically (${needsReview.length}): confirm or change`}
                </Text>
                <HStack mb={2}>
                  <Button size="xs" variant="ghost" onClick={() => setPicked(picked.length === needsReview.length ? [] : needsReview.map((t) => t._id))}>
                    {picked.length === needsReview.length ? 'Clear' : 'Select all'}
                  </Button>
                  <Select size="xs" placeholder="Set category…" value={target} onChange={(e) => setTarget(e.target.value)} flex="1">
                    {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                  <Button size="xs" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isDisabled={!picked.length || !target} isLoading={saving} onClick={apply}>
                    Apply to {picked.length}
                  </Button>
                </HStack>
                <Box maxH="260px" overflowY="auto">
                  {needsReview.map((t) => (
                    <TaskRow key={t._id} {...rowProps} t={t} selectable right={<Text fontSize="11px" color={muted} flexShrink={0} noOfLines={1} maxW="120px">{projectsById.get(idOf(t.project))?.name || 'Side task'}</Text>} />
                  ))}
                </Box>
              </Box>
            )}
          </VStack>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

function WorkLog({ reports, loading }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter((r) => `${r.taskName || ''} ${r.actionType || ''} ${(r.personnelName || []).join(' ')}`.toLowerCase().includes(q));
  }, [reports, search]);
  return (
    <Card>
      <Flex justify="space-between" align="center" cursor="pointer" onClick={() => setOpen((o) => !o)}>
        <HStack>
          <Icon as={open ? FiChevronDown : FiChevronRight} />
          <Heading size="xs" textTransform="uppercase" letterSpacing="0.04em">Submitted work log ({reports.length})</Heading>
        </HStack>
        <Text fontSize="12px" color={muted}>{reports.reduce((s, r) => s + (r.points || 0), 0)} points</Text>
      </Flex>
      <Collapse in={open} animateOpacity>
        <InputGroup size="sm" maxW="260px" mt={3} mb={2}>
          <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color="gray.400" /></InputLeftElement>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter reports..." borderRadius="xl" />
        </InputGroup>
        {loading ? <Flex justify="center" py={6}><Spinner /></Flex> : (
          <TableContainer maxH="360px" overflowY="auto">
            <Table size="sm">
              <Thead><Tr><Th>Task</Th><Th>Personnel</Th><Th isNumeric>Points</Th><Th>Date</Th></Tr></Thead>
              <Tbody>
                {filtered.map((r) => (
                  <Tr key={r._id} _hover={{ bg: rowHover }}>
                    <Td fontWeight="600">{r.taskName || r.actionType}</Td>
                    <Td>{(r.personnelName || []).join(', ')}</Td>
                    <Td isNumeric>{r.points || 0}</Td>
                    <Td color={muted} fontSize="xs">{formatDate(r.createdAt || r.date)}</Td>
                  </Tr>
                ))}
                {!filtered.length && <Tr><Td colSpan={4} color={muted}>No reports.</Td></Tr>}
              </Tbody>
            </Table>
          </TableContainer>
        )}
      </Collapse>
    </Card>
  );
}

export default function ReportsView({ reports = [], loading, isReportLeader }) {
  const navigate = useNavigate();
  const toast = useToast();
  const ws = useITWorkspace();
  const { currentUser } = useUserStore();
  const { colorMode } = useColorMode();
  const isDark = colorMode === 'dark';
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const divider = useColorModeValue('gray.100', 'gray.700');
  const [periodId, setPeriodId] = useState('month');
  const [measure, setMeasure] = useState('tasks');
  const [selectedId, setSelectedId] = useState(null);

  const tasks = ws.tasks || [];
  const projects = ws.projects || [];
  const users = ws.users || [];
  const lookup = useMemo(() => buildUserLookup(users), [users]);
  const assigneesOf = useMemo(() => (t) => getAssigneeNames(t, lookup), [lookup]);
  const projectsById = useMemo(() => new Map(projects.map((p) => [idOf(p._id), p])), [projects]);
  const hasHours = useMemo(() => tasks.some((t) => (t.workLogs || []).length), [tasks]);

  const report = useMemo(
    () => buildCategoryReport({ tasks, projects, periodId, measure, assigneesOf }),
    [tasks, projects, periodId, measure, assigneesOf],
  );
  const period = PERIODS.find((p) => p.id === periodId);
  const realCats = report.categories.filter((c) => c.id !== UNCATEGORIZED.id);
  const unc = report.categories.find((c) => c.id === UNCATEGORIZED.id);
  const selected = selectedId ? report.categories.find((c) => c.id === selectedId) : null;

  // Who works on what: each active member's items split by category.
  const teamSplit = useMemo(() => {
    const members = users.filter(isActiveTeamMember).map(displayNameForUser).filter(Boolean);
    const allInRange = report.categories.flatMap((c) => c.tasks.map((t) => ({ t, cat: c })));
    return members.map((name) => {
      const mine = allInRange.filter(({ t }) => assigneesOf(t).includes(name));
      const cats = report.categories.map((c) => {
        const n = mine.filter((x) => x.cat.id === c.id).length;
        return { ...c, count: n, sharePct: mine.length ? (n / mine.length) * 100 : 0 };
      });
      const top = [...cats].sort((a, b) => b.count - a.count)[0];
      return { name, total: mine.length, cats, top };
    }).filter((m) => m.total > 0).sort((a, b) => b.total - a.total);
  }, [users, report, assigneesOf]);

  const categorize = async (ids, workCategory) => {
    try {
      const { data } = await axios.post(`${import.meta.env.VITE_API_URL}/api/it/bulk`, { ids, action: 'category', payload: { workCategory } }, {
        headers: { Authorization: `Bearer ${currentUser?.token}` },
      });
      const ok = new Set(data?.data?.succeeded || []);
      tasks.filter((t) => ok.has(String(t._id))).forEach((t) => ws.patchTask?.({ ...t, workCategory }));
      toast({ status: ok.size === ids.length ? 'success' : 'warning', title: `${ok.size} of ${ids.length} items set to ${CATEGORY_BY_ID[workCategory]?.label}`, duration: 2500 });
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    }
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const summary = report.categories.map((c) => ({
      Category: c.label,
      'Share %': Math.round(c.sharePct),
      'Change (pts)': c.shareDelta === null ? '' : Math.round(c.shareDelta),
      Items: c.count,
      Finished: c.done,
      Open: c.open,
      Overdue: c.overdue.length,
      'Finished %': Math.round(c.completionPct),
      'On time %': c.onTimePct === null ? '' : Math.round(c.onTimePct),
      'Avg days to finish': c.avgCycleDays === null ? '' : Math.round(c.avgCycleDays * 10) / 10,
      Why: explainCategory(c, report).join(' '),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'By category');
    const items = report.categories.flatMap((c) => c.tasks.map((t) => ({
      Key: getIssueKey(t) || '',
      Title: getTaskTitle(t),
      Category: c.label,
      'Category source': resolveCategory(t, projectsById).source,
      Project: projectsById.get(idOf(t.project))?.name || (t.taskKind === 'quick' ? 'Side task' : ''),
      Status: t.workflowStatus || t.status,
      Assignees: assigneesOf(t).join(', '),
      Created: formatDate(t.createdAt),
      Due: formatDate(t.endDate),
      Finished: t.resolvedAt ? formatDate(t.resolvedAt) : '',
    })));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(items), 'Items');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(report.takeaways.map((t) => ({ 'Key takeaways': t.text }))), 'Takeaways');
    XLSX.writeFile(wb, `IT-report-${periodId}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const unitLabel = measure === 'hours' ? 'of logged hours' : 'of work items';

  return (
    <VStack align="stretch" spacing={4}>
      {/* Controls */}
      <Flex justify="space-between" align="center" flexWrap="wrap" gap={2}>
        <Box>
          <Heading size="md">IT work by business area</Heading>
          <Text fontSize="13px" color={muted}>Where the department&apos;s effort goes, how well each area is delivered, and why.</Text>
        </Box>
        <HStack spacing={2} flexWrap="wrap">
          <ButtonGroup size="sm" isAttached variant="outline">
            {PERIODS.map((p) => (
              <Button key={p.id} onClick={() => setPeriodId(p.id)} bg={periodId === p.id ? BRAND : undefined} color={periodId === p.id ? 'white' : undefined}
                _hover={{ bg: periodId === p.id ? '#3a7d5c' : rowHover }} fontSize="12px">{p.label}</Button>
            ))}
          </ButtonGroup>
          {hasHours && (
            <Select size="sm" w="150px" value={measure} onChange={(e) => setMeasure(e.target.value)}>
              <option value="tasks">Share by items</option>
              <option value="hours">Share by hours</option>
            </Select>
          )}
          <Button size="sm" leftIcon={<FiDownload />} variant="outline" onClick={exportExcel}>Excel</Button>
          {isReportLeader && (
            <Button size="sm" leftIcon={<FiSend />} bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={() => navigate('/department-report')}>Report to COO</Button>
          )}
          {isReportLeader && (
            <Button size="sm" variant="outline" colorScheme="green" onClick={() => navigate('/coo-orders')}>Orders from COO</Button>
          )}
        </HStack>
      </Flex>

      {/* At a glance */}
      <Card>
        <Flex justify="space-between" align="baseline" mb={3} flexWrap="wrap" gap={1}>
          <Text fontWeight="800" fontSize="sm">{period?.label}: share {unitLabel}</Text>
          <Text fontSize="12px" color={muted}>{report.totals.count} items{report.range.prevLabel ? ` · changes vs ${report.range.prevLabel}` : ''}</Text>
        </Flex>
        <ShareBar categories={report.categories} isDark={isDark} onSelect={setSelectedId} />
        <SimpleGrid columns={{ base: 2, md: 4 }} spacingX={4} spacingY={2} mt={3}>
          {report.categories.filter((c) => c.id !== UNCATEGORIZED.id || c.count).map((c) => (
            <HStack key={c.id} spacing={2} cursor="pointer" borderRadius="md" px={1.5} py={1} _hover={{ bg: rowHover }} onClick={() => setSelectedId(c.id)}>
              <Box w="10px" h="10px" borderRadius="3px" bg={categoryColor(c, isDark)} flexShrink={0} />
              <Text fontSize="12px" flex="1" noOfLines={1}>{c.label}</Text>
              <Text fontSize="13px" fontWeight="800">{fmtPct(c.sharePct)}</Text>
              <Box w="44px"><Delta value={c.shareDelta} suffix="" /></Box>
            </HStack>
          ))}
        </SimpleGrid>

        {report.takeaways.length > 0 && (
          <Box mt={4} pt={3} borderTop="1px solid" borderColor={divider}>
            <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em" mb={2}>Key takeaways</Text>
            <VStack align="stretch" spacing={1.5}>
              {report.takeaways.map((t) => (
                <HStack key={t.text} spacing={2} cursor={t.catId ? 'pointer' : 'default'} onClick={t.catId ? () => setSelectedId(t.catId) : undefined}>
                  <Icon as={TONE[t.tone]?.icon || FiInfo} color={TONE[t.tone]?.color} flexShrink={0} />
                  <Text fontSize="13px">{t.text}</Text>
                  {t.catId && <Text fontSize="11px" color={muted} flexShrink={0}>Why?</Text>}
                </HStack>
              ))}
            </VStack>
          </Box>
        )}
      </Card>

      {/* Headline numbers */}
      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <StatTile label="Work items" value={report.totals.count} sub={`${report.totals.created} new this period`} />
        <StatTile label="Finished" value={fmtPct(report.totals.completionPct)} sub={`${report.totals.done} of ${report.totals.count}`} />
        <StatTile label="On time" value={fmtPct(report.totals.onTimePct)} sub="of finished items with a due date" />
        <StatTile label="Overdue" value={report.totals.overdue.length} sub={report.totals.avgCycleDays !== null ? `avg ${Math.round(report.totals.avgCycleDays * 10) / 10} days to finish` : undefined} />
      </SimpleGrid>

      {/* One card per business area */}
      <SimpleGrid columns={{ base: 1, sm: 2, xl: 4 }} spacing={3}>
        {[...realCats, ...(unc.count ? [unc] : [])].map((c) => {
          const color = categoryColor(c, isDark);
          const why = explainCategory(c, report);
          return (
            <Card key={c.id} p={0} overflow="hidden" cursor="pointer" transition="all 0.15s" _hover={{ boxShadow: 'md', transform: 'translateY(-1px)' }} onClick={() => setSelectedId(c.id)}>
              <Box h="4px" bg={color} />
              <Box p={4}>
                <Flex justify="space-between" align="flex-start">
                  <Box minW={0}>
                    <Text fontWeight="800" fontSize="sm" noOfLines={1}>{c.label}</Text>
                    <Text fontSize="11px" color={muted} noOfLines={1}>{c.hint}</Text>
                  </Box>
                  <Box textAlign="right">
                    <Text fontSize="2xl" fontWeight="800" lineHeight="1">{fmtPct(c.sharePct)}</Text>
                    <Flex justify="flex-end"><Delta value={c.shareDelta} /></Flex>
                  </Box>
                </Flex>
                {c.count > 0 ? (
                  <>
                    <HStack justify="space-between" fontSize="11px" color={muted} mt={3} mb={1}>
                      <Text>Finished {fmtPct(c.completionPct)}</Text>
                      <Text>{c.done} done · {c.open} open</Text>
                    </HStack>
                    <Progress value={c.completionPct} size="xs" borderRadius="full" colorScheme="green" />
                    <HStack mt={2} spacing={1.5}>
                      {c.overdue.length > 0 && <Badge colorScheme="red" fontSize="9px">{c.overdue.length} overdue</Badge>}
                      {c.onTimePct !== null && <Badge fontSize="9px" variant="subtle">{fmtPct(c.onTimePct)} on time</Badge>}
                      {c.autoCount > 0 && <Tooltip label="Detected from names; confirm in the details"><Badge fontSize="9px" colorScheme="yellow">{c.autoCount} auto</Badge></Tooltip>}
                    </HStack>
                    <Text fontSize="12px" color={muted} mt={2} noOfLines={2}>{why[2] || why[1] || why[0]}</Text>
                  </>
                ) : (
                  <Text fontSize="12px" color={muted} mt={3}>No work in this period.</Text>
                )}
                <HStack mt={2} spacing={1} color={color} fontSize="12px" fontWeight="700">
                  <Icon as={FiHelpCircle} /><Text>Why?</Text>
                </HStack>
              </Box>
            </Card>
          );
        })}
      </SimpleGrid>

      {/* Who works on what */}
      {teamSplit.length > 0 && (
        <Card>
          <Text fontWeight="800" fontSize="sm">Who works on what</Text>
          <Text fontSize="12px" color={muted} mb={3}>Each person&apos;s {period?.label.toLowerCase()} items split by business area.</Text>
          <VStack align="stretch" spacing={2.5}>
            {teamSplit.map((m) => (
              <HStack key={m.name} spacing={3}>
                <HStack w={{ base: '120px', md: '180px' }} flexShrink={0} spacing={2}>
                  <Avatar size="xs" name={m.name} />
                  <Text fontSize="13px" noOfLines={1}>{m.name}</Text>
                </HStack>
                <Box flex="1"><ShareBar categories={m.cats} isDark={isDark} height="14px" /></Box>
                <Text fontSize="11px" color={muted} w={{ base: '70px', md: '150px' }} textAlign="right" noOfLines={1}>
                  {m.total} items{m.top?.count ? ` · mostly ${m.top.label}` : ''}
                </Text>
              </HStack>
            ))}
          </VStack>
        </Card>
      )}

      {/* Table view of the same numbers */}
      <Card>
        <Text fontWeight="800" fontSize="sm" mb={2}>All numbers</Text>
        <TableContainer>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Business area</Th><Th isNumeric>Share</Th><Th isNumeric>Change</Th><Th isNumeric>Items</Th>
                <Th isNumeric>Finished</Th><Th isNumeric>Open</Th><Th isNumeric>Overdue</Th><Th isNumeric>On time</Th><Th isNumeric>Avg days</Th>
              </Tr>
            </Thead>
            <Tbody>
              {report.categories.filter((c) => c.id !== UNCATEGORIZED.id || c.count).map((c) => (
                <Tr key={c.id} _hover={{ bg: rowHover }} cursor="pointer" onClick={() => setSelectedId(c.id)}>
                  <Td><HStack><Box w="8px" h="8px" borderRadius="2px" bg={categoryColor(c, isDark)} /><Text fontWeight="600">{c.label}</Text></HStack></Td>
                  <Td isNumeric fontWeight="800">{fmtPct(c.sharePct)}</Td>
                  <Td isNumeric>{c.shareDelta === null ? '—' : `${c.shareDelta > 0 ? '+' : ''}${Math.round(c.shareDelta)} pts`}</Td>
                  <Td isNumeric>{c.count}</Td>
                  <Td isNumeric>{c.done} ({fmtPct(c.completionPct)})</Td>
                  <Td isNumeric>{c.open}</Td>
                  <Td isNumeric color={c.overdue.length ? 'red.400' : undefined}>{c.overdue.length}</Td>
                  <Td isNumeric>{fmtPct(c.onTimePct)}</Td>
                  <Td isNumeric>{c.avgCycleDays === null ? '—' : Math.round(c.avgCycleDays * 10) / 10}</Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </TableContainer>
      </Card>

      <WorkLog reports={reports} loading={loading} />

      {selected && (
        <CategoryDetail
          category={selected}
          report={report}
          isDark={isDark}
          onClose={() => setSelectedId(null)}
          assigneesOf={assigneesOf}
          projectsById={projectsById}
          onCategorize={categorize}
        />
      )}
    </VStack>
  );
}
