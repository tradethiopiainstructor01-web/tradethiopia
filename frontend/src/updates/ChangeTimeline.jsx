// "What's new" as a timeline: search as you type, filter by area or by what is
// new since your last visit, and ask the assistant about any change.
import { useMemo, useRef, useState } from 'react';
import {
  Badge, Box, Button, Flex, HStack, Input, InputGroup, InputLeftElement, InputRightElement, Kbd, Text, Tooltip, useColorModeValue,
} from '@chakra-ui/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FiChevronDown, FiMessageCircle, FiSearch, FiStar, FiX } from 'react-icons/fi';
import { AREAS, areaOf } from './changeAreas';

const MotionBox = motion(Box);
const NAVY = '#0B2545';
const GOLD = '#C3922C';
const DAYS_FIRST = 4;

const fmtDay = (d) => {
  const t = d ? new Date(`${d}T12:00:00`) : null;
  if (!t || Number.isNaN(t.getTime())) return d || 'Recently';
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((today - t) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return t.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const escapeRx = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function Highlight({ text, query }) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escapeRx(query)})`, 'ig'));
  return parts.map((p, i) => (i % 2
    ? <Box as="mark" key={i} bg="rgba(195,146,44,0.28)" color="inherit" borderRadius="3px" px="1px">{p}</Box>
    : p));
}

export default function ChangeTimeline({ changes, newSet, canAsk, onAsk, searchRef }) {
  const reduce = useReducedMotion();
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('all');
  const [onlyNew, setOnlyNew] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const localRef = useRef(null);
  const inputRef = searchRef || localRef;

  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.700', 'gray.200');
  const subtle = useColorModeValue('gray.500', 'gray.400');
  const hoverBg = useColorModeValue('#FBF7EE', 'whiteAlpha.100');
  const chipBg = useColorModeValue('white', 'gray.800');

  const items = useMemo(() => changes.map((c) => ({ ...c, area: areaOf(c.text), isNew: Boolean(newSet?.has(c.text)) })), [changes, newSet]);
  const counts = useMemo(() => {
    const m = new Map();
    items.forEach((i) => m.set(i.area.key, (m.get(i.area.key) || 0) + 1));
    return m;
  }, [items]);
  const newCount = items.filter((i) => i.isNew).length;

  const q = query.trim().toLowerCase();
  const shown = items.filter((i) => (area === 'all' || i.area.key === area) && (!onlyNew || i.isNew) && (!q || i.text.toLowerCase().includes(q)));
  const days = [];
  for (const c of shown) {
    const last = days[days.length - 1];
    if (last && last.date === c.date) last.items.push(c);
    else days.push({ date: c.date, items: [c] });
  }
  const filtering = Boolean(q) || area !== 'all' || onlyNew;
  const visibleDays = showAll || filtering ? days : days.slice(0, DAYS_FIRST);

  const chip = (key, label, count, color, active, onClick) => (
    <Button key={key} size="sm" onClick={onClick} variant="outline" borderRadius="full" fontWeight="600" fontSize="12.5px"
      bg={active ? NAVY : chipBg} color={active ? 'white' : body} borderColor={active ? NAVY : border}
      _hover={{ borderColor: active ? NAVY : GOLD, transform: reduce ? undefined : 'translateY(-1px)' }} transition="all .15s"
      leftIcon={color ? <Box w="8px" h="8px" borderRadius="full" bg={color} /> : undefined}
      aria-pressed={active}>
      {label}
      <Box as="span" ml={1.5} opacity={0.7} fontWeight="500">{count}</Box>
    </Button>
  );

  return (
    <Box>
      <Flex align={{ base: 'stretch', md: 'center' }} justify="space-between" gap={4} direction={{ base: 'column', md: 'row' }} mb={4}>
        <Box>
          <Text as="h2" fontSize="22px" fontWeight="700" color={title} fontFamily="Georgia, 'Times New Roman', serif">What&apos;s new</Text>
          <Text fontSize="13px" color={subtle}>Every improvement to the portal, newest first.</Text>
        </Box>
        <InputGroup maxW={{ md: '320px' }} size="md">
          <InputLeftElement pointerEvents="none" color={subtle}><FiSearch /></InputLeftElement>
          <Input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search changes" bg={cardBg}
            borderColor={border} borderRadius="10px" _focus={{ borderColor: GOLD, boxShadow: `0 0 0 1px ${GOLD}` }} aria-label="Search changes" />
          <InputRightElement w="auto" pr={2}>
            {query
              ? <Button size="xs" variant="ghost" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Clear search"><FiX /></Button>
              : <Kbd fontSize="10px" color={subtle}>/</Kbd>}
          </InputRightElement>
        </InputGroup>
      </Flex>

      <Flex gap={2} wrap="wrap" mb={6}>
        {chip('all', 'All', items.length, null, area === 'all' && !onlyNew, () => { setArea('all'); setOnlyNew(false); })}
        {newCount > 0 && (
          <Button size="sm" onClick={() => setOnlyNew((v) => !v)} borderRadius="full" fontWeight="600" fontSize="12.5px" leftIcon={<FiStar />}
            bg={onlyNew ? GOLD : 'rgba(195,146,44,0.12)'} color={onlyNew ? 'white' : '#8A6514'} _hover={{ bg: onlyNew ? '#A97B1F' : 'rgba(195,146,44,0.2)' }}
            aria-pressed={onlyNew}>
            New for you <Box as="span" ml={1.5} opacity={0.8}>{newCount}</Box>
          </Button>
        )}
        {AREAS.filter((a) => counts.get(a.key)).map((a) => chip(a.key, a.label, counts.get(a.key), a.color, area === a.key, () => setArea(area === a.key ? 'all' : a.key)))}
      </Flex>

      {!shown.length && (
        <Box borderWidth="1px" borderStyle="dashed" borderColor={border} borderRadius="12px" p={8} textAlign="center" color={subtle}>
          <Text fontWeight="600">Nothing matches.</Text>
          <Text fontSize="13px" mt={1}>Try another word or area.</Text>
        </Box>
      )}

      <Box position="relative" pl={{ base: 6, md: 8 }}>
        {!!shown.length && <Box position="absolute" left={{ base: '7px', md: '11px' }} top="6px" bottom="6px" w="2px" bg={`linear-gradient(${GOLD}, rgba(195,146,44,0.08))`} borderRadius="full" />}
        <AnimatePresence initial={false}>
          {visibleDays.map((d, di) => (
            <MotionBox key={d.date} layout={!reduce} mb={7}
              initial={reduce ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.45, delay: Math.min(di, 3) * 0.05 }} exit={{ opacity: 0 }}>
              <Box position="relative">
                <Box position="absolute" left={{ base: '-24px', md: '-28px' }} top="4px" w="14px" h="14px" borderRadius="full" bg={cardBg} border={`3px solid ${GOLD}`} />
                <Text fontSize="12px" fontWeight="700" color={subtle} textTransform="uppercase" letterSpacing="0.08em" mb={2.5}>{fmtDay(d.date)}</Text>
              </Box>
              <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="12px" overflow="hidden" boxShadow="0 1px 2px rgba(15,23,42,0.04)">
                {d.items.map((c, i) => (
                  <Flex key={c.text} role="group" align="center" gap={3} px={4} py={3} borderTopWidth={i ? '1px' : 0} borderColor={border}
                    _hover={{ bg: hoverBg }} transition="background .15s" cursor={canAsk ? 'pointer' : 'default'}
                    onClick={canAsk ? () => onAsk(c.text) : undefined}>
                    <Tooltip label={c.area.label} openDelay={300} hasArrow>
                      <Box w="10px" h="10px" borderRadius="full" bg={c.area.color} flexShrink={0} />
                    </Tooltip>
                    <Text flex="1" fontSize="14.5px" color={body} lineHeight="1.5"><Highlight text={c.text} query={query.trim()} /></Text>
                    {c.isNew && <Badge colorScheme="yellow" variant="subtle" fontSize="9.5px" borderRadius="full" px={2} flexShrink={0}>New for you</Badge>}
                    {canAsk && (
                      <Button size="xs" variant="ghost" leftIcon={<FiMessageCircle />} color={GOLD} flexShrink={0}
                        opacity={{ base: 1, md: 0 }} _groupHover={{ opacity: 1 }} _focusVisible={{ opacity: 1 }}
                        onClick={(e) => { e.stopPropagation(); onAsk(c.text); }} aria-label={`Ask the assistant about: ${c.text}`}>
                        Ask
                      </Button>
                    )}
                  </Flex>
                ))}
              </Box>
            </MotionBox>
          ))}
        </AnimatePresence>
      </Box>

      {!filtering && days.length > DAYS_FIRST && (
        <Flex justify="center">
          <Button variant="outline" size="sm" borderRadius="full" rightIcon={<FiChevronDown style={{ transform: showAll ? 'rotate(180deg)' : undefined }} />}
            onClick={() => setShowAll((v) => !v)} borderColor={border}>
            {showAll ? 'Show less' : `Show ${days.length - DAYS_FIRST} more days`}
          </Button>
        </Flex>
      )}
      {canAsk && (
        <HStack justify="center" mt={5} color={subtle} fontSize="12.5px" spacing={1.5}>
          <FiMessageCircle /><Text>Click any change to have the AI assistant explain it.</Text>
        </HStack>
      )}
    </Box>
  );
}
