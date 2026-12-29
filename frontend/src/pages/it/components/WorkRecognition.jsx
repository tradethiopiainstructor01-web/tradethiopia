import React, { useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  HStack,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiClock, FiStar, FiX } from 'react-icons/fi';
import { isCompletedTask } from '../utils/itProject';
import { KUDOS_KINDS, daysLate, finishedOnTime, formatDuration, getCycleDays } from '../utils/itPerformance';

const KIND = Object.fromEntries(KUDOS_KINDS.map((k) => [k.id, k]));

function Stars({ value, onChange, size = '18px' }) {
  const [hover, setHover] = useState(0);
  return (
    <HStack spacing={0.5} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon
          key={n}
          as={FiStar}
          boxSize={size}
          cursor={onChange ? 'pointer' : 'default'}
          color={(hover || value) >= n ? 'yellow.400' : 'gray.300'}
          fill={(hover || value) >= n ? 'currentColor' : 'none'}
          onMouseEnter={onChange ? () => setHover(n) : undefined}
          onClick={onChange ? () => onChange(n) : undefined}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
        />
      ))}
    </HStack>
  );
}

/**
 * Finished work: how long it took, whether it met the deadline, the manager's
 * quality review (with a "creative solution" mark) and teammates' kudos.
 */
export default function WorkRecognition({ task, canReview, myName, request }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const box = useColorModeValue('gray.50', 'whiteAlpha.50');
  const review = task.qualityReview || {};
  const [rating, setRating] = useState(review.rating || 0);
  const [creative, setCreative] = useState(Boolean(review.creative));
  const [note, setNote] = useState(review.note || '');
  const [editing, setEditing] = useState(!review.rating);

  useEffect(() => {
    setRating(task.qualityReview?.rating || 0);
    setCreative(Boolean(task.qualityReview?.creative));
    setNote(task.qualityReview?.note || '');
    setEditing(!task.qualityReview?.rating);
  }, [task._id, task.qualityReview?.rating, task.qualityReview?.creative, task.qualityReview?.note]);

  const done = isCompletedTask(task);
  const kudos = task.kudos || [];
  const isOwner = (task.assignedTo || []).some((a) => String(a).trim().toLowerCase() === String(myName || '').trim().toLowerCase());
  if (!done && !kudos.length) return null;

  const cycle = getCycleDays(task);
  const onTime = finishedOnTime(task);
  const saveReview = async () => {
    const res = await request('post', `/api/it/${task._id}/review`, { rating, creative, note }, 'Review saved');
    if (res) setEditing(false);
  };
  const giveKudos = (kind) => request('post', `/api/it/${task._id}/kudos`, { kind }, `${KIND[kind].emoji} Kudos sent`);
  const removeKudos = (id) => request('delete', `/api/it/${task._id}/kudos/${id}`);

  return (
    <Box bg={box} borderRadius="lg" p={3}>
      <HStack justify="space-between" mb={2} flexWrap="wrap" gap={2}>
        <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">Result</Text>
        {done && (
          <HStack spacing={2} fontSize="12px">
            <HStack spacing={1} color={muted}><Icon as={FiClock} /><Text>Took {formatDuration(cycle)}</Text></HStack>
            {onTime === true && <Badge colorScheme="green" fontSize="10px">On time</Badge>}
            {onTime === false && <Badge colorScheme="red" fontSize="10px">{daysLate(task)}d late</Badge>}
            {(task.reopenCount > 0 || task.returnCount > 0) && (
              <Tooltip label={`Reopened ${task.reopenCount || 0}× · sent back from review ${task.returnCount || 0}×`}>
                <Badge colorScheme="orange" fontSize="10px">Rework</Badge>
              </Tooltip>
            )}
          </HStack>
        )}
      </HStack>

      {done && (canReview && editing ? (
        <VStack align="stretch" spacing={2} mb={2}>
          <HStack justify="space-between">
            <Text fontSize="13px" fontWeight="600">Review this work</Text>
            <Stars value={rating} onChange={setRating} />
          </HStack>
          <Checkbox size="sm" isChecked={creative} onChange={(e) => setCreative(e.target.checked)}>💡 Creative solution</Checkbox>
          <Input size="sm" placeholder="What stood out? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <HStack justify="flex-end">
            {review.rating && <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
            <Button size="xs" colorScheme="green" isDisabled={!rating} onClick={saveReview}>Save review</Button>
          </HStack>
        </VStack>
      ) : review.rating ? (
        <Box mb={2}>
          <HStack spacing={2}>
            <Stars value={review.rating} size="14px" />
            {review.creative && <Badge colorScheme="purple" fontSize="10px">💡 Creative</Badge>}
            <Text fontSize="11px" color={muted}>by {review.byName}</Text>
            {canReview && <Button size="xs" variant="link" onClick={() => setEditing(true)}>Edit</Button>}
          </HStack>
          {review.note && <Text fontSize="12px" mt={1}>&ldquo;{review.note}&rdquo;</Text>}
        </Box>
      ) : (
        <Text fontSize="12px" color={muted} mb={2}>Not reviewed yet.</Text>
      ))}

      <HStack spacing={1.5} flexWrap="wrap">
        {kudos.map((k) => (
          <Tooltip key={k._id} label={`${k.fromName}${k.note ? `: ${k.note}` : ''}`}>
            <Badge variant="subtle" colorScheme="green" fontSize="11px" px={2} py={0.5} borderRadius="full" textTransform="none">
              {KIND[k.kind]?.emoji} {KIND[k.kind]?.label} · {k.fromName.split(' ')[0]}
              {(k.fromName === myName || canReview) && (
                <IconButton size="xs" variant="unstyled" minW="auto" h="auto" ml={1} icon={<FiX />} aria-label="Remove kudos" onClick={() => removeKudos(k._id)} />
              )}
            </Badge>
          </Tooltip>
        ))}
        {!isOwner && (
          <Menu placement="bottom-start">
            <MenuButton as={Button} size="xs" variant="outline" borderRadius="full">+ Kudos</MenuButton>
            <MenuList minW="160px" fontSize="13px">
              {KUDOS_KINDS.map((k) => (
                <MenuItem key={k.id} onClick={() => giveKudos(k.id)}
                  isDisabled={kudos.some((x) => x.fromName === myName && x.kind === k.id)}>{k.emoji} {k.label}</MenuItem>
              ))}
            </MenuList>
          </Menu>
        )}
      </HStack>
    </Box>
  );
}
