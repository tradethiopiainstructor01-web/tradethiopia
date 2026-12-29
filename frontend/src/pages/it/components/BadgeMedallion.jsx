import React from 'react';
import { BADGE_LOOK, LOCKED, STAR_PATH, TIER_RING } from '../utils/itBadges';

/**
 * A badge drawn as a medallion. Earned badges are hexagons ringed in their
 * tier's metal; hand-given badges are round gold medals with a ribbon.
 */
export default function BadgeMedallion({ badgeId, tier = 'gold', awarded = false, locked = false, size = 72, label }) {
  const look = BADGE_LOOK[badgeId] || { color: '#4a5551', icon: '' };
  const color = locked ? LOCKED.color : look.color;
  const name = label || badgeId;

  if (awarded) {
    const ring = locked ? LOCKED.ring : TIER_RING.gold;
    const ribbon = locked ? LOCKED.ring : look.ribbon || '#1b4332';
    return (
      <svg width={size} height={size * 1.1} viewBox="0 0 120 132" role="img" aria-label={name} style={{ flexShrink: 0 }}>
        <polygon points="40,96 30,130 46,122 54,132 60,104" fill={ribbon} />
        <polygon points="80,96 90,130 74,122 66,132 60,104" fill={ribbon} />
        <circle cx="60" cy="58" r="54" fill={ring} />
        <circle cx="60" cy="58" r="47" fill={color} />
        <path d="M13 58 A47 47 0 0 1 107 58 Z" fill="#ffffff" fillOpacity="0.12" />
        <circle cx="60" cy="58" r="41" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="2 4" />
        <path d={look.icon} fill="#ffffff" fillRule="evenodd" transform="translate(0 -2)" />
      </svg>
    );
  }

  const ring = locked ? LOCKED.ring : TIER_RING[tier] || TIER_RING.gold;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name} style={{ flexShrink: 0 }}>
      <polygon points="60,4 108,32 108,88 60,116 12,88 12,32" fill={ring} />
      <polygon points="60,13 100,36 100,84 60,107 20,84 20,36" fill={color} />
      <polygon points="60,13 100,36 100,52 20,52 20,36" fill="#ffffff" fillOpacity="0.12" />
      <polygon points="60,19 95,39 95,81 60,101 25,81 25,39" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d={look.icon} fill="#ffffff" fillRule="evenodd" fillOpacity={locked ? 0.8 : 1} />
    </svg>
  );
}

export function StarIcon({ size = 16, filled = true }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={STAR_PATH} fill={filled ? TIER_RING.gold : 'none'} stroke={TIER_RING.gold} strokeWidth={filled ? 0 : 8} />
    </svg>
  );
}
