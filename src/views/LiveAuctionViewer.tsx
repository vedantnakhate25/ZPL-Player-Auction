import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { onSnapshot, doc, collection, query, where, getDoc, getDocs, db } from '../lib/firebase';
import type { Auction, AuctionState, Team, Player } from '../types/auction';
import { TeamPurseBoard } from '../components/TeamPurseBoard';
import { PreAuctionSlideshow } from '../components/PreAuctionSlideshow';
import { CelebrationConfetti } from '../components/CelebrationConfetti';
import { PlayerDecisionPopup } from '../components/PlayerDecisionPopup';
import { UnsoldRoundBanner } from '../components/UnsoldRoundBanner';
import { SocialFollowStrip } from '../components/SocialFollowStrip';
import { ZPLBroadcastPlayerStage } from '../components/ZPLBroadcastPlayerStage';
import { AuctionLiveBackdrop } from '../components/AuctionLiveBackdrop';
import { PlayerAuraBackdrop } from '../components/PlayerAuraBackdrop';
import {
  Radio,
  Maximize2,
  Minimize2,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Volume2,
  VolumeX,
  Share2,
  ArrowLeft,
  RotateCcw,
  Gavel
} from 'lucide-react';

interface LiveAuctionViewerProps {
  auctionId: string;
  onNavigateHome?: () => void;
}

