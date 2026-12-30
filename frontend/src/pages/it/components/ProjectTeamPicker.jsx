import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Checkbox,
  HStack,
  Icon,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiGithub } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { itRoleLabel } from '../utils/itSpecialties';
import { useGithubTeam } from '../utils/useGithubTeam';

// Active IT people this viewer may put on a project (the Team Leader never sees the IT Manager).
export const useProjectTeamOptions = () => {
  const { currentUser, users } = useUserStore();
  const viewerIsManager = itRoleLabel(currentUser?.role) === 'IT Manager';
  return useMemo(() => (users || [])
    .filter(isActiveTeamMember)
    .filter((u) => viewerIsManager || itRoleLabel(u.role) !== 'IT Manager')
    .sort((a, b) => displayNameForUser(a).localeCompare(displayNameForUser(b))), [users, viewerIsManager]);
};

// One line per GitHub result, for a toast after saving the team.
export const describeAccess = (results = [], repo = '') => {
  if (!repo) return 'Link a GitHub repository to give the team access automatically.';
  if (!results.length) return '';
  const by = (s) => results.filter((r) => r.status === s);
  const parts = [];
  if (by('invited').length) parts.push(`Invited on GitHub: ${by('invited').map((r) => `@${r.login}`).join(', ')} (they accept the invitation by email).`);
  if (by('has_access').length) parts.push(`Already have access: ${by('has_access').map((r) => r.name).join(', ')}.`);
  if (by('removed').length) parts.push(`Access removed: ${by('removed').map((r) => r.name).join(', ')}.`);
  if (by('no_github').length) parts.push(`No GitHub username yet: ${by('no_github').map((r) => r.name).join(', ')}. They get access as soon as it is linked on their profile.`);
  const failed = by('failed');
  if (failed.length) parts.push(`Not done for ${failed.map((r) => r.name).join(', ')}: ${failed[0].message}`);
  return parts.join(' ');
};

export function TeamPicker({ value = [], onChange, maxH = '300px' }) {
  const options = useProjectTeamOptions();
  const { statsFor } = useGithubTeam();
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const selected = new Set(value.map(String));
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange([...next]);
  };
  return (
    <VStack align="stretch" spacing={0} maxH={maxH} overflowY="auto">
      {options.map((u) => {
        const id = String(u._id);
        const gh = statsFor(u);
        return (
          <HStack key={id} px={2} py={1.5} borderRadius="md" _hover={{ bg: hover }} cursor="pointer" onClick={() => toggle(id)} spacing={2.5}>
            <Checkbox isChecked={selected.has(id)} onChange={() => toggle(id)} onClick={(e) => e.stopPropagation()} colorScheme="green" />
            <Avatar size="xs" name={displayNameForUser(u)} src={gh?.avatarUrl || undefined} />
            <Box flex="1" minW={0}>
              <Text fontSize="13px" fontWeight="600" noOfLines={1}>{displayNameForUser(u)}</Text>
              <Text fontSize="10px" color={muted}>{itRoleLabel(u.role)}</Text>
            </Box>
            {gh?.login ? (
              <HStack spacing={1} fontSize="11px" color={muted}><Icon as={FiGithub} /><Text>@{gh.login}</Text></HStack>
            ) : (
              <Badge fontSize="9px" colorScheme="orange" variant="subtle">no GitHub</Badge>
            )}
          </HStack>
        );
      })}
      {!options.length && <Text fontSize="sm" color={muted} p={2}>No active IT team members.</Text>}
    </VStack>
  );
}

// Save a project's team; returns the server result (members + GitHub access results).
export const saveProjectTeam = async (token, projectId, userIds) => {
  const { data } = await axios.put(
    `${import.meta.env.VITE_API_URL}/api/it-projects/${projectId}/members`,
    { userIds },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data?.data || {};
};

export default function ProjectTeamModal({ isOpen, onClose, project, onSaved }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const [ids, setIds] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setIds((project?.members || []).map((m) => String(m.user)).filter(Boolean));
    // Only when it opens: a background refresh must not undo the choices being made.
  }, [isOpen, project?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true);
    try {
      const res = await saveProjectTeam(currentUser?.token, project._id, ids);
      const failed = (res.github || []).some((r) => r.status === 'failed');
      toast({
        status: failed ? 'warning' : 'success',
        title: 'Project team saved',
        description: describeAccess(res.github, res.repo) || undefined,
        duration: failed ? 12000 : 7000,
        isClosable: true,
      });
      onSaved?.(res);
      onClose();
    } catch (e) {
      toast({ status: 'error', title: 'Could not save the team', description: e?.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader fontSize="md">Team on {project?.name}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Text fontSize="12px" color="gray.500" mb={2}>
            {project?.repo?.fullName
              ? `Members with a GitHub username get access to ${project.repo.fullName}; people you remove lose it.`
              : 'Pick the people working on this project. Once a GitHub repository is linked, they get access automatically.'}
          </Text>
          <TeamPicker value={ids} onChange={setIds} />
        </ModalBody>
        <ModalFooter gap={2}>
          <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button size="sm" colorScheme="green" isLoading={saving} onClick={save}>Save team ({ids.length})</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
