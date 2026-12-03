import React from 'react';

export type PlayerBackdropVariant = 'bidding' | 'sold' | 'unsold' | 'lastSold';
export type PlayerFocalPosition = 'auto' | 'center' | 'top' | 'left';

interface PlayerAuraBackdropProps {
  variant?: PlayerBackdropVariant;
  role?: string;
  compact?: boolean;
  focalPosition?: PlayerFocalPosition;
}

const SPARKS = [
  { left: '8%', bottom: '8%', size: 'w-1.5 h-1.5', duration: '4.1s', delay: '-0.4s' },
  { left: '20%', bottom: '5%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '5.2s', delay: '-1.9s' },
  { left: '33%', bottom: '11%', size: 'w-1.5 h-1.5', duration: '4.6s', delay: '-3.1s' },
  { left: '47%', bottom: '7%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '5.6s', delay: '-1.1s' },
  { left: '61%', bottom: '10%', size: 'w-1.5 h-1.5', duration: '4.4s', delay: '-2.6s' },
  { left: '75%', bottom: '6%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '5.0s', delay: '-3.8s' },
  { left: '88%', bottom: '9%', size: 'w-1.5 h-1.5', duration: '4.7s', delay: '-1.5s' },
  { left: '94%', bottom: '5%', size: 'w-1 h-1', duration: '5.4s', delay: '-2.2s' }
];

function getAccentPalette(variant: PlayerBackdropVariant, role?: string) {
  if (variant === 'sold') {
    return {
      primary: 'rgba(52, 211, 153, 0.34)',
      secondary: 'rgba(245, 215, 127, 0.28)',
      ring: 'rgba(52, 211, 153, 0.42)',
      sheen: 'rgba(110, 231, 183, 0.22)',
      sparkClass: 'bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.95)]',
      rayColor: 'rgba(52, 211, 153, 0.20)',
      counterRayColor: 'rgba(245, 215, 127, 0.14)'
    };
  }
  if (variant === 'unsold') {
    return {
      primary: 'rgba(244, 63, 94, 0.32)',
      secondary: 'rgba(245, 215, 127, 0.14)',
      ring: 'rgba(244, 63, 94, 0.38)',
      sheen: 'rgba(251, 113, 133, 0.20)',
      sparkClass: 'bg-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.95)]',
      rayColor: 'rgba(244, 63, 94, 0.18)',
      counterRayColor: 'rgba(251, 113, 133, 0.12)'
    };
  }
  if (variant === 'lastSold') {
    return {
      primary: 'rgba(245, 215, 127, 0.28)',
      secondary: 'rgba(37, 99, 235, 0.26)',
      ring: 'rgba(245, 215, 127, 0.36)',
      sheen: 'rgba(255, 244, 194, 0.20)',
      sparkClass: 'bg-[#fff0a8] shadow-[0_0_10px_rgba(245,215,127,0.95)]',
      rayColor: 'rgba(245, 215, 127, 0.18)',
      counterRayColor: 'rgba(96, 165, 250, 0.12)'
    };
  }

  switch (role) {
    case 'All-Rounder':
      return {
        primary: 'rgba(245, 215, 127, 0.32)',
        secondary: 'rgba(16, 185, 129, 0.24)',
        ring: 'rgba(52, 211, 153, 0.34)',
        sheen: 'rgba(255, 244, 194, 0.22)',
        sparkClass: 'bg-[#fff0a8] shadow-[0_0_10px_rgba(245,215,127,0.95)]',
        rayColor: 'rgba(245, 215, 127, 0.18)',
        counterRayColor: 'rgba(52, 211, 153, 0.14)'
      };
    case 'Wicket-Keeper':
      return {
        primary: 'rgba(245, 215, 127, 0.30)',
        secondary: 'rgba(56, 189, 248, 0.26)',
        ring: 'rgba(56, 189, 248, 0.36)',
        sheen: 'rgba(224, 242, 254, 0.20)',
        sparkClass: 'bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.95)]',
        rayColor: 'rgba(245, 215, 127, 0.18)',
        counterRayColor: 'rgba(56, 189, 248, 0.14)'
      };
    case 'Bowler':
      return {
        primary: 'rgba(253, 224, 71, 0.30)',
        secondary: 'rgba(37, 99, 235, 0.28)',
        ring: 'rgba(253, 224, 71, 0.38)',
        sheen: 'rgba(254, 240, 138, 0.22)',
        sparkClass: 'bg-[#fde047] shadow-[0_0_10px_rgba(253,224,71,0.95)]',
        rayColor: 'rgba(253, 224, 71, 0.19)',
        counterRayColor: 'rgba(59, 130, 246, 0.14)'
      };
    default:
      return {
        primary: 'rgba(245, 215, 127, 0.32)',
        secondary: 'rgba(34, 82, 148, 0.30)',
        ring: 'rgba(245, 215, 127, 0.38)',
        sheen: 'rgba(255, 244, 194, 0.22)',
        sparkClass: 'bg-[#fff0a8] shadow-[0_0_10px_rgba(245,215,127,0.95)]',
        rayColor: 'rgba(245, 215, 127, 0.19)',
        counterRayColor: 'rgba(96, 165, 250, 0.13)'
      };
  }
}

function getFocalClasses(focalPosition: PlayerFocalPosition): string {
  switch (focalPosition) {
    case 'center':
      return 'top-1/2 left-1/2';
    case 'top':
      return 'top-[28%] left-1/2';
    case 'left':
      return 'top-1/2 left-[22%]';
    case 'auto':
    default:
      // Mobile stacks portrait near top-center; tablet/laptop/projector places portrait on left
      return 'top-[24%] left-1/2 md:top-1/2 md:left-[22%]';
  }
}

function PlayerAuraBackdropComponent({
  variant = 'bidding',
  role,
  compact = false,
  focalPosition = 'auto'
}: PlayerAuraBackdropProps) {
  const palette = getAccentPalette(variant, role);
  const sparksToRender = compact ? SPARKS.slice(0, 5) : SPARKS;
  const focalClasses = getFocalClasses(focalPosition);

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
    >
      {/* 1. Breathing Stadium Spotlight Centered on Player Photo (Adapts to mobile portrait & desktop landscape) */}
      <div
        className={`animate-player-spotlight absolute ${focalClasses} -translate-x-1/2 -translate-y-1/2 ${
          compact ? 'w-[340px] h-[340px]' : 'w-[560px] h-[560px] sm:w-[680px] sm:h-[680px]'
        } rounded-full`}
        style={{
          background: `radial-gradient(circle, ${palette.primary} 0%, ${palette.secondary} 44%, rgba(6,12,22,0) 74%)`
        }}
      />

      {/* 2. Primary Continuously Rotating Broadcast Sunburst Rays */}
      <div
        className={`animate-player-halo-spin-slow absolute ${focalClasses} -translate-x-1/2 -translate-y-1/2 ${
          compact ? 'w-[360px] h-[360px]' : 'w-[560px] h-[560px] sm:w-[680px] sm:h-[680px]'
        } opacity-80`}
        style={{
          background: `repeating-conic-gradient(from 0deg, ${palette.rayColor} 0deg 9deg, transparent 9deg 30deg)`,
          maskImage: 'radial-gradient(circle, #000 0%, transparent 66%)'
        }}
      />

      {/* 3. Counter-Rotating Secondary Ray Field for Continuous Live Broadcast Depth */}
      {!compact && (
        <div
          className={`animate-player-halo-spin-reverse absolute ${focalClasses} -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[640px] sm:h-[640px] opacity-65`}
          style={{
            background: `repeating-conic-gradient(from 15deg, ${palette.counterRayColor} 0deg 6deg, transparent 6deg 36deg)`,
            maskImage: 'radial-gradient(circle, #000 10%, transparent 64%)'
          }}
        />
      )}

      {/* 4. Subtle Breathing Stadium Orbital Ring */}
      <div
        className={`animate-player-ring-pulse absolute ${focalClasses} -translate-x-1/2 -translate-y-1/2 ${
          compact ? 'w-44 h-44' : 'w-60 h-60 sm:w-80 sm:h-80'
        } rounded-full`}
        style={{
          border: `1.5px solid ${palette.ring}`,
          boxShadow: `0 0 28px ${palette.primary}`
        }}
      />

      {/* 5. Continuous Sliding Horizon Light Ribbon */}
      <div
        className="animate-player-wave absolute -bottom-10 -inset-x-[28%] h-28 opacity-75"
        style={{
          background: `radial-gradient(ellipse 56% 70% at 50% 100%, ${palette.primary} 0%, rgba(6,12,22,0) 74%)`
        }}
      />

      {/* 6. Continuous Diagonal Metallic Broadcast Sheen Sweep */}
      <div
        className="animate-player-sheen absolute inset-y-0 -left-1/3 w-1/2"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${palette.sheen} 50%, transparent 100%)`
        }}
      />

      {/* 7. Continuous Rising Gold / Role / Status Sparks */}
      {sparksToRender.map((spark, idx) => (
        <span
          key={idx}
          className={`animate-player-spark absolute rounded-full ${spark.size} ${palette.sparkClass}`}
          style={
            {
              left: spark.left,
              bottom: spark.bottom,
              '--spark-duration': spark.duration,
              '--spark-delay': spark.delay
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export const PlayerAuraBackdrop = React.memo(PlayerAuraBackdropComponent);
export default PlayerAuraBackdrop;
