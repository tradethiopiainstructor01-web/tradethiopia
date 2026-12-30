import React from 'react';
import { Badge, Tooltip } from '@chakra-ui/react';
import { getSpecialty } from '../utils/itSpecialties';

// Small "💻 Backend Developer" pill; the tooltip gives the description.
export default function SpecialtyBadge({ user, size = 'sm' }) {
  const spec = getSpecialty(user?.itSpecialty);
  if (!spec) return null;
  const note = user?.itSpecialtyNote;
  return (
    <Tooltip label={note ? `${spec.description} · ${note}` : spec.description} hasArrow openDelay={200}>
      <Badge
        colorScheme={spec.color}
        variant="subtle"
        borderRadius="full"
        px={2}
        fontSize={size === 'xs' ? '9px' : '10px'}
        textTransform="none"
        fontWeight="700"
        whiteSpace="nowrap"
      >
        {spec.emoji} {spec.label}
      </Badge>
    </Tooltip>
  );
}
