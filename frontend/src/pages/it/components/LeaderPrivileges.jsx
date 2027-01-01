// IT Manager: choose what the IT Team Leader may do.
import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertIcon, Badge, Box, Button, Divider, Flex, Heading, HStack, Icon, SimpleGrid, Spinner, Switch, Text, VStack, useColorModeValue, useToast } from '@chakra-ui/react';
import { FiFolder, FiGithub, FiLock, FiUserCheck, FiUsers } from 'react-icons/fi';
import { useUserStore } from '../../../store/user';
import { itRoleLabel } from '../utils/itSpecialties';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { LEADER_DEFAULTS } from '../utils/leaderRules';
import { fetchLeaderPrivileges, saveLeaderPrivileges } from '../utils/useLeaderPrivileges';

const GROUPS = [
  { title: 'Projects', icon: FiFolder, items: [
    ['createProjects', 'Create projects', 'Start a new project for the team.'],
    ['manageProjectTeam', 'Choose the project team', 'Add or remove people on a project.'],
    ['runSprints', 'Run sprints', 'Create, start, edit and complete sprints.'],
  ] },
  { title: 'Code repositories', icon: FiGithub, items: [
    ['linkRepo', 'Link a repository', 'Connect a company repository to a project that has none yet. The project team then gets access to it.'],
    ['createRepo', 'Create a new repository', 'Make a new repository in the company GitHub account.'],
    ['changeRepo', 'Change or remove a linked repository', 'Replace or unlink a repository that is already connected.'],
    ['manageRepoAccess', 'Manage who has access', 'Invite or remove people on a repository, up to write access.'],
  ] },
  { title: 'Approvals', icon: FiUserCheck, items: [
    ['approveTeamWork', 'Approve the team\'s work', 'Approve, return and rate work done by others.'],
    ['approveSharedWork', 'Approve work done together with others', 'Tasks where the leader is one of several people.'],
    ['finishOwnTasks', 'Finish tasks they gave themselves', 'Their own notes and recurring duties, without your approval.'],
  ] },
  { title: 'The team\'s side tasks', icon: FiUsers, items: [
    ['seeTeamSideTasks', 'See the team\'s side tasks', 'Follow the status of everyone\'s side tasks.'],
    ['remindTeam', 'Send reminders', 'Remind someone about a task, at most once every two hours per task.'],
    ['manageManagerTasks', 'Manage side tasks you gave to others', 'When off, the leader can only look at them and send a reminder. You approve them.'],
  ] },
];
const ALWAYS = [
  'Tasks you give only to the Team Leader wait for your approval.',
  'Secrets, GitHub settings, guidelines and deleting projects stay with you.',
];

export default function LeaderPrivileges() {
  const toast = useToast();
  const users = useUserStore((s) => s.users);
  const [saved, setSaved] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const card = useColorModeValue('white', 'gray.800');
  const line = useColorModeValue('gray.200', 'gray.600');
  const quiet = useColorModeValue('gray.600', 'gray.300');
  const soft = useColorModeValue('green.50', 'whiteAlpha.100');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const data = await fetchLeaderPrivileges();
      if (!data?.privileges) throw new Error('No answer');
      setSaved(data);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const leaders = (Array.isArray(users) ? users : [])
    .filter((u) => itRoleLabel(u.role) === 'IT Team Leader' && isActiveTeamMember(u)).map(displayNameForUser).filter(Boolean);

  const change = async (key, changes, message) => {
    setBusy(key);
    try {
      setSaved(await saveLeaderPrivileges(changes));
      toast({ title: message, status: 'success', duration: 2000 });
    } catch (error) {
      toast({ title: 'Nothing was changed', description: error.response?.data?.message || 'Check your internet connection and try again.', status: 'error', duration: 6000 });
    } finally { setBusy(''); }
  };

  const on = saved?.privileges || {};
  const isDefault = saved && Object.entries(LEADER_DEFAULTS).every(([k, v]) => on[k] === v);

  return (
    <Box maxW="1060px">
      <Flex justify="space-between" align="flex-start" gap={4} wrap="wrap" mb={5}>
        <Box>
          <Heading as="h2" size="md">IT Team Leader privileges</Heading>
          <Text fontSize="sm" color={quiet} mt={1}>
            {leaders.length ? `Applies to ${leaders.join(', ')}. ` : 'Nobody has the IT Team Leader role yet. '}A change works at once.
          </Text>
        </Box>
        {saved && !isDefault && (
          <Button size="sm" variant="outline" isLoading={busy === 'all'} isDisabled={Boolean(busy)} onClick={() => change('all', LEADER_DEFAULTS, 'Back to the standard privileges')}>Back to standard</Button>
        )}
      </Flex>

      {failed && (
        <Alert status="warning" borderRadius="12px" mb={5}>
          <AlertIcon /><Text flex={1}>Could not load the privileges.</Text><Button size="sm" onClick={load}>Try again</Button>
        </Alert>
      )}
      {!saved && !failed && <Flex justify="center" py={16}><Spinner /></Flex>}

      {saved && (
        <>
          <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={5} alignItems="start">
            {GROUPS.map((group) => (
              <Box key={group.title} bg={card} border="1px solid" borderColor={line} borderRadius="16px" p={5}>
                <HStack mb={3}><Icon as={group.icon} color="green.500" /><Heading as="h3" size="sm">{group.title}</Heading></HStack>
                <VStack align="stretch" spacing={3} divider={<Divider />}>
                  {group.items.map(([key, name, text]) => (
                    <Flex key={key} as="label" htmlFor={`privilege-${key}`} align="center" gap={4} cursor="pointer">
                      <Box flex={1}>
                        <Text fontSize="sm" fontWeight="600">{name}</Text>
                        <Text fontSize="13px" color={quiet}>{text}</Text>
                      </Box>
                      <Switch id={`privilege-${key}`} colorScheme="green" isChecked={Boolean(on[key])} isDisabled={Boolean(busy)}
                        onChange={(e) => change(key, { [key]: e.target.checked }, `${name}: ${e.target.checked ? 'on' : 'off'}`)} />
                    </Flex>
                  ))}
                </VStack>
              </Box>
            ))}
          </SimpleGrid>
          <Box bg={soft} borderRadius="16px" p={5} mt={5}>
            <HStack mb={2}><Icon as={FiLock} /><Text fontWeight="700" fontSize="sm">Always</Text><Badge>cannot be changed</Badge></HStack>
            {ALWAYS.map((t) => <Text key={t} fontSize="sm" color={quiet}>• {t}</Text>)}
          </Box>
          {saved.updatedByName && <Text fontSize="12px" color={quiet} mt={3}>Last changed by {saved.updatedByName}{saved.updatedAt ? `, ${new Date(saved.updatedAt).toLocaleString()}` : ''}.</Text>}
        </>
      )}
    </Box>
  );
}
