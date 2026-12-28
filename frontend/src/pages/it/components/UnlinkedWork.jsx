import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Collapse,
  HStack,
  Icon,
  Link,
  Spinner,
  Text,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiChevronDown, FiChevronUp, FiGitBranch, FiGitPullRequest, FiPlus } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { useITWorkspace } from '../ITWorkspaceContext';
import { timeAgo } from '../utils/itIssue';

// Branches and pull requests that mention no task key, with "Create task from this".
export default function UnlinkedWork({ project }) {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const border = useColorModeValue('orange.200', 'orange.700');
  const bg = useColorModeValue('orange.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');

  const load = useCallback(() => {
    api('get', `/${project._id}/repo/unlinked`).then((r) => setItems(r.data.items || [])).catch(() => setItems([]));
  }, [api, project._id]);
  useEffect(load, [load]);

  const create = async (item) => {
    const id = `${item.kind}:${item.ref}`;
    setBusy(id);
    try {
      const r = await api('post', `/${project._id}/repo/unlinked/task`, { kind: item.kind, ref: item.ref });
      toast({ status: 'success', title: `Created ${r.data.issueKey}`, description: `${r.data.title}${r.data.assignedTo?.length ? ` · assigned to ${r.data.assignedTo.join(', ')}` : ''}`, duration: 5000 });
      ws.fetchTasks?.();
      load();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setBusy('');
    }
  };

  if (items === null) return null;
  if (!items.length) return null;

  return (
    <Box border="1px solid" borderColor={border} bg={bg} borderRadius="xl" p={3}>
      <HStack justify="space-between" cursor="pointer" onClick={() => setOpen((v) => !v)}>
        <HStack spacing={2}>
          <Icon as={FiAlertTriangle} color="orange.400" />
          <Text fontWeight="800" fontSize="sm">Unlinked work</Text>
          <Badge colorScheme="orange" fontSize="9px">{items.length}</Badge>
        </HStack>
        <Icon as={open ? FiChevronUp : FiChevronDown} color={muted} />
      </HStack>
      <Text fontSize="11px" color={muted} mt={1}>
        Branches and pull requests without a task key ({project.key || 'KEY'}-…) don&apos;t count toward anyone&apos;s tasks. Create a task for them, or add the key to the pull request title.
      </Text>
      <Collapse in={open} animateOpacity>
        <VStack align="stretch" spacing={1} mt={2}>
          {items.map((item) => {
            const id = `${item.kind}:${item.ref}`;
            return (
              <HStack key={id} spacing={2} fontSize="12px" py={1}>
                <Icon as={item.kind === 'pr' ? FiGitPullRequest : FiGitBranch} color={muted} flexShrink={0} />
                <Box flex="1" minW={0}>
                  <Link href={item.url} isExternal fontWeight="600" noOfLines={1}>
                    {item.kind === 'pr' ? `#${item.ref} ${item.title}` : item.ref}
                  </Link>
                  <Text fontSize="10px" color={muted} noOfLines={1}>
                    {item.kind === 'pr' ? `${item.state} · ${item.member || (item.login ? `@${item.login}` : 'unknown')}${item.at ? ` · ${timeAgo(item.at)}` : ''}` : 'branch with no pull request yet'}
                  </Text>
                </Box>
                {busy === id ? <Spinner size="xs" /> : (
                  <Button size="xs" variant="outline" leftIcon={<FiPlus />} onClick={() => create(item)} flexShrink={0}>Create task</Button>
                )}
              </HStack>
            );
          })}
        </VStack>
      </Collapse>
    </Box>
  );
}