// Global singleton AudioContext to prevent hardware/memory leaks across rapid bids
let globalAudioCtx: AudioContext | null = null;
function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!globalAudioCtx || globalAudioCtx.state === 'closed') {
    try {
      globalAudioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (globalAudioCtx.state === 'suspended') {
    globalAudioCtx.resume().catch(() => {});
  }
  return globalAudioCtx;
}

export function LiveAuctionViewer({
  auctionId,
  onNavigateHome
}: LiveAuctionViewerProps) {
  const [auction, setAuction] = useState<Auction | null>(null);
  const [auctionState, setAuctionState] = useState<AuctionState | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isConnecting, setIsConnecting] = useState(true);
  const [isNotFoundConfirmed, setIsNotFoundConfirmed] = useState(false);
  const [connectionSlow, setConnectionSlow] = useState(false);
  const [isProjectorMode, setIsProjectorMode] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [projectorPreView, setProjectorPreView] = useState<'slideshow' | 'teams'>('slideshow');

  // Refs prevent stale closures inside Firestore listeners and avoid duplicate sound/confetti fires
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const lastEventKeyRef = useRef<string | null>(null);
  const lastBidKeyRef = useRef<string | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);
  const fetchedPlayerIdsRef = useRef<Set<string>>(new Set());

  // Summary counts (memoized for smooth rendering)
  const totalPlayers = players.length;
  const { soldCount, unsoldCount } = useMemo(() => {
    let sold = 0;
    let unsold = 0;
    for (let i = 0; i < players.length; i++) {
      if (players[i]?.status === 'sold') sold++;
      else if (players[i]?.status === 'unsold') unsold++;
    }
    return { soldCount: sold, unsoldCount: unsold };
  }, [players]);

  const playSoundEffect = useCallback((type: 'sold' | 'unsold' | 'bid') => {
    if (!soundEnabledRef.current) return;
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;

      if (type === 'sold') {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.14, ctx.currentTime + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.08 + 0.55);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.08);
          osc.stop(ctx.currentTime + idx * 0.08 + 0.6);
        });
      } else if (type === 'unsold') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(140, ctx.currentTime + 0.35);
        gain.gain.setValueAtTime(0.14, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.42);
      } else if (type === 'bid') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(680, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.07);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.13);
      }
    } catch {
      // AudioContext muted/unsupported in restricted environments
    }
  }, []);

  // 1. Real-time Subscription to Auction Doc
  useEffect(() => {
    if (!auctionId || typeof auctionId !== 'string') {
      setIsConnecting(false);
      setIsNotFoundConfirmed(true);
      return;
    }

    setIsConnecting(true);
    setIsNotFoundConfirmed(false);
    setConnectionSlow(false);

    const slowTimer = window.setTimeout(() => {
      setConnectionSlow(true);
    }, 6000);

    const unsubAuction = onSnapshot(
      doc(db, 'auctions', auctionId),
      (snap) => {
        if (snap.exists()) {
          setAuction({ id: snap.id, ...snap.data() } as Auction);
          setIsNotFoundConfirmed(false);
        } else {
          setAuction(null);
          setIsNotFoundConfirmed(true);
        }
        setIsConnecting(false);
      },
      (error) => {
        console.warn('Auction live subscription notice:', error);
        setIsConnecting(false);
      }
    );

    return () => {
      window.clearTimeout(slowTimer);
      unsubAuction();
    };
  }, [auctionId]);

  // 2. Real-time Subscription to AuctionState Doc
  useEffect(() => {
    if (!auctionId || typeof auctionId !== 'string') return;
    lastEventKeyRef.current = null;
    lastBidKeyRef.current = null;

    const unsubState = onSnapshot(
      doc(db, 'auctionState', auctionId),
      (snap) => {
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as AuctionState;
          setAuctionState(data);

          if (data.playerStatus === 'sold' || data.playerStatus === 'unsold') {
            const eventKey = `${data.playerStatus}_${data.currentPlayerId}_${data.updatedAt || ''}`;
            if (lastEventKeyRef.current !== eventKey) {
              lastEventKeyRef.current = eventKey;

              // Patch cached players list locally in real time so 50-60 devices never need a heavy players collection listener
              if (data.currentPlayerId) {
                const targetId = data.currentPlayerId;
                setPlayers((prev) =>
                  prev.map((p) => {
                    if (p.id !== targetId) return p;
                    if (data.playerStatus === 'sold') {
                      return {
                        ...p,
                        status: 'sold',
                        soldPoints: data.currentBidPoints || data.lastSoldPoints || p.basePoints,
                        soldToTeamId: data.winningTeamId || p.soldToTeamId,
                        soldToTeamName: data.winningTeamName || data.lastSoldTeamName || p.soldToTeamName,
                        updatedAt: data.updatedAt || new Date().toISOString()
                      };
                    }
                    return {
                      ...p,
                      status: 'unsold',
                      updatedAt: data.updatedAt || new Date().toISOString()
                    };
                  })
                );
              }

              if (data.playerStatus === 'sold') {
                setShowCelebration(true);
                playSoundEffect('sold');
                if (celebrationTimerRef.current) {
                  window.clearTimeout(celebrationTimerRef.current);
                }
                celebrationTimerRef.current = window.setTimeout(() => {
                  setShowCelebration(false);
                }, 4000);
              } else {
                playSoundEffect('unsold');
              }
            }
          } else if (data.playerStatus === 'bidding' && data.winningTeamId) {
            const bidKey = `${data.currentPlayerId}_${data.winningTeamId}_${data.currentBidPoints}`;
            if (lastBidKeyRef.current && lastBidKeyRef.current !== bidKey) {
              playSoundEffect('bid');
            }
            lastBidKeyRef.current = bidKey;
          }
        }
      },
      (error) => {
        console.warn('Auction state live notice:', error);
      }
    );

    return () => {
      unsubState();
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, [auctionId, playSoundEffect]);

  // 3. Real-time Subscription to Teams (small collection, only updates on SOLD)
  useEffect(() => {
    if (!auctionId || typeof auctionId !== 'string') return;
    const teamsQuery = query(collection(db, 'teams'), where('auctionId', '==', auctionId));
    const unsubTeams = onSnapshot(
      teamsQuery,
      (snap) => {
        const teamList: Team[] = [];
        snap.forEach((d) => {
          teamList.push({ id: d.id, ...d.data() } as Team);
        });
        teamList.sort((a, b) => b.remainingPurse - a.remainingPurse);
        setTeams(teamList);
      },
      (error) => {
        console.warn('Teams live viewer notice:', error);
      }
    );

    return () => unsubTeams();
  }, [auctionId]);

  // 4. One-Time Players Load (eliminates 95%+ Firestore real-time fanout across 50-60 simultaneous devices)
  const fetchAllPlayers = useCallback(async () => {
    if (!auctionId || typeof auctionId !== 'string') return;
    try {
      const playersQuery = query(collection(db, 'players'), where('auctionId', '==', auctionId));
      const snap = await getDocs(playersQuery);
      const playerList: Player[] = [];
      snap.forEach((d) => {
        fetchedPlayerIdsRef.current.add(d.id);
        playerList.push({ id: d.id, ...d.data() } as Player);
      });
      playerList.sort((a, b) => a.order - b.order);
      setPlayers(playerList);
    } catch (error) {
      console.warn('Players initial load notice:', error);
    }
  }, [auctionId]);

  useEffect(() => {
    fetchedPlayerIdsRef.current.clear();
    fetchAllPlayers();
  }, [fetchAllPlayers]);

  // If admin adds a brand-new player mid-auction, fetch only that single player doc on demand
  useEffect(() => {
    const activePlayerId = auctionState?.currentPlayerId;
    if (!activePlayerId) return;
    if (fetchedPlayerIdsRef.current.has(activePlayerId)) return;
    fetchedPlayerIdsRef.current.add(activePlayerId);

    let cancelled = false;
    getDoc(doc(db, 'players', activePlayerId))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const freshPlayer = { id: snap.id, ...snap.data() } as Player;
        setPlayers((prev) =>
          prev.some((p) => p.id === freshPlayer.id)
            ? prev
            : [...prev, freshPlayer].sort((a, b) => a.order - b.order)
        );
      })
      .catch(() => {
        fetchedPlayerIdsRef.current.delete(activePlayerId);
      });

    return () => {
      cancelled = true;
    };
  }, [auctionState?.currentPlayerId]);

  // Perform one final players sync when the auction completes so final counts & squads are 100% exact
  const isCompletedStatus =
    auctionState?.status === 'completed' || auction?.status === 'completed';
  useEffect(() => {
    if (isCompletedStatus) {
      fetchAllPlayers();
    }
  }, [isCompletedStatus, fetchAllPlayers]);

  const toggleProjectorMode = () => {
    setIsProjectorMode((prev) => {
      const next = !prev;
      if (!document.fullscreenElement && next) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (document.fullscreenElement && !next) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  };

  const copyViewerLink = async () => {
    const url = window.location.origin + '?auction=' + auctionId;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: auction ? `${auction.name} - Live Cricket Auction` : 'ZPL Live Cricket Auction',
          text: `Watch the official live player auction stream for ${auction?.name || 'ZPL'}!`,
          url
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      });
    }
  };

  if (isConnecting && !auction) {
    return (
      <div className="relative min-h-[100dvh] bg-[#060c16] flex flex-col items-center justify-center text-white p-6 text-center overflow-hidden">
        <AuctionLiveBackdrop intensity="ambient" />
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-11 h-11 border-4 border-[#f5d77f] border-t-transparent rounded-full animate-spin mb-4" />
          <h3 className="text-xl font-black text-white tracking-wide">
            Connecting to Live Auction...
          </h3>
          <p className="text-[#a1b3cb] text-xs sm:text-sm mt-1 max-w-sm mx-auto">
            Synchronizing real-time bids, team purses, and player stage.
          </p>
          {connectionSlow && (
            <div className="mt-5 flex items-center justify-center gap-2.5">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] text-[#060c16] text-xs font-black cursor-pointer"
              >
                Refresh Stream
              </button>
              {onNavigateHome && (
                <button
                  onClick={onNavigateHome}
                  className="px-4 py-2 rounded-xl bg-[#0a1526] border border-[#162b4a] text-[#c5d3e8] text-xs font-bold hover:text-white cursor-pointer"
                >
                  Back to Auctions
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!auction && isNotFoundConfirmed) {
    return (
      <div className="relative min-h-[100dvh] bg-[#060c16] flex flex-col items-center justify-center text-white p-6 text-center overflow-hidden">
        <AuctionLiveBackdrop intensity="ambient" />
        <div className="relative z-10 flex flex-col items-center">
          <AlertTriangle className="w-14 h-14 text-[#f5d77f] mb-4" />
          <h2 className="text-2xl font-bold mb-2">Auction Not Found</h2>
          <p className="text-[#a1b3cb] max-w-md mb-6 text-sm">
            The requested auction does not exist or may have been removed.
          </p>
          {onNavigateHome && (
            <button
              onClick={onNavigateHome}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] text-[#060c16] font-black text-sm cursor-pointer"
            >
              Go to Auction Home
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!auction) {
    return (
      <div className="relative min-h-[100dvh] bg-[#060c16] flex flex-col items-center justify-center text-white p-6 text-center overflow-hidden">
        <AuctionLiveBackdrop intensity="ambient" />
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-11 h-11 border-4 border-[#f5d77f] border-t-transparent rounded-full animate-spin mb-4" />
          <h3 className="text-xl font-black text-white">Reconnecting to Auction...</h3>
          <div className="mt-5 flex items-center justify-center gap-2.5">
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] text-[#060c16] font-black text-xs cursor-pointer"
            >
              Retry Connection
            </button>
            {onNavigateHome && (
              <button
                onClick={onNavigateHome}
                className="px-4 py-2 rounded-xl bg-[#0a1526] border border-[#162b4a] text-[#c5d3e8] text-xs font-bold hover:text-white cursor-pointer"
              >
                Back to Home
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative bg-[#060c16] text-white selection:bg-[#f5d77f] selection:text-[#060c16] flex flex-col justify-between overflow-x-clip w-full ${
        isProjectorMode
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden p-2 sm:p-2.5 select-none'
          : 'min-h-[100dvh] p-3 sm:p-5 lg:p-6 xl:p-8'
      }`}
    >
      <AuctionLiveBackdrop
        intensity={auctionState?.status === 'live' && auction.status === 'live' ? 'live' : 'ambient'}
      />
      <CelebrationConfetti active={showCelebration} />
      <PlayerDecisionPopup auctionState={auctionState} teams={teams} players={players} />
      <UnsoldRoundBanner auctionState={auctionState} />

      {/* TOP BAR / HEADER */}
      <header
        className={`relative z-10 w-full ${
          isProjectorMode ? 'max-w-[1800px] pb-1.5 mb-1.5' : 'max-w-7xl pb-3 sm:pb-4 mb-4 sm:mb-6'
        } mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-4 border-b border-[#162b4a] shrink-0`}
      >
        {/* Row 1 (Mobile) / Left Column (Desktop): Back + Title (+ Date/Time on md+) + Mobile Icon Buttons */}
        <div className="flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
            {onNavigateHome && (
              <button
                onClick={onNavigateHome}
                className="h-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-[#0a1526] hover:bg-[#10223d] border border-[#f5d77f]/35 text-[#f5d77f] font-bold text-xs sm:text-sm transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                title="Back to Home"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}

            <div className="min-w-0 flex-1">
              <h1
                className={`font-black text-white truncate tracking-tight leading-tight ${
                  isProjectorMode ? 'text-base sm:text-xl' : 'text-base sm:text-xl md:text-2xl'
                }`}
              >
                {auction.name}
              </h1>
              {/* Desktop inline date/time + active slot */}
              <div className="hidden md:flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#a1b3cb] mt-0.5">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Calendar className="w-3 h-3 text-[#f5d77f]" />
                  {auction.date}
                </span>
                <span aria-hidden="true">&middot;</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Clock className="w-3 h-3 text-[#f5d77f]" />
                  {auction.time}
                </span>
                {auctionState?.round === 'unsold' ? (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="text-rose-400 font-bold uppercase whitespace-nowrap">
                      Unsold Round
                    </span>
                  </>
                ) : auctionState?.status === 'live' && auctionState?.activeSlotNumber ? (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="text-[#f5d77f] font-bold uppercase whitespace-nowrap">
                      Slot {auctionState.activeSlotNumber}
                      {auctionState.activeSlotName &&
                      auctionState.activeSlotName !== `Slot ${auctionState.activeSlotNumber}`
                        ? ` · ${auctionState.activeSlotName}`
                        : ''}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-1.5 md:hidden shrink-0">
            <button
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
              className="h-9 w-9 rounded-xl bg-[#0a1526] border border-[#162b4a] text-[#c5d3e8] flex items-center justify-center cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#f5d77f]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#60738e]" />
              )}
            </button>
            <button
              onClick={copyViewerLink}
              title="Share Live Link"
              className="h-9 w-9 rounded-xl bg-[#0a1526] border border-[#162b4a] text-white flex items-center justify-center cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#f5d77f]" />
            </button>
            <button
              onClick={toggleProjectorMode}
              title="Toggle Projector Mode"
              className={`h-9 w-9 rounded-xl flex items-center justify-center cursor-pointer ${
                isProjectorMode
                  ? 'bg-[#f5d77f] text-[#060c16]'
                  : 'bg-[#0a1526] text-[#f5d77f] border border-[#f5d77f]/35'
              }`}
            >
              {isProjectorMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Row 2 (Mobile) / Right Column (Desktop): Status, Viewers, Date/Time (Mobile) & Desktop Controls */}
        <div className="flex flex-wrap items-center justify-between md:justify-end gap-x-3 gap-y-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
            {auctionState?.status === 'completed' || auction.status === 'completed' ? (
              <span className="px-2.5 py-1 rounded-lg bg-[#0a1526] border border-[#162b4a] text-[#c5d3e8] font-bold tracking-wider uppercase whitespace-nowrap">
                COMPLETED
              </span>
            ) : auctionState?.status === 'paused' || auction.status === 'paused' ? (
              <span className="px-2.5 py-1 rounded-lg bg-[#f5d77f] text-[#060c16] font-black tracking-wider uppercase whitespace-nowrap">
                PAUSED
              </span>
            ) : auctionState?.status === 'live' && auction.status === 'live' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600 text-white font-black tracking-wider uppercase whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-white" />
                LIVE
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-[#0a1526] border border-[#f5d77f]/35 text-[#f5d77f] font-bold tracking-wider uppercase whitespace-nowrap">
                SCHEDULED
              </span>
            )}

            {auctionState?.round === 'unsold' && (
              <span className="md:hidden px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/45 text-rose-300 text-[10px] font-black tracking-wider uppercase whitespace-nowrap">
                Unsold Round
              </span>
            )}
          </div>

          {/* Mobile Date & Time — Cleanly aligned on its own side with zero icon overlap */}
          <div className="flex md:hidden items-center gap-1.5 text-[11px] text-[#a1b3cb] whitespace-nowrap">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#f5d77f]" />
              {auction.date}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#f5d77f]" />
              {auction.time}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2">
            {isProjectorMode &&
              auctionState?.status !== 'completed' &&
              auction.status !== 'completed' &&
              auctionState?.slotReleaseStatus !== 'unsold_round' &&
              auctionState?.slotReleaseStatus !== 'awaiting_slot' &&
              auctionState?.round !== 'unsold' &&
              (!auctionState?.currentPlayerId || auctionState?.status !== 'live') && (
              <div className="inline-flex p-0.5 rounded-xl bg-[#0a1526] border border-[#162b4a] text-xs font-bold">
                <button
                  onClick={() => setProjectorPreView('slideshow')}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    projectorPreView === 'slideshow'
                      ? 'bg-[#f5d77f] text-[#060c16]'
                      : 'text-[#c5d3e8] hover:text-white'
                  }`}
                >
                  Slideshow
                </button>
                <button
                  onClick={() => setProjectorPreView('teams')}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    projectorPreView === 'teams'
                      ? 'bg-[#f5d77f] text-[#060c16]'
                      : 'text-[#c5d3e8] hover:text-white'
                  }`}
                >
                  Teams
                </button>
              </div>
            )}

            <button
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
              className="h-9 w-9 rounded-xl bg-[#0a1526] border border-[#162b4a] hover:border-[#f5d77f]/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#f5d77f]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#60738e]" />
              )}
            </button>

            <button
              onClick={copyViewerLink}
              title="Copy Live Viewer Link"
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-[#0a1526] border border-[#162b4a] hover:border-[#f5d77f]/40 text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 text-[#f5d77f]" />
              <span>{copiedLink ? 'Copied' : 'Share'}</span>
            </button>

            <button
              onClick={toggleProjectorMode}
              className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl font-black text-xs transition-colors cursor-pointer whitespace-nowrap ${
                isProjectorMode
                  ? 'bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] text-[#060c16]'
                  : 'bg-[#0a1526] hover:bg-[#10223d] text-[#f5d77f] border border-[#f5d77f]/35'
              }`}
            >
              {isProjectorMode ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Exit Full Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#f5d77f]" />
                  <span>TV / Projector</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN VIEWPORT */}
      <main
        className={`relative z-10 w-full ${
          isProjectorMode ? 'max-w-[1800px] overflow-y-auto xl:overflow-hidden' : 'max-w-7xl'
        } mx-auto flex-1 min-h-0 flex flex-col justify-center`}
      >
        {auctionState?.status === 'completed' || auction.status === 'completed' ? (
          <div
            className={`w-full ${
              isProjectorMode
                ? 'h-full flex-1 min-h-0 flex flex-col justify-center'
                : 'space-y-5 sm:space-y-6'
            }`}
          >
            {/* CONTINUOUS THANK YOU CLOSING SCREEN */}
            <div
              className={`relative overflow-hidden w-full rounded-3xl bg-gradient-to-b from-[#102342] via-[#0a1526] to-[#060c16] border-2 border-[#f5d77f]/80 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col items-center justify-center text-center ${
                isProjectorMode
                  ? 'flex-1 min-h-0 px-6 sm:px-12 py-8 sm:py-12'
                  : 'px-4 sm:px-8 md:px-12 py-10 sm:py-14 md:py-16'
              }`}
            >
              <PlayerAuraBackdrop variant="bidding" focalPosition="center" />
              <div className="absolute z-10 top-0 inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-[#f5d77f] to-transparent" />
              <div className="absolute z-10 bottom-0 inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-[#f5d77f]/80 to-transparent" />

              <div className="relative z-10 flex flex-col items-center space-y-4 sm:space-y-6 max-w-4xl mx-auto">
                <div
                  className={`${
                    isProjectorMode
                      ? 'w-20 h-20 sm:w-28 sm:h-28 2xl:w-32 2xl:h-32'
                      : 'w-16 h-16 sm:w-24 sm:h-24'
                  } rounded-full p-[2.5px] bg-gradient-to-br from-[#fff4c2] via-[#f5d77f] to-[#a67f1e] flex items-center justify-center shadow-xl`}
                >
                  <div className="w-full h-full rounded-full bg-[#060c16] p-1.5 flex items-center justify-center">
                    <img
                      src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
                      alt="ZPL Official Crest"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>

                <p className="text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-[0.22em] text-[#f5d77f]">
                  Zep Krida Mandal &middot; Auction Completed
                </p>

                <h2
                  className={`${
                    isProjectorMode
                      ? 'text-4xl sm:text-6xl md:text-7xl xl:text-8xl'
                      : 'text-3xl sm:text-5xl md:text-6xl'
                  } font-black uppercase tracking-tight leading-[1.05] bg-gradient-to-b from-white via-[#fff4c2] to-[#e0bc50] bg-clip-text text-transparent`}
                >
                  Thank You
                </h2>

                <p
                  className={`${
                    isProjectorMode
                      ? 'text-lg sm:text-2xl md:text-3xl xl:text-4xl'
                      : 'text-base sm:text-2xl md:text-3xl'
                  } font-black text-white tracking-tight leading-snug text-balance max-w-3xl`}
                >
                  We&apos;ll Meet Again On{' '}
                  <span className="text-[#f5d77f]">
                    ZPL (ZEP PREMIER LEAGUE 2027) Season 19
                  </span>
                </p>

                <div className="pt-2 sm:pt-3 border-t border-[#f5d77f]/30 w-full max-w-xl flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-5">
                  <span
                    className={`${
                      isProjectorMode
                        ? 'text-base sm:text-xl md:text-2xl xl:text-3xl'
                        : 'text-sm sm:text-lg md:text-xl'
                    } font-black text-[#fff4c2] inline-flex items-center gap-2`}
                  >
                    <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#f5d77f] shrink-0" />
                    <span>2nd &ndash; 3rd January 2027</span>
                  </span>

                  <span
                    aria-hidden="true"
                    className="hidden sm:inline text-[#f5d77f]/60 font-black text-lg"
                  >
                    &middot;
                  </span>

                  <span
                    className={`${
                      isProjectorMode
                        ? 'text-base sm:text-xl md:text-2xl xl:text-3xl'
                        : 'text-sm sm:text-lg md:text-xl'
                    } font-black text-white inline-flex items-center gap-2`}
                  >
                    <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-[#f5d77f] shrink-0" />
                    <span>Evening 7:00 PM</span>
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-[#a1b3cb] font-semibold tabular-nums pt-1">
                  Players Sold: <strong className="text-[#f5d77f] font-black">{soldCount}</strong> /{' '}
                  {totalPlayers}
                </p>
              </div>
            </div>

            {!isProjectorMode && (
              <div className="rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-6 shadow-xl">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  isProjectorMode={false}
                />
              </div>
            )}
          </div>
        ) : auctionState?.status === 'scheduled' ||
          auction.status === 'scheduled' ||
          auctionState?.status === 'draft' ||
          auction.status === 'draft' ||
          ((auctionState?.status === 'paused' || auction.status === 'paused') && !auctionState?.currentPlayerId) ||
          ((auctionState?.status !== 'live' || auction.status !== 'live') && !auctionState?.currentPlayerId) ||
          (!auctionState?.currentPlayerId &&
            auctionState?.slotReleaseStatus !== 'awaiting_slot' &&
            auctionState?.slotReleaseStatus !== 'unsold_round' &&
            auctionState?.round !== 'unsold' &&
            soldCount === 0 &&
            unsoldCount === 0 &&
            !auctionState?.lastSoldPlayerName &&
            !auctionState?.lastUnsoldPlayerName) ? (
          isProjectorMode ? (
            <div className="w-full h-full flex-1 min-h-0 flex flex-col justify-center overflow-hidden">
              {projectorPreView === 'slideshow' ? (
                <PreAuctionSlideshow auction={auction} teams={teams} isProjectorMode={true} />
              ) : (
                <div className="w-full h-full flex-1 min-h-0 rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-5 overflow-y-auto">
                  <TeamPurseBoard
                    teams={teams}
                    players={players}
                    maxSquadSize={auction.maxSquadSize}
                    isProjectorMode={true}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="w-full space-y-5 sm:space-y-6">
              <PreAuctionSlideshow auction={auction} teams={teams} isProjectorMode={false} />
              <div className="rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-6 shadow-xl">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  isProjectorMode={false}
                />
              </div>
            </div>
          )
        ) : !auctionState?.currentPlayerId &&
          (auctionState?.slotReleaseStatus === 'unsold_round' ||
            auctionState?.round === 'unsold') ? (
          /* DEDICATED "THE UNSOLD PLAYER ROUND WILL START" BROADCAST SCREEN (Mobile, Tablet, Laptop, TV & Projector) */
          <div
            className={`w-full ${
              isProjectorMode
                ? 'h-full flex-1 min-h-0 flex flex-col justify-center'
                : 'space-y-5 sm:space-y-6'
            }`}
          >
            <div
              className={`relative overflow-hidden w-full rounded-3xl bg-gradient-to-b from-[#102342] via-[#0a1526] to-[#060c16] border-2 border-[#f5d77f]/80 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col items-center justify-center text-center ${
                isProjectorMode
                  ? 'flex-1 min-h-0 px-6 sm:px-12 py-8 sm:py-12'
                  : 'px-4 sm:px-8 md:px-12 py-8 sm:py-12 md:py-16'
              }`}
            >
              <PlayerAuraBackdrop variant="bidding" focalPosition="center" />
              <div className="absolute z-10 top-0 inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-[#f5d77f] to-transparent" />
              <div className="absolute z-10 bottom-0 inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-[#f5d77f]/80 to-transparent" />

              <div className="relative z-10 flex flex-col items-center space-y-4 sm:space-y-6 max-w-4xl mx-auto">
                <div
                  className={`${
                    isProjectorMode
                      ? 'w-20 h-20 sm:w-28 sm:h-28 2xl:w-32 2xl:h-32'
                      : 'w-16 h-16 sm:w-24 sm:h-24'
                  } rounded-full p-[2.5px] bg-gradient-to-br from-[#fff4c2] via-[#f5d77f] to-[#a67f1e] flex items-center justify-center shadow-xl`}
                >
                  <div className="w-full h-full rounded-full bg-[#060c16] p-1.5 flex items-center justify-center">
                    <img
                      src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
                      alt="ZPL Official Crest"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>

                <div className="inline-flex items-center flex-wrap justify-center gap-2 px-3.5 sm:px-5 py-1.5 rounded-full bg-[#f5d77f]/15 border border-[#f5d77f]/65 text-[#f5d77f] text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-[0.16em] sm:tracking-[0.22em]">
                  <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f5d77f] shrink-0" />
                  <span>{auction.name} &middot; Unsold Player Round</span>
                </div>

                <h2
                  className={`${
                    isProjectorMode
                      ? 'text-3xl sm:text-5xl md:text-6xl xl:text-7xl 2xl:text-8xl'
                      : 'text-2xl sm:text-4xl md:text-5xl lg:text-6xl'
                  } font-black uppercase tracking-tight leading-[1.08] bg-gradient-to-b from-white via-[#fff4c2] to-[#e0bc50] bg-clip-text text-transparent text-balance`}
                >
                  The Unsold Player Round Will Start
                </h2>

                <p
                  className={`${
                    isProjectorMode
                      ? 'text-sm sm:text-lg md:text-xl 2xl:text-2xl'
                      : 'text-xs sm:text-base md:text-lg'
                  } text-[#c5d3e8] font-semibold max-w-2xl mx-auto leading-relaxed`}
                >
                  {(auctionState?.unsoldRoundPlayerCount || unsoldCount) > 0
                    ? `${auctionState?.unsoldRoundPlayerCount || unsoldCount} unsold ${(auctionState?.unsoldRoundPlayerCount || unsoldCount) === 1 ? 'player is' : 'players are'} returning to the stage for fresh bidding.`
                    : 'Unsold players are returning to the auction stage for fresh bidding.'}
                </p>

                <div className="inline-flex items-center justify-center gap-2.5 px-4 sm:px-6 py-2.5 sm:py-3 rounded-2xl bg-[#060c16]/90 border border-[#f5d77f]/55 shadow-lg">
                  <Gavel className="w-4 h-4 sm:w-5 sm:h-5 text-[#f5d77f] shrink-0" />
                  <span className="text-xs sm:text-sm md:text-base font-bold text-[#fff4c2] uppercase tracking-wider">
                    Waiting for Admin to release the next player
                  </span>
                </div>
              </div>
            </div>

            {!isProjectorMode && (
              <div className="rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-6 shadow-xl">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  isProjectorMode={false}
                />
              </div>
            )}
          </div>
        ) : !auctionState?.currentPlayerId ? (
          isProjectorMode ? (
            <div className="w-full h-full flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-y-auto xl:overflow-hidden">
              <div className="shrink-0 py-2 px-4 rounded-xl bg-[#0a1526]/95 border border-[#f5d77f]/40 flex items-center justify-center gap-2 text-xs sm:text-sm text-[#f5d77f] font-bold max-w-2xl mx-auto text-center">
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {auctionState?.slotReleaseStatus === 'awaiting_slot'
                    ? soldCount === 0 && unsoldCount === 0
                      ? 'Auction Live — Waiting for Admin to Release First Slot'
                      : 'Slot Complete — Waiting for Admin to Release Next Slot'
                    : 'Waiting for Admin to Release Next Player'}
                </span>
              </div>
              <div className="w-full flex-1 min-h-0 rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-5 overflow-y-auto">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  isProjectorMode={true}
                />
              </div>
            </div>
          ) : (
            <div className="w-full space-y-5 sm:space-y-6">
              <div className="w-full max-w-2xl mx-auto text-center py-6 sm:py-8 px-4 sm:px-6 rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 shadow-xl space-y-2.5">
                <Radio className="w-9 h-9 sm:w-10 sm:h-10 text-[#f5d77f] mx-auto" />
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  {auctionState?.slotReleaseStatus === 'awaiting_slot'
                    ? soldCount === 0 && unsoldCount === 0
                      ? 'Auction Live — First Slot Pending'
                      : 'Slot Completed — Next Slot Pending'
                    : 'Waiting for Admin to Release Next Player'}
                </h2>
                <p className="text-[#c5d3e8] text-xs sm:text-sm">
                  {auctionState?.slotReleaseStatus === 'awaiting_slot'
                    ? soldCount === 0 && unsoldCount === 0
                      ? 'The auction has started. Live bidding will begin as soon as the Admin releases the first slot.'
                      : 'The current slot is complete. The next slot or Unsold Player Round will begin as soon as the Admin releases it.'
                    : 'The auction is live. The next player will appear on stage as soon as the Admin releases them.'}
                </p>
              </div>
              <div className="rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-6 shadow-xl">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  isProjectorMode={false}
                />
              </div>
            </div>
          )
        ) : (
          /* LIVE BROADCAST STAGE */
          <div
            className={`w-full flex-1 flex flex-col justify-center min-h-0 ${
              isProjectorMode ? 'py-0 h-full overflow-y-auto xl:overflow-hidden' : 'py-1 space-y-5 sm:space-y-6'
            }`}
          >
            <ZPLBroadcastPlayerStage
              auction={auction}
              auctionState={auctionState}
              teams={teams}
              players={players}
              isProjectorMode={isProjectorMode}
            />
            {!isProjectorMode && (
              <div className="rounded-3xl bg-[#0a1526]/95 border border-[#f5d77f]/30 p-4 sm:p-6 shadow-xl">
                <TeamPurseBoard
                  teams={teams}
                  players={players}
                  maxSquadSize={auction.maxSquadSize}
                  activeWinningTeamId={auctionState?.winningTeamId || undefined}
                  isProjectorMode={false}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* CLEAN FOOTER */}
      {!isProjectorMode && (
        <footer className="relative z-10 w-full max-w-7xl mx-auto shrink-0 pt-6 mt-8 border-t border-[#162b4a] space-y-3">
          <SocialFollowStrip variant="dark" />
          <p className="text-center text-xs text-[#a1b3cb] font-medium">
            ZPL &middot; Zep Premier League (Zep Krida Mandal)
          </p>
        </footer>
      )}
    </div>
  );
}
