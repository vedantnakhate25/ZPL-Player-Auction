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
  drift: string;
  gold?: boolean;
}> = [
  { left: '4%', size: 'w-1.5 h-1.5 sm:w-2 sm:h-2', duration: '11s', delay: '-1.5s', drift: '22px', gold: true },
  { left: '11%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '14.5s', delay: '-6s', drift: '-18px' },
  { left: '18%', size: 'w-2 h-2', duration: '12.5s', delay: '-3.5s', drift: '28px', gold: true },
  { left: '25%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '16s', delay: '-9.5s', drift: '-22px' },
  { left: '32%', size: 'w-1.5 h-1.5 sm:w-2 sm:h-2', duration: '12s', delay: '-5s', drift: '18px', gold: true },
  { left: '39%', size: 'w-1 h-1', duration: '15s', delay: '-2s', drift: '-16px' },
  { left: '46%', size: 'w-2 h-2', duration: '13.5s', delay: '-8s', drift: '26px', gold: true },
  { left: '53%', size: 'w-1.5 h-1.5', duration: '11.5s', delay: '-4.2s', drift: '-20px' },
  { left: '60%', size: 'w-1.5 h-1.5 sm:w-2 sm:h-2', duration: '14s', delay: '-10.5s', drift: '20px', gold: true },
  { left: '67%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '15.5s', delay: '-2.8s', drift: '-24px' },
  { left: '74%', size: 'w-2 h-2', duration: '12.8s', delay: '-7.2s', drift: '22px', gold: true },
  { left: '81%', size: 'w-1 h-1 sm:w-1.5 sm:h-1.5', duration: '14.2s', delay: '-1s', drift: '-18px' },
  { left: '88%', size: 'w-2 h-2', duration: '13s', delay: '-6.5s', drift: '24px', gold: true },
  { left: '95%', size: 'w-1.5 h-1.5', duration: '12.2s', delay: '-9s', drift: '-20px' }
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
            'radial-gradient(ellipse 95% 70% at 50% 8%, rgba(25, 55, 98, 0.65) 0%, rgba(8, 16, 30, 0.92) 56%, #060c16 100%)'
        }}
      />

      {/* 2. Drifting Volumetric Floodlight Orbs (Responsive vmax sizing so mobile portrait, tablet, laptop & projector all stay vivid) */}
      <div
        className="animate-arena-drift-a absolute -top-[18%] -left-[18%] w-[85vmax] h-[85vmax] max-w-[920px] max-h-[920px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(245,215,127,0.24) 0%, rgba(34,66,112,0.32) 40%, rgba(6,12,22,0) 72%)'
            : 'radial-gradient(circle, rgba(245,215,127,0.18) 0%, rgba(25,49,85,0.26) 40%, rgba(6,12,22,0) 72%)'
        }}
      />
      <div
        className="animate-arena-drift-b absolute -bottom-[22%] -right-[16%] w-[88vmax] h-[88vmax] max-w-[960px] max-h-[960px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(212,175,55,0.22) 0%, rgba(29,78,137,0.34) 42%, rgba(6,12,22,0) 72%)'
            : 'radial-gradient(circle, rgba(212,175,55,0.16) 0%, rgba(25,49,85,0.26) 42%, rgba(6,12,22,0) 72%)'
        }}
      />
      <div
        className="animate-arena-drift-c absolute top-[32%] left-[22%] w-[64vmax] h-[64vmax] max-w-[740px] max-h-[740px] rounded-full"
        style={{
          background: isLive
            ? 'radial-gradient(circle, rgba(56,130,224,0.20) 0%, rgba(245,215,127,0.12) 42%, rgba(6,12,22,0) 72%)'
            : 'radial-gradient(circle, rgba(56,130,224,0.14) 0%, rgba(245,215,127,0.08) 42%, rgba(6,12,22,0) 72%)'
        }}
      />

      {/* 3. Sweeping Stadium Floodlight Search Beams (Visible across mobile portrait, tablet, laptop & projector) */}
      <div
        className="animate-stadium-beam-left absolute -top-[10%] -left-[8%] sm:left-[2%] w-[65vw] sm:w-[46vw] max-w-[600px] h-[130dvh]"
        style={{
          background: isLive
            ? 'linear-gradient(180deg, rgba(245,215,127,0.26) 0%, rgba(56,116,195,0.14) 44%, rgba(6,12,22,0) 86%)'
            : 'linear-gradient(180deg, rgba(245,215,127,0.18) 0%, rgba(56,116,195,0.10) 44%, rgba(6,12,22,0) 86%)',
          clipPath: 'polygon(34% 0%, 66% 0%, 100% 100%, 0% 100%)'
        }}
      />
      <div
        className="animate-stadium-beam-right absolute -top-[10%] -right-[8%] sm:right-[2%] w-[65vw] sm:w-[46vw] max-w-[600px] h-[130dvh]"
        style={{
          background: isLive
            ? 'linear-gradient(180deg, rgba(255,244,194,0.24) 0%, rgba(34,66,112,0.16) 44%, rgba(6,12,22,0) 86%)'
            : 'linear-gradient(180deg, rgba(255,244,194,0.16) 0%, rgba(34,66,112,0.11) 44%, rgba(6,12,22,0) 86%)',
          clipPath: 'polygon(34% 0%, 66% 0%, 100% 100%, 0% 100%)'
        }}
      />
      <div
        className="animate-stadium-beam-center absolute -top-[8%] left-1/2 w-[55vw] sm:w-[38vw] max-w-[520px] h-[105dvh]"
        style={{
          background: isLive
            ? 'linear-gradient(180deg, rgba(255,244,194,0.18) 0%, rgba(245,215,127,0.08) 42%, rgba(6,12,22,0) 82%)'
            : 'linear-gradient(180deg, rgba(255,244,194,0.12) 0%, rgba(245,215,127,0.05) 42%, rgba(6,12,22,0) 82%)',
          clipPath: 'polygon(40% 0%, 60% 0%, 100% 100%, 0% 100%)'
        }}
      />

      {/* 4. Continuous Diagonal Broadcast Light Wave */}
      <div
        className="animate-arena-ribbon absolute top-[18%] -inset-x-[35%] h-[36dvh] min-h-[200px]"
        style={{
          background: isLive
            ? 'linear-gradient(90deg, transparent 0%, rgba(245,215,127,0.11) 35%, rgba(96,165,250,0.14) 55%, rgba(245,215,127,0.10) 72%, transparent 100%)'
            : 'linear-gradient(90deg, transparent 0%, rgba(245,215,127,0.08) 38%, rgba(96,165,250,0.10) 58%, transparent 100%)'
        }}
      />

      {/* 5. Animated Architectural Broadcast Grid Shimmer */}
      <div
        className="animate-grid-pulse absolute -inset-4"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(245,215,127,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(245,215,127,0.28) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse 88% 80% at 50% 45%, #000 12%, transparent 82%)'
        }}
      />

      {/* 6. Continuous Rising Stadium Light Motes */}
      <div className="absolute inset-0 overflow-hidden">
        {FLOATING_EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className={`animate-ember-rise absolute bottom-0 rounded-full ${ember.size} ${
              ember.gold
                ? 'bg-[#fff0a8] shadow-[0_0_12px_rgba(245,215,127,0.95)]'
                : 'bg-[#8ec5ff] shadow-[0_0_10px_rgba(125,180,255,0.85)]'
            }`}
            style={
              {
                left: ember.left,
                '--ember-duration': ember.duration,
                '--ember-delay': ember.delay,
                '--ember-drift': ember.drift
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
