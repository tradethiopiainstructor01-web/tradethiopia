import React from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Input,
  Progress,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';

const HINTS = {
  skill: 'Solves problems, takes responsibility, documents the work',
  teamwork: 'Helps others, communicates, reports problems early',
  reliability: 'Recurring duties and stand-ups',
};

/** Same sum as evaluate() in backend/services/itEvaluation.js, to preview before saving. */
const previewEvaluation = (criteria, taskScore, ratings) => {
  const parts = criteria.map((c) => ({
    ...c,
    score: c.id === 'tasks' ? (taskScore ?? null) : (ratings?.[c.id] ? ratings[c.id] * 20 : null),
  }));
  const complete = parts.every((p) => p.id === 'tasks' || p.score !== null);
  const counted = parts.filter((p) => p.score !== null);
  const weight = counted.reduce((s, p) => s + p.weight, 0);
  return { parts, total: complete ? Math.round(counted.reduce((s, p) => s + p.score * p.weight, 0) / weight) : null };
};

/**
 * The month's result and how it was reached.
 * Leads rate three parts; the person sees the same card read-only, as it was saved.
 */
export default function EvaluationCard({ live, saved, facts, ratings, notes, canEdit, onRate, onNote }) {
  const border = useColorModeValue('gray.200', 'gray.700');
  const cardBg = useColorModeValue('white', 'gray.800');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const tasks = canEdit || !saved ? live.tasks : saved.tasks;
  const { parts, total } = canEdit || !saved
    ? previewEvaluation(live.criteria, live.tasks?.score, ratings)
    : saved;
  const counted = parts.filter((p) => p.score !== null).reduce((s, p) => s + p.weight, 0);
  const changed = canEdit && saved && saved.tasks?.score !== live.tasks?.score;

  return (
    <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
      <Flex justify="space-between" align="center" mb={3} gap={3}>
        <Box>
          <Text fontWeight="800" fontSize="sm">Evaluation</Text>
          <Text fontSize="12px" color={muted}>
            {total !== null && tasks?.score === null && 'No finished tasks this month, so only the ratings count.'}
            {total !== null && tasks?.score !== null && 'Each part × its weight, added together.'}
            {total === null && (canEdit ? 'Rate the three parts below to get the total.' : 'The total appears when your lead has rated all parts.')}
          </Text>
        </Box>
        <Text fontSize="2xl" fontWeight="800" whiteSpace="nowrap">{total ?? '—'}<Text as="span" fontSize="sm" color={muted}> / 100</Text></Text>
      </Flex>

      <VStack align="stretch" spacing={4}>
        {parts.map((p) => (
          <Box key={p.id}>
            <Flex justify="space-between" align="center" gap={2} flexWrap="wrap">
              <HStack spacing={2}>
                <Text fontSize="13px" fontWeight="700">{p.label}</Text>
                <Badge fontSize="10px">{p.weight}%</Badge>
              </HStack>
              {p.id !== 'tasks' && canEdit ? (
                <HStack spacing={1} role="group" aria-label={`${p.label} rating`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Button
                      key={n}
                      size="xs"
                      minW="28px"
                      variant={ratings[p.id] === n ? 'solid' : 'outline'}
                      colorScheme={ratings[p.id] === n ? 'green' : 'gray'}
                      aria-pressed={ratings[p.id] === n}
                      aria-label={`${p.label}: ${n} of 5`}
                      onClick={() => onRate(p.id, ratings[p.id] === n ? 0 : n)}
                    >
                      {n}
                    </Button>
                  ))}
                </HStack>
              ) : (
                <Text fontSize="13px" fontWeight="700">
                  {p.score === null && (p.id === 'tasks' ? 'No finished tasks' : 'Not rated yet')}
                  {p.score !== null && (p.id === 'tasks' ? `${p.score} / 100` : `${p.score / 20} of 5`)}
                </Text>
              )}
            </Flex>
            <Progress value={p.score ?? 0} size="xs" colorScheme="green" borderRadius="full" my={1.5} aria-label={`${p.label} score`} />
            <Flex justify="space-between" gap={3} fontSize="11px" color={muted}>
              <Text>
                {p.id === 'tasks' && (tasks?.parts?.length
                  ? `${tasks.parts.map((x) => `${x.label} ${x.value}`).join(' · ')} (${tasks.finished} finished, compared with the team)`
                  : 'Counted automatically from finished tasks.')}
                {p.id !== 'tasks' && HINTS[p.id]}
                {p.id === 'reliability' && facts && `. This month: ${facts.standups} stand-up${facts.standups === 1 ? '' : 's'}${facts.dutiesDue ? `, ${facts.dutiesOnTime} of ${facts.dutiesDue} duties on time` : ''}`}
              </Text>
              {total !== null && p.score !== null && <Text whiteSpace="nowrap">adds {Math.round((p.score * p.weight * 10) / counted) / 10}</Text>}
            </Flex>
            {p.id !== 'tasks' && canEdit && (
              <Input size="xs" mt={1.5} maxLength={300} value={notes[p.id] || ''} onChange={(e) => onNote(p.id, e.target.value)} placeholder="Why? They will see this (optional)" aria-label={`${p.label}: reason`} />
            )}
            {p.id !== 'tasks' && !canEdit && notes[p.id] && <Text fontSize="12.5px" mt={1}>{notes[p.id]}</Text>}
          </Box>
        ))}
      </VStack>
      {changed && (
        <Text fontSize="12px" color="orange.500" mt={3}>
          The task score was {saved.tasks?.score ?? 'empty'} when this review was saved and is {live.tasks?.score ?? 'empty'} now. Save again to use the new one.
        </Text>
      )}
    </Box>
  );
}
