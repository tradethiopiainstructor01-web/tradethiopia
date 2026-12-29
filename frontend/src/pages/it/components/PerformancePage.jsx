import React, { useEffect, useState } from 'react';
import { Box, Heading, Tab, TabList, TabPanel, TabPanels, Tabs, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { useUserStore } from '../../../store/user';
import PerformanceView from './PerformanceView';
import MonthlyReview from './MonthlyReview';
import AwardsPanel from './AwardsPanel';

/**
 * One place for performance.
 * Officers: My performance — Numbers, Reviews, Awards (their own only).
 * Leads: Team performance — Numbers, Monthly reviews (awards live on each person's profile).
 */
export default function PerformancePage({ permissions = {}, initialTab = 'numbers' }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const currentUser = useUserStore((s) => s.currentUser);
  const isLead = Boolean(permissions.canViewAllTasks || permissions.canApproveTasks || permissions.canManageUsers);
  const tabs = isLead ? ['numbers', 'reviews'] : ['numbers', 'reviews', 'awards'];
  const [index, setIndex] = useState(Math.max(0, tabs.indexOf(initialTab)));

  useEffect(() => { setIndex(Math.max(0, tabs.indexOf(initialTab))); }, [initialTab]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <VStack align="stretch" spacing={4}>
      <Box>
        <Heading size="md">{isLead ? 'Team performance' : 'My performance'}</Heading>
        <Text fontSize="13px" color={muted}>
          {isLead
            ? 'Numbers from real task times, and the monthly review for each person.'
            : 'Your numbers, your monthly reviews and the stars and badges you have been given.'}
        </Text>
      </Box>
      <Tabs index={index} onChange={setIndex} size="sm" colorScheme="green" isLazy>
        <TabList>
          <Tab fontWeight="700">Numbers</Tab>
          <Tab fontWeight="700">{isLead ? 'Monthly reviews' : 'Reviews'}</Tab>
          {!isLead && <Tab fontWeight="700">Awards</Tab>}
        </TabList>
        <TabPanels>
          <TabPanel px={0}><PerformanceView permissions={permissions} hideTitle /></TabPanel>
          <TabPanel px={0}><MonthlyReview /></TabPanel>
          {!isLead && <TabPanel px={0}>{currentUser?._id ? <AwardsPanel user={currentUser} /> : null}</TabPanel>}
        </TabPanels>
      </Tabs>
    </VStack>
  );
}
