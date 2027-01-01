import React, { useState } from 'react';
import {
  Button,
  HStack,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Textarea,
  VStack,
  useToast,
} from '@chakra-ui/react';
import { FiCheck, FiCornerUpLeft, FiPlay, FiSend } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { getColumnForTask, isCompletedTask } from '../utils/itProject';
import { isAssigneeOf } from '../utils/itRbac';
import { useITWorkspace } from '../ITWorkspaceContext';

/**
 * The next step for a task, as one button:
 * the assignee starts it and submits it; a lead approves it or returns it with a note.
 */
export const taskActionsFor = (task, user, isLead) => {
  if (!task || isCompletedTask(task)) return [];
  const column = getColumnForTask(task);
  const mine = isAssigneeOf(task, user);
  if (column === 'todo' && mine) return ['start'];
  if (column === 'in_progress' && mine) return ['submit'];
  if (column === 'review' && isLead) return ['approve', 'return'];
  return [];
};

const ACTIONS = {
  start: { label: 'Start', icon: FiPlay, workflowStatus: 'in_progress', status: 'ongoing', scheme: 'blue', done: 'Started' },
  submit: { label: 'Submit for review', icon: FiSend, workflowStatus: 'submitted', status: 'ongoing', scheme: 'purple', done: 'Sent for review' },
  approve: { label: 'Approve', icon: FiCheck, workflowStatus: 'completed', status: 'done', scheme: 'green', done: 'Approved — marked done' },
  return: { label: 'Return', icon: FiCornerUpLeft, workflowStatus: 'rejected', status: 'pending', scheme: 'orange', done: 'Returned with your note' },
};

export default function TaskQuickActions({ task, isLead = false, onUpdated, size = 'xs' }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  // A Team Leader signs off only what the IT Manager allows, and never their own given work.
  const maySignOff = useITWorkspace().taskRights?.(task)?.signOff ?? true;
  const actions = taskActionsFor(task, currentUser || {}, isLead && maySignOff);
  if (!actions.length) return null;

  const run = async (key, extraNote = '') => {
    const action = ACTIONS[key];
    setBusy(key);
    // Show the result at once; put it back if the server refuses.
    onUpdated?.({ ...task, workflowStatus: action.workflowStatus, status: action.status });
    try {
      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/${task._id}/workflow`,
        { workflowStatus: action.workflowStatus, note: extraNote },
        { headers: { Authorization: `Bearer ${currentUser?.token}` } },
      );
      toast({ title: action.done, status: 'success', duration: 2000 });
      setNote('');
      onUpdated?.(res.data?.data);
    } catch (error) {
      onUpdated?.(task);
      toast({ title: error.response?.data?.message || 'Could not update the task', status: 'error', duration: 3500 });
    } finally {
      setBusy('');
    }
  };

  const stop = (e) => e.stopPropagation();

  return (
    <HStack spacing={1} onClick={stop} flexShrink={0}>
      {actions.map((key) => {
        const action = ACTIONS[key];
        const button = (
          <Button
            key={key}
            size={size}
            colorScheme={action.scheme}
            variant={key === 'return' ? 'outline' : 'solid'}
            leftIcon={<action.icon />}
            isLoading={busy === key}
            onClick={key === 'return' ? undefined : () => run(key)}
          >
            {action.label}
          </Button>
        );
        if (key !== 'return') return button;
        return (
          <Popover key={key} placement="bottom-end" isLazy>
            <PopoverTrigger>{button}</PopoverTrigger>
            <PopoverContent w="260px" onClick={stop}>
              <PopoverArrow />
              <PopoverBody>
                <VStack align="stretch" spacing={2}>
                  <Textarea
                    size="sm"
                    rows={3}
                    autoFocus
                    placeholder="What needs to change?"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button
                    size="xs"
                    colorScheme="orange"
                    isDisabled={!note.trim()}
                    isLoading={busy === 'return'}
                    onClick={() => run('return', note.trim())}
                  >
                    Return to the officer
                  </Button>
                </VStack>
              </PopoverBody>
            </PopoverContent>
          </Popover>
        );
      })}
    </HStack>
  );
}
