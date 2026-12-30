import { useEffect, useState } from 'react';
import { Button, Flex, FormControl, FormLabel, HStack, Icon, IconButton, Input, Text } from '@chakra-ui/react';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { FIRST_DAY, PERIODS, choiceLabel, customError, isRunning, move, openOn, today } from './salesPeriod';
import { useCooColors } from './cooUi';

const DateField = ({ label, ...props }) => {
  const { surface, border } = useCooColors();
  return (
    <FormControl w={{ base: 'calc(50% - 6px)', sm: '160px' }}>
      <FormLabel fontSize="xs" mb={1}>{label}</FormLabel>
      <Input type="date" size="sm" h="36px" bg={surface} borderColor={border} borderRadius="lg" min={FIRST_DAY} max={today()} {...props} />
    </FormControl>
  );
};

const PeriodPicker = ({ choice, onChoose }) => {
  const { muted, surface, elevated, border, accent } = useCooColors();
  const [customOpen, setCustomOpen] = useState(choice.period === 'custom');
  const [dates, setDates] = useState({ from: choice.from || `${today().slice(0, 7)}-01`, to: choice.to || today() });
  const active = customOpen ? 'custom' : choice.period;
  const problem = customError(dates);
  const running = isRunning(choice);

  useEffect(() => { if (choice.period !== 'custom') setCustomOpen(false); }, [choice]);

  const openPeriod = (key) => {
    if (key === 'custom') {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    onChoose({ period: key, date: '' });
  };

  return (
    <Flex direction="column" gap={3} w={{ base: '100%', md: 'auto' }}>
      <HStack spacing={1} p={1} bg={elevated} border="1px solid" borderColor={border} borderRadius="xl" role="group" aria-label="Period">
        {PERIODS.map(({ key, label }) => (
          <Button key={key} flex={{ base: '1 1 auto', md: 'none' }} minW={0} h="36px" px={{ base: 1.5, md: 4 }} fontSize="xs" borderRadius="lg"
            fontWeight={active === key ? '700' : '600'} aria-pressed={active === key} bg={active === key ? surface : 'transparent'}
            color={active === key ? accent : muted} boxShadow={active === key ? 'sm' : 'none'} _hover={{ bg: active === key ? surface : 'blackAlpha.50' }}
            onClick={() => openPeriod(key)}>
            {label}
          </Button>
        ))}
      </HStack>

      {active === 'custom' && (
        <Flex as="form" gap={3} align="flex-end" wrap="wrap"
          onSubmit={(event) => { event.preventDefault(); if (!problem) onChoose({ period: 'custom', ...dates }); }}>
          <DateField label="From" value={dates.from} onChange={(e) => setDates({ ...dates, from: e.target.value })} />
          <DateField label="To" value={dates.to} onChange={(e) => setDates({ ...dates, to: e.target.value })} />
          <Button type="submit" size="sm" h="36px" colorScheme="teal" borderRadius="lg" isDisabled={Boolean(problem)}>Show sales</Button>
          {problem && <Text w="100%" fontSize="xs" color="red.500" role="alert">{problem}</Text>}
        </Flex>
      )}

      {active !== 'custom' && active !== 'all' && (
        <Flex align="center" gap={2} wrap="wrap">
          <IconButton size="sm" variant="outline" bg={surface} borderColor={border} borderRadius="lg" aria-label={`Previous ${active}`}
            icon={<Icon as={FiChevronLeft} />} onClick={() => onChoose(move(choice, -1))} />
          <Text fontSize="sm" fontWeight="700" minW={{ base: '118px', md: '150px' }} textAlign="center" aria-live="polite">{choiceLabel(choice)}</Text>
          <IconButton size="sm" variant="outline" bg={surface} borderColor={border} borderRadius="lg" aria-label={`Next ${active}`}
            icon={<Icon as={FiChevronRight} />} isDisabled={running} onClick={() => onChoose(move(choice, 1))} />
          <Input type="date" size="sm" w="138px" bg={surface} borderColor={border} borderRadius="lg" fontSize="xs" min={FIRST_DAY} max={today()}
            aria-label={`Go to the ${active} of a date`} value={choice.date || today()}
            onChange={(e) => { if (e.target.value >= FIRST_DAY && e.target.value <= today()) onChoose(openOn(choice.period, e.target.value)); }} />
          {!running && <Button size="sm" variant="ghost" colorScheme="teal" onClick={() => onChoose({ period: choice.period, date: '' })}>Now</Button>}
        </Flex>
      )}
    </Flex>
  );
};

export default PeriodPicker;
