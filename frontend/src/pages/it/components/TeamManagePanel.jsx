import React, { useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Text,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { isActiveTeamMember, isItTeamMember } from '../utils/itProject';
import { IT_ROLES, IT_SPECIALTIES, getSpecialty, itRoleLabel } from '../utils/itSpecialties';

const ROLE_HINT = {
  'IT Manager': 'Runs the department: settings, vault, GitHub, everyone’s performance.',
  'IT Team Leader': 'Assigns and reviews work, sets specialties.',
  'IT Officer': 'Does the work: tasks, requests, duties.',
};
const EMPTY_FORM = { username: '', email: '', password: '', role: 'IT Officer', fullName: '', itSpecialty: '' };

function MemberRow({ user, canEditRoles, busy, onRole, onStatus, onSpecialty }) {
  const border = useColorModeValue('gray.100', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [note, setNote] = useState(user.itSpecialtyNote || '');
  const roleLabel = itRoleLabel(user.role);
  const spec = getSpecialty(user.itSpecialty);

  return (
    <Box border="1px solid" borderColor={border} borderRadius="12px" p={3} opacity={isActiveTeamMember(user) ? 1 : 0.6}>
      <Flex gap={3} align="center" flexWrap="wrap">
        <Avatar size="sm" name={user.fullName || user.username} bg="#2d6a4f" color="white" />
        <Box flex="1" minW="160px">
          <Text fontSize="sm" fontWeight="700">{user.fullName || user.username}</Text>
          <Text fontSize="xs" color={muted}>{user.email}</Text>
        </Box>
        {canEditRoles ? (
          <Select size="xs" w="150px" borderRadius="6px" value={roleLabel} isDisabled={busy} onChange={(e) => onRole(user, e.target.value)}>
            {IT_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
        ) : (
          <Badge borderRadius="full" px={2} textTransform="none">{roleLabel}</Badge>
        )}
        <Badge
          colorScheme={user.status === 'active' ? 'green' : 'gray'}
          borderRadius="full"
          cursor={canEditRoles ? 'pointer' : 'default'}
          onClick={() => canEditRoles && onStatus(user)}
          title={canEditRoles ? 'Click to switch active / inactive' : undefined}
        >
          {user.status === 'active' ? 'Active' : 'Inactive'}
        </Badge>
      </Flex>
      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2} mt={2}>
        <Select
          size="xs"
          borderRadius="6px"
          value={user.itSpecialty || ''}
          isDisabled={busy}
          placeholder="Choose a specialty…"
          onChange={(e) => onSpecialty(user, e.target.value, note)}
        >
          {IT_SPECIALTIES.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>)}
        </Select>
        <Input
          size="xs"
          borderRadius="6px"
          value={note}
          maxLength={140}
          placeholder="Focus (optional), e.g. Tesbinn payments"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (user.itSpecialtyNote || '') && onSpecialty(user, user.itSpecialty || '', note)}
        />
      </SimpleGrid>
      {spec && <Text fontSize="11px" color={muted} mt={1}>{spec.emoji} {spec.description}</Text>}
    </Box>
  );
}

