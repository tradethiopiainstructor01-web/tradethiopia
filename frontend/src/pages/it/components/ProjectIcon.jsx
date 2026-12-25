import React from 'react';
import { Flex, Text } from '@chakra-ui/react';

// Coloured square with the project key — the project's "avatar".
export default function ProjectIcon({ project = {}, size = 32, ...rest }) {
  const label = (project.key || project.name || '?').slice(0, size >= 40 ? 4 : 3);
  return (
    <Flex
      boxSize={`${size}px`}
      minW={`${size}px`}
      borderRadius="lg"
      bg={project.color || '#2d6a4f'}
      color="white"
      align="center"
      justify="center"
      fontWeight="800"
      boxShadow="sm"
      {...rest}
    >
      <Text fontSize={`${Math.max(9, Math.round(size * 0.3))}px`} letterSpacing="0.02em" lineHeight={1}>
        {label.toUpperCase()}
      </Text>
    </Flex>
  );
}
