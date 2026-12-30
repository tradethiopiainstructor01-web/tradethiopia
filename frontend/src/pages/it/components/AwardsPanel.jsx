import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  HStack,
  IconButton,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Progress,
  Select,
  SimpleGrid,
  Skeleton,
  Text,
  Textarea,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiAward, FiTrash2 } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import BadgeMedallion, { StarIcon } from './BadgeMedallion';
import { BADGE_LOOK, TIER_LABEL } from '../utils/itBadges';
import { isAssigneeOf } from '../utils/itRbac';
import { getTaskTitle, isCompletedTask } from '../utils/itProject';

const API = () => `${import.meta.env.VITE_API_URL}/api/it-projects/awards`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function GiveAwardModal({ isOpen, onClose, kind, data, target, onGiven }) {
  const toast = useToast();
  const ws = useITWorkspace();
  const { currentUser } = useUserStore();
  const [badgeId, setBadgeId] = useState('');
  const [reason, setReason] = useState('');
  const [taskId, setTaskId] = useState('');
  const [saving, setSaving] = useState(false);
  const pickBorder = useColorModeValue('gray.200', 'gray.600');
  const muted = useColorModeValue('gray.600', 'gray.400');

  useEffect(() => { if (isOpen) { setBadgeId(''); setReason(''); setTaskId(''); } }, [isOpen]);

  // Their recent finished work, to say what the award is for.
  const recentWork = useMemo(() => (ws?.tasks || [])
    .filter((t) => isCompletedTask(t) && isAssigneeOf(t, target))
    .sort((a, b) => new Date(b.resolvedAt || b.updatedAt || 0) - new Date(a.resolvedAt || a.updatedAt || 0))
    .slice(0, 30), [ws?.tasks, target]);

  const submit = async () => {
    setSaving(true);
    try {
      await axios.post(API(), { userId: target._id, kind, badgeId, reason, taskId: taskId || undefined }, {
        headers: { Authorization: `Bearer ${currentUser?.token}` },
      });
      toast({ title: kind === 'star' ? 'Star given' : 'Badge given', status: 'success', duration: 2500 });
      onGiven?.();
      onClose();
    } catch (error) {
      toast({ title: error.response?.data?.message || 'Could not give the award', status: 'error', duration: 4000 });
    } finally {
      setSaving(false);
    }
  };

  const firstName = String(target?.fullName || target?.username || '').trim().split(' ')[0];
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md" isCentered>
      <ModalOverlay />
      <ModalContent borderRadius="10px">
        <ModalHeader fontSize="md">{kind === 'star' ? `Give ${firstName} a star` : `Give ${firstName} a badge`}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={4}>
            {kind === 'badge' && (
              <SimpleGrid columns={2} spacing={2}>
                {(data?.badges || []).map((b) => (
                  <Box
                    key={b.id}
                    as="button"
                    type="button"
                    onClick={() => setBadgeId(b.id)}
                    border="2px solid"
                    borderColor={badgeId === b.id ? 'green.500' : pickBorder}
                    borderRadius="8px"
                    p={2}
                    textAlign="center"
                    aria-pressed={badgeId === b.id}
                  >
                    <Flex justify="center"><BadgeMedallion badgeId={b.id} awarded size={56} label={b.name} /></Flex>
                    <Text fontSize="13px" fontWeight="700" mt={1}>{b.name}</Text>
                    <Text fontSize="11px" color={muted} noOfLines={2}>{BADGE_LOOK[b.id]?.meaning}</Text>
                  </Box>
                ))}
              </SimpleGrid>
            )}
            {kind === 'star' && (
              <Text fontSize="13px" color={muted}>
                One star for one piece of work that stood out. You have {data?.starsLeft ?? 0} left for {firstName} this month.
              </Text>
            )}
            <Box>
              <Text fontSize="12px" fontWeight="700" mb={1}>What was it for?</Text>
              <Textarea size="sm" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
                placeholder="Got the reception printer back online before the client meeting." />
              <Text fontSize="11px" color={muted} textAlign="right">{reason.length}/300</Text>
            </Box>
            {recentWork.length > 0 && (
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>Link it to a task (optional)</Text>
                <Select size="sm" value={taskId} onChange={(e) => setTaskId(e.target.value)} placeholder="No task">
                  {recentWork.map((t) => <option key={t._id} value={t._id}>{t.issueKey ? `${t.issueKey} ` : ''}{getTaskTitle(t)}</option>)}
                </Select>
              </Box>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter gap={2}>
          <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button size="sm" colorScheme="green" isLoading={saving}
            isDisabled={reason.trim().length < 5 || (kind === 'badge' && !badgeId)} onClick={submit}>
            {kind === 'star' ? 'Give star' : 'Give badge'}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function AwardRow({ award, badgeName, canRemove, onRemove }) {
  const muted = useColorModeValue('gray.600', 'gray.400');
  return (
    <Flex gap={3} align="flex-start" py={2}>
      {award.kind === 'badge'
        ? <BadgeMedallion badgeId={award.badgeId} awarded size={40} label={badgeName} />
        : <Box pt={0.5}><StarIcon size={22} /></Box>}
      <Box flex="1" minW={0}>
        <Text fontSize="13px" fontWeight="600">{award.kind === 'badge' ? badgeName : 'Star'} · <Text as="span" fontWeight="400">“{award.reason}”</Text></Text>
        <Text fontSize="11.5px" color={muted}>
          {[award.givenByName && `from ${award.givenByName}`, award.taskTitle, fmtDate(award.createdAt)].filter(Boolean).join(' · ')}
        </Text>
      </Box>
      {canRemove && (
        <Tooltip label="Remove">
          <IconButton size="xs" variant="ghost" aria-label="Remove award" icon={<FiTrash2 />} onClick={() => onRemove(award)} />
        </Tooltip>
      )}
    </Flex>
  );
}

export default function AwardsPanel({ user }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [giving, setGiving] = useState('');
  const { live } = useITWorkspace();
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.600', 'gray.400');
  const userId = user?._id;

  const load = useCallback(() => {
    if (!token || !userId) return;
    axios.get(`${API()}/${userId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => { setData(r.data?.data || null); setError(''); })
      .catch((e) => setError(e.response?.data?.message || 'Awards could not be loaded.'));
  }, [token, userId]);
  useEffect(load, [load, live?.awards]);

  const remove = async (award) => {
    if (!window.confirm('Remove this award?')) return;
    try {
      await axios.delete(`${API()}/item/${award._id}`, { headers: { Authorization: `Bearer ${token}` } });
      load();
    } catch (e) {
      toast({ title: e.response?.data?.message || 'Could not remove it', status: 'error', duration: 3000 });
    }
  };

  if (error) return null; // not an IT team member, or not allowed: show nothing
  const earned = data?.earned || [];
  const awards = data?.awards || [];
  const badgeAwards = awards.filter((a) => a.kind === 'badge');
  const stars = awards.filter((a) => a.kind === 'star');
  const badgeName = (id) => (data?.badges || []).find((b) => b.id === id)?.name || id;
  const earnedCount = earned.filter((b) => b.tier).length;
  const canRemove = (a) => data?.canRemoveAny || String(a.givenBy) === String(currentUser?._id);

  return (
    <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="10px" p={4}>
      <Flex justify="space-between" align="center" gap={2} wrap="wrap" mb={3}>
        <HStack spacing={2}>
          <FiAward />
          <Text fontWeight="800" fontSize="sm">Awards</Text>
          {data && (
            <Text fontSize="12px" color={muted}>
              {data.stars} star{data.stars === 1 ? '' : 's'} · {earnedCount + badgeAwards.length} badge{earnedCount + badgeAwards.length === 1 ? '' : 's'}
            </Text>
          )}
        </HStack>
        <HStack spacing={2}>
          {data?.canGiveStar && (
            <Tooltip label={data.starsLeft ? `${data.starsLeft} left this month` : 'You have given 5 stars this month'}>
              <Button size="xs" variant="outline" leftIcon={<StarIcon size={14} />} isDisabled={!data.starsLeft} onClick={() => setGiving('star')}>
                Give a star
              </Button>
            </Tooltip>
          )}
          {data?.canGiveBadge && (
            <Button size="xs" colorScheme="green" leftIcon={<FiAward />} onClick={() => setGiving('badge')}>Give a badge</Button>
          )}
        </HStack>
      </Flex>

      {!data ? (
        <Skeleton h="120px" borderRadius="8px" />
      ) : (
        <VStack align="stretch" spacing={4}>
          <SimpleGrid columns={{ base: 2, md: 3 }} spacing={3}>
            {earned.map((b) => {
              const look = BADGE_LOOK[b.id] || {};
              const prevAt = b.tier ? b.thresholds[['bronze', 'silver', 'gold'].indexOf(b.tier)] : 0;
              const pct = b.nextAt ? Math.min(100, Math.round(((b.count - prevAt) / (b.nextAt - prevAt)) * 100)) : 100;
              return (
                <Tooltip key={b.id} label={look.meaning} hasArrow>
                  <Flex direction="column" align="center" textAlign="center" gap={1} p={2} borderRadius="8px" border="1px solid" borderColor={border}>
                    <BadgeMedallion badgeId={b.id} tier={b.tier || 'bronze'} locked={!b.tier} size={56} label={`${b.name}${b.tier ? ` ${TIER_LABEL[b.tier]}` : ' (not earned yet)'}`} />
                    <Text fontSize="12.5px" fontWeight="700" lineHeight="1.2">{b.name}</Text>
                    <Text fontSize="11px" color={muted}>
                      {b.tier ? `${TIER_LABEL[b.tier]} · ` : ''}{b.count} {look.unit || ''}
                    </Text>
                    {b.nextAt ? (
                      <Box w="100%">
                        <Progress value={pct} size="xs" borderRadius="full" colorScheme="green" aria-label={`${b.count} of ${b.nextAt} for ${TIER_LABEL[b.nextTier]}`} />
                        <Text fontSize="10.5px" color={muted} mt={0.5}>{b.nextAt - b.count} more for {TIER_LABEL[b.nextTier]}</Text>
                      </Box>
                    ) : (
                      <Text fontSize="10.5px" color="green.600" fontWeight="700">Top tier reached</Text>
                    )}
                  </Flex>
                </Tooltip>
              );
            })}
          </SimpleGrid>

          <Box>
            <Text fontSize="12px" fontWeight="800" textTransform="uppercase" letterSpacing="0.04em" color={muted} mb={1}>
              Given by the IT Manager and Team Leader
            </Text>
            {badgeAwards.length === 0 && stars.length === 0 ? (
              <Text fontSize="13px" color={muted}>No stars or badges given yet.</Text>
            ) : (
              <VStack align="stretch" spacing={0} divider={<Box borderBottom="1px solid" borderColor={border} />}>
                {[...badgeAwards, ...stars].slice(0, 30).map((a) => (
                  <AwardRow key={a._id} award={a} badgeName={badgeName(a.badgeId)} canRemove={canRemove(a)} onRemove={remove} />
                ))}
              </VStack>
            )}
          </Box>
        </VStack>
      )}

      <GiveAwardModal isOpen={Boolean(giving)} kind={giving} data={data} target={user} onClose={() => setGiving('')} onGiven={load} />
    </Box>
  );
}
