import { Box, Flex, Heading, Icon, Text } from '@chakra-ui/react';
import { FiFlag } from 'react-icons/fi';
import { useSearchParams } from 'react-router-dom';
import OrdersBoard from '../components/coo/command/OrdersBoard';
import { GREEN, useCommandColors } from '../components/coo/command/commandUi';
import { useUserStore } from '../store/user';

// Where department managers receive the COO's plans and orders and break them down,
// and where each person in the team updates the piece given to them.
const CooOrdersPage = () => {
  const [params] = useSearchParams();
  const currentUser = useUserStore((state) => state.currentUser);
  const c = useCommandColors();
  return (
    <Box minH="100vh" bg={c.page} p={{ base: 3, md: 6 }}>
      <Box maxW="1100px" mx="auto">
        <Flex borderRadius="2xl" p={{ base: 5, md: 6 }} mb={5} color="white" gap={4} align="center"
          bgGradient={`linear(120deg, ${GREEN.sidebar} 0%, ${GREEN.active} 70%, #40916c 100%)`}>
          <Flex w="48px" h="48px" borderRadius="xl" bg="whiteAlpha.200" align="center" justify="center" flexShrink={0}>
            <Icon as={FiFlag} boxSize={6} />
          </Flex>
          <Box>
            <Heading size="md">Plans & orders from the COO</Heading>
            <Text fontSize="sm" opacity={0.85} mt={1}>
              Managers: take each order on, break it into pieces and give them to your team.
              Everyone: keep your pieces up to date so the COO sees real progress.
            </Text>
          </Box>
        </Flex>
        <OrdersBoard myId={currentUser?._id || currentUser?.id} focusId={params.get('id')} />
      </Box>
    </Box>
  );
};

export default CooOrdersPage;
