import { useState, useEffect, useMemo, useRef } from 'react';
import {
  db,
  doc,
  collection,
  onSnapshot,
  updateDoc,
  writeBatch,
  query,
  where
} from '../lib/firebase';
import type { Auction, AuctionState, Team, Player } from '../types/auction';
import { CelebrationConfetti } from '../components/CelebrationConfetti';
import { PlayerDecisionPopup } from '../components/PlayerDecisionPopup';
import { AdminPreAuctionPhotoManager } from '../components/AdminPreAuctionPhotoManager';
import { AuctionLiveBackdrop } from '../components/AuctionLiveBackdrop';
import { PlayerAuraBackdrop } from '../components/PlayerAuraBackdrop';
import { exportAuctionResultsToExcel } from '../lib/exportAuctionExcel';
import {
  Play,
  Pause,
  SkipForward,
  Check,
  X,
  StopCircle,
  ExternalLink,
  Coins,
  Shield,
  AlertCircle,
  Users,
  CheckCircle2,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Zap,
  Image as ImageIcon,
  Gavel,
  FileSpreadsheet,
  Layers,
  RotateCcw,
  Lock,
  Unlock
} from 'lucide-react';

interface AdminLiveAuctionControlProps {
  auctionId: string;
  onBack: () => void;
  onViewResults: () => void;
}

// Keep real-time auctionState docs tiny (<1KB) across 50-60 concurrent devices; viewers resolve base64 media from cached players/teams
const leanMediaUrl = (url?: string | null): string =>
  url && url.length <= 2048 ? url : '';

function shufflePlayersWithinSlots(list: Player[]): Player[] {
  const bySlot = new Map<number, Player[]>();
  for (const p of list) {
    const slot = p.slotNumber || 1;
    const bucket = bySlot.get(slot);
    if (bucket) bucket.push(p);
    else bySlot.set(slot, [p]);
  }
  const sortedSlotNumbers = Array.from(bySlot.keys()).sort((a, b) => a - b);
  const result: Player[] = [];
  for (const slot of sortedSlotNumbers) {
    const bucket = [...(bySlot.get(slot) || [])];
    for (let i = bucket.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bucket[i], bucket[j]] = [bucket[j], bucket[i]];
    }
    bucket.forEach((p, idx) => {
      result.push({
        ...p,
        order: slot * 10000 + (idx + 1)
      });
    });
  }
  return result;
}

