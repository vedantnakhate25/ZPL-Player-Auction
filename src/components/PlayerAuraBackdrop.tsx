import React from 'react';

export type PlayerBackdropVariant = 'bidding' | 'sold' | 'unsold' | 'lastSold';

interface PlayerAuraBackdropProps {
  variant?: PlayerBackdropVariant;
  role?: string;
  compact?: boolean;
}

const SPARKS = [
  { left: '12%', bottom: '10%', size: 'w-1.5 h-1.5', duration: '4.6s', delay: '-0.5s' },
  { left: '26%', bottom: '6%', size: 'w-1 h-1', duration: '5.8s', delay: '-2.1s' },
  { left: '41%', bottom: '12%', size: 'w-1.5 h-1.5', duration: '5.1s', delay: '-3.4s' },
  { left: '58%', bottom: '8%', size: 'w-1 h-1', duration: '6.2s', delay: '-1.3s' },
  { left: '74%', bottom: '10%', size: 'w-1.5 h-1.5', duration: '4.9s', delay: '-2.8s' },
  { left: '88%', bottom: '6%', size: 'w-1 h-1', duration: '5.5s', delay: '-4.0s' }
];

function getAccentPalette(variant: PlayerBackdropVariant, role?: string) {
  if (variant === 'sold') {
    return {
      primary: 'rgba(52, 211, 153, 0.24)',
      secondary: 'rgba(245, 215, 127, 0.20)',
      sheen: 'rgba(52, 211, 153, 0.16)',
      sparkClass: 'bg-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
      rayColor: 'rgba(52, 211, 153, 0.14)'
    };
  }
  if (variant === 'unsold') {
    return {
      primary: 'rgba(244, 63, 94, 0.22)',
      secondary: 'rgba(245, 215, 127, 0.10)',
      sheen: 'rgba(244, 63, 94, 0.14)',
      sparkClass: 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.85)]',
      rayColor: 'rgba(244, 63, 94, 0.12)'
    };
  }
  if (variant === 'lastSold') {
    return {
      primary: 'rgba(245, 215, 127, 0.20)',
      secondary: 'rgba(34, 66, 112, 0.28)',
      sheen: 'rgba(255, 244, 194, 0.14)',
      sparkClass: 'bg-[#f5d77f] shadow-[0_0_8px_rgba(245,215,127,0.85)]',
      rayColor: 'rgba(245, 215, 127, 0.12)'
    };
  }

  // Bidding state — subtle role-tuned stadium highlight while preserving navy + champagne gold identity
  switch (role) {
    case 'All-Rounder':
      return {
        primary: 'rgba(245, 215, 127, 0.22)',
        secondary: 'rgba(16, 185, 129, 0.16)',
        sheen: 'rgba(255, 244, 194, 0.16)',
        sparkClass: 'bg-[#f5d77f] shadow-[0_0_8px_rgba(245,215,127,0.9)]',
        rayColor: 'rgba(245, 215, 127, 0.13)'
      };
    case 'Wicket-Keeper':
      return {
        primary: 'rgba(245, 215, 127, 0.22)',
        secondary: 'rgba(56, 189, 248, 0.18)',
        sheen: 'rgba(255, 244, 194, 0.16)',
        sparkClass: 'bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)]',
        rayColor: 'rgba(245, 215, 127, 0.13)'
      };
    case 'Bowler':
      return {
        primary: 'rgba(253, 224, 71, 0.22)',
        secondary: 'rgba(37, 99, 235, 0.20)',
        sheen: 'rgba(253, 224, 71, 0.16)',
        sparkClass: 'bg-[#fde047] shadow-[0_0_8px_rgba(253,224,71,0.9)]',
        rayColor: 'rgba(253, 224, 71, 0.13)'
      };
    default:
      return {
        primary: 'rgba(245, 215, 127, 0.24)',
        secondary: 'rgba(34, 66, 112, 0.26)',
        sheen: 'rgba(255, 244, 194, 0.16)',
        sparkClass: 'bg-[#f5d77f] shadow-[0_0_8px_rgba(245,215,127,0.9)]',
        rayColor: 'rgba(245, 215, 127, 0.14)'
      };
  }
}

function PlayerAuraBackdropComponent({
  variant = 'bidding',
  role,
  compact = false
}: PlayerAuraBackdropProps) {
  const palette = getAccentPalette(variant, role);
  const sparksToRender = compact ? SPARKS.slice(0, 4) : SPARKS;

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
    >
      {/* 1. Breathing Stadium Spotlight behind Player Card */}
      <div
        className="animate-player-spotlight absolute -inset-[18%] rounded-full"
        style={{
          background: `radial-gradient(ellipse 68% 62% at 28% 50%, ${palette.primary} 0%, ${palette.secondary} 45%, rgba(6,12,22,0) 76%)`
        }}
      />

      {/* 2. Slow Rotating Broadcast Sunburst Rays */}
      <div
        className="animate-player-halo-spin-slow absolute top-1/2 left-[24%] -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] opacity-65"
        style={{
          background: `repeating-conic-gradient(from 0deg, ${palette.rayColor} 0deg 8deg, transparent 8deg 30deg)`,
          maskImage: 'radial-gradient(circle, #000 0%, transparent 66%)'
        }}
      />

      {/* 3. Subtle Animated Horizon Light Ribbon */}
      <div
        className="animate-player-wave absolute -bottom-12 -inset-x-[25%] h-28 opacity-55"
        style={{
          background: `radial-gradient(ellipse 55% 65% at 50% 100%, ${palette.primary} 0%, rgba(6,12,22,0) 72%)`
        }}
      />

      {/* 4. Continuous Diagonal Metallic Broadcast Sheen Sweep */}
      <div
        className="animate-player-sheen absolute inset-y-0 -left-1/3 w-1/2"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${palette.sheen} 50%, transparent 100%)`
        }}
      />

      {/* 5. Rising Gold / Status Sparks */}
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
