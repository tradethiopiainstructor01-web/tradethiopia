import React, { useState } from 'react';
import {
  Badge,
  Button,
  Divider,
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
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Text,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { isActiveTeamMember, isItTeamMember } from '../utils/itProject';

const IT_ROLES = ['IT Manager', 'IT Team Leader', 'IT Staff'];

export default function TeamManagePanel({ users = [], onClose, refreshUsers }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const borderColor = useColorModeValue('gray.200', 'gray.700');

  const [busyId, setBusyId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ username: '', email: '', password: '', role: 'IT Staff', fullName: '' });
  const [saving, setSaving] = useState(false);

  const [showInactive, setShowInactive] = useState(false);
  const allItUsers = users.filter((u) => isItTeamMember(u) && !u.resignedAt);
  const inactiveCount = allItUsers.filter((u) => !isActiveTeamMember(u)).length;
  const itUsers = showInactive ? allItUsers : allItUsers.filter(isActiveTeamMember);

  const updateRole = async (user, role) => {
    setBusyId(user._id);
    try {
      await axios.put(
        `${import.meta.env.VITE_API_URL}/api/users/${user._id}`,
        { role },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      refreshUsers?.();
    } catch (err) {
      toast({ title: 'Could not update role', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const toggleStatus = async (user) => {
    setBusyId(user._id);
    const nextStatus = user.status === 'active' ? 'inactive' : 'active';
    try {
      await axios.put(
        `${import.meta.env.VITE_API_URL}/api/users/${user._id}`,
        { status: nextStatus },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      refreshUsers?.();
    } catch (err) {
      toast({ title: 'Could not update status', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const createMember = async () => {
    if (!form.username.trim() || !form.email.trim() || !form.password) {
      toast({ title: 'Username, email and password are required', status: 'error' });
      return;
    }
    setSaving(true);
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/api/users`,
        { ...form, fullName: form.fullName || form.username, status: 'active' },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      toast({ title: 'Team member added', status: 'success' });
      setForm({ username: '', email: '', password: '', role: 'IT Staff', fullName: '' });
      setShowAdd(false);
      refreshUsers?.();
    } catch (err) {
      toast({ title: 'Could not create account', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="2xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.500" />
      <ModalContent borderRadius="16px">
        <ModalHeader>Manage IT Team</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={4}>
            <Table size="sm">
              <Thead>
                <Tr>
                  <Th>Name</Th>
                  <Th>Role</Th>
                  <Th>Status</Th>
                </Tr>
              </Thead>
              <Tbody>
                {itUsers.map((user) => (
                  <Tr key={user._id}>
                    <Td>
                      <Text fontSize="sm" fontWeight="600">{user.fullName || user.username}</Text>
                      <Text fontSize="xs" color="gray.500">{user.email}</Text>
                    </Td>
                    <Td>
                      <Select
                        size="xs"
                        value={user.role}
                        isDisabled={busyId === user._id}
                        onChange={(e) => updateRole(user, e.target.value)}
                        borderRadius="6px"
                      >
                        {IT_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                        {!IT_ROLES.includes(user.role) && <option value={user.role}>{user.role}</option>}
                      </Select>
                    </Td>
                    <Td>
                      <Badge
                        colorScheme={user.status === 'active' ? 'green' : 'gray'}
                        cursor="pointer"
                        borderRadius="full"
                        onClick={() => toggleStatus(user)}
                      >
                        {user.status === 'active' ? 'Active' : 'Inactive'}
                      </Badge>
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>

            {inactiveCount > 0 && (
              <Button size="xs" variant="link" alignSelf="flex-start" onClick={() => setShowInactive((v) => !v)}>
                {showInactive ? 'Hide inactive members' : `Show inactive members (${inactiveCount}) to reactivate`}
              </Button>
            )}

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
                <FormControl>
                  <FormLabel fontSize="xs">Role</FormLabel>
                  <Select size="sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                    {IT_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                  </Select>
                </FormControl>
                <HStack justify="flex-end">
                  <Button size="sm" variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
                  <Button size="sm" colorScheme="blue" onClick={createMember} isLoading={saving}>Add member</Button>
                </HStack>
              </VStack>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setShowAdd(true)} alignSelf="flex-start" borderRadius="10px">
                + Add team member
              </Button>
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
