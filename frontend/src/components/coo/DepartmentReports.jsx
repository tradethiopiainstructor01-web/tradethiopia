import { useCallback, useEffect, useState } from 'react';
import {
  Badge, Box, Button, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerHeader, DrawerOverlay, Flex, FormControl, FormLabel, Heading, Select,
  SimpleGrid, Skeleton, Stack, Text, Textarea, useBreakpointValue, useToast,
} from '@chakra-ui/react';
import { useSearchParams } from 'react-router-dom';
import axiosInstance from '../../services/axiosInstance';
import { REPORT_FIELDS, monthName, recentMonths, shortDate } from '../../utils/departmentReports';
import { Bar, Card, compactMoney, plural, useCooColors } from './cooUi';

const STATUS = {
  missing: { label: 'Not sent', icon: '!', color: 'orange' },
  unread: { label: 'To review', icon: '•', color: 'blue' },
  reviewed: { label: 'Reviewed', icon: '✓', color: 'green' },
};
// A report corrected after the review needs to be read again.
const statusOf = (report) => {
  if (!report) return 'missing';
  return report.reviewedVersion === report.version ? 'reviewed' : 'unread';
};

const ReportBadge = ({ report }) => {
  const { label, icon, color } = STATUS[statusOf(report)];
  return <Badge colorScheme={color} borderRadius="md" px={2} py={0.5} textTransform="none" whiteSpace="nowrap">{icon} {label}</Badge>;
};

const Figures = ({ items }) => {
  const { muted } = useCooColors();
  if (!items.length) return <Text fontSize="sm" color={muted}>No figures recorded in the system.</Text>;
  return (
    <SimpleGrid columns={2} spacing={3}>
      {items.map(({ label, value, format }) => (
        <Box key={label} minW={0}>
          <Text fontSize="lg" fontWeight="800">{format === 'currency' ? compactMoney(value) : value.toLocaleString()}</Text>
          <Text fontSize="xs" color={muted}>{label}</Text>
        </Box>
      ))}
    </SimpleGrid>
  );
};