// IT Manager: roles, status, specialties, new members. Team Leader: specialties only.
export default function TeamManagePanel({ users = [], onClose, refreshUsers, canEditRoles = false }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const tileBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const api = import.meta.env.VITE_API_URL;
  const headers = { Authorization: `Bearer ${token}` };

  const [busyId, setBusyId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  const order = (u) => IT_ROLES.indexOf(itRoleLabel(u.role));
  const allItUsers = users.filter((u) => isItTeamMember(u) && !u.resignedAt).sort((a, b) => order(a) - order(b));
  const inactiveCount = allItUsers.filter((u) => !isActiveTeamMember(u)).length;
  const itUsers = showInactive ? allItUsers : allItUsers.filter(isActiveTeamMember);

  const run = async (user, fn, failTitle) => {
    setBusyId(user._id);
    try {
      await fn();
      refreshUsers?.();
    } catch (err) {
      toast({ title: failTitle, description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const updateRole = (user, role) => run(user, () => axios.put(`${api}/api/users/${user._id}`, { role }, { headers }), 'Could not update role');
  const toggleStatus = (user) => run(user, () => axios.put(`${api}/api/users/${user._id}`, { status: user.status === 'active' ? 'inactive' : 'active' }, { headers }), 'Could not update status');
  const updateSpecialty = (user, itSpecialty, itSpecialtyNote) => run(
    user,
    async () => {
      await axios.put(`${api}/api/it/team/${user._id}/specialty`, { itSpecialty, itSpecialtyNote }, { headers });
      toast({ title: 'Specialty saved', status: 'success', duration: 1500 });
    },
    'Could not save specialty',
  );

  const createMember = async () => {
    if (!form.username.trim() || !form.email.trim() || !form.password) {
      toast({ title: 'Username, email and password are required', status: 'error' });
      return;
    }
    setSaving(true);
    try {
      const { itSpecialty, ...account } = form;
      const { data } = await axios.post(
        `${api}/api/users`,
        { ...account, fullName: form.fullName || form.username, status: 'active' },
        { headers },
      );
      const newId = data?.data?._id || data?.user?._id || data?._id;
      if (itSpecialty && newId) {
        await axios.put(`${api}/api/it/team/${newId}/specialty`, { itSpecialty }, { headers }).catch(() => {});
      }
      toast({ title: 'Team member added', status: 'success' });
      setForm(EMPTY_FORM);
      setShowAdd(false);
      refreshUsers?.();
    } catch (err) {
      toast({ title: 'Could not create account', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="3xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.500" />
      <ModalContent borderRadius="16px">
        <ModalHeader pb={1}>
          Manage IT Team
          <Text fontSize="xs" fontWeight="400" color={muted} mt={1}>
            {canEditRoles ? 'Set each person’s role and specialty.' : 'Set each person’s specialty. Only the IT Manager changes roles.'}
          </Text>
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={3}>
            <SimpleGrid columns={3} spacing={2}>
              {IT_ROLES.map((r) => (
                <Box key={r} bg={tileBg} borderRadius="10px" p={2}>
                  <Text fontSize="11px" fontWeight="800">{r} · {allItUsers.filter((u) => isActiveTeamMember(u) && itRoleLabel(u.role) === r).length}</Text>
                  <Text fontSize="10px" color={muted}>{ROLE_HINT[r]}</Text>
                </Box>
              ))}
            </SimpleGrid>

            {itUsers.map((user) => (
              <MemberRow
                key={`${user._id}-${user.itSpecialtyNote || ''}`}
                user={user}
                canEditRoles={canEditRoles}
                busy={busyId === user._id}
                onRole={updateRole}
                onStatus={toggleStatus}
                onSpecialty={updateSpecialty}
              />
            ))}

            {inactiveCount > 0 && (
              <Button size="xs" variant="link" alignSelf="flex-start" onClick={() => setShowInactive((v) => !v)}>
                {showInactive ? 'Hide inactive members' : `Show inactive members (${inactiveCount})${canEditRoles ? ' to reactivate' : ''}`}
              </Button>
            )}

            {canEditRoles && (
              <>
                <Divider />
                {showAdd ? (
                  <VStack align="stretch" spacing={3} border="1px solid" borderColor={borderColor} borderRadius="12px" p={3}>
                    <HStack>
                      <FormControl>
                        <FormLabel fontSize="xs">Full name</FormLabel>
                        <Input size="sm" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
                      </FormControl>
                      <FormControl>
                        <FormLabel fontSize="xs">Username</FormLabel>
                        <Input size="sm" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
                      </FormControl>
                    </HStack>
                    <HStack>
                      <FormControl>
                        <FormLabel fontSize="xs">Email</FormLabel>
                        <Input size="sm" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                      </FormControl>
                      <FormControl>
                        <FormLabel fontSize="xs">Temporary password</FormLabel>
                        <Input size="sm" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                      </FormControl>
                    </HStack>
                    <HStack>
                      <FormControl>
                        <FormLabel fontSize="xs">Role</FormLabel>
                        <Select size="sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                          {IT_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                        </Select>
                      </FormControl>
                      <FormControl>
                        <FormLabel fontSize="xs">Specialty</FormLabel>
                        <Select size="sm" value={form.itSpecialty} placeholder="Choose…" onChange={(e) => setForm({ ...form, itSpecialty: e.target.value })}>
                          {IT_SPECIALTIES.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>)}
                        </Select>
                      </FormControl>
                    </HStack>
                    <HStack justify="flex-end">
                      <Button size="sm" variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
                      <Button size="sm" bg="#2d6a4f" color="white" _hover={{ bg: '#3a7d5c' }} onClick={createMember} isLoading={saving}>Add member</Button>
                    </HStack>
                  </VStack>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setShowAdd(true)} alignSelf="flex-start" borderRadius="10px">
                    + Add team member
                  </Button>
                )}
              </>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button onClick={onClose} borderRadius="8px">Close</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