export function AdminLiveAuctionControl({
  auctionId,
  onBack,
  onViewResults
}: AdminLiveAuctionControlProps) {
  const [auction, setAuction] = useState<Auction | null>(null);
  const [auctionState, setAuctionState] = useState<AuctionState | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [bidPoints, setBidPoints] = useState<number>(50);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [showPreAuctionPhotoManager, setShowPreAuctionPhotoManager] = useState(false);
  const [mobileTab, setMobileTab] = useState<'desk' | 'teams' | 'queue'>('desk');
  const [showManualAdjuster, setShowManualAdjuster] = useState(false);
  const [squadSizeDraft, setSquadSizeDraft] = useState<number>(15);
  const [savingSquadSize, setSavingSquadSize] = useState(false);

  // Refs for zero-lag rapid-fire bidding and clean toast timers
  const latestBidRef = useRef<{ points: number; teamId: string | null }>({
    points: 50,
    teamId: null
  });
  const successTimerRef = useRef<number | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);

  const flashSuccess = (msg: string) => {
    setActionSuccess(msg);
    if (successTimerRef.current) window.clearTimeout(successTimerRef.current);
    successTimerRef.current = window.setTimeout(() => setActionSuccess(null), 3000);
  };

  useEffect(() => {
    return () => {
      if (successTimerRef.current) window.clearTimeout(successTimerRef.current);
      if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
    };
  }, []);

  // 1. Subscribe to Auction
  useEffect(() => {
    if (!auctionId) return;
    const timer = window.setTimeout(() => setLoading(false), 1200);

    const unsub = onSnapshot(
      doc(db, 'auctions', auctionId),
      (snap) => {
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as Auction;
          setAuction(data);
          if (typeof data.maxSquadSize === 'number' && data.maxSquadSize >= 1) {
            setSquadSizeDraft(Math.floor(data.maxSquadSize));
          }
        }
        setLoading(false);
      },
      (err) => {
        console.warn('Auction live subscription notice:', err);
        setLoading(false);
      }
    );
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [auctionId]);

  // 2. Subscribe to AuctionState
  useEffect(() => {
    if (!auctionId) return;
    const unsub = onSnapshot(
      doc(db, 'auctionState', auctionId),
      (snap) => {
        if (snap.exists()) {
          const state = { id: snap.id, ...snap.data() } as AuctionState;
          setAuctionState(state);
          const pts = state.currentBidPoints ?? state.currentPlayerBasePoints ?? 50;
          setBidPoints(pts);
          setSelectedTeamId(state.winningTeamId || '');
          latestBidRef.current = {
            points: pts,
            teamId: state.winningTeamId || null
          };
        }
      },
      (err) => {
        console.warn('AuctionState live subscription notice:', err);
      }
    );
    return () => unsub();
  }, [auctionId]);

  // 3. Subscribe to Teams
  useEffect(() => {
    if (!auctionId) return;
    const q = query(collection(db, 'teams'), where('auctionId', '==', auctionId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Team[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Team));
        list.sort((a, b) => b.remainingPurse - a.remainingPurse);
        setTeams(list);
        setLoading(false);
      },
      (err) => {
        console.warn('Teams live query notice:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [auctionId]);

  // 4. Subscribe to Players
  useEffect(() => {
    if (!auctionId) return;
    const q = query(collection(db, 'players'), where('auctionId', '==', auctionId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Player[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Player));
        list.sort((a, b) => (a.slotNumber || 1) - (b.slotNumber || 1) || (a.order ?? 0) - (b.order ?? 0));
        setPlayers(list);
        setLoading(false);
      },
      (err) => {
        console.warn('Players live query notice:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [auctionId]);

  // Memoized player groups & admin slot summaries (zero re-filtering lag during rapid bids)
  const { currentPlayer, upcomingPlayers, activeSlotUpcomingPlayers, unsoldPlayers, slotSummaries } = useMemo(() => {
    let current: Player | undefined;
    const upcoming: Player[] = [];
    const unsold: Player[] = [];
    const slotMap = new Map<
      number,
      {
        slotNumber: number;
        slotName: string;
        totalCount: number;
        upcomingCount: number;
        currentCount: number;
        soldCount: number;
        unsoldCount: number;
      }
    >();

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.id === auctionState?.currentPlayerId) current = p;
      if (p.status === 'upcoming') upcoming.push(p);
      else if (p.status === 'unsold') unsold.push(p);

      const sNum = p.slotNumber || 1;
      const existing = slotMap.get(sNum);
      if (!existing) {
        slotMap.set(sNum, {
          slotNumber: sNum,
          slotName: p.slotName?.trim() || `Slot ${sNum}`,
          totalCount: 1,
          upcomingCount: p.status === 'upcoming' ? 1 : 0,
          currentCount: p.status === 'current' ? 1 : 0,
          soldCount: p.status === 'sold' ? 1 : 0,
          unsoldCount: p.status === 'unsold' ? 1 : 0
        });
      } else {
        existing.totalCount += 1;
        if (!existing.slotName || existing.slotName === `Slot ${sNum}`) {
          if (p.slotName?.trim()) existing.slotName = p.slotName.trim();
        }
        if (p.status === 'upcoming') existing.upcomingCount += 1;
        else if (p.status === 'current') existing.currentCount += 1;
        else if (p.status === 'sold') existing.soldCount += 1;
        else if (p.status === 'unsold') existing.unsoldCount += 1;
      }
    }

    const activeSlotNum = auctionState?.activeSlotNumber ?? null;
    const summaries = Array.from(slotMap.values())
      .sort((a, b) => a.slotNumber - b.slotNumber)
      .map((s) => ({
        ...s,
        isCompleted: s.totalCount > 0 && s.upcomingCount === 0 && s.currentCount === 0,
        isActive:
          auctionState?.status === 'live' &&
          auctionState?.round !== 'unsold' &&
          activeSlotNum === s.slotNumber &&
          Boolean(auctionState?.currentPlayerId)
      }));

    const activeSlotUpcoming =
      activeSlotNum !== null
        ? upcoming.filter((p) => (p.slotNumber || 1) === activeSlotNum)
        : upcoming;

    return {
      currentPlayer: current,
      upcomingPlayers: upcoming,
      activeSlotUpcomingPlayers: activeSlotUpcoming,
      unsoldPlayers: unsold,
      slotSummaries: summaries
    };
  }, [
    players,
    auctionState?.currentPlayerId,
    auctionState?.activeSlotNumber,
    auctionState?.status,
    auctionState?.round
  ]);

  // Unlock & Start Auction — enables slot releases, player releases, bidding, and all live controls
  const handleStartAuction = async () => {
    if (!auction) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const now = new Date().toISOString();
      const startStatePayload: Partial<AuctionState> = {
        id: auctionId,
        auctionId,
        auctionName: auction.name,
        status: 'live',
        round: 'regular',
        activeSlotNumber: null,
        activeSlotName: null,
        slotReleaseStatus: 'awaiting_slot',
        currentPlayerId: null,
        playerStatus: 'idle',
        currentBidPoints: 0,
        winningTeamId: null,
        winningTeamName: null,
        winningTeamLogo: null,
        winningTeamRemainingPurse: null,
        unsoldRoundStartedAt: null,
        unsoldRoundBannerUntil: null,
        updatedAt: now
      };

      const batch = writeBatch(db);
      if (auctionState) {
        batch.update(doc(db, 'auctionState', auctionId), startStatePayload);
      } else {
        batch.set(doc(db, 'auctionState', auctionId), startStatePayload);
      }

      batch.update(doc(db, 'auctions', auctionId), {
        status: 'live',
        round: 'regular',
        activeSlotNumber: null,
        updatedAt: now
      });

      // Optimistic local state update so controls unlock immediately
      setAuctionState((prev) => ({
        ...(prev || ({} as AuctionState)),
        ...(startStatePayload as AuctionState)
      }));
      setAuction((prev) => (prev ? { ...prev, status: 'live', updatedAt: now } : prev));

      await batch.commit();
      flashSuccess('Auction started and unlocked! Release any slot to begin live bidding.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to start auction');
    } finally {
      setSubmitting(false);
    }
  };

  // Admin releases a specific slot (locked until Start Auction is clicked; works for ANY chosen slot, e.g. Slot 3 first)
  const handleReleaseSlot = async (targetSlotNumber: number) => {
    if (!auction) return;
    if (auctionState?.status !== 'live' && auctionState?.status !== 'paused') {
      setActionError('Admin panel is locked. Click "Start Auction" first to unlock slot releases.');
      return;
    }
    if (auctionState?.status === 'paused') {
      setActionError('Auction is paused. Click Resume before releasing a slot.');
      return;
    }
    setSubmitting(true);
    setActionError(null);

    try {
      const now = new Date().toISOString();
      const slotPlayers = players.filter((p) => (p.slotNumber || 1) === targetSlotNumber);
      const slotUpcoming = slotPlayers.filter((p) => p.status === 'upcoming');
      const existingSlotCurrent = slotPlayers.find((p) => p.status === 'current');

      if (slotUpcoming.length === 0 && !existingSlotCurrent) {
        setActionError(`Slot ${targetSlotNumber} has no upcoming players left to release.`);
        setSubmitting(false);
        return;
      }

      const slotDisplayName =
        slotPlayers.find((p) => p.slotName?.trim())?.slotName?.trim() ||
        `Slot ${targetSlotNumber}`;

      // Automatically jumble all upcoming players inside the released slot
      const jumbledSlotUpcoming = shufflePlayersWithinSlots(slotUpcoming);
      const firstPlayer = existingSlotCurrent || jumbledSlotUpcoming[0];

      if (!firstPlayer) {
        setActionError(`Unable to select a player in ${slotDisplayName}.`);
        setSubmitting(false);
        return;
      }

      const batch = writeBatch(db);

      // If another slot currently had an undecided 'current' player on stage, return them safely to 'upcoming'
      if (
        auctionState?.currentPlayerId &&
        auctionState.currentPlayerId !== firstPlayer.id &&
        auctionState.playerStatus === 'bidding'
      ) {
        const previousCurrent = players.find((p) => p.id === auctionState.currentPlayerId);
        if (previousCurrent && previousCurrent.status === 'current') {
          batch.update(doc(db, 'players', previousCurrent.id), {
            status: 'upcoming',
            updatedAt: now
          });
        }
      }

      for (const p of jumbledSlotUpcoming) {
        if (p.id === firstPlayer.id) {
          batch.update(doc(db, 'players', p.id), {
            status: 'current',
            order: p.order,
            updatedAt: now
          });
        } else {
          batch.update(doc(db, 'players', p.id), {
            order: p.order,
            updatedAt: now
          });
        }
      }

      if (!jumbledSlotUpcoming.some((p) => p.id === firstPlayer.id)) {
        batch.update(doc(db, 'players', firstPlayer.id), {
          status: 'current',
          updatedAt: now
        });
      }

      const prevReleased = Array.isArray(auctionState?.releasedSlots)
        ? auctionState.releasedSlots
        : [];
      const nextReleasedSlots = Array.from(new Set([...prevReleased, targetSlotNumber]));

      const statePayload: Partial<AuctionState> = {
        id: auctionId,
        auctionId,
        auctionName: auction.name,
        status: 'live',
        round: 'regular',
        activeSlotNumber: targetSlotNumber,
        activeSlotName: slotDisplayName,
        releasedSlots: nextReleasedSlots,
        slotReleaseStatus: 'slot_active',
        currentPlayerId: firstPlayer.id,
        currentPlayerName: firstPlayer.name,
        currentPlayerRole: firstPlayer.role,
        currentPlayerPhoto: leanMediaUrl(firstPlayer.photoUrl),
        currentPlayerBasePoints: firstPlayer.basePoints,
        currentPlayerSlotNumber: targetSlotNumber,
        currentPlayerSlotName: slotDisplayName,
        playerStatus: 'bidding',
        currentBidPoints: firstPlayer.basePoints,
        winningTeamId: null,
        winningTeamName: null,
        winningTeamLogo: null,
        winningTeamRemainingPurse: null,
        unsoldRoundStartedAt: null,
        unsoldRoundBannerUntil: null,
        updatedAt: now
      };

      if (auctionState) {
        batch.update(doc(db, 'auctionState', auctionId), statePayload);
      } else {
        batch.set(doc(db, 'auctionState', auctionId), statePayload);
      }

      batch.update(doc(db, 'auctions', auctionId), {
        status: 'live',
        round: 'regular',
        activeSlotNumber: targetSlotNumber,
        releasedSlots: nextReleasedSlots,
        updatedAt: now
      });

      // Optimistic local state update so Admin desk reacts instantly
      setAuctionState((prev) => ({
        ...(prev || ({} as AuctionState)),
        ...(statePayload as AuctionState)
      }));

      await batch.commit();

      setBidPoints(firstPlayer.basePoints);
      setSelectedTeamId('');
      latestBidRef.current = { points: firstPlayer.basePoints, teamId: null };
      flashSuccess(
        `Released Slot ${targetSlotNumber} (${slotDisplayName}) — click Release Next Player after each decision.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to release slot');
    } finally {
      setSubmitting(false);
    }
  };

  // Start Unsold Player Round explicitly: shows "The Unsold Player Round Will Start" on all screens until Admin releases the first unsold player
  const handleStartUnsoldRound = async () => {
    if (!auction) return;
    if (auctionState?.status !== 'live') {
      setActionError(
        auctionState?.status === 'paused'
          ? 'Auction is paused. Resume before starting the Unsold Round.'
          : 'Admin panel is locked. Click "Start Auction" first to unlock controls.'
      );
      return;
    }
    const freshUnsold = players.filter((p) => p.status === 'unsold');
    if (freshUnsold.length === 0) {
      setActionError('There are no unsold players available for the Unsold Round.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const now = new Date().toISOString();
      const jumbledUnsold = shufflePlayersWithinSlots(freshUnsold);
      const batch = writeBatch(db);

      // If a regular slot currently had an undecided 'current' player on stage, return them safely to 'upcoming'
      if (auctionState?.currentPlayerId && auctionState.playerStatus === 'bidding') {
        const previousCurrent = players.find((p) => p.id === auctionState.currentPlayerId);
        if (previousCurrent && previousCurrent.status === 'current') {
          batch.update(doc(db, 'players', previousCurrent.id), {
            status: previousCurrent.round === 'unsold' ? 'unsold' : 'upcoming',
            updatedAt: now
          });
        }
      }

      // Shuffle unsold players within their slots, keeping status 'unsold' until Admin explicitly releases each player
      for (const up of jumbledUnsold) {
        batch.update(doc(db, 'players', up.id), {
          round: 'unsold',
          order: up.order,
          updatedAt: now
        });
      }

      const statePayload: Partial<AuctionState> = {
        id: auctionId,
        auctionId,
        auctionName: auction.name,
        status: 'live',
        round: 'unsold',
        activeSlotNumber: null,
        activeSlotName: 'Unsold Player Round',
        slotReleaseStatus: 'unsold_round',
        currentPlayerId: null,
        currentPlayerSlotName: 'Unsold Player Round',
        playerStatus: 'idle',
        currentBidPoints: 0,
        winningTeamId: null,
        winningTeamName: null,
        winningTeamLogo: null,
        winningTeamRemainingPurse: null,
        unsoldRoundStartedAt: now,
        unsoldRoundBannerUntil: null,
        unsoldRoundPlayerCount: jumbledUnsold.length,
        updatedAt: now
      };

      if (auctionState) {
        batch.update(doc(db, 'auctionState', auctionId), statePayload);
      } else {
        batch.set(doc(db, 'auctionState', auctionId), statePayload);
      }

      batch.update(doc(db, 'auctions', auctionId), {
        status: 'live',
        round: 'unsold',
        activeSlotNumber: null,
        updatedAt: now
      });

      // Optimistic local state update so Admin sees the Unsold Round Waiting Control immediately
      setAuctionState((prev) => ({
        ...(prev || ({} as AuctionState)),
        ...(statePayload as AuctionState)
      }));

      await batch.commit();
      setSelectedTeamId('');
      latestBidRef.current = { points: 50, teamId: null };
      flashSuccess(
        'All screens now show "The Unsold Player Round Will Start". Click Release First Unsold Player whenever you are ready.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to start Unsold Round');
    } finally {
      setSubmitting(false);
    }
  };

  // Manual bid update (optimistic + instant Firestore write)
  const handleUpdateBid = async (newPoints: number, teamId: string) => {
    if (!auctionState || !auctionState.currentPlayerId) return;

    if (auctionState.status === 'paused') {
      setActionError('Auction is paused. Click Resume Auction before placing bids.');
      return;
    }

    const sanitizedPoints = Math.max(0, Number(newPoints) || 0);
    const team = teams.find((t) => t.id === teamId);
    const now = new Date().toISOString();

    // Optimistic local state update for zero-lag response
    setBidPoints(sanitizedPoints);
    setSelectedTeamId(teamId);
    latestBidRef.current = { points: sanitizedPoints, teamId: team ? team.id : null };
    setAuctionState((prev) =>
      prev
        ? {
            ...prev,
            currentBidPoints: sanitizedPoints,
            winningTeamId: team ? team.id : null,
            winningTeamName: team ? team.name : null,
            winningTeamLogo: team ? team.logoUrl : null,
            winningTeamRemainingPurse: team ? team.remainingPurse : null,
            playerStatus: 'bidding',
            updatedAt: now
          }
        : prev
    );

    // Keep bid sync packets tiny (<200 bytes) across 10-20 concurrent devices; viewers resolve base64 logos from cached teams
    const leanTeamLogo = team?.logoUrl && team.logoUrl.length <= 2048 ? team.logoUrl : '';

    try {
      await updateDoc(doc(db, 'auctionState', auctionId), {
        currentBidPoints: sanitizedPoints,
        winningTeamId: team ? team.id : null,
        winningTeamName: team ? team.name : null,
        winningTeamLogo: team ? leanTeamLogo : null,
        winningTeamRemainingPurse: team ? team.remainingPurse : null,
        playerStatus: 'bidding',
        updatedAt: now
      });
    } catch (err) {
      console.error('Bid update failed:', err);
      setActionError('Failed to sync bid. Please retry.');
    }
  };

  // Direct 1-Click Team Bidding (+5 PTS or Base) — Optimistic for 0ms lag during rapid bidding wars
  const handleDirectTeamBid = async (team: Team, explicitPoints?: number) => {
    if (!currentPlayer || !auctionState || !auctionState.currentPlayerId) return;

    if (auctionState.status === 'paused') {
      setActionError('Auction is paused. Click Resume Auction before placing bids.');
      return;
    }

    const activeMaxSquadSize =
      typeof auction?.maxSquadSize === 'number' && auction.maxSquadSize >= 1
        ? Math.floor(auction.maxSquadSize)
        : 15;
    if ((team.purchasedPlayerCount || 0) >= activeMaxSquadSize) {
      setActionError(
        `Squad full: ${team.name} already has ${team.purchasedPlayerCount || 0}/${activeMaxSquadSize} players.`
      );
      return;
    }

    const basePrice = currentPlayer.basePoints || 50;
    const hasExistingBidder = Boolean(latestBidRef.current.teamId || auctionState.winningTeamId);
    const latestPrice = hasExistingBidder
      ? Math.max(latestBidRef.current.points, auctionState.currentBidPoints || basePrice)
      : basePrice;

    const newBid =
      explicitPoints !== undefined
        ? explicitPoints
        : hasExistingBidder
        ? latestPrice + 5
        : basePrice;

    if (team.remainingPurse < newBid) {
      setActionError(
        `Insufficient purse: ${team.name} has ${team.remainingPurse} PTS left (bid requires ${newBid} PTS).`
      );
      return;
    }

    const now = new Date().toISOString();

    // Instant optimistic update so rapid clicks never collide or feel laggy
    latestBidRef.current = { points: newBid, teamId: team.id };
    setBidPoints(newBid);
    setSelectedTeamId(team.id);
    setActionError(null);
    setAuctionState((prev) =>
      prev
        ? {
            ...prev,
            currentBidPoints: newBid,
            winningTeamId: team.id,
            winningTeamName: team.name,
            winningTeamLogo: team.logoUrl,
            winningTeamRemainingPurse: team.remainingPurse,
            playerStatus: 'bidding',
            updatedAt: now
          }
        : prev
    );

    // Keep rapid-fire bid updates tiny (<200 bytes) so 10-20 concurrent devices update instantaneously
    const leanTeamLogo = team.logoUrl && team.logoUrl.length <= 2048 ? team.logoUrl : '';

    try {
      await updateDoc(doc(db, 'auctionState', auctionId), {
        currentBidPoints: Number(newBid),
        winningTeamId: team.id,
        winningTeamName: team.name,
        winningTeamLogo: leanTeamLogo,
        winningTeamRemainingPurse: team.remainingPurse,
        playerStatus: 'bidding',
        updatedAt: now
      });
      flashSuccess(`${team.name} leads at ${newBid} PTS`);
    } catch (err) {
      console.error('Direct team bid failed:', err);
      setActionError('Failed to record bid. Please try again.');
    }
  };

  // Mark SOLD (single atomic Firestore batch commit)
  const handleMarkSold = async () => {
    if (!currentPlayer || !auctionState) return;
    setActionError(null);

    if (auctionState.status === 'paused') {
      setActionError('Auction is paused. Resume before marking player SOLD.');
      return;
    }

    const winningId = selectedTeamId || latestBidRef.current.teamId;
    if (!winningId) {
      setActionError('Select a bidding team before marking player as SOLD.');
      return;
    }

    const winningTeam = teams.find((t) => t.id === winningId);
    if (!winningTeam) {
      setActionError('Invalid winning team selected.');
      return;
    }

    const activeMaxSquadSize =
      typeof auction?.maxSquadSize === 'number' && auction.maxSquadSize >= 1
        ? Math.floor(auction.maxSquadSize)
        : 15;
    if ((winningTeam.purchasedPlayerCount || 0) >= activeMaxSquadSize) {
      setActionError(
        `${winningTeam.name} has reached the maximum squad size (${activeMaxSquadSize} players).`
      );
      return;
    }

    const finalPoints = bidPoints || latestBidRef.current.points;
    if (finalPoints > winningTeam.remainingPurse) {
      setActionError(
        `Bid of ${finalPoints} PTS exceeds ${winningTeam.name}'s remaining purse (${winningTeam.remainingPurse} PTS).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const newRemainingPurse = winningTeam.remainingPurse - finalPoints;
      const newTotalSpent = (winningTeam.totalSpent || 0) + finalPoints;
      const newCount = (winningTeam.purchasedPlayerCount || 0) + 1;

      const batch = writeBatch(db);

      batch.update(doc(db, 'teams', winningTeam.id), {
        remainingPurse: newRemainingPurse,
        totalSpent: newTotalSpent,
        purchasedPlayerCount: newCount,
        updatedAt: now
      });

      batch.update(doc(db, 'players', currentPlayer.id), {
        status: 'sold',
        soldPoints: finalPoints,
        soldToTeamId: winningTeam.id,
        soldToTeamName: winningTeam.name,
        soldToTeamLogo: winningTeam.logoUrl,
        updatedAt: now
      });

      const soldStateUpdate: Partial<AuctionState> = {
        playerStatus: 'sold',
        currentBidPoints: finalPoints,
        winningTeamId: winningTeam.id,
        winningTeamName: winningTeam.name,
        winningTeamLogo: leanMediaUrl(winningTeam.logoUrl),
        winningTeamRemainingPurse: newRemainingPurse,
        lastSoldPlayerName: currentPlayer.name,
        lastSoldPlayerPhoto: leanMediaUrl(currentPlayer.photoUrl),
        lastSoldPoints: finalPoints,
        lastSoldTeamName: winningTeam.name,
        lastSoldTeamLogo: leanMediaUrl(winningTeam.logoUrl),
        updatedAt: now
      };

      batch.update(doc(db, 'auctionState', auctionId), soldStateUpdate);

      // Optimistic local state update — stage stays on decided player until Admin explicitly clicks Release Next Player
      setAuctionState((prev) => (prev ? { ...prev, ...soldStateUpdate } : prev));

      await batch.commit();

      setShowCelebration(true);
      if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = window.setTimeout(() => setShowCelebration(false), 3800);
      flashSuccess(
        `${currentPlayer.name} SOLD to ${winningTeam.name} for ${finalPoints} PTS. Click Release Next Player when ready.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark player sold');
    } finally {
      setSubmitting(false);
    }
  };

  // Mark UNSOLD (single atomic batch commit — no auto-advance; Admin releases next player)
  const handleMarkUnsold = async () => {
    if (!currentPlayer || !auctionState) return;

    if (auctionState.status === 'paused') {
      setActionError('Auction is paused. Resume before marking player UNSOLD.');
      return;
    }

    setSubmitting(true);
    setActionError(null);

    try {
      const now = new Date().toISOString();
      const batch = writeBatch(db);

      batch.update(doc(db, 'players', currentPlayer.id), {
        status: 'unsold',
        soldPoints: 0,
        soldToTeamId: null,
        soldToTeamName: null,
        updatedAt: now
      });

      const unsoldStateUpdate: Partial<AuctionState> = {
        playerStatus: 'unsold',
        winningTeamId: null,
        winningTeamName: null,
        winningTeamLogo: null,
        lastUnsoldPlayerName: currentPlayer.name,
        lastUnsoldPlayerPhoto: leanMediaUrl(currentPlayer.photoUrl),
        lastUnsoldPlayerRole: currentPlayer.role,
        lastUnsoldBasePoints: currentPlayer.basePoints,
        updatedAt: now
      };

      batch.update(doc(db, 'auctionState', auctionId), unsoldStateUpdate);

      // Optimistic local state update — stage stays on decided player until Admin explicitly clicks Release Next Player
      setAuctionState((prev) => (prev ? { ...prev, ...unsoldStateUpdate } : prev));

      await batch.commit();
      flashSuccess(
        `${currentPlayer.name} marked UNSOLD. Click Release Next Player when ready.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark player unsold');
    } finally {
      setSubmitting(false);
    }
  };

  // Admin-only Release Next Player (within the currently released slot or Unsold Round — never auto-advances)
  const handleNextPlayer = async () => {
    if (auctionState?.status === 'paused' || auctionState?.status === 'completed') {
      if (auctionState?.status === 'paused') {
        setActionError('Auction is paused. Resume before releasing the next player.');
      }
      return;
    }

    setSubmitting(true);
    setActionError(null);

    try {
      const now = new Date().toISOString();
      const currentRound = auctionState?.round || 'regular';
      const batch = writeBatch(db);

      if (currentRound === 'regular') {
        const activeSlot =
          auctionState?.activeSlotNumber ?? currentPlayer?.slotNumber ?? null;

        // Strictly stay inside the currently released slot
        const nextPlayerInSlot =
          activeSlot !== null
            ? players.find(
                (p) => p.status === 'upcoming' && (p.slotNumber || 1) === activeSlot
              )
            : players.find((p) => p.status === 'upcoming');

        if (nextPlayerInSlot) {
          const slotLabel =
            nextPlayerInSlot.slotName?.trim() ||
            auctionState?.activeSlotName ||
            `Slot ${nextPlayerInSlot.slotNumber || 1}`;

          batch.update(doc(db, 'players', nextPlayerInSlot.id), {
            status: 'current',
            updatedAt: now
          });

          const nextStateUpdate: Partial<AuctionState> = {
            activeSlotNumber: nextPlayerInSlot.slotNumber || 1,
            activeSlotName: slotLabel,
            slotReleaseStatus: 'slot_active',
            currentPlayerId: nextPlayerInSlot.id,
            currentPlayerName: nextPlayerInSlot.name,
            currentPlayerRole: nextPlayerInSlot.role,
            currentPlayerPhoto: leanMediaUrl(nextPlayerInSlot.photoUrl),
            currentPlayerBasePoints: nextPlayerInSlot.basePoints,
            currentPlayerSlotNumber: nextPlayerInSlot.slotNumber || 1,
            currentPlayerSlotName: slotLabel,
            playerStatus: 'bidding',
            currentBidPoints: nextPlayerInSlot.basePoints,
            winningTeamId: null,
            winningTeamName: null,
            winningTeamLogo: null,
            winningTeamRemainingPurse: null,
            updatedAt: now
          };

          batch.update(doc(db, 'auctionState', auctionId), nextStateUpdate);
          setAuctionState((prev) => (prev ? { ...prev, ...nextStateUpdate } : prev));

          await batch.commit();
          setBidPoints(nextPlayerInSlot.basePoints);
          setSelectedTeamId('');
          latestBidRef.current = { points: nextPlayerInSlot.basePoints, teamId: null };
          flashSuccess(`Released ${nextPlayerInSlot.name} onto the auction stage.`);
        } else {
          // Active slot finished — ALWAYS pause on Slot Release Control so Admin decides next slot, Unsold Round, or Finish
          const awaitingUpdate: Partial<AuctionState> = {
            activeSlotNumber: null,
            activeSlotName: null,
            slotReleaseStatus: 'awaiting_slot',
            currentPlayerId: null,
            playerStatus: 'idle',
            winningTeamId: null,
            winningTeamName: null,
            winningTeamLogo: null,
            winningTeamRemainingPurse: null,
            updatedAt: now
          };

          batch.update(doc(db, 'auctionState', auctionId), awaitingUpdate);
          batch.update(doc(db, 'auctions', auctionId), {
            activeSlotNumber: null,
            updatedAt: now
          });

          setAuctionState((prev) => (prev ? { ...prev, ...awaitingUpdate } : prev));

          await batch.commit();
          setSelectedTeamId('');

          const hasOtherUnreleasedSlots = players.some((p) => p.status === 'upcoming');
          const remainingUnsoldCount = players.filter((p) => p.status === 'unsold').length;

          if (hasOtherUnreleasedSlots) {
            flashSuccess('Current slot completed! Release the next slot whenever you are ready.');
          } else if (remainingUnsoldCount > 0) {
            flashSuccess(
              `All regular slots completed! Click "Start Unsold Player Round (${remainingUnsoldCount})" whenever you are ready.`
            );
          } else {
            flashSuccess(
              'All slots completed! Click "Finish" to complete the auction and download the Excel sheet.'
            );
          }
        }
      } else {
        const currentIdx = players.findIndex((p) => p.id === auctionState?.currentPlayerId);
        const remainingUnsold = players.filter(
          (p, idx) =>
            p.status === 'unsold' &&
            p.id !== auctionState?.currentPlayerId &&
            (currentIdx === -1 || idx > currentIdx)
        );

        if (remainingUnsold.length > 0) {
          const nextUnsold = remainingUnsold[0];
          batch.update(doc(db, 'players', nextUnsold.id), {
            status: 'current',
            round: 'unsold',
            updatedAt: now
          });

          const nextUnsoldUpdate: Partial<AuctionState> = {
            round: 'unsold',
            slotReleaseStatus: 'unsold_round',
            currentPlayerId: nextUnsold.id,
            currentPlayerName: nextUnsold.name,
            currentPlayerRole: nextUnsold.role,
            currentPlayerPhoto: leanMediaUrl(nextUnsold.photoUrl),
            currentPlayerBasePoints: nextUnsold.basePoints,
            currentPlayerSlotNumber: nextUnsold.slotNumber || 1,
            currentPlayerSlotName: nextUnsold.slotName || 'Unsold Player Round',
            playerStatus: 'bidding',
            currentBidPoints: nextUnsold.basePoints,
            winningTeamId: null,
            winningTeamName: null,
            winningTeamLogo: null,
            winningTeamRemainingPurse: null,
            updatedAt: now
          };

          batch.update(doc(db, 'auctionState', auctionId), nextUnsoldUpdate);
          setAuctionState((prev) => (prev ? { ...prev, ...nextUnsoldUpdate } : prev));

          await batch.commit();
          setBidPoints(nextUnsold.basePoints);
          setSelectedTeamId('');
          latestBidRef.current = { points: nextUnsold.basePoints, teamId: null };
          flashSuccess(`Released ${nextUnsold.name} (Unsold Round) onto the stage.`);
        } else {
          const unsoldDoneUpdate: Partial<AuctionState> = {
            round: 'regular',
            slotReleaseStatus: 'awaiting_slot',
            currentPlayerId: null,
            playerStatus: 'idle',
            winningTeamId: null,
            winningTeamName: null,
            winningTeamLogo: null,
            winningTeamRemainingPurse: null,
            updatedAt: now
          };

          batch.update(doc(db, 'auctionState', auctionId), unsoldDoneUpdate);
          batch.update(doc(db, 'auctions', auctionId), {
            round: 'regular',
            activeSlotNumber: null,
            updatedAt: now
          });
          setAuctionState((prev) => (prev ? { ...prev, ...unsoldDoneUpdate } : prev));

          await batch.commit();
          flashSuccess(
            'All players in this unsold round have been processed. Start another Unsold Round or click Finish to download Excel.'
          );
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to release next player');
    } finally {
      setSubmitting(false);
    }
  };

  // Pause / Resume (atomic batch)
  const handleTogglePause = async () => {
    if (!auctionState) return;
    const newStatus = auctionState.status === 'live' ? 'paused' : 'live';
    const now = new Date().toISOString();
    setAuctionState((prev) => (prev ? { ...prev, status: newStatus, updatedAt: now } : prev));
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'auctionState', auctionId), { status: newStatus, updatedAt: now });
      batch.update(doc(db, 'auctions', auctionId), { status: newStatus, updatedAt: now });
      await batch.commit();
    } catch (err) {
      console.error('Pause toggle failed:', err);
    }
  };

  // Finish Auction (atomic batch + immediate full Excel export from Admin Panel)
  const handleFinishAuction = async () => {
    try {
      const now = new Date().toISOString();
      const completedUpdate: Partial<AuctionState> = {
        status: 'completed',
        currentPlayerId: null,
        playerStatus: 'idle',
        winningTeamId: null,
        winningTeamName: null,
        winningTeamLogo: null,
        winningTeamRemainingPurse: null,
        updatedAt: now
      };
      setAuctionState((prev) => (prev ? { ...prev, ...completedUpdate } : prev));
      const batch = writeBatch(db);
      batch.update(doc(db, 'auctionState', auctionId), completedUpdate);
      batch.update(doc(db, 'auctions', auctionId), { status: 'completed', updatedAt: now });
      await batch.commit();

      try {
        exportAuctionResultsToExcel(
          auction ? { ...auction, status: 'completed' } : null,
          teams,
          players
        );
      } catch (excelErr) {
        console.warn('Auto Excel download notice:', excelErr);
      }
      flashSuccess('Auction completed! Full Excel sheet (sold players, teams & points) downloaded.');
    } catch (err) {
      console.error('Finish auction failed:', err);
      setActionError('Failed to complete auction. Please try again.');
    }
  };

  // Save admin-decided squad size per team live
  const handleSaveSquadSize = async () => {
    const parsed = Math.max(1, Math.min(50, Math.floor(Number(squadSizeDraft) || 15)));
    setSquadSizeDraft(parsed);
    setSavingSquadSize(true);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'auctions', auctionId), {
        maxSquadSize: parsed,
        updatedAt: new Date().toISOString()
      });
      flashSuccess(`Squad size updated to ${parsed} players per team.`);
    } catch (err) {
      console.error('Failed to update squad size:', err);
      setActionError('Failed to update squad size. Please try again.');
    } finally {
      setSavingSquadSize(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060c16] flex items-center justify-center text-white">
        <div className="w-10 h-10 border-4 border-[#f5d77f] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const selectedWinningTeam = teams.find((t) => t.id === selectedTeamId);
  const activeHoldingTeam = teams.find(
    (t) => t.id === (auctionState?.winningTeamId || selectedTeamId)
  );
  const currentLiveBidPoints =
    auctionState?.currentBidPoints || bidPoints || currentPlayer?.basePoints || 50;

  const soldPlayersList = players
    .filter((p) => p.status === 'sold')
    .sort((a, b) => (b.soldPoints ?? b.basePoints) - (a.soldPoints ?? a.basePoints));
  const totalPointsSpent = soldPlayersList.reduce(
    (sum, p) => sum + (p.soldPoints ?? p.basePoints ?? 0),
    0
  );
  const maxSquadSize =
    typeof auction?.maxSquadSize === 'number' && auction.maxSquadSize >= 1
      ? Math.floor(auction.maxSquadSize)
      : 15;
  const isAuctionCompleted =
    auctionState?.status === 'completed' || auction?.status === 'completed';
  const isAuctionLocked =
    !isAuctionCompleted &&
    auctionState?.status !== 'live' &&
    auctionState?.status !== 'paused';

  return (
    <div className="relative min-h-[100dvh] bg-[#060c16] text-white p-3 sm:p-5 lg:p-6 xl:p-8 overflow-x-clip selection:bg-[#f5d77f] selection:text-[#060c16]">
      <AuctionLiveBackdrop
        intensity={auctionState?.status === 'live' ? 'live' : 'ambient'}
      />
      <CelebrationConfetti active={showCelebration} />
      <PlayerDecisionPopup auctionState={auctionState} teams={teams} players={players} />

      {/* TOP HEADER */}
      <header className="relative z-10 max-w-7xl mx-auto flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-4 pb-4 sm:pb-5 border-b border-[#162b4a]">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            onClick={onBack}
            className="h-10 w-10 rounded-xl bg-[#0a1526] border border-[#162b4a] hover:border-[#f5d77f]/50 text-[#c5d3e8] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Back to Admin Dashboard"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0a1526] border border-[#f5d77f]/55 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
              alt="ZPL Official Crest"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#f5d77f]">
              <span>Admin Control Desk</span>
              {auctionState?.round === 'unsold' ? (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="text-rose-400">Unsold Round</span>
                </>
              ) : auctionState?.activeSlotNumber ? (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="text-emerald-300">
                    Slot {auctionState.activeSlotNumber}
                    {auctionState.activeSlotName &&
                    auctionState.activeSlotName !== `Slot ${auctionState.activeSlotNumber}`
                      ? ` (${auctionState.activeSlotName})`
                      : ''}
                  </span>
                </>
              ) : null}
            </div>
            <h1 className="text-base sm:text-xl lg:text-2xl font-black text-white tracking-tight truncate">
              {auction?.name || 'Live Auction Control'}
            </h1>
          </div>
        </div>

        {/* ACTION BAR */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button
            onClick={() => setShowPreAuctionPhotoManager(true)}
            className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-[#0a1526] hover:bg-[#10223d] border border-[#f5d77f]/35 text-[11px] sm:text-xs font-bold text-[#f5d77f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Photos ({auction?.preAuctionPhotos?.length || 0})</span>
          </button>

          <a
            href={`?auction=${auctionId}`}
            target="_blank"
            rel="noreferrer"
            className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] text-[11px] sm:text-xs font-black text-[#060c16] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Public Screen</span>
          </a>

          <button
            onClick={onViewResults}
            className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-[#0a1526] hover:bg-[#10223d] border border-[#162b4a] text-[11px] sm:text-xs font-bold text-[#c5d3e8] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f5d77f] shrink-0" />
            <span>Results</span>
          </button>

          <button
            type="button"
            onClick={() => exportAuctionResultsToExcel(auction, teams, players)}
            title="Download full auction results and team squads as Excel (.xlsx)"
            className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/45 text-[11px] sm:text-xs font-bold text-emerald-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
            <span>Export Excel</span>
          </button>

          {isAuctionLocked && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleStartAuction}
              className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-3 sm:px-4 rounded-xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] text-[#060c16] font-black text-[11px] sm:text-xs uppercase tracking-wider transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-md"
            >
              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
              <span>Start Auction</span>
            </button>
          )}

          {auctionState?.status === 'live' && (
            <button
              onClick={handleTogglePause}
              className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-[#f5d77f]/15 hover:bg-[#f5d77f]/25 border border-[#f5d77f]/50 text-[#f5d77f] font-bold text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Pause</span>
            </button>
          )}

          {auctionState?.status === 'paused' && (
            <button
              onClick={handleTogglePause}
              className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Resume</span>
            </button>
          )}

          {!isAuctionCompleted && !isAuctionLocked && (
            <button
              onClick={handleFinishAuction}
              className="h-9 sm:h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-200 font-bold text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <StopCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Finish</span>
            </button>
          )}
        </div>
      </header>

      {/* FEEDBACK MESSAGES */}
      {(actionError || actionSuccess) && (
        <div className="max-w-7xl mx-auto my-4 space-y-2">
          {actionError && (
            <div className="p-3.5 rounded-2xl bg-rose-950/85 border border-rose-500/70 text-rose-100 text-sm flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span className="font-semibold">{actionError}</span>
            </div>
          )}
          {actionSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-950/85 border border-emerald-500/70 text-emerald-100 text-sm flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="font-semibold">{actionSuccess}</span>
            </div>
          )}
        </div>
      )}

      {/* MOBILE / TABLET TAB SWITCHER */}
      <div className="relative z-10 max-w-7xl mx-auto lg:hidden mt-4 mb-4">
        <div className="grid grid-cols-3 p-1 rounded-2xl bg-[#0a1526] border border-[#162b4a] gap-1">
          <button
            type="button"
            onClick={() => setMobileTab('desk')}
            className={`min-h-[42px] py-2 px-2 rounded-xl text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mobileTab === 'desk'
                ? 'bg-[#f5d77f] text-[#060c16]'
                : 'text-[#a1b3cb] hover:text-white'
            }`}
          >
            <Gavel className="w-3.5 h-3.5 shrink-0" />
            <span>Bidding</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('teams')}
            className={`min-h-[42px] py-2 px-2 rounded-xl text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mobileTab === 'teams'
                ? 'bg-[#f5d77f] text-[#060c16]'
                : 'text-[#a1b3cb] hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>Purses ({teams.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('queue')}
            className={`min-h-[42px] py-2 px-2 rounded-xl text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mobileTab === 'queue'
                ? 'bg-[#f5d77f] text-[#060c16]'
                : 'text-[#a1b3cb] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Slots ({slotSummaries.length})</span>
          </button>
        </div>
      </div>

      {/* MAIN CONTROL DESK */}
      <div className="relative z-10 max-w-7xl mx-auto mt-4 sm:mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        {/* LEFT COLUMN: ACTIVE PLAYER & LIVE BID CONTROLS */}
        <div className={`lg:col-span-8 space-y-5 min-w-0 ${mobileTab === 'desk' ? 'block' : 'hidden lg:block'}`}>
          {isAuctionCompleted ? (
            <div className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/40 p-5 sm:p-7 lg:p-8 space-y-6 shadow-xl">
              <div className="text-center space-y-2.5 max-w-2xl mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                </div>
                <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-white">
                  Auction Completed &mdash; Official Excel Data Ready
                </h2>
                <p className="text-xs sm:text-sm text-[#c5d3e8] leading-relaxed">
                  Download the complete Excel workbook containing every sold player, winning franchise, final points, unsold players, and individual team squad sheets.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                <div className="rounded-2xl bg-[#060c16] border border-[#162b4a] p-3 sm:p-4 text-center">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#a1b3cb] block">
                    Sold
                  </span>
                  <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">
                    {soldPlayersList.length}
                  </span>
                </div>
                <div className="rounded-2xl bg-[#060c16] border border-[#162b4a] p-3 sm:p-4 text-center">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#a1b3cb] block">
                    Unsold
                  </span>
                  <span className="text-xl sm:text-2xl font-black text-rose-400 tabular-nums">
                    {unsoldPlayers.length}
                  </span>
                </div>
                <div className="rounded-2xl bg-[#060c16] border border-[#162b4a] p-3 sm:p-4 text-center">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#a1b3cb] block">
                    Total Spent
                  </span>
                  <span className="text-xl sm:text-2xl font-black text-[#f5d77f] tabular-nums">
                    {totalPointsSpent.toLocaleString()} PTS
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => exportAuctionResultsToExcel(auction, teams, players)}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] text-[#060c16] font-black text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.98] cursor-pointer"
                >
                  <FileSpreadsheet className="w-5 h-5 shrink-0" />
                  <span>Download Full Auction Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={onViewResults}
                  className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#060c16] hover:bg-[#10223d] border border-[#f5d77f]/40 text-[#f5d77f] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>Open Full Results Page</span>
                </button>
              </div>

              {/* SOLD PLAYERS SUMMARY TABLE (PLAYER -> TEAM -> POINTS) */}
              <div className="rounded-2xl bg-[#060c16] border border-[#162b4a] overflow-hidden">
                <div className="px-4 py-3 bg-[#0c1a30] border-b border-[#162b4a] flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#f5d77f]">
                    Sold Players Summary ({soldPlayersList.length})
                  </h3>
                  <span className="text-[11px] font-semibold text-[#a1b3cb]">
                    Player &bull; Team &bull; Points
                  </span>
                </div>

                {soldPlayersList.length === 0 ? (
                  <p className="p-6 text-center text-xs sm:text-sm text-[#a1b3cb]">
                    No players were marked sold in this auction.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead className="sticky top-0 bg-[#081220] text-[10px] sm:text-xs font-black uppercase tracking-wider text-[#a1b3cb] border-b border-[#162b4a]">
                        <tr>
                          <th className="py-2.5 px-3 sm:px-4">#</th>
                          <th className="py-2.5 px-3 sm:px-4">Player</th>
                          <th className="py-2.5 px-3 sm:px-4">Sold To Team</th>
                          <th className="py-2.5 px-3 sm:px-4 text-right">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#162b4a]/70">
                        {soldPlayersList.map((p, idx) => (
                          <tr key={p.id} className="hover:bg-[#0c1a30]/50">
                            <td className="py-2.5 px-3 sm:px-4 text-[#a1b3cb] font-bold tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 sm:px-4">
                              <span className="font-bold text-white block">{p.name}</span>
                              <span className="text-[10px] sm:text-xs text-[#a1b3cb]">{p.role}</span>
                            </td>
                            <td className="py-2.5 px-3 sm:px-4 font-bold text-[#fff4c2]">
                              {p.soldToTeamName ||
                                teams.find((t) => t.id === p.soldToTeamId)?.name ||
                                'Assigned Team'}
                            </td>
                            <td className="py-2.5 px-3 sm:px-4 text-right font-black text-emerald-400 tabular-nums whitespace-nowrap">
                              {(p.soldPoints ?? p.basePoints).toLocaleString()} PTS
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : auctionState?.round === 'unsold' &&
            auctionState?.slotReleaseStatus === 'unsold_round' &&
            !auctionState?.currentPlayerId ? (
            <div className="rounded-3xl bg-gradient-to-b from-[#102342] via-[#0a1526] to-[#060c16] border-2 border-[#f5d77f]/65 p-5 sm:p-8 lg:p-10 space-y-6 shadow-2xl text-center">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f5d77f]/15 border border-[#f5d77f]/55 text-[#f5d77f] text-[11px] sm:text-xs font-black uppercase tracking-widest mx-auto">
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Live on Mobile, Tablet, Laptop, TV &amp; Projector</span>
              </div>

              <div className="space-y-2.5 max-w-2xl mx-auto">
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight bg-gradient-to-b from-white via-[#fff4c2] to-[#e0bc50] bg-clip-text text-transparent">
                  The Unsold Player Round Will Start
                </h2>
                <p className="text-xs sm:text-sm text-[#c5d3e8] leading-relaxed">
                  All connected screens are currently displaying{' '}
                  <strong className="text-[#fff4c2]">&ldquo;The Unsold Player Round Will Start&rdquo;</strong>.{' '}
                  {unsoldPlayers.length > 0
                    ? `${unsoldPlayers.length} unsold ${unsoldPlayers.length === 1 ? 'player is' : 'players are'} shuffled and waiting for you to release them one by one.`
                    : 'No unsold players remain.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
                {unsoldPlayers.length > 0 && (
                  <button
                    type="button"
                    disabled={submitting || auctionState.status === 'paused'}
                    onClick={handleNextPlayer}
                    className="min-h-[52px] px-7 py-3 rounded-2xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] text-[#060c16] font-black text-sm sm:text-base uppercase tracking-wider inline-flex items-center justify-center gap-2.5 shadow-xl transition-all cursor-pointer disabled:opacity-45"
                  >
                    <Play className="w-5 h-5 fill-current shrink-0" />
                    <span>Release First Unsold Player</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFinishAuction}
                  className="min-h-[52px] px-5 py-3 rounded-2xl bg-[#060c16] hover:bg-rose-950/75 border border-rose-500/45 text-rose-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <StopCircle className="w-4 h-4 shrink-0" />
                  <span>Finish Auction &amp; Export Excel</span>
                </button>
              </div>
            </div>
          ) : isAuctionLocked ? (
            <div className="rounded-3xl bg-gradient-to-b from-[#102342] via-[#0a1526] to-[#060c16] border-2 border-[#f5d77f]/55 p-5 sm:p-8 lg:p-10 space-y-6 shadow-2xl">
              <div className="text-center space-y-3 max-w-xl mx-auto">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#f5d77f]/15 border border-[#f5d77f]/55 flex items-center justify-center mx-auto shadow-lg">
                  <Lock className="w-7 h-7 sm:w-8 sm:h-8 text-[#f5d77f]" />
                </div>
                <p className="text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] text-[#f5d77f]">
                  Admin Panel Locked
                </p>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight">
                  Ready to Start Auction
                </h2>
                <p className="text-[#c5d3e8] text-xs sm:text-sm leading-relaxed">
                  All slot releases, player controls, and bidding tools are locked until you click{' '}
                  <strong className="text-[#fff4c2]">Start Auction</strong>. Once started, every control unlocks immediately so you can release any slot in any order.
                </p>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={submitting || slotSummaries.length === 0}
                    onClick={handleStartAuction}
                    className="w-full sm:w-auto min-h-[54px] px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] text-[#060c16] font-black text-base sm:text-lg uppercase tracking-wider inline-flex items-center justify-center gap-2.5 shadow-[0_12px_36px_rgba(245,215,127,0.35)] transition-all cursor-pointer disabled:opacity-45"
                  >
                    <Unlock className="w-5 h-5 shrink-0" />
                    <span>{submitting ? 'Starting...' : 'Start Auction & Unlock Controls'}</span>
                  </button>
                </div>
              </div>

              {/* LOCKED SLOTS PREVIEW */}
              {slotSummaries.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#060c16] border border-[#162b4a] text-center text-sm text-[#a1b3cb]">
                  No players found in any slot yet. Add players in Manage Players first.
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-[#162b4a]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black uppercase tracking-wider text-[#a1b3cb] inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#f5d77f]" />
                      <span>Slots Locked Until Start ({slotSummaries.length})</span>
                    </span>
                    <span className="text-[#a1b3cb] tabular-nums">{players.length} Players Ready</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 opacity-60">
                    {slotSummaries.map((slot) => {
                      const hasCustomName =
                        slot.slotName && slot.slotName !== `Slot ${slot.slotNumber}`;
                      return (
                        <div
                          key={slot.slotNumber}
                          className="p-4 rounded-2xl border border-[#162b4a] bg-[#060c16] flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#f5d77f]">
                                Slot {slot.slotNumber}
                              </span>
                              <span className="text-[11px] font-bold text-[#a1b3cb] tabular-nums">
                                {slot.upcomingCount} ready
                              </span>
                            </div>
                            <h3 className="text-base font-black text-white truncate">
                              {hasCustomName ? slot.slotName : `Slot ${slot.slotNumber} Pool`}
                            </h3>
                          </div>
                          <button
                            type="button"
                            disabled
                            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0a1526] border border-[#162b4a] text-[#a1b3cb] text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                          >
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>Locked — Start Auction First</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#162b4a] flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowPreAuctionPhotoManager(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#060c16] hover:bg-[#10223d] border border-[#f5d77f]/35 text-[#f5d77f] font-bold text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span>Manage Pre-Auction Slides ({auction?.preAuctionPhotos?.length || 0})</span>
                </button>
              </div>
            </div>
          ) : !auctionState?.currentPlayerId ? (
            <div className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/25 p-5 sm:p-8 lg:p-10 space-y-6 shadow-xl">
              <div className="text-center space-y-2 max-w-xl mx-auto">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#f5d77f]/15 border border-[#f5d77f]/40 flex items-center justify-center mx-auto">
                  <Layers className="w-6 h-6 sm:w-7 sm:h-7 text-[#f5d77f]" />
                </div>
                <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-white">
                  {soldPlayersList.length > 0 || unsoldPlayers.length > 0
                    ? 'Slot Complete — Release Next Slot'
                    : 'Auction Unlocked — Choose Any Slot to Release'}
                </h2>
                <p className="text-[#a1b3cb] text-xs sm:text-sm leading-relaxed">
                  Only the Admin releases slots and each next player. Pick any slot in any order (for example, release Slot 3 first) — players inside the slot are jumbled and stay under full Admin release control.
                </p>
              </div>

              {slotSummaries.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#060c16] border border-[#162b4a] text-center text-sm text-[#a1b3cb]">
                  No players found in any slot yet. Add players in Manage Players first.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {slotSummaries.map((slot) => {
                    const hasCustomName =
                      slot.slotName && slot.slotName !== `Slot ${slot.slotNumber}`;
                    const canRelease = slot.upcomingCount > 0 && !submitting;

                    return (
                      <div
                        key={slot.slotNumber}
                        className={`p-4 rounded-2xl border flex flex-col justify-between gap-3.5 transition-colors ${
                          slot.isCompleted
                            ? 'bg-[#060c16]/65 border-[#162b4a] opacity-70'
                            : 'bg-[#060c16] border-[#f5d77f]/30 hover:border-[#f5d77f]/65'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-[#f5d77f]">
                              Slot {slot.slotNumber}
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums ${
                                slot.isCompleted
                                  ? 'text-emerald-400'
                                  : 'text-[#c5d3e8]'
                              }`}
                            >
                              {slot.isCompleted
                                ? 'Completed'
                                : `${slot.upcomingCount} ready`}
                            </span>
                          </div>
                          <h3 className="text-base sm:text-lg font-black text-white truncate">
                            {hasCustomName ? slot.slotName : `Slot ${slot.slotNumber} Pool`}
                          </h3>
                          <p className="text-[11px] text-[#a1b3cb] tabular-nums">
                            {slot.totalCount} total &middot; {slot.soldCount} sold &middot;{' '}
                            {slot.unsoldCount} unsold
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={!canRelease}
                          onClick={() => handleReleaseSlot(slot.slotNumber)}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap ${
                            slot.isCompleted
                              ? 'bg-[#0a1526] text-[#a1b3cb] border border-[#162b4a] cursor-not-allowed'
                              : 'bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] text-[#060c16] cursor-pointer disabled:opacity-50'
                          }`}
                        >
                          <Play className="w-4 h-4 fill-current shrink-0" />
                          <span>
                            {slot.isCompleted
                              ? `Slot ${slot.slotNumber} Done`
                              : `Release Slot ${slot.slotNumber}`}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-4 border-t border-[#162b4a] flex flex-wrap items-center justify-center gap-3">
                {unsoldPlayers.length > 0 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleStartUnsoldRound}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Start Unsold Player Round ({unsoldPlayers.length})</span>
                  </button>
                )}

                {upcomingPlayers.length === 0 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleFinishAuction}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Finish Auction &amp; Download Excel</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPreAuctionPhotoManager(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#060c16] hover:bg-[#10223d] border border-[#f5d77f]/35 text-[#f5d77f] font-bold text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span>Manage Pre-Auction Slides ({auction?.preAuctionPhotos?.length || 0})</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/25 p-4 sm:p-6 shadow-xl space-y-5">
              {/* CURRENT PLAYER STATUS BAR */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b4a] pb-3.5 text-xs">
                <div className="flex items-center flex-wrap gap-2">
                  <span className="uppercase font-bold tracking-wider text-[#a1b3cb]">
                    On Stage
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md font-black uppercase ${
                      auctionState.playerStatus === 'sold'
                        ? 'bg-emerald-500 text-[#060c16]'
                        : auctionState.playerStatus === 'unsold'
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#f5d77f] text-[#060c16]'
                    }`}
                  >
                    {auctionState.playerStatus}
                  </span>
                </div>

                <span className="text-[#a1b3cb] font-semibold">
                  {auctionState.round === 'unsold'
                    ? 'Unsold Player Round'
                    : auctionState.activeSlotNumber
                    ? `Slot ${auctionState.activeSlotNumber}${
                        auctionState.activeSlotName &&
                        auctionState.activeSlotName !== `Slot ${auctionState.activeSlotNumber}`
                          ? ` · ${auctionState.activeSlotName}`
                          : ''
                      } (${activeSlotUpcomingPlayers.length} left)`
                    : 'Regular Round'}
                </span>
              </div>

              {/* SOLD / UNSOLD CONFIRMATION STRIP WITH ADMIN-ONLY RELEASE NEXT PLAYER BUTTON */}
              {auctionState.playerStatus === 'sold' && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-950/75 border border-emerald-500/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <p className="text-sm sm:text-base font-black text-white uppercase text-center sm:text-left">
                    {(currentPlayer?.name || auctionState.currentPlayerName)?.toUpperCase()} SOLD TO{' '}
                    <span className="text-emerald-300">
                      {(auctionState.winningTeamName || 'Winning Team')?.toUpperCase()}
                    </span>{' '}
                    &middot;{' '}
                    <span className="text-[#f5d77f] tabular-nums">
                      {auctionState.currentBidPoints} PTS
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={submitting || auctionState.status === 'paused'}
                    onClick={handleNextPlayer}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] text-[#060c16] font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-45 whitespace-nowrap shadow-md"
                  >
                    <span>Release Next Player</span>
                    <SkipForward className="w-4 h-4 fill-current shrink-0" />
                  </button>
                </div>
              )}

              {auctionState.playerStatus === 'unsold' && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-950/75 border border-rose-500/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <p className="text-sm sm:text-base font-black text-white uppercase text-center sm:text-left">
                    {(currentPlayer?.name || auctionState.currentPlayerName)?.toUpperCase()} &middot; UNSOLD
                  </p>
                  <button
                    type="button"
                    disabled={submitting || auctionState.status === 'paused'}
                    onClick={handleNextPlayer}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] text-[#060c16] font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-45 whitespace-nowrap shadow-md"
                  >
                    <span>Release Next Player</span>
                    <SkipForward className="w-4 h-4 fill-current shrink-0" />
                  </button>
                </div>
              )}

              {/* CURRENT PLAYER ROW */}
              {currentPlayer && (
                <div className="relative overflow-hidden flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-[#060c16]/90 border border-[#f5d77f]/40">
                  <PlayerAuraBackdrop
                    variant={
                      auctionState.playerStatus === 'sold'
                        ? 'sold'
                        : auctionState.playerStatus === 'unsold'
                        ? 'unsold'
                        : 'bidding'
                    }
                    role={currentPlayer.role}
                    compact
                    focalPosition="auto"
                  />
                  <div className="relative z-10 shrink-0">
                    <img
                      src={currentPlayer.photoUrl}
                      alt={currentPlayer.name}
                      referrerPolicy="no-referrer"
                      className="w-22 h-22 sm:w-24 sm:h-24 rounded-2xl object-cover object-top border-2 border-[#f5d77f]/65 bg-[#0a1526] shrink-0 shadow-md"
                    />
                  </div>
                  <div className="relative z-10 flex-1 min-w-0 text-center sm:text-left space-y-1">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#f5d77f]">
                      {currentPlayer.role}
                      {(currentPlayer.slotNumber || currentPlayer.slotName) && (
                        <>
                          {' · '}Slot {currentPlayer.slotNumber || 1}
                          {currentPlayer.slotName ? ` (${currentPlayer.slotName})` : ''}
                        </>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                      {currentPlayer.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#c5d3e8] tabular-nums">
                      Base Price:{' '}
                      <strong className="text-[#f5d77f] font-black">
                        {currentPlayer.basePoints} PTS
                      </strong>
                    </p>
                  </div>
                </div>
              )}

              {/* PAUSED WARNING */}
              {auctionState.status === 'paused' && (
                <div className="p-4 rounded-2xl bg-[#f5d77f]/10 border border-[#f5d77f]/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-center sm:text-left">
                    <p className="text-sm font-black text-[#f5d77f] uppercase">Auction Paused</p>
                    <p className="text-xs text-[#c5d3e8]">
                      Resume the auction to continue placing live bids.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060c16] font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Resume Auction</span>
                  </button>
                </div>
              )}

              {/* LIVE HIGHEST BIDDER BANNER */}
              <div
                className={`p-4 sm:p-5 rounded-2xl bg-[#060c16] border-2 transition-colors ${
                  activeHoldingTeam ? 'border-[#f5d77f]' : 'border-[#162b4a]'
                }`}
              >
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 w-full sm:w-auto min-w-0">
                    {activeHoldingTeam ? (
                      <>
                        <img
                          src={activeHoldingTeam.logoUrl}
                          alt={activeHoldingTeam.name}
                          referrerPolicy="no-referrer"
                          className="w-13 h-13 rounded-2xl object-cover border-2 border-[#f5d77f] bg-[#0a1526] shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-[11px] font-black uppercase tracking-wider text-[#f5d77f] block">
                            Highest Bidder
                          </span>
                          <h3 className="text-lg sm:text-2xl font-black text-white truncate">
                            {activeHoldingTeam.name}
                          </h3>
                          <p className="text-xs text-[#a1b3cb] tabular-nums">
                            Purse Left:{' '}
                            <strong className="text-emerald-400">
                              {activeHoldingTeam.remainingPurse} PTS
                            </strong>{' '}
                            &middot; Squad: {activeHoldingTeam.purchasedPlayerCount || 0} / {maxSquadSize}
                          </p>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-[#0a1526] border border-[#162b4a] flex items-center justify-center text-[#f5d77f] shrink-0">
                          <Coins className="w-6 h-6" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#a1b3cb] block">
                            Waiting for Opening Bid
                          </span>
                          <h3 className="text-base sm:text-lg font-black text-white">
                            Tap any team below to place bid
                          </h3>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="w-full sm:w-auto text-center sm:text-right shrink-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#a1b3cb] block">
                      {activeHoldingTeam ? 'Current Bid' : 'Base Price'}
                    </span>
                    <div className="text-3xl sm:text-4xl font-black text-[#fff4c2] tracking-tight tabular-nums">
                      {currentLiveBidPoints}{' '}
                      <span className="text-sm font-bold text-[#f5d77f]">PTS</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* DIRECT 1-CLICK TEAM BIDDING GRID */}
              <div className={auctionState.status === 'paused' ? 'opacity-50 pointer-events-none' : ''}>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#f5d77f] inline-flex items-center gap-1.5">
                    <Zap className="w-4 h-4 fill-current" />
                    <span>Direct Team Bid (+5 PTS)</span>
                  </h4>
                  <span className="text-[11px] text-[#a1b3cb]">Instant Real-Time Sync</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {teams.map((t) => {
                    const isLeading = t.id === auctionState.winningTeamId;
                    const basePrice = currentPlayer?.basePoints || 50;
                    const hasBidder = Boolean(auctionState.winningTeamId);
                    const nextBidForTeam = hasBidder ? currentLiveBidPoints + 5 : basePrice + 5;
                    const teamCount = t.purchasedPlayerCount || 0;
                    const isSquadFull = teamCount >= maxSquadSize;
                    const hasEnoughPurseForNext = !isSquadFull && t.remainingPurse >= nextBidForTeam;
                    const hasEnoughPurseForBase = !isSquadFull && t.remainingPurse >= basePrice;
                    const isPaused = auctionState.status === 'paused';

                    return (
                      <div
                        key={t.id}
                        className={`p-3.5 rounded-2xl border transition-colors flex flex-col justify-between gap-2.5 ${
                          isLeading
                            ? 'bg-[#0e1e36] border-2 border-[#f5d77f]'
                            : isSquadFull
                            ? 'bg-[#060c16]/55 border-rose-500/35 opacity-60'
                            : hasEnoughPurseForNext
                            ? 'bg-[#060c16] border-[#162b4a] hover:border-[#f5d77f]/50'
                            : 'bg-[#060c16]/60 border-[#162b4a]/60 opacity-45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={t.logoUrl}
                              alt={t.name}
                              referrerPolicy="no-referrer"
                              className={`w-9 h-9 rounded-full object-cover border bg-[#0a1526] shrink-0 ${
                                isLeading ? 'border-[#f5d77f]' : 'border-[#224270]'
                              }`}
                            />
                            <div className="min-w-0">
                              <h5 className="text-sm font-black text-white truncate">{t.name}</h5>
                              <p
                                className={`text-[11px] font-bold tabular-nums ${
                                  isSquadFull || t.remainingPurse < nextBidForTeam
                                    ? 'text-rose-400'
                                    : 'text-emerald-400'
                                }`}
                              >
                                Purse: {t.remainingPurse} PTS &middot; Squad: {teamCount}/{maxSquadSize}
                              </p>
                            </div>
                          </div>

                          {isLeading ? (
                            <span className="text-xs font-black text-[#f5d77f] tabular-nums shrink-0">
                              {currentLiveBidPoints} PTS
                            </span>
                          ) : isSquadFull ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-[10px] font-black uppercase text-rose-300 shrink-0">
                              Full
                            </span>
                          ) : null}
                        </div>

                        {isSquadFull ? (
                          <div className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-rose-950/40 border border-rose-500/35 text-rose-300 font-black text-xs flex items-center justify-center uppercase tracking-wider">
                            Squad Full ({teamCount}/{maxSquadSize})
                          </div>
                        ) : !hasBidder ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isPaused || !hasEnoughPurseForBase}
                              onClick={() => handleDirectTeamBid(t, basePrice)}
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0a1526] hover:bg-[#10223d] active:scale-[0.98] disabled:opacity-40 border border-[#f5d77f]/40 text-[#f5d77f] font-black text-xs transition-transform cursor-pointer tabular-nums"
                            >
                              Base {basePrice}
                            </button>

                            <button
                              type="button"
                              disabled={isPaused || !hasEnoughPurseForNext}
                              onClick={() => handleDirectTeamBid(t, nextBidForTeam)}
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] disabled:opacity-40 text-[#060c16] font-black text-xs transition-transform cursor-pointer tabular-nums"
                            >
                              +5 ({nextBidForTeam})
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isPaused || !hasEnoughPurseForNext}
                            onClick={() => handleDirectTeamBid(t, nextBidForTeam)}
                            className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl font-black text-xs sm:text-sm flex items-center justify-between transition-transform active:scale-[0.98] cursor-pointer ${
                              !hasEnoughPurseForNext
                                ? 'bg-rose-950/40 border border-rose-500/40 text-rose-300 cursor-not-allowed'
                                : 'bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] text-[#060c16]'
                            }`}
                          >
                            <span className="truncate">{t.name}</span>
                            <span className="px-2 py-0.5 rounded-lg bg-[#060c16] text-[#f5d77f] text-xs font-black shrink-0 ml-2 tabular-nums">
                              +5 &rarr; {nextBidForTeam}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* COLLAPSIBLE MANUAL BID ADJUSTER */}
              <div className="pt-2 border-t border-[#162b4a]">
                <button
                  type="button"
                  onClick={() => setShowManualAdjuster((v) => !v)}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#060c16] hover:bg-[#0d1c31] border border-[#162b4a] text-[#c5d3e8] hover:text-white text-xs font-bold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#f5d77f]" />
                    <span>Manual Bid Adjuster</span>
                  </span>
                  {showManualAdjuster ? (
                    <ChevronUp className="w-4 h-4 text-[#a1b3cb]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#a1b3cb]" />
                  )}
                </button>

                {showManualAdjuster && (
                  <div className="mt-3 p-4 rounded-2xl bg-[#060c16] border border-[#162b4a] space-y-4">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={auctionState.status === 'paused'}
                        onClick={() =>
                          handleUpdateBid(
                            Math.max(currentPlayer?.basePoints || 5, bidPoints - 5),
                            selectedTeamId
                          )
                        }
                        className="h-12 w-12 rounded-xl bg-[#0a1526] hover:bg-[#10223d] border border-[#162b4a] font-black text-[#f5d77f] text-base cursor-pointer shrink-0"
                      >
                        -5
                      </button>

                      <input
                        type="number"
                        disabled={auctionState.status === 'paused'}
                        value={bidPoints}
                        onChange={(e) => handleUpdateBid(Number(e.target.value), selectedTeamId)}
                        min={currentPlayer?.basePoints || 0}
                        className="w-full h-12 px-4 rounded-xl bg-[#0a1526] border-2 border-[#f5d77f] text-[#fff4c2] font-black text-2xl text-center focus:outline-none tabular-nums"
                      />

                      <button
                        type="button"
                        disabled={auctionState.status === 'paused'}
                        onClick={() => handleUpdateBid(bidPoints + 5, selectedTeamId)}
                        className="h-12 w-12 rounded-xl bg-[#0a1526] hover:bg-[#10223d] border border-[#162b4a] font-black text-[#f5d77f] text-base cursor-pointer shrink-0"
                      >
                        +5
                      </button>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                      {[-10, -5, 5, 10, 25, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          disabled={auctionState.status === 'paused'}
                          onClick={() =>
                            handleUpdateBid(
                              Math.max(currentPlayer?.basePoints || 0, bidPoints + val),
                              selectedTeamId
                            )
                          }
                          className="h-10 rounded-xl bg-[#0a1526] hover:bg-[#f5d77f] hover:text-[#060c16] border border-[#162b4a] font-black text-xs text-[#c5d3e8] transition-colors cursor-pointer tabular-nums"
                        >
                          {val > 0 ? `+${val}` : val}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={!selectedTeamId}
                      onClick={() => {
                        if (!selectedTeamId) return;
                        handleUpdateBid(bidPoints, selectedTeamId);
                        flashSuccess(
                          `Updated bid to ${bidPoints} PTS for ${selectedWinningTeam?.name || 'Team'}`
                        );
                      }}
                      className="w-full h-11 rounded-xl bg-[#0e1f38] hover:bg-[#152e52] disabled:opacity-40 text-[#f5d77f] font-bold text-xs uppercase tracking-wider border border-[#f5d77f]/35 cursor-pointer"
                    >
                      {selectedWinningTeam
                        ? `Sync ${bidPoints} PTS for ${selectedWinningTeam.name}`
                        : 'Select a Team First'}
                    </button>
                  </div>
                )}
              </div>

              {/* PRIMARY DECISIONS: MARK SOLD / MARK UNSOLD / NEXT PLAYER */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleMarkSold}
                  disabled={
                    submitting ||
                    auctionState.status === 'paused' ||
                    auctionState.playerStatus === 'sold'
                  }
                  className="min-h-[50px] sm:min-h-[52px] py-3 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-5 h-5 stroke-[3] shrink-0" />
                  <span>MARK SOLD</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkUnsold}
                  disabled={
                    submitting ||
                    auctionState.status === 'paused' ||
                    auctionState.playerStatus === 'unsold'
                  }
                  className="min-h-[50px] sm:min-h-[52px] py-3 px-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <X className="w-5 h-5 stroke-[3] shrink-0" />
                  <span>MARK UNSOLD</span>
                </button>

                <button
                  type="button"
                  onClick={handleNextPlayer}
                  disabled={submitting || auctionState.status === 'paused'}
                  className={`min-h-[50px] sm:min-h-[52px] py-3 px-3.5 rounded-2xl bg-gradient-to-r from-[#fff4c2] via-[#f5d77f] to-[#e0bc50] hover:from-white hover:to-[#f5d77f] active:scale-[0.98] text-[#060c16] font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${
                    auctionState.playerStatus === 'sold' || auctionState.playerStatus === 'unsold'
                      ? 'ring-2 ring-white/80 shadow-[0_0_24px_rgba(245,215,127,0.45)]'
                      : ''
                  }`}
                >
                  <span>RELEASE NEXT PLAYER</span>
                  <SkipForward className="w-5 h-5 fill-current shrink-0" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: SLOT RELEASE MANAGER, LIVE PURSES & QUEUES */}
        <div
          className={`lg:col-span-4 space-y-5 min-w-0 ${
            mobileTab !== 'desk' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* ADMIN SLOT RELEASE MANAGER (Visible on desktop + 'Slots' mobile tab) */}
          <div
            className={`rounded-3xl bg-[#0a1526] border border-[#f5d77f]/30 p-4 sm:p-5 shadow-xl space-y-3 ${
              mobileTab === 'queue' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#162b4a]">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#f5d77f] inline-flex items-center gap-2">
                {isAuctionLocked ? (
                  <Lock className="w-4 h-4 shrink-0 text-[#f5d77f]" />
                ) : (
                  <Layers className="w-4 h-4 shrink-0" />
                )}
                <span>Slot Release Control</span>
              </h3>
              <span className="text-[11px] text-[#a1b3cb] font-semibold tabular-nums">
                {isAuctionLocked ? 'Locked' : `${slotSummaries.length} Slots`}
              </span>
            </div>

            {isAuctionLocked && (
              <div className="p-2.5 rounded-xl bg-[#060c16] border border-[#f5d77f]/30 text-[11px] text-[#c5d3e8] flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#f5d77f] shrink-0" />
                <span>Click <strong className="text-[#fff4c2]">Start Auction</strong> to unlock slot releases.</span>
              </div>
            )}

            {slotSummaries.length === 0 ? (
              <p className="text-xs text-[#a1b3cb] py-2 text-center">No slots configured yet.</p>
            ) : (
              <div className={`space-y-2 max-h-64 overflow-y-auto pr-1 ${isAuctionLocked ? 'opacity-60' : ''}`}>
                {slotSummaries.map((slot) => {
                  const hasCustomName =
                    slot.slotName && slot.slotName !== `Slot ${slot.slotNumber}`;
                  const canRelease =
                    !isAuctionLocked &&
                    !isAuctionCompleted &&
                    slot.upcomingCount > 0 &&
                    !slot.isActive &&
                    !submitting;

                  return (
                    <div
                      key={slot.slotNumber}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                        slot.isActive
                          ? 'bg-[#0e1e36] border-[#f5d77f] text-white'
                          : slot.isCompleted
                          ? 'bg-[#060c16]/60 border-[#162b4a] text-[#a1b3cb] opacity-75'
                          : 'bg-[#060c16] border-[#162b4a] text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-black truncate flex items-center gap-1.5">
                          <span>Slot {slot.slotNumber}</span>
                          {hasCustomName && (
                            <span className="text-[#c5d3e8] font-semibold truncate">
                              &middot; {slot.slotName}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#a1b3cb] tabular-nums block">
                          {slot.upcomingCount} ready &middot; {slot.soldCount} sold &middot;{' '}
                          {slot.unsoldCount} unsold
                        </span>
                      </div>

                      {isAuctionLocked ? (
                        <span className="px-2.5 py-1 rounded-lg bg-[#0a1526] border border-[#162b4a] text-[#a1b3cb] font-bold text-[10px] uppercase inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>Locked</span>
                        </span>
                      ) : slot.isActive ? (
                        <span className="px-2.5 py-1 rounded-lg bg-[#f5d77f] text-[#060c16] font-black text-[10px] uppercase tracking-wider shrink-0 whitespace-nowrap">
                          Live
                        </span>
                      ) : slot.isCompleted ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-bold text-[10px] uppercase shrink-0 whitespace-nowrap">
                          Done
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canRelease}
                          onClick={() => handleReleaseSlot(slot.slotNumber)}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#fff4c2] to-[#f5d77f] hover:from-white hover:to-[#f5d77f] text-[#060c16] font-black text-[11px] uppercase tracking-wide shrink-0 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          Release
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {unsoldPlayers.length > 0 && auctionState?.round !== 'unsold' && !isAuctionLocked && !isAuctionCompleted && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleStartUnsoldRound}
                className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-rose-950/75 hover:bg-rose-900 border border-rose-500/45 text-rose-200 font-black text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Release Unsold Round ({unsoldPlayers.length})</span>
              </button>
            )}
          </div>

          {/* TEAM PURSES (Visible on desktop + 'Purses' mobile tab) */}
          <div
            className={`rounded-3xl bg-[#0a1526] border border-[#f5d77f]/25 p-4 sm:p-5 shadow-xl space-y-3 ${
              mobileTab === 'teams' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#162b4a]">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#f5d77f] inline-flex items-center gap-2">
                <Shield className="w-4 h-4 shrink-0" />
                <span>Team Purses</span>
              </h3>
              <span className="text-xs text-[#a1b3cb] font-semibold tabular-nums">
                {teams.length} Teams
              </span>
            </div>

            {/* ADMIN LIVE SQUAD SIZE CONTROL */}
            <div className={`flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#060c16] border border-[#162b4a] ${isAuctionLocked ? 'opacity-60' : ''}`}>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#f5d77f] inline-flex items-center gap-1">
                  {isAuctionLocked && <Lock className="w-3 h-3 shrink-0" />}
                  <span>Squad Size</span>
                </span>
                <span className="text-[11px] text-[#a1b3cb] tabular-nums block">
                  Max {maxSquadSize} / team
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={isAuctionLocked}
                  value={squadSizeDraft}
                  onChange={(e) =>
                    setSquadSizeDraft(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                  }
                  aria-label="Max squad size per team"
                  className="w-13 h-8 px-1.5 rounded-lg bg-[#0a1526] border border-[#162b4a] text-center text-white font-black text-xs focus:outline-none focus:border-[#f5d77f] tabular-nums disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={isAuctionLocked || savingSquadSize || squadSizeDraft === maxSquadSize}
                  onClick={handleSaveSquadSize}
                  className="h-8 px-2.5 rounded-lg bg-[#f5d77f] hover:bg-[#fff4c2] disabled:opacity-40 text-[#060c16] font-black text-[11px] uppercase cursor-pointer disabled:cursor-not-allowed"
                >
                  {savingSquadSize ? '...' : 'Set'}
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {teams.map((t) => {
                const count = t.purchasedPlayerCount || 0;
                const isFull = count >= maxSquadSize;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                      t.id === selectedTeamId
                        ? 'bg-[#f5d77f] text-[#060c16] border-[#fff4c2] font-bold'
                        : 'bg-[#060c16] border-[#162b4a] text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={t.logoUrl}
                        alt={t.name}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full object-cover border border-[#f5d77f]/35 bg-[#0a1526] shrink-0"
                      />
                      <span className="font-bold truncate">{t.name}</span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span
                        className={`font-black ${
                          t.id === selectedTeamId
                            ? 'text-[#060c16]'
                            : t.remainingPurse < 100
                            ? 'text-rose-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {t.remainingPurse} PTS
                      </span>
                      <span
                        className={`block text-[10px] ${
                          t.id === selectedTeamId
                            ? 'text-[#060c16]/75 font-bold'
                            : isFull
                            ? 'text-rose-400 font-black'
                            : 'text-[#a1b3cb]'
                        }`}
                      >
                        {count} / {maxSquadSize} players{isFull ? ' · FULL' : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* UPCOMING QUEUE IN ACTIVE SLOT (Visible on desktop + 'Slots' mobile tab) */}
          <div
            className={`rounded-3xl bg-[#0a1526] border border-[#162b4a] p-4 sm:p-5 shadow-xl space-y-3 ${
              mobileTab === 'queue' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#162b4a]">
              <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
                {auctionState?.activeSlotNumber
                  ? `Up Next in Slot ${auctionState.activeSlotNumber} (${activeSlotUpcomingPlayers.length})`
                  : `All Upcoming (${upcomingPlayers.length})`}
              </h3>
            </div>

            {activeSlotUpcomingPlayers.length === 0 ? (
              <p className="text-xs text-[#a1b3cb] py-3 text-center">
                {auctionState?.activeSlotNumber
                  ? `No more upcoming players in Slot ${auctionState.activeSlotNumber}. Release another slot when ready.`
                  : 'All regular roster players presented.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {activeSlotUpcomingPlayers.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#060c16] border border-[#162b4a] text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={p.photoUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-lg object-cover object-top border border-[#f5d77f]/40 shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-white truncate block">{p.name}</span>
                        <span className="text-[10px] text-[#a1b3cb] truncate block">
                          {p.role} &middot; Slot {p.slotNumber || 1}
                        </span>
                      </div>
                    </div>
                    <span className="text-[#f5d77f] font-bold shrink-0 tabular-nums">
                      {p.basePoints} PTS
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* UNSOLD POOL (Visible on desktop + 'Slots' mobile tab) */}
          <div
            className={`rounded-3xl bg-[#0a1526] border border-[#162b4a] p-4 sm:p-5 shadow-xl space-y-3 ${
              mobileTab === 'queue' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#162b4a]">
              <h3 className="text-xs font-black uppercase tracking-wider text-rose-400 inline-flex items-center gap-2">
                <Users className="w-4 h-4 shrink-0" />
                <span>Unsold Pool ({unsoldPlayers.length})</span>
              </h3>
            </div>

            {unsoldPlayers.length === 0 ? (
              <p className="text-xs text-[#a1b3cb] py-3 text-center">No unsold players yet.</p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {unsoldPlayers.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#060c16] border border-rose-500/30 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={p.photoUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-lg object-cover object-top border border-rose-500/50 shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-white truncate block">{p.name}</span>
                        <span className="text-[10px] text-[#a1b3cb]">{p.role}</span>
                      </div>
                    </div>
                    <span className="text-rose-400 font-black shrink-0 tabular-nums">
                      {p.basePoints} PTS
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PRE-AUCTION SLIDESHOW PHOTOS MODAL */}
      {auction && (
        <AdminPreAuctionPhotoManager
          auction={auction}
          teams={teams}
          isOpen={showPreAuctionPhotoManager}
          onClose={() => setShowPreAuctionPhotoManager(false)}
        />
      )}
    </div>
  );
}
