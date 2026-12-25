import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  ButtonGroup,
  Flex,
  HStack,
  Icon,
  Text,
  Tooltip,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiChevronDown, FiChevronRight, FiCrosshair } from 'react-icons/fi';
import TaskDetailModal from './TaskDetailModal';
import IssueTypeIcon from './IssueTypeIcon';
import { formatDate, getColumnForTask, getTaskTitle, isCompletedTask } from '../utils/itProject';
import { getIssueKey, idOf, sortByRank } from '../utils/itIssue';

const DAY = 24 * 60 * 60 * 1000;
const ZOOMS = { weeks: 26, months: 9, quarters: 3.2 };
const STATUS_BAR = { todo: '#94a3b8', in_progress: '#2563eb', review: '#7c3aed', done: '#10b981' };
const LEFT_W = 300;
const ROW_H = 38;

const dayStart = (value) => {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const rangeOf = (task, children = []) => {
  const starts = [task.startDate, ...children.map((c) => c.startDate)].filter(Boolean).map(dayStart);
  const ends = [task.endDate, ...children.map((c) => c.endDate)].filter(Boolean).map(dayStart);
  const start = task.startDate ? dayStart(task.startDate) : (starts.length ? Math.min(...starts) : null);
  const end = task.endDate ? dayStart(task.endDate) : (ends.length ? Math.max(...ends) : null);
  if (start === null && end === null) return null;
  const s = start ?? end;
  const e = Math.max(end ?? start, s);
  return { start: s, end: e };
};

export default function TimelineView({ project, sprints = [], tasks = [], users = [], fetchTasks, permissions }) {
  const surface = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const gridLine = useColorModeValue('gray.100', 'whiteAlpha.100');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const headerBg = useColorModeValue('gray.50', 'gray.900');
  const hoverBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const weekendBg = useColorModeValue('rgba(0,0,0,0.025)', 'rgba(255,255,255,0.02)');

  const [zoom, setZoom] = useState('weeks');
  const [expanded, setExpanded] = useState({});
  const [activeTask, setActiveTask] = useState(null);
  const scrollRef = React.useRef(null);

  const projectTasks = useMemo(() => (
    tasks.filter((t) => t.taskKind !== 'quick' && idOf(t.project) === idOf(project._id))
  ), [tasks, project._id]);

  const rows = useMemo(() => {
    const epics = projectTasks.filter((t) => t.issueType === 'epic').sort(sortByRank);
    const epicIds = new Set(epics.map((e) => idOf(e._id)));
    const result = epics.map((epic) => {
      const children = projectTasks.filter((t) => idOf(t.epic) === idOf(epic._id)).sort(sortByRank);
      return { task: epic, children, range: rangeOf(epic, children) };
    });
    const loose = projectTasks.filter((t) => t.issueType !== 'epic' && !epicIds.has(idOf(t.epic))).sort(sortByRank);
    return { epics: result, loose };
  }, [projectTasks]);

  const pxPerDay = ZOOMS[zoom];

  const bounds = useMemo(() => {
    const points = [Date.now()];
    projectTasks.forEach((t) => {
      if (t.startDate) points.push(dayStart(t.startDate));
      if (t.endDate) points.push(dayStart(t.endDate));
    });
    sprints.forEach((s) => {
      if (s.startDate) points.push(dayStart(s.startDate));
      if (s.endDate) points.push(dayStart(s.endDate));
    });
    if (project.startDate) points.push(dayStart(project.startDate));
    if (project.endDate) points.push(dayStart(project.endDate));
    const pad = zoom === 'weeks' ? 14 : zoom === 'months' ? 30 : 60;
    const start = dayStart(Math.min(...points) - pad * DAY);
    const end = dayStart(Math.max(...points) + pad * 2 * DAY);
    return { start, end, days: Math.round((end - start) / DAY) + 1 };
  }, [projectTasks, sprints, project, zoom]);

  const width = bounds.days * pxPerDay;
  const xOf = (time) => ((dayStart(time) - bounds.start) / DAY) * pxPerDay;
  const todayX = xOf(Date.now());

  const months = useMemo(() => {
    const list = [];
    const d = new Date(bounds.start);
    d.setDate(1);
    while (d.getTime() <= bounds.end) {
      const start = Math.max(d.getTime(), bounds.start);
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      const end = Math.min(next.getTime(), bounds.end + DAY);
      list.push({
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleDateString(undefined, { month: zoom === 'quarters' ? 'short' : 'long', year: 'numeric' }),
        x: ((start - bounds.start) / DAY) * pxPerDay,
        w: ((end - start) / DAY) * pxPerDay,
      });
      d.setMonth(d.getMonth() + 1);
    }
    return list;
  }, [bounds, pxPerDay, zoom]);

  const weeks = useMemo(() => {
    if (zoom !== 'weeks') return [];
    const list = [];
    const d = new Date(bounds.start);
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // next Monday
    while (d.getTime() <= bounds.end) {
      list.push({ key: d.getTime(), x: xOf(d.getTime()), label: d.getDate() });
      d.setDate(d.getDate() + 7);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, zoom, pxPerDay]);

  const scrollToToday = () => {
    if (scrollRef.current) scrollRef.current.scrollLeft = Math.max(0, todayX - 200);
  };

  React.useEffect(() => {
    scrollToToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, bounds.start]);

  const Bar = ({ task, range, isEpicRow, childIssues = [] }) => {
    if (!range) {
      return (
        <Text position="absolute" left={`${todayX + 8}px`} top="10px" fontSize="11px" color={muted} whiteSpace="nowrap">
          No dates — open the issue to set start / due date
        </Text>
      );
    }
    const left = xOf(range.start);
    const w = Math.max(pxPerDay, xOf(range.end) - left + pxPerDay);
    const col = getColumnForTask(task);
    let pct = isCompletedTask(task) ? 100 : 0;
    if (isEpicRow && childIssues.length) pct = Math.round((childIssues.filter(isCompletedTask).length / childIssues.length) * 100);
    const color = isEpicRow ? '#7c3aed' : STATUS_BAR[col];
    const late = !isCompletedTask(task) && range.end < dayStart(Date.now());
    return (
      <Tooltip
        hasArrow
        label={`${getIssueKey(task)} ${getTaskTitle(task)} · ${formatDate(range.start)} → ${formatDate(range.end)}${isEpicRow ? ` · ${pct}% done` : ''}${late ? ' · late' : ''}`}
      >
        <Box
          position="absolute"
          left={`${left}px`}
          top={isEpicRow ? '8px' : '11px'}
          w={`${w}px`}
          h={isEpicRow ? '22px' : '16px'}
          borderRadius="md"
          bg={`${color}33`}
          border="1px solid"
          borderColor={late ? 'red.400' : color}
          overflow="hidden"
          cursor="pointer"
          onClick={() => setActiveTask(task)}
          _hover={{ boxShadow: 'md' }}
        >
          <Box h="100%" w={`${pct}%`} bg={color} opacity={0.85} />
          {w > 70 && (
            <Text position="absolute" left={2} top={isEpicRow ? '3px' : '1px'} fontSize="10px" fontWeight="700" color={pct > 40 ? 'white' : undefined} noOfLines={1} maxW={`${w - 12}px`}>
              {getTaskTitle(task)}
            </Text>
          )}
        </Box>
      </Tooltip>
    );
  };

  const renderRow = (task, { range, isEpicRow = false, children = [], indent = 0, hasToggle = false }) => (
    <Flex key={task._id} h={`${ROW_H}px`} borderBottom="1px solid" borderColor={gridLine} _hover={{ bg: hoverBg }}>
      <HStack
        w={`${LEFT_W}px`}
        minW={`${LEFT_W}px`}
        px={3}
        pl={`${12 + indent}px`}
        spacing={2}
        position="sticky"
        left={0}
        bg={surface}
        zIndex={2}
        borderRight="1px solid"
        borderColor={borderColor}
        cursor="pointer"
        onClick={() => (hasToggle ? setExpanded((p) => ({ ...p, [task._id]: !p[task._id] })) : setActiveTask(task))}
      >
        {hasToggle ? <Icon as={expanded[task._id] ? FiChevronDown : FiChevronRight} color={muted} /> : <Box w="16px" />}
        <IssueTypeIcon task={task} size={14} />
        <Text fontSize="11px" fontWeight="700" color={muted} flexShrink={0}>{getIssueKey(task)}</Text>
        <Text
          fontSize="13px"
          noOfLines={1}
          fontWeight={isEpicRow ? '700' : '500'}
          textDecoration={isCompletedTask(task) ? 'line-through' : undefined}
          onClick={(e) => { if (hasToggle) { e.stopPropagation(); setActiveTask(task); } }}
          _hover={{ textDecoration: 'underline' }}
        >
          {getTaskTitle(task)}
        </Text>
      </HStack>
      <Box position="relative" w={`${width}px`} minW={`${width}px`}>
        <Bar task={task} range={range} isEpicRow={isEpicRow} childIssues={children} />
      </Box>
    </Flex>
  );

  const isEmpty = projectTasks.length === 0;

  return (
    <Box>
      <Flex justify="space-between" align="center" mb={3} gap={2} flexWrap="wrap">
        <HStack spacing={4} fontSize="12px" color={muted}>
          {Object.entries({ 'To do': STATUS_BAR.todo, 'In progress': STATUS_BAR.in_progress, Review: STATUS_BAR.review, Done: STATUS_BAR.done, Epic: '#7c3aed' }).map(([label, color]) => (
            <HStack key={label} spacing={1}><Box boxSize="10px" borderRadius="sm" bg={color} /><Text>{label}</Text></HStack>
          ))}
        </HStack>
        <HStack>
          <Button size="xs" variant="outline" leftIcon={<FiCrosshair />} onClick={scrollToToday}>Today</Button>
          <ButtonGroup size="xs" isAttached variant="outline">
            {Object.keys(ZOOMS).map((z) => (
              <Button key={z} onClick={() => setZoom(z)} colorScheme={zoom === z ? 'green' : 'gray'} variant={zoom === z ? 'solid' : 'outline'} textTransform="capitalize">
                {z}
              </Button>
            ))}
          </ButtonGroup>
        </HStack>
      </Flex>

      <Box bg={surface} border="1px solid" borderColor={borderColor} borderRadius="xl" overflow="hidden">
        <Box ref={scrollRef} overflowX="auto" maxH="68vh" overflowY="auto" position="relative">
          <Box minW={`${LEFT_W + width}px`} position="relative">
            {/* Header */}
            <Flex position="sticky" top={0} zIndex={3} bg={headerBg} borderBottom="1px solid" borderColor={borderColor}>
              <Flex w={`${LEFT_W}px`} minW={`${LEFT_W}px`} align="center" px={3} position="sticky" left={0} bg={headerBg} zIndex={4} borderRight="1px solid" borderColor={borderColor}>
                <Text fontSize="12px" fontWeight="700">Issues</Text>
              </Flex>
              <Box position="relative" w={`${width}px`} h={zoom === 'weeks' ? '52px' : '30px'}>
                {months.map((m) => (
                  <Box key={m.key} position="absolute" left={`${m.x}px`} w={`${m.w}px`} top={0} h="26px" borderLeft="1px solid" borderColor={borderColor} px={2}>
                    <Text fontSize="11px" fontWeight="700" noOfLines={1} pt={1}>{m.label}</Text>
                  </Box>
                ))}
                {weeks.map((w) => (
                  <Text key={w.key} position="absolute" left={`${w.x + 2}px`} top="30px" fontSize="10px" color={muted}>{w.label}</Text>
                ))}
              </Box>
            </Flex>

            {/* Sprint bands row */}
            {sprints.some((s) => s.startDate && s.endDate) && (
              <Flex h="26px" borderBottom="1px solid" borderColor={gridLine}>
                <Flex w={`${LEFT_W}px`} minW={`${LEFT_W}px`} align="center" px={3} position="sticky" left={0} bg={surface} zIndex={2} borderRight="1px solid" borderColor={borderColor}>
                  <Text fontSize="11px" fontWeight="700" color={muted}>Sprints</Text>
                </Flex>
                <Box position="relative" w={`${width}px`}>
                  {sprints.filter((s) => s.startDate && s.endDate).map((s) => {
                    const left = xOf(s.startDate);
                    const w = Math.max(pxPerDay, xOf(s.endDate) - left + pxPerDay);
                    return (
                      <Tooltip key={s._id} label={`${s.name} · ${formatDate(s.startDate)} → ${formatDate(s.endDate)} (${s.status})`}>
                        <Box
                          position="absolute"
                          left={`${left}px`}
                          w={`${w}px`}
                          top="4px"
                          h="18px"
                          borderRadius="sm"
                          bg={s.status === 'active' ? 'blue.100' : s.status === 'completed' ? 'green.100' : 'gray.100'}
                          _dark={{ bg: s.status === 'active' ? 'blue.800' : 'whiteAlpha.200' }}
                          px={1.5}
                        >
                          <Text fontSize="10px" fontWeight="700" noOfLines={1}>{s.name}</Text>
                        </Box>
                      </Tooltip>
                    );
                  })}
                </Box>
              </Flex>
            )}

            {/* Grid background: weekends + today line */}
            <Box position="absolute" top={0} bottom={0} left={`${LEFT_W}px`} w={`${width}px`} pointerEvents="none" zIndex={0}>
              {zoom === 'weeks' && Array.from({ length: bounds.days }).map((_, i) => {
                const day = new Date(bounds.start + i * DAY).getDay();
                if (day !== 0 && day !== 6) return null;
                return <Box key={i} position="absolute" left={`${i * pxPerDay}px`} w={`${pxPerDay}px`} top={0} bottom={0} bg={weekendBg} />;
              })}
              <Box position="absolute" left={`${todayX + pxPerDay / 2}px`} top={0} bottom={0} w="2px" bg="orange.400" zIndex={1} />
            </Box>

            <Box position="relative" zIndex={1}>
              {isEmpty && (
                <Text p={6} fontSize="sm" color={muted}>No issues in this project yet.</Text>
              )}
              {rows.epics.map(({ task, children, range }) => (
                <React.Fragment key={task._id}>
                  {renderRow(task, { range, isEpicRow: true, children, hasToggle: children.length > 0 })}
                  {expanded[task._id] && children.map((child) => renderRow(child, { range: rangeOf(child), indent: 22 }))}
                </React.Fragment>
              ))}
              {rows.loose.length > 0 && rows.epics.length > 0 && (
                <Flex h="28px" align="center" px={3} bg={headerBg} position="sticky" left={0}>
                  <Text fontSize="11px" fontWeight="700" color={muted}>Issues without epic</Text>
                </Flex>
              )}
              {rows.loose.map((t) => renderRow(t, { range: rangeOf(t) }))}
            </Box>
          </Box>
        </Box>
      </Box>

      {activeTask && (
        <TaskDetailModal
          task={activeTask}
          users={users}
          permissions={permissions}
          onClose={() => setActiveTask(null)}
          onChanged={(updated, deletedId) => {
            if (deletedId) setActiveTask(null);
            else if (updated) setActiveTask(updated);
            if (deletedId) fetchTasks?.();
          }}
        />
      )}
    </Box>
  );
}
