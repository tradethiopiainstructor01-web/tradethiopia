import { useCallback, useEffect, useState } from 'react';
import {
  Alert, AlertIcon, Box, Button, Flex, FormControl, FormHelperText, FormLabel, Heading, IconButton, Select, SimpleGrid, Skeleton, Stack, Text, Textarea,
  useColorModeValue, useToast,
} from '@chakra-ui/react';
import { FiArrowLeft } from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axiosInstance from '../services/axiosInstance';
import { sendOrQueue, QUEUED_TOAST } from '../offline/send';
import { Card, money, useCooColors } from '../components/coo/cooUi';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import { REPORT_FIELDS, monthName, recentMonths, shortDate } from '../utils/departmentReports';

const MAX_LENGTH = 4000;
const contentOf = (source) => Object.fromEntries(REPORT_FIELDS.map(({ key }) => [key, source?.[key] || '']));

const readDraft = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const writeDraft = (key, draft) => {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
  } catch {
    // Without storage the page still works; only the draft is not kept.
  }
};

const DepartmentReportPage = () => {
  const { muted, surface, border } = useCooColors();
  const pageBg = useColorModeValue('#F3F6FA', '#080D18');
  const navigate = useNavigate();
  const toast = useToast();
  const currentUser = useUserStore((state) => state.currentUser);
  const [params, setParams] = useSearchParams();
  const months = recentMonths();
  const month = months.includes(params.get('month')) ? params.get('month') : months[0];
  const draftKey = `department-report:${currentUser?._id}:${month}`;

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState(contentOf());
  const [version, setVersion] = useState(0); // the version this text is based on
  const [changed, setChanged] = useState(false);
  const [conflict, setConflict] = useState('');
  const [sending, setSending] = useState(false);

  const show = useCallback((report) => {
    setText(contentOf(report));
    setVersion(report?.version || 0);
    setChanged(false);
    setConflict('');
  }, []);

  const load = useCallback(() => {
    let active = true;
    setData(null);
    setError('');
    axiosInstance.get('/department-reports/mine', { params: { month } })
      .then((response) => {
        if (!active) return;
        setData(response.data);
        show(response.data.report);
        const draft = readDraft(draftKey);
        if (draft) {
          setText(contentOf(draft.text));
          setVersion(draft.version || 0);
          setChanged(true);
        }
      })
      .catch((err) => active && setError(err.response?.data?.message || 'Could not load the report. Check your connection.'));
    return () => { active = false; };
  }, [month, draftKey, show]);

  useEffect(() => load(), [load]);

  const edit = (key, value) => {
    const next = { ...text, [key]: value };
    setText(next);
    setChanged(true);
    writeDraft(draftKey, { text: next, version });
  };

  const discard = () => {
    writeDraft(draftKey, null);
    load();
  };

  const send = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      const { data: sent, queued } = await sendOrQueue({
        method: 'put',
        url: '/department-reports/mine',
        body: { month, version, ...text },
        title: `Department report ${month}`,
      });
      if (queued) {
        // The draft stays on this device until the report has really been sent.
        toast(QUEUED_TOAST);
        return;
      }
      const response = { data: sent };
      writeDraft(draftKey, null);
      setData((old) => ({ ...old, report: response.data.report }));
      show(response.data.report);
      toast({ title: 'Report sent to the COO', status: 'success', duration: 4000 });
    } catch (err) {
      const message = err.response?.data?.message || 'Could not send the report. Your text is kept on this device. Try again.';
      if (err.response?.status === 409) setConflict(message);
      else toast({ title: message, status: 'error', duration: 7000, isClosable: true });
    } finally {
      setSending(false);
    }
  };

  const report = data?.report;
  return (
    <Box minH="100vh" bg={pageBg} pb={8}>
      <Flex as="header" bg={surface} borderBottom="1px solid" borderColor={border} px={{ base: 2, md: 6 }} py={3} align="center" gap={2} position="sticky" top={0} zIndex={10}>
        <IconButton aria-label="Back to my dashboard" icon={<FiArrowLeft />} variant="ghost" onClick={() => navigate(getRoleDashboardPath(currentUser?.role))} />
        <Heading as="h1" size="md" mr="auto" noOfLines={1}>{data ? `${data.department} report` : 'Department report'}</Heading>
        <Button size="sm" variant="outline" colorScheme="green" display={{ base: 'none', sm: 'inline-flex' }} onClick={() => navigate('/coo-orders')}>Orders from COO</Button>
        <Select aria-label="Month" value={month} w="auto" onChange={(e) => setParams({ month: e.target.value }, { replace: true })}>
          {months.map((key) => <option key={key} value={key}>{monthName(key)}</option>)}
        </Select>
      </Flex>

      <Box as="main" maxW="800px" mx="auto" p={{ base: 3, md: 6 }}>
        {error && (
          <Card textAlign="center">
            <Text mb={4}>{error}</Text>
            <Button onClick={load}>Try again</Button>
          </Card>
        )}
        {!data && !error && <Stack spacing={4}><Skeleton h="90px" borderRadius="lg" /><Skeleton h="420px" borderRadius="lg" /></Stack>}
        {data && (
          <Stack spacing={4}>
            <Card>
              <Text fontWeight="700">
                {report ? `Sent by ${report.submittedByName} on ${shortDate(report.submittedAt)}` : `The ${monthName(month)} report has not been sent yet`}
              </Text>
              {report?.reviewedAt && (
                <Box mt={2}>
                  <Text fontSize="sm" color={muted}>
                    Reviewed by {report.reviewedByName} on {shortDate(report.reviewedAt)}{report.reviewedVersion !== report.version && ', before your last change'}
                  </Text>
                  {report.feedback && <Text mt={1} whiteSpace="pre-wrap">{report.feedback}</Text>}
                </Box>
              )}
              {data.recorded.length > 0 && (
                <Box mt={4}>
                  <Text fontSize="sm" color={muted} mb={2}>Recorded in the system this month. The COO sees these beside your report.</Text>
                  <SimpleGrid columns={2} spacing={3}>
                    {data.recorded.map(({ label, value, format }) => (
                      <Box key={label}>
                        <Text fontSize="xl" fontWeight="800">{format === 'currency' ? money(value) : value.toLocaleString()}</Text>
                        <Text fontSize="sm" color={muted}>{label}</Text>
                      </Box>
                    ))}
                  </SimpleGrid>
                </Box>
              )}
            </Card>

            {conflict && (
              <Alert status="warning" borderRadius="lg" alignItems="flex-start">
                <AlertIcon />
                <Box>
                  <Text>{conflict}</Text>
                  <Button size="sm" mt={3} onClick={discard}>Load the newer version</Button>
                </Box>
              </Alert>
            )}

            <Card as="form" onSubmit={send}>
              <Stack spacing={5}>
                {REPORT_FIELDS.map(({ key, label, hint, required }) => (
                  <FormControl key={key} isRequired={required}>
                    <FormLabel fontWeight="700" mb={1}>{label}</FormLabel>
                    <FormHelperText mt={0} mb={2}>{hint}</FormHelperText>
                    <Textarea value={text[key]} maxLength={MAX_LENGTH} rows={required ? 5 : 3} onChange={(e) => edit(key, e.target.value)} />
                  </FormControl>
                ))}
                <Flex gap={3} align="center" wrap="wrap">
                  <Button type="submit" colorScheme="teal" isLoading={sending} isDisabled={!changed || !text.summary.trim() || Boolean(conflict)}>
                    {report ? 'Send changes' : 'Send report'}
                  </Button>
                  {changed && !conflict && (
                    <>
                      <Button variant="ghost" onClick={discard} isDisabled={sending}>Discard changes</Button>
                      <Text fontSize="sm" color={muted}>Not sent yet. Your text is kept on this device.</Text>
                    </>
                  )}
                </Flex>
              </Stack>
            </Card>
          </Stack>
        )}
      </Box>
    </Box>
  );
};

export default DepartmentReportPage;
