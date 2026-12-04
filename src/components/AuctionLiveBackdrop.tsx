import React from 'react';

interface AuctionLiveBackdropProps {
  intensity?: 'ambient' | 'live';
  fixed?: boolean;
}

/**
 * Lightweight, zero-lag stadium background with gentle ambient breathing glows.
 * Uses only pure opacity transitions on two small radial gradients so mobile phones,
 * tablets, laptops, desktops, and projectors all maintain smooth 60fps.
 */
function AuctionLiveBackdropComponent({
  intensity = 'live',
  fixed = true
}: AuctionLiveBackdropProps) {
  const isLive = intensity === 'live';

  return (
    <div
      aria-hidden="true"
      className={`${
        fixed ? 'fixed' : 'absolute'
      } inset-0 overflow-hidden pointer-events-none select-none z-0`}
    >
      {/* Static Midnight-Navy Stadium Vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 65% at 50% 0%, rgba(24, 52, 94, 0.55) 0%, rgba(8, 16, 30, 0.92) 58%, #060c16 100%)'
        }}
      />

      {/* Gentle Breathing Top-Left Gold Ambient Glow */}
      <div
        className="animate-soft-glow absolute -top-24 -left-24 w-[65vw] max-w-[520px] h-[65vw] max-h-[520px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(245,215,127,0.16) 0%, rgba(25,49,85,0.14) 45%, transparent 72%)'
            : 'radial-gradient(circle, rgba(245,215,127,0.11) 0%, rgba(25,49,85,0.10) 45%, transparent 72%)'
        }}
      />

      {/* Gentle Breathing Bottom-Right Royal Blue & Gold Ambient Glow */}
      <div
        className="animate-soft-glow-slow absolute -bottom-24 -right-24 w-[65vw] max-w-[540px] h-[65vw] max-h-[540px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(37,99,235,0.18) 0%, rgba(245,215,127,0.08) 45%, transparent 72%)'
            : 'radial-gradient(circle, rgba(37,99,235,0.12) 0%, rgba(245,215,127,0.05) 45%, transparent 72%)'
        }}
      />
    </div>
  );
}

export const AuctionLiveBackdrop = React.memo(AuctionLiveBackdropComponent);
export default AuctionLiveBackdrop;
