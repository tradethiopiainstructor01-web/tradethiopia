// IT Manager: choose the design everyone sees on the login page.
import { useEffect, useState } from 'react';
import { Alert, AlertIcon, Badge, Box, Button, Flex, Heading, HStack, Image, SimpleGrid, Text, useColorModeValue, useToast } from '@chakra-ui/react';
import { FiCheck, FiEye } from 'react-icons/fi';
import CelebrateToday from './CelebrateToday';
import { LOGIN_THEMES, fetchLogin, keepTheme, saveTheme } from './themes';
import towerImage from './previews/tower.webp';
import gennaImage from './previews/genna.webp';
import coffeeImage from './previews/coffee.webp';
import highlandsImage from './previews/highlands.webp';
import classicImage from './previews/classic.webp';

const PICTURES = { tower: towerImage, genna: gennaImage, coffee: coffeeImage, highlands: highlandsImage, classic: classicImage };

export default function LoginDesignSettings() {
  const [current, setCurrent] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [celebration, setCelebration] = useState(null);
  const [saving, setSaving] = useState(null);
  const toast = useToast({ position: 'top' });
  const card = useColorModeValue('white', 'gray.800');
  const line = useColorModeValue('gray.200', 'gray.600');
  const quiet = useColorModeValue('gray.600', 'gray.300');

  const load = async () => {
    setState('loading');
    const data = await fetchLogin(); const theme = data?.theme || null;
    setCelebration(data?.celebration || null); setCurrent(theme); setState(theme ? 'ready' : 'failed');
  };
  useEffect(() => { load(); }, []);

  const choose = async (theme) => {
    setSaving(theme.id);
    try {
      await saveTheme(theme.id);
      setCurrent(theme.id); keepTheme(theme.id);
      toast({ title: `The login page now uses ${theme.name}`, description: 'Everyone sees it the next time they open the login page.', status: 'success', duration: 5000 });
    } catch (error) {
      toast({ title: 'The design was not changed', description: error.response?.data?.message || 'Check your internet connection and try again.', status: 'error', duration: 6000 });
    } finally { setSaving(null); }
  };

  return (
    <Box maxW="1160px">
      <Heading as="h2" size="md">Login page design</Heading>
      <Text color={quiet} mt={1} mb={5}>Choose what everyone sees behind the sign-in card. Each computer downloads only the design in use, and signing in works the same with all of them.</Text>
      {state === 'failed' && (
        <Alert status="warning" borderRadius="12px" mb={5}>
          <AlertIcon /><Text flex={1}>Could not check which design is in use.</Text><Button size="sm" onClick={load}>Try again</Button>
        </Alert>
      )}
      <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={5}>
        {LOGIN_THEMES.map((theme) => {
          const used = theme.id === current;
          return (
            <Flex key={theme.id} direction="column" bg={card} border="2px solid" borderColor={used ? '#D99A00' : line} borderRadius="16px" overflow="hidden">
              <Image src={PICTURES[theme.id]} alt={`The ${theme.name} login page`} w="full" sx={{ aspectRatio: '7 / 4' }} objectFit="cover" />
              <Flex direction="column" flex={1} p={4} gap={2}>
                <HStack justify="space-between"><Text fontWeight="700" fontSize="lg">{theme.name}</Text>{used && <Badge colorScheme="yellow" borderRadius="full" px={2.5} py={0.5}>In use</Badge>}</HStack>
                <Text fontSize="sm">{theme.text}</Text>
                <Text fontSize="sm" color={quiet} flex={1}>{theme.weight}</Text>
                <HStack mt={2}>
                  <Button size="sm" leftIcon={<FiCheck />} colorScheme="blue" isDisabled={used || state === 'loading' || Boolean(saving)} isLoading={saving === theme.id} loadingText="Saving" onClick={() => choose(theme)}>Use this design</Button>
                  <Button as="a" href={`/login?design=${theme.id}`} target="_blank" rel="noopener" size="sm" variant="ghost" leftIcon={<FiEye />}>Preview</Button>
                </HStack>
              </Flex>
            </Flex>
          );
        })}
      </SimpleGrid>
      <CelebrateToday celebration={celebration} onChange={setCelebration} isDisabled={state !== 'ready'} />
    </Box>
  );
}
