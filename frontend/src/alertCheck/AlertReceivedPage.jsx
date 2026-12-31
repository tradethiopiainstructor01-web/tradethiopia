// Where a "New notification" check lands when the person clicks it. Opening this page tells
// the sender that the alert reached them and was opened.
import { useEffect, useState } from 'react';
import { Box, Button, Flex, Spinner, Text, useColorModeValue } from '@chakra-ui/react';
import { FiCheckCircle } from 'react-icons/fi';
import { Link as RouterLink, useParams } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';

const NAVY = '#0B2545';
const GOLD = '#C3922C';

const timeOf = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

export default function AlertReceivedPage() {
  const { id } = useParams();
  const currentUser = useUserStore((s) => s.currentUser);
  const [state, setState] = useState({ loading: true, check: null });

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.600', 'gray.300');

  useEffect(() => {
    let active = true;
    axios.post(`/notifications/alert-check/${id}/opened`)
      .then(({ data }) => active && setState({ loading: false, check: data?.check || null }))
      .catch(() => active && setState({ loading: false, check: null }));
    return () => { active = false; };
  }, [id]);

  const sender = state.check?.sentBy;

  return (
    <Flex minH="100vh" bg={pageBg} align="center" justify="center" p={4}>
      <Box bg={cardBg} borderWidth="1px" borderColor={border} borderTop={`3px solid ${GOLD}`} borderRadius="10px"
        boxShadow="0 12px 32px rgba(15, 23, 42, 0.08)" maxW="460px" w="100%" p={{ base: 6, md: 8 }} textAlign="center">
        {state.loading ? (
          <Spinner color={GOLD} />
        ) : (
          <>
            <Box as={FiCheckCircle} fontSize="44px" color="green.500" mx="auto" />
            <Text fontSize="20px" fontWeight="700" color={title} mt={4}>Your notifications are working</Text>
            <Text fontSize="14px" color={body} mt={3} lineHeight="1.6">
              {sender
                ? <>{sender} sent this at {timeOf(state.check.sentAt)} to make sure new tasks reach you. They can now see that you received it.</>
                : <>This was sent to make sure new tasks reach you. The sender can now see that you received it.</>}
            </Text>
            <Text fontSize="13px" color={body} mt={2}>There is nothing else to do.</Text>
            <Button as={RouterLink} to={currentUser?.token ? getRoleDashboardPath(currentUser.role) : '/login'} mt={6}
              bg={NAVY} color="white" _hover={{ bg: '#13345F' }} borderRadius="6px" fontWeight="600">
              Go to my dashboard
            </Button>
          </>
        )}
      </Box>
    </Flex>
  );
}
