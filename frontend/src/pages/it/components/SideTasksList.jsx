import React, { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Checkbox,
  HStack,
  Heading,
  IconButton,
  Text,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiTrash2 } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import TaskDetailModal from './TaskDetailModal';
import { useITWorkspace } from '../ITWorkspaceContext';
import { isMyTask } from '../utils/itRbac';
import { isSideTask, isCompletedTask, getTaskTitle } from '../utils/itProject';

export default function SideTasksList({ tasks = [], users = [], fetchTasks, maxItems, permissions }) {
  const toast = useToast();
  const ws = useITWorkspace();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.100', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const [busyId, setBusyId] = useState(null);
  const [activeTask, setActiveTask] = useState(null);

  const sideTasks = useMemo(() => {
    // The Team Leader's overview lists their own side tasks; the team's are under Side tasks.
    const all = tasks.filter((t) => isSideTask(t) && (!permissions?.privileges || isMyTask(t, currentUser || {}))).sort((a, b) => Number(isCompletedTask(a)) - Number(isCompletedTask(b)));
    return maxItems ? all.slice(0, maxItems) : all;
  }, [tasks, maxItems, permissions?.privileges, currentUser]);

  const toggleDone = async (task) => {
    setBusyId(task._id);
    // Work the person may not sign off is submitted for review instead.
    const signOff = ws.taskRights?.(task)?.signOff ?? true;
    const nextWorkflow = isCompletedTask(task) ? 'pending' : signOff ? 'completed' : 'submitted';
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/${task._id}/workflow`,
        { workflowStatus: nextWorkflow },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (nextWorkflow === 'submitted') toast({ title: 'Sent to the IT Manager for approval', status: 'success', duration: 2500 });
      fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not update', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const deleteTask = async (task) => {
    if (!window.confirm('Remove this side task?')) return;
    setBusyId(task._id);
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/it/${task._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not remove', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={4} boxShadow="xs">
      <HStack justify="space-between" mb={2.5}>
        <Heading size="xs" textTransform="uppercase" letterSpacing="0.04em">Side tasks</Heading>
        <Badge borderRadius="full" fontSize="10px">{sideTasks.length}</Badge>
      </HStack>
      {sideTasks.length === 0 ? (
        <Text fontSize="sm" color={mutedColor}>No side tasks right now.</Text>
      ) : (
        <VStack align="stretch" spacing={1}>
          {sideTasks.map((task) => (
            <HStack key={task._id} justify="space-between" py={1} _hover={{ bg: borderColor }} borderRadius="8px" px={1}>
              <Checkbox
                isChecked={isCompletedTask(task)}
                isDisabled={busyId === task._id}
                onChange={() => toggleDone(task)}
              >
                <Text
                  fontSize="sm"
                  as={isCompletedTask(task) ? 's' : undefined}
                  color={isCompletedTask(task) ? mutedColor : undefined}
                  onClick={(e) => { e.preventDefault(); setActiveTask(task); }}
                >
                  {getTaskTitle(task)}
                </Text>
              </Checkbox>
              <HStack spacing={2}>
                {(task.assignedTo || []).length > 0 && (
                  <Text fontSize="xs" color={mutedColor}>{task.assignedTo[0]}</Text>
                )}
                {permissions?.canDeleteTasks && (
                  <IconButton
                    aria-label="Remove side task"
                    icon={<FiTrash2 />}
                    size="xs"
                    variant="ghost"
                    colorScheme="red"
                    isLoading={busyId === task._id}
                    onClick={() => deleteTask(task)}
                  />
                )}
              </HStack>
            </HStack>
          ))}
        </VStack>
      )}

      {activeTask && (
        <TaskDetailModal
          task={activeTask}
          users={users}
          permissions={permissions}
          onClose={() => setActiveTask(null)}
          onChanged={(updated, deletedId) => {
            if (deletedId) {
              setActiveTask(null);
            } else if (updated) {
              setActiveTask(updated);
            }
            if (deletedId) fetchTasks?.();
          }}
        />
      )}
    </Box>
  );
}
