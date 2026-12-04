import React from 'react';

export type PlayerBackdropVariant = 'bidding' | 'sold' | 'unsold' | 'lastSold';
export type PlayerFocalPosition = 'auto' | 'center' | 'top' | 'left';

interface PlayerAuraBackdropProps {
  variant?: PlayerBackdropVariant;
  role?: string;
  compact?: boolean;
  focalPosition?: PlayerFocalPosition;
}

function getGlowGradient(variant: PlayerBackdropVariant, role?: string): string {
  if (variant === 'sold') {
    return 'radial-gradient(circle, rgba(52,211,153,0.26) 0%, rgba(245,215,127,0.12) 48%, transparent 74%)';
  }
  if (variant === 'unsold') {
    return 'radial-gradient(circle, rgba(244,63,94,0.24) 0%, rgba(244,63,94,0.08) 48%, transparent 74%)';
  }
  if (variant === 'lastSold') {
    return 'radial-gradient(circle, rgba(245,215,127,0.22) 0%, rgba(37,99,235,0.14) 48%, transparent 74%)';
  }

  switch (role) {
    case 'All-Rounder':
      return 'radial-gradient(circle, rgba(245,215,127,0.22) 0%, rgba(16,185,129,0.14) 48%, transparent 74%)';
    case 'Wicket-Keeper':
      return 'radial-gradient(circle, rgba(245,215,127,0.22) 0%, rgba(56,189,248,0.14) 48%, transparent 74%)';
    case 'Bowler':
      return 'radial-gradient(circle, rgba(253,224,71,0.22) 0%, rgba(37,99,235,0.16) 48%, transparent 74%)';
    default:
      return 'radial-gradient(circle, rgba(245,215,127,0.24) 0%, rgba(34,82,148,0.18) 48%, transparent 74%)';
  }
}

function getFocalClasses(focalPosition: PlayerFocalPosition): string {
  switch (focalPosition) {
    case 'center':
      return 'top-1/2 left-1/2';
    case 'top':
      return 'top-[28%] left-1/2';
    case 'left':
      return 'top-1/2 left-[24%]';
    case 'auto':
    default:
      return 'top-[25%] left-1/2 md:top-1/2 md:left-[24%]';
  }
}

/**
 * Simple, silky-smooth single-layer breathing spotlight behind focal player cards.
 * Zero conic masks, zero sparks, zero GPU overhead on phones, tablets, laptops, or projectors.
 */
function PlayerAuraBackdropComponent({
  variant = 'bidding',
  role,
  compact = false,
  focalPosition = 'auto'
}: PlayerAuraBackdropProps) {
  const glow = getGlowGradient(variant, role);
  const focalClasses = getFocalClasses(focalPosition);

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
    >
      <div
        className={`animate-soft-glow absolute ${focalClasses} -translate-x-1/2 -translate-y-1/2 ${
          compact ? 'w-60 h-60' : 'w-80 h-80 sm:w-[420px] sm:h-[420px]'
        } rounded-full`}
        style={{ background: glow }}
      />
    </div>
  );
}

export const PlayerAuraBackdrop = React.memo(PlayerAuraBackdropComponent);
export default PlayerAuraBackdrop;
