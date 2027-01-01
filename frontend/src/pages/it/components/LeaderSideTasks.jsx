// The Team Leader's side tasks: their own first, and the team's status in a separate tab.
import { useMemo, useState } from 'react';
import { Badge, Button, Flex, Tab, TabList, TabPanel, TabPanels, Tabs, Text, useColorModeValue } from '@chakra-ui/react';
import { FiPlus } from 'react-icons/fi';
import { useITWorkspace } from '../ITWorkspaceContext';
import { isCompletedTask, isSideTask } from '../utils/itProject';
import { getResolvedTime } from '../utils/itIssue';
import { isMyTask } from '../utils/itRbac';
import { SideTaskColumns } from './SideTasksBoard';
import TeamSideTaskStatus from './TeamSideTaskStatus';

const WEEK = 7 * 86400000;

export default function LeaderSideTasks({ onNewSideTask }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [tab, setTab] = useState(0);
  const { seeTeamSideTasks, remindTeam } = ws.permissions?.privileges || {};

  const [mine, team] = useMemo(() => {
    const recent = (ws.tasks || []).filter((t) => isSideTask(t) && (!isCompletedTask(t) || (getResolvedTime(t) || 0) >= Date.now() - WEEK));
    const own = recent.filter((t) => isMyTask(t, ws.currentUser || {}));
    return [own, recent.filter((t) => !own.includes(t))];
  }, [ws.tasks, ws.currentUser]);
  const openOf = (list) => list.filter((t) => !isCompletedTask(t)).length;

  return (
    <Tabs index={seeTeamSideTasks ? tab : 0} onChange={setTab} colorScheme="green" isLazy>
      <Flex justify="space-between" align="center" wrap="wrap" gap={3}>
        <TabList borderBottom="none">
          <Tab fontWeight="600">My tasks <Badge ml={2} borderRadius="full">{openOf(mine)}</Badge></Tab>
          {seeTeamSideTasks && <Tab fontWeight="600">Team status <Badge ml={2} borderRadius="full">{openOf(team)}</Badge></Tab>}
        </TabList>
        <Button size="sm" bg="#2d6a4f" color="white" _hover={{ opacity: 0.9 }} leftIcon={<FiPlus />} onClick={onNewSideTask}>New side task</Button>
      </Flex>
      <TabPanels>
        <TabPanel px={0}>
          <Text fontSize="13px" color={muted} mb={3}>Side tasks given to you. Tasks from the IT Manager go back to the IT Manager for approval.</Text>
          <SideTaskColumns tasks={mine} />
        </TabPanel>
        {seeTeamSideTasks && (
          <TabPanel px={0}>
            <Text fontSize="13px" color={muted} mb={3}>Side tasks given to other people. Follow how they are going{remindTeam ? ' and send a reminder when needed' : ''}.</Text>
            <TeamSideTaskStatus tasks={team} canRemind={Boolean(remindTeam)} />
          </TabPanel>
        )}
      </TabPanels>
    </Tabs>
  );
}
