import React from 'react';

interface AuctionLiveBackdropProps {
  intensity?: 'ambient' | 'live';
  fixed?: boolean;
}

const FLOATING_EMBERS: Array<{
  left: string;
  size: string;
  duration: string;
  delay: string;
  gold?: boolean;
}> = [
  { left: '6%', size: 'w-1.5 h-1.5', duration: '13s', delay: '-2s', gold: true },
  { left: '14%', size: 'w-1 h-1', duration: '17s', delay: '-7s' },
  { left: '22%', size: 'w-2 h-2', duration: '15s', delay: '-4s', gold: true },
  { left: '31%', size: 'w-1 h-1', duration: '19s', delay: '-11s' },
  { left: '39%', size: 'w-1.5 h-1.5', duration: '14s', delay: '-6s', gold: true },
  { left: '48%', size: 'w-1 h-1', duration: '16s', delay: '-1s' },
  { left: '56%', size: 'w-2 h-2', duration: '18s', delay: '-9s', gold: true },
  { left: '64%', size: 'w-1 h-1', duration: '13.5s', delay: '-5s' },
  { left: '72%', size: 'w-1.5 h-1.5', duration: '16.5s', delay: '-12s', gold: true },
  { left: '81%', size: 'w-1 h-1', duration: '15s', delay: '-3s' },
  { left: '88%', size: 'w-2 h-2', duration: '17.5s', delay: '-8s', gold: true },
  { left: '94%', size: 'w-1.5 h-1.5', duration: '14.5s', delay: '-10s' }
];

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
      {/* 1. Deep Midnight Stadium Base Vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 65% at 50% 10%, rgba(22, 47, 84, 0.55) 0%, rgba(8, 16, 30, 0.92) 55%, #060c16 100%)'
        }}
      />

      {/* 2. Drifting Atmospheric Floodlight Orbs */}
      <div
        className="animate-arena-drift-a absolute -top-[18%] -left-[12%] w-[62vw] h-[62vw] max-w-[780px] max-h-[780px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(245,215,127,0.16) 0%, rgba(34,66,112,0.22) 38%, rgba(6,12,22,0) 72%)'
            : 'radial-gradient(circle, rgba(245,215,127,0.11) 0%, rgba(25,49,85,0.18) 40%, rgba(6,12,22,0) 72%)'
        }}
      />
      <div
        className="animate-arena-drift-b absolute -bottom-[22%] -right-[10%] w-[66vw] h-[66vw] max-w-[820px] max-h-[820px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(212,175,55,0.14) 0%, rgba(25,49,85,0.24) 42%, rgba(6,12,22,0) 72%)'
            : 'radial-gradient(circle, rgba(212,175,55,0.09) 0%, rgba(19,36,63,0.18) 42%, rgba(6,12,22,0) 72%)'
        }}
      />

      {/* 3. Sweeping Stadium Floodlight Search Beams */}
      <div
        className="animate-stadium-beam-left absolute -top-[12%] left-[4%] w-[42vw] max-w-[520px] h-[125vh]"
        style={{
          background: isLive
            ? 'linear-gradient(180deg, rgba(245,215,127,0.16) 0%, rgba(56,116,195,0.09) 42%, rgba(6,12,22,0) 85%)'
            : 'linear-gradient(180deg, rgba(245,215,127,0.1) 0%, rgba(56,116,195,0.06) 42%, rgba(6,12,22,0) 85%)',
          clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)'
        }}
      />
      <div
        className="animate-stadium-beam-right absolute -top-[12%] right-[4%] w-[42vw] max-w-[520px] h-[125vh]"
        style={{
          background: isLive
            ? 'linear-gradient(180deg, rgba(255,244,194,0.14) 0%, rgba(34,66,112,0.1) 42%, rgba(6,12,22,0) 85%)'
            : 'linear-gradient(180deg, rgba(255,244,194,0.09) 0%, rgba(34,66,112,0.06) 42%, rgba(6,12,22,0) 85%)',
          clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)'
        }}
      />

      {/* 4. Subtle Architectural Broadcast Grid + Moving Sheen */}
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(245,215,127,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(245,215,127,0.28) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          maskImage: 'radial-gradient(ellipse 85% 75% at 50% 45%, #000 10%, transparent 80%)'
        }}
      />

      {/* 5. Continuous Rising Stadium Light Motes */}
      <div className="absolute inset-0 overflow-hidden">
        {FLOATING_EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className={`animate-ember-rise absolute bottom-0 rounded-full ${ember.size} ${
              ember.gold
                ? 'bg-[#f5d77f] shadow-[0_0_10px_rgba(245,215,127,0.85)]'
                : 'bg-[#7db4ff] shadow-[0_0_8px_rgba(125,180,255,0.75)]'
            }`}
            style={
              {
                left: ember.left,
                '--ember-duration': ember.duration,
                '--ember-delay': ember.delay
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}

export const AuctionLiveBackdrop = React.memo(AuctionLiveBackdropComponent);
export default AuctionLiveBackdrop;
