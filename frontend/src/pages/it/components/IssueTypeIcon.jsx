import React from 'react';
import { Flex, Icon, Tooltip } from '@chakra-ui/react';
import { getIssueType } from '../utils/itIssue';

export default function IssueTypeIcon({ task, type, size = 16, withTooltip = true }) {
  const meta = type ? getIssueType({ issueType: type }) : getIssueType(task);
  const box = (
    <Flex
      boxSize={`${size}px`}
      minW={`${size}px`}
      borderRadius="4px"
      bg={meta.color}
      align="center"
      justify="center"
      color="white"
      flexShrink={0}
    >
      <Icon as={meta.icon} boxSize={`${Math.round(size * 0.62)}px`} />
    </Flex>
  );
  if (!withTooltip) return box;
  return (
    <Tooltip label={meta.label} hasArrow openDelay={300}>
      {box}
    </Tooltip>
  );
}
