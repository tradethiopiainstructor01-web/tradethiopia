// IT Manager: one button that fills everyone's login page with fireworks until midnight.
import { useState } from 'react';
import { Badge, Box, Button, Flex, FormControl, FormHelperText, FormLabel, Heading, HStack, Input, Text, useColorModeValue, useToast } from '@chakra-ui/react';
import { FiEye, FiGift, FiSquare } from 'react-icons/fi';
import { CELEBRATION_TEXT_MAX, saveCelebration } from './themes';

export default function CelebrateToday({ celebration, onChange, isDisabled }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast({ position: 'top' });
  const card = useColorModeValue('white', 'gray.800');
  const line = useColorModeValue('gray.200', 'gray.600');
  const quiet = useColorModeValue('gray.600', 'gray.300');

  const change = async (on) => {
    setSaving(true);
    try {
      onChange(await saveCelebration(on, text));
      setText('');
      toast(on
        ? { title: 'The celebration has started', description: 'Everyone sees the fireworks on the login page until midnight.', status: 'success', duration: 5000 }
        : { title: 'The celebration has ended', status: 'info', duration: 4000 });
    } catch (error) {
      toast({ title: on ? 'The celebration did not start' : 'The celebration did not end', description: error.response?.data?.message || 'Check your internet connection and try again.', status: 'error', duration: 6000 });
    } finally { setSaving(false); }
  };

  return (
    <Box mt={8} p={5} bg={card} border="1px solid" borderColor={celebration ? '#D99A00' : line} borderRadius="16px">
      <HStack><Heading as="h2" size="md">Celebrate today</Heading>{celebration && <Badge colorScheme="yellow" borderRadius="full" px={2.5} py={0.5}>On until midnight</Badge>}</HStack>
      <Text color={quiet} mt={1}>Has the company reached a goal? Fireworks fill everyone&apos;s login page for the rest of the day, then stop by themselves.</Text>
      {celebration ? (
        <Flex mt={4} gap={3} align="center" wrap="wrap">
          <Text flex="1 1 240px" fontWeight="600">{celebration.text || 'No message'}</Text>
          <Button size="sm" variant="outline" leftIcon={<FiSquare />} isLoading={saving} loadingText="Ending" onClick={() => change(false)}>End the celebration</Button>
        </Flex>
      ) : (
        <Flex mt={4} gap={3} align={{ base: 'stretch', md: 'flex-start' }} direction={{ base: 'column', md: 'row' }} as="form" onSubmit={(e) => { e.preventDefault(); change(true); }}>
          <FormControl flex={1}>
            <FormLabel fontSize="sm">What are we celebrating? (optional)</FormLabel>
            <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={CELEBRATION_TEXT_MAX} placeholder="For example: 100 new clients this month" />
            <FormHelperText>The login page is public, so anyone can read this message.</FormHelperText>
          </FormControl>
          <HStack mt={{ md: 7 }}>
            <Button type="submit" leftIcon={<FiGift />} colorScheme="yellow" isDisabled={isDisabled} isLoading={saving} loadingText="Starting">Celebrate today</Button>
            <Button as="a" href="/login?celebrate=preview" target="_blank" rel="noopener" variant="ghost" leftIcon={<FiEye />}>Preview</Button>
          </HStack>
        </Flex>
      )}
    </Box>
  );
}