const ReportDrawer = ({ item, month, onClose, onSaved }) => {
  const { muted } = useCooColors();
  const placement = useBreakpointValue({ base: 'bottom', md: 'right' }, { ssr: false });
  const mobile = placement === 'bottom';
  const toast = useToast();
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const report = item?.report;

  useEffect(() => setFeedback(report?.feedback || ''), [report]);

  const save = async () => {
    setSaving(true);
    try {
      const response = await axiosInstance.put(`/department-reports/${encodeURIComponent(report._id)}/review`, { version: report.version, feedback });
      onSaved(response.data.report);
      toast({ title: `${report.submittedByName} was told about your review`, status: 'success', duration: 4000 });
    } catch (error) {
      toast({ title: error.response?.data?.message || 'Could not save the review. Try again.', status: 'error', duration: 7000, isClosable: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer isOpen={Boolean(report)} onClose={onClose} placement={placement} size="md">
      <DrawerOverlay />
      <DrawerContent maxH={mobile ? '88dvh' : undefined} borderTopRadius={mobile ? '2xl' : undefined}>
        <DrawerCloseButton size="lg" />
        {report && (
          <>
            <DrawerHeader pr={14}>
              {item.department}
              <Text fontSize="sm" fontWeight="400" color={muted}>{monthName(month)} · {report.submittedByName}, {shortDate(report.submittedAt)}</Text>
            </DrawerHeader>
            <DrawerBody pb="calc(24px + env(safe-area-inset-bottom))">
              <Stack spacing={6}>
                <Box>
                  <Heading as="h3" size="xs" mb={2}>Recorded in the system</Heading>
                  <Figures items={item.recorded} />
                </Box>
                {REPORT_FIELDS.filter(({ key }) => report[key]).map(({ key, label }) => (
                  <Box key={key}>
                    <Heading as="h3" size="xs" mb={2}>{label}</Heading>
                    <Text whiteSpace="pre-wrap" overflowWrap="anywhere">{report[key]}</Text>
                  </Box>
                ))}
                {report.history.length > 0 && (
                  <Text fontSize="sm" color={muted}>Corrected {plural(report.history.length, 'time')} since {shortDate(report.history[0].submittedAt)}.</Text>
                )}
                <FormControl>
                  <FormLabel fontWeight="700">Your feedback</FormLabel>
                  <Textarea value={feedback} maxLength={2000} placeholder="Optional" onChange={(e) => setFeedback(e.target.value)} />
                  <Button mt={3} colorScheme="teal" w={{ base: 'full', md: 'auto' }} isLoading={saving} onClick={save}
                    isDisabled={statusOf(report) === 'reviewed' && feedback.trim() === report.feedback}>
                    {statusOf(report) === 'reviewed' ? 'Save feedback' : 'Mark as reviewed'}
                  </Button>
                </FormControl>
              </Stack>
            </DrawerBody>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
};

const DepartmentReports = () => {
  const { muted } = useCooColors();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const months = recentMonths();
  const month = months.includes(params.get('month')) ? params.get('month') : months[0];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [reminding, setReminding] = useState('');

  const load = useCallback(() => {
    let active = true;
    setData(null);
    setError('');
    axiosInstance.get('/department-reports', { params: { month } })
      .then((response) => active && setData(response.data.departments))
      .catch((err) => active && setError(err.response?.data?.message || 'Could not load the reports. Check your connection.'));
    return () => { active = false; };
  }, [month]);
  useEffect(() => load(), [load]);

  const saved = (report) => setData((items) => items.map((item) => (item.department === report.department ? { ...item, report } : item)));

  const remind = async (department) => {
    setReminding(department || 'all');
    try {
      const { data: result } = await axiosInstance.post('/department-reports/remind', { month, department });
      setData((items) => items.map((item) => (result.reminded.includes(item.department) ? { ...item, remindedAt: new Date().toISOString() } : item)));
      toast(result.people
        ? { title: `Reminder sent to ${plural(result.people, 'person').replace('persons', 'people')}`, status: 'success', duration: 4000 }
        : { title: 'They were already reminded today', status: 'info', duration: 4000 });
    } catch (err) {
      toast({ title: err.response?.data?.message || 'Could not send the reminder. Try again.', status: 'error', duration: 7000, isClosable: true });
    } finally {
      setReminding('');
    }
  };

  const received = data?.filter((item) => item.report).length;
  const waiting = data?.filter((item) => !item.report && item.leaders.length) || [];
  // Reports to read first, then missing ones, then those already reviewed.
  const order = ['unread', 'missing', 'reviewed'];
  const items = data && [...data].sort((a, b) => order.indexOf(statusOf(a.report)) - order.indexOf(statusOf(b.report)));

  return (
    <Box as="section" aria-label="Monthly reports">
      <Flex justify="space-between" align="center" gap={3} mb={4}>
        <Heading as="h2" size="md">Monthly reports</Heading>
        <Select aria-label="Month" value={month} w="auto" onChange={(e) => setParams({ view: 'departments', month: e.target.value }, { replace: true })}>
          {months.map((key) => <option key={key} value={key}>{monthName(key)}</option>)}
        </Select>
      </Flex>

      {error && <Card textAlign="center"><Text mb={4}>{error}</Text><Button onClick={load}>Try again</Button></Card>}
      {!data && !error && <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4}>{[1, 2, 3].map((i) => <Skeleton key={i} h="220px" borderRadius="lg" />)}</SimpleGrid>}
      {data && (
        <>
          <Card mb={4}>
            <Flex justify="space-between" align="center" gap={3} mb={3}>
              <Text fontWeight="700">{received} of {data.length} reports received</Text>
              {waiting.length > 0 && (
                <Button size="sm" variant="outline" isLoading={reminding === 'all'} isDisabled={Boolean(reminding)} onClick={() => remind()}>Remind all</Button>
              )}
            </Flex>
            <Bar value={received} max={data.length} />
          </Card>
          <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4}>
            {items.map((item) => (
              <Card key={item.department} display="flex" flexDirection="column">
                <Flex justify="space-between" align="center" gap={3}>
                  <Heading as="h3" size="sm">{item.department}</Heading>
                  <ReportBadge report={item.report} />
                </Flex>
                <Text fontSize="sm" color={muted} mb={4} noOfLines={2}>
                  {item.report ? `${item.report.submittedByName}, ${shortDate(item.report.submittedAt)}` : item.leaders.join(', ') || 'No active head has an account'}
                </Text>
                <Figures items={item.recorded} />
                {item.report && <Text mt={4} fontSize="sm" noOfLines={3}>{item.report.summary}</Text>}
                {item.report?.support && <Text mt={2} fontSize="sm" noOfLines={2}><b>Help needed:</b> {item.report.support}</Text>}
                <Flex mt="auto" pt={4} align="center" gap={3} minH="56px">
                  {item.report && <Button size="sm" colorScheme="teal" onClick={() => setOpen(item.department)}>Read report</Button>}
                  {!item.report && item.leaders.length > 0 && (
                    <Button size="sm" variant="outline" isLoading={reminding === item.department} isDisabled={Boolean(reminding)} onClick={() => remind(item.department)}>Remind</Button>
                  )}
                  {!item.report && item.remindedAt && <Text fontSize="xs" color={muted}>Reminded {shortDate(item.remindedAt)}</Text>}
                </Flex>
              </Card>
            ))}
          </SimpleGrid>
        </>
      )}
      <ReportDrawer item={data?.find((item) => item.department === open)} month={month} onClose={() => setOpen(null)} onSaved={saved} />
    </Box>
  );
};

export default DepartmentReports;
