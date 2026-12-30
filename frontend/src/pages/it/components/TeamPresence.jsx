import React, { useEffect, useMemo } from 'react';
import { Avatar, AvatarBadge, Badge, Box, Flex, HStack, SimpleGrid, Text, useColorModeValue } from '@chakra-ui/react';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser, initialsFor, isActiveTeamMember } from '../utils/itProject';
import { timeAgo } from '../utils/itIssue';
import { unopenedTasks } from '../utils/itPresence';

/** Who has the workspace open now, and who has tasks they have not opened yet. Leads only. */
export default function TeamPresence({ onInspect }) {
  const { users = [], tasks = [], presence, currentUser, fetchTasks } = useITWorkspace();
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');

  // The task list may have been loaded before people opened their tasks.
  useEffect(() => { fetchTasks?.(); }, [fetchTasks]);

  const people = useMemo(() => {
    const byUser = new Map((presence || []).map((p) => [String(p.user), p]));
    return users
      .filter((u) => isActiveTeamMember(u) && String(u._id) !== String(currentUser?._id))
      .map((u) => ({ user: u, name: displayNameForUser(u).trim(), status: byUser.get(String(u._id)), unopened: unopenedTasks(tasks, u).length }))
      .sort((a, b) => Number(Boolean(b.status?.online)) - Number(Boolean(a.status?.online)) || a.name.localeCompare(b.name));
  }, [users, tasks, presence, currentUser?._id]);

  const online = people.filter((p) => p.status?.online).length;
  const statusText = (p) => {
    if (presence === null) return 'Status not available';
    if (p.status?.online) return 'Online';
    return p.status ? `Last here ${timeAgo(p.status.lastSeenAt)}` : 'Not here yet';
  };

  return (
    <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={3.5} mb={4} boxShadow="xs">
      <Flex justify="space-between" align="baseline" mb={2} gap={2} flexWrap="wrap">
        <Text fontSize="sm" fontWeight="800">Who is online</Text>
        <Text fontSize="12px" color={muted}>{presence === null ? '' : `${online} of ${people.length} have the IT workspace open`}</Text>
      </Flex>
      <SimpleGrid columns={{ base: 1, sm: 2, lg: 3, xl: 4 }} spacing={1}>
        {people.map((p) => (
          <HStack key={p.user._id} as="button" type="button" textAlign="left" spacing={2.5} px={2} py={1.5} borderRadius="lg" _hover={{ bg: hover }} onClick={() => onInspect?.(p.user)}>
            <Avatar size="sm" name={p.name} getInitials={() => initialsFor(p.name)} bg="#2d6a4f" color="white">
              <AvatarBadge boxSize="1em" bg={p.status?.online ? 'green.400' : 'gray.400'} />
            </Avatar>
            <Box flex="1" minW={0}>
              <Text fontSize="13px" fontWeight="700" noOfLines={1}>{p.name}</Text>
              <Text fontSize="11px" color={p.status?.online ? 'green.500' : muted}>{statusText(p)}</Text>
            </Box>
            {p.unopened > 0 && <Badge colorScheme="orange" fontSize="10px" textTransform="none">{p.unopened} not opened</Badge>}
          </HStack>
        ))}
      </SimpleGrid>
    </Box>
  );
}
