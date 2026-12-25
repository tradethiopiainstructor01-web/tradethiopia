import React, { useEffect, useRef, useState } from 'react';
import { Badge, Box, Button, Flex, HStack, Icon, IconButton, Tooltip, useColorModeValue } from '@chakra-ui/react';
import { FiChevronLeft, FiChevronRight, FiStar } from 'react-icons/fi';
import { sortSprints } from '../utils/itIssue';

const STATUS_DOT = { planned: 'gray.400', active: 'blue.400', completed: 'green.400' };

/**
 * Sprint picker: sprints scroll horizontally (arrows + faded edges when they
 * overflow); Backlog and All issues stay pinned at the right end.
 */
export default function SprintSelectorBar({
  sprints = [],
  counts = {},
  selectedId,
  onSelect,
  backlogId,
  allId,
  canStar,
  onToggleStar,
  right,
}) {
  const scrollRef = useRef(null);
  const itemRefs = useRef({});
  const [edges, setEdges] = useState({ left: false, right: false });
  const fadeFrom = useColorModeValue('rgba(255,255,255,1)', 'rgba(26,32,44,1)');
  const divider = useColorModeValue('gray.200', 'gray.600');

  const ordered = sortSprints(sprints);

  const updateEdges = () => {
    const el = scrollRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };

  useEffect(() => {
    updateEdges();
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sprints.length]);

  // Keep the selected sprint visible.
  useEffect(() => {
    const node = itemRefs.current[selectedId];
    if (node && scrollRef.current) node.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [selectedId]);

  const scrollBy = (dir) => scrollRef.current?.scrollBy({ left: dir * 260, behavior: 'smooth' });

  // Mouse wheel scrolls the strip sideways.
  const onWheel = (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scrollRef.current) {
      scrollRef.current.scrollLeft += e.deltaY;
    }
  };

  const pill = (id, label, count, extra = {}) => {
    const selected = selectedId === id;
    return (
      <Button
        key={id}
        ref={(node) => { itemRefs.current[id] = node; }}
        size="xs"
        h="28px"
        borderRadius="full"
        variant={selected ? 'solid' : 'ghost'}
        colorScheme={selected ? 'green' : 'gray'}
        onClick={() => onSelect(id)}
        fontWeight="700"
        flexShrink={0}
        pl={extra.pl}
      >
        {extra.prefix}
        {label}
        <Badge ml={1.5} borderRadius="full" fontSize="10px" colorScheme={selected ? 'green' : 'gray'} variant={selected ? 'solid' : 'subtle'} bg={selected ? 'whiteAlpha.400' : undefined}>
          {count || 0}
        </Badge>
      </Button>
    );
  };

  return (
    <Flex align="center" gap={2} w="100%" minW={0}>
      {/* Scrollable sprints */}
      <Box position="relative" flex={1} minW={0}>
        {edges.left && (
          <>
            <Box position="absolute" left={0} top={0} bottom={0} w="48px" bgGradient={`linear(to-r, ${fadeFrom}, transparent)`} zIndex={1} pointerEvents="none" />
            <IconButton aria-label="Scroll sprints left" icon={<FiChevronLeft />} size="xs" borderRadius="full" position="absolute" left={0} top="50%" transform="translateY(-50%)" zIndex={2} boxShadow="md" onClick={() => scrollBy(-1)} />
          </>
        )}
        <HStack
          ref={scrollRef}
          spacing={1}
          overflowX="auto"
          onScroll={updateEdges}
          onWheel={onWheel}
          sx={{ scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}
          py={0.5}
        >
          {ordered.length === 0 && <Box fontSize="xs" color="gray.400" px={2}>No sprints yet</Box>}
          {ordered.map((sprint) => {
            const selected = selectedId === sprint._id;
            const star = (
              <Tooltip label={sprint.starred ? 'Unstar sprint' : (canStar ? 'Star: mark as a team focus' : 'Starred by the team')} openDelay={300}>
                <Box
                  as="span"
                  mr={1.5}
                  display="inline-flex"
                  cursor={canStar ? 'pointer' : 'default'}
                  onClick={(e) => {
                    if (!canStar) return;
                    e.stopPropagation();
                    onToggleStar?.(sprint);
                  }}
                >
                  {sprint.starred || canStar ? (
                    <Icon
                      as={FiStar}
                      boxSize={3}
                      fill={sprint.starred ? (selected ? 'white' : 'yellow.400') : 'none'}
                      color={sprint.starred ? (selected ? 'white' : 'yellow.500') : 'gray.400'}
                      opacity={sprint.starred ? 1 : 0.6}
                      _hover={canStar ? { opacity: 1, color: 'yellow.500' } : undefined}
                    />
                  ) : null}
                </Box>
              </Tooltip>
            );
            return pill(sprint._id, sprint.name, counts[sprint._id], {
              prefix: (
                <>
                  {star}
                  <Box boxSize="6px" borderRadius="full" bg={selected ? 'white' : STATUS_DOT[sprint.status]} mr={1.5} />
                </>
              ),
            });
          })}
        </HStack>
        {edges.right && (
          <>
            <Box position="absolute" right={0} top={0} bottom={0} w="48px" bgGradient={`linear(to-l, ${fadeFrom}, transparent)`} zIndex={1} pointerEvents="none" />
            <IconButton aria-label="Scroll sprints right" icon={<FiChevronRight />} size="xs" borderRadius="full" position="absolute" right={0} top="50%" transform="translateY(-50%)" zIndex={2} boxShadow="md" onClick={() => scrollBy(1)} />
          </>
        )}
      </Box>

      {/* Pinned */}
      <HStack spacing={1} flexShrink={0} pl={2} borderLeft="1px solid" borderColor={divider}>
        {pill(backlogId, 'Backlog', counts[backlogId])}
        {pill(allId, 'All issues', counts[allId])}
      </HStack>
      {right}
    </Flex>
  );
}
