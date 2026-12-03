import React from 'react';
import { ZPLAuctionStageEmblem } from './ZPLAuctionStageEmblem';
import { Shield } from 'lucide-react';
import { PlayerAuraBackdrop } from './PlayerAuraBackdrop';
import type { Auction } from '../types/auction';

interface ZPLAuctionStageHeroProps {
  auctions: Auction[];
  onSelectAuction?: (auctionId: string) => void;
  onNavigateAdmin: () => void;
}

export function ZPLAuctionStageHero({
  auctions,
  onSelectAuction,
  onNavigateAdmin,
}: ZPLAuctionStageHeroProps) {
  const activeAuction =
    auctions.find((a) => a.status === 'live') ||
    auctions.find((a) => a.status === 'paused') ||
    auctions[0];

  return (
    <section
      className="relative w-full rounded-3xl overflow-hidden border border-[#f5d77f]/30 text-white shadow-2xl"
      style={{
        background:
          'radial-gradient(ellipse 80% 55% at 50% 28%, rgba(22,47,84,0.75) 0%, rgba(10,21,38,0.92) 58%, rgba(6,12,22,0.94) 100%)'
      }}
    >
      {/* Continuous Live Stage Spotlight & Rays */}
      <PlayerAuraBackdrop variant="lastSold" focalPosition="center" />
      {/* CLEAN TOP BAR */}
      <div className="relative z-20 px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-3 border-b border-[#f5d77f]/15">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#060c16] border border-[#f5d77f]/55 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
              alt="ZPL Official Crest"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="text-xs sm:text-sm md:text-base font-black text-white tracking-wider uppercase truncate">
            Zep Premier League
          </span>
        </div>

        <button
          onClick={onNavigateAdmin}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-[#0d1c31] hover:bg-[#142b4d] border border-[#f5d77f]/40 text-xs font-bold text-[#f5d77f] hover:text-[#fff6c7] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Shield className="w-3.5 h-3.5 text-[#f5d77f]" />
          <span>Admin Desk</span>
        </button>
      </div>

      {/* MAIN STAGE CENTERPIECE */}
      <div className="relative px-4 sm:px-6 lg:px-8 pt-5 pb-8 sm:pt-6 sm:pb-10 lg:pb-12 flex flex-col items-center justify-center text-center">
        <div
          onClick={() => activeAuction && onSelectAuction && onSelectAuction(activeAuction.id)}
          className={`relative my-1.5 sm:my-2 w-full max-w-[210px] sm:max-w-[270px] md:max-w-[320px] lg:max-w-[360px] mx-auto ${activeAuction ? 'cursor-pointer' : ''}`}
        >
          <ZPLAuctionStageEmblem size={360} />
        </div>

        <div className="relative z-20 mt-3 sm:mt-4 max-w-2xl w-full space-y-2.5 sm:space-y-3">
          <h1
            onClick={() => activeAuction && onSelectAuction && onSelectAuction(activeAuction.id)}
            className={`text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-[#fff4c2] to-[#f5d77f] tracking-tight leading-tight text-balance ${
              activeAuction ? 'cursor-pointer' : ''
            }`}
          >
            ZPL 2027 Player Auction
          </h1>
          <p className="text-xs sm:text-sm text-[#c5d3e8] font-medium max-w-md mx-auto">
            Live real-time franchise bidding, instant purse tracking, and official squad rosters.
          </p>
        </div>
      </div>
    </section>
  );
}

export default ZPLAuctionStageHero;
