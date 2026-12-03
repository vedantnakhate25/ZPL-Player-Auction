import { useState, useEffect } from 'react';
import {
  db,
  doc,
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch
} from '../lib/firebase';
import { compressImage } from '../lib/imageUtils';
import type { Player, PlayerRole } from '../types/auction';
import {
  Users,
  Plus,
  Trash2,
  Edit2,
  Shield,
  Target,
  Zap,
  Award,
  Upload,
  Check,
  X,
  AlertCircle,
  ChevronLeft
} from 'lucide-react';
import { AuctionLiveBackdrop } from '../components/AuctionLiveBackdrop';
import { PlayerAuraBackdrop } from '../components/PlayerAuraBackdrop';

interface AdminManagePlayersProps {
  auctionId: string;
  auctionName: string;
  onBack: () => void;
}

const ROLES: PlayerRole[] = ['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'];

const PRESET_PLAYER_PHOTOS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=600&auto=format&fit=crop&q=80'
];

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function AdminManagePlayers({
  auctionId,
  auctionName,
  onBack
}: AdminManagePlayersProps) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);

  // Form states
  const [slotNumber, setSlotNumber] = useState<number | ''>(1);
  const [slotName, setSlotName] = useState<string>('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<PlayerRole>('Batsman');
  const [photoUrl, setPhotoUrl] = useState(PRESET_PLAYER_PHOTOS[0]);
  const [basePoints, setBasePoints] = useState<number>(50);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [imageCompressing, setImageCompressing] = useState(false);

  // Filter role & slot
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [slotFilter, setSlotFilter] = useState<string>('all');

  // Real-time players query with fail-safe timeout
  useEffect(() => {
    if (!auctionId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    // Fail-safe timer: guaranteed to exit full-screen loading within 1s
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 1000);

    const q = query(collection(db, 'players'), where('auctionId', '==', auctionId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        clearTimeout(safetyTimer);
        const list: Player[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Player));
        list.sort((a, b) => (a.slotNumber || 1) - (b.slotNumber || 1) || (a.order ?? 0) - (b.order ?? 0));
        setPlayers(list);
        setLoading(false);
      },
      (err) => {
        console.warn('Players live query notice:', err);
        clearTimeout(safetyTimer);
        setLoading(false);
      }
    );

    return () => {
      unsub();
      clearTimeout(safetyTimer);
    };
  }, [auctionId]);

  const handleOpenAdd = () => {
    setEditingPlayer(null);
    if (players.length > 0) {
      const highestSlot = players.reduce((max, p) => Math.max(max, p.slotNumber || 1), 1);
      const matchingSlotPlayers = players.filter((p) => (p.slotNumber || 1) === highestSlot);
      setSlotNumber(highestSlot);
      setSlotName(matchingSlotPlayers.find((p) => p.slotName)?.slotName || '');
    } else {
      setSlotNumber(1);
      setSlotName('');
    }

    setName('');
    setRole('Batsman');
    setPhotoUrl(
      PRESET_PLAYER_PHOTOS[
        Math.floor(Math.random() * PRESET_PLAYER_PHOTOS.length)
      ]
    );
    setBasePoints(50);
    setError(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = (player: Player) => {
    setEditingPlayer(player);
    setSlotNumber(player.slotNumber || 1);
    setSlotName(player.slotName || '');
    setName(player.name);
    setRole(player.role);
    setPhotoUrl(player.photoUrl);
    setBasePoints(player.basePoints);
    setError(null);
    setShowAddModal(true);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageCompressing(true);
    setError(null);
    try {
      const compressed = await Promise.race([
        compressImage(file, 320, 0.82),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error('Image compression timed out')), 3000)
        )
      ]);
      setPhotoUrl(compressed);
    } catch (err) {
      console.warn('Fallback to standard read:', err);
      // Fallback: fast data URL
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setPhotoUrl(reader.result);
      };
      reader.readAsDataURL(file);
    } finally {
      setImageCompressing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Player name is required.');
      return;
    }
    if (basePoints <= 0) {
      setError('Base points must be greater than 0.');
      return;
    }

    if (!slotName.trim()) {
      setError('Please enter a slot name.');
      return;
    }

    const now = new Date().toISOString();
    const cleanName = name.trim();
    const finalPhoto = photoUrl || PRESET_PLAYER_PHOTOS[0];
    const pointsNum = Number(basePoints);
    const cleanSlotNum = slotNumber ? Number(slotNumber) : 1;
    const cleanSlotName = slotName.trim();

    if (editingPlayer) {
      const slotChanged = (editingPlayer.slotNumber || 1) !== cleanSlotNum;
      const shouldJumbleSlot = slotChanged && editingPlayer.status === 'upcoming';

      const baseUpdatedPlayer: Player = {
        ...editingPlayer,
        name: cleanName,
        role,
        photoUrl: finalPhoto,
        basePoints: pointsNum,
        slotNumber: cleanSlotNum,
        slotName: cleanSlotName,
        updatedAt: now
      };

      if (shouldJumbleSlot) {
        const peersInTargetSlot = players.filter(
          (p) =>
            p.id !== editingPlayer.id &&
            p.status === 'upcoming' &&
            (p.slotNumber || 1) === cleanSlotNum
        );
        const shuffledSlotPlayers = shuffleArray([...peersInTargetSlot, baseUpdatedPlayer]).map(
          (p, idx) => ({
            ...p,
            order: cleanSlotNum * 10000 + (idx + 1),
            updatedAt: now
          })
        );
        const updatedMap = new Map(shuffledSlotPlayers.map((p) => [p.id, p]));

        setPlayers((prev) => {
          const list = prev.map((p) => updatedMap.get(p.id) || p);
          list.sort((a, b) => (a.slotNumber || 1) - (b.slotNumber || 1) || (a.order ?? 0) - (b.order ?? 0));
          return list;
        });
        setShowAddModal(false);

        const batch = writeBatch(db);
        shuffledSlotPlayers.forEach((p) => {
          if (p.id === editingPlayer.id) {
            batch.update(doc(db, 'players', p.id), {
              name: cleanName,
              role,
              photoUrl: finalPhoto,
              basePoints: pointsNum,
              slotNumber: cleanSlotNum,
              slotName: cleanSlotName,
              order: p.order,
              updatedAt: now
            });
          } else {
            batch.update(doc(db, 'players', p.id), {
              order: p.order,
              updatedAt: now
            });
          }
        });
        batch.commit().catch((err) => {
          console.error('Background player update & slot jumble failed:', err);
        });
      } else {
        // Optimistic instant update - no loading wait!
        setPlayers((prev) => {
          const list = prev.map((p) => (p.id === editingPlayer.id ? baseUpdatedPlayer : p));
          list.sort((a, b) => (a.slotNumber || 1) - (b.slotNumber || 1) || (a.order ?? 0) - (b.order ?? 0));
          return list;
        });
        setShowAddModal(false);

        // Save in background
        updateDoc(doc(db, 'players', editingPlayer.id), {
          name: cleanName,
          role,
          photoUrl: finalPhoto,
          basePoints: pointsNum,
          slotNumber: cleanSlotNum,
          slotName: cleanSlotName,
          updatedAt: now
        }).catch((err) => {
          console.error('Background player update failed:', err);
        });
      }
    } else {
      const playerId = `player-${Date.now()}`;
      const newPlayerBase: Player = {
        id: playerId,
        auctionId,
        name: cleanName,
        role,
        photoUrl: finalPhoto,
        basePoints: pointsNum,
        slotNumber: cleanSlotNum,
        slotName: cleanSlotName,
        status: 'upcoming',
        order: cleanSlotNum * 10000 + 1,
        round: 'regular',
        createdAt: now
      };

      // Automatically jumble all upcoming players inside this slot
      const existingUpcomingInSlot = players.filter(
        (p) => p.status === 'upcoming' && (p.slotNumber || 1) === cleanSlotNum
      );
      const shuffledSlotPlayers = shuffleArray([...existingUpcomingInSlot, newPlayerBase]).map(
        (p, idx) => ({
          ...p,
          order: cleanSlotNum * 10000 + (idx + 1),
          updatedAt: now
        })
      );
      const shuffledMap = new Map(shuffledSlotPlayers.map((p) => [p.id, p]));
      const finalNewPlayer = shuffledMap.get(playerId) || newPlayerBase;

      // Optimistic instant update - no waiting or spinner!
      setPlayers((prev) => {
        const updatedPrev = prev
          .filter((p) => p.id !== playerId)
          .map((p) => shuffledMap.get(p.id) || p);
        const list = [...updatedPrev, finalNewPlayer];
        list.sort((a, b) => (a.slotNumber || 1) - (b.slotNumber || 1) || (a.order ?? 0) - (b.order ?? 0));
        return list;
      });
      setShowAddModal(false);

      // Persist new player + jumbled slot orders atomically
      const batch = writeBatch(db);
      shuffledSlotPlayers.forEach((p) => {
        if (p.id === playerId) {
          batch.set(doc(db, 'players', playerId), p);
        } else {
          batch.update(doc(db, 'players', p.id), {
            order: p.order,
            updatedAt: now
          });
        }
      });
      batch.commit().catch((err) => {
        console.error('Background player registration & slot jumble failed:', err);
      });
    }
  };

  const handleDeletePlayer = async (playerId: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== playerId));
    try {
      await deleteDoc(doc(db, 'players', playerId));
    } catch (err) {
      console.error('Delete player failed:', err);
    }
  };

  const availableSlots = Array.from(
    new Set(players.map((p) => p.slotNumber || 1))
  ).sort((a, b) => a - b);

  // Admin-defined slots already created in this auction (no inbuilt presets)
  const adminCreatedSlots = Array.from(
    players.reduce((map, p) => {
      const num = p.slotNumber || 1;
      const label = (p.slotName || '').trim();
      if (label && !map.has(`${num}_${label.toLowerCase()}`)) {
        map.set(`${num}_${label.toLowerCase()}`, { slot: num, name: label });
      }
      return map;
    }, new Map<string, { slot: number; name: string }>()).values()
  ).sort((a, b) => a.slot - b.slot);

  const filteredPlayers = players.filter((p) => {
    const matchRole = roleFilter === 'all' || p.role === roleFilter;
    const matchSlot = slotFilter === 'all' || String(p.slotNumber || 1) === slotFilter;
    return matchRole && matchSlot;
  });

  return (
    <div className="relative min-h-[100dvh] bg-[#060c16] text-white p-3 sm:p-5 lg:p-8 overflow-x-hidden selection:bg-[#f5d77f] selection:text-[#060c16]">
      <AuctionLiveBackdrop intensity="ambient" />
      <div className="relative z-10 max-w-7xl mx-auto space-y-6">
        {/* HEADER */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-[#13243f]">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              onClick={onBack}
              className="p-2.5 rounded-2xl bg-[#0a1526] border border-[#f5d77f]/30 hover:bg-[#0e1f38] text-[#f5d77f] hover:text-[#fff4c2] transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#081220] border-2 border-[#f5d77f]/60 p-0.5 flex items-center justify-center shadow-lg ring-1 ring-[#f5d77f]/30 shrink-0 overflow-hidden">
              <img
                src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
                alt="ZPL Official Logo"
                className="w-full h-full object-contain filter contrast-105"
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] sm:text-xs uppercase font-black tracking-wider text-[#f5d77f] block truncate">
                {auctionName}
              </span>
              <h1 className="text-lg sm:text-2xl lg:text-3xl font-black text-white tracking-tight truncate">
                Manage Auction Players ({players.length})
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* SLOT FILTER */}
            {availableSlots.length > 1 && (
              <select
                value={slotFilter}
                onChange={(e) => setSlotFilter(e.target.value)}
                className="max-w-full px-3 sm:px-3.5 py-2.5 rounded-2xl bg-[#0a1526] border border-[#13243f] text-xs sm:text-sm font-bold text-[#f5d77f] focus:outline-none focus:ring-2 focus:ring-[#f5d77f] cursor-pointer"
              >
                <option value="all">All Slots ({availableSlots.length})</option>
                {availableSlots.map((s) => {
                  const samplePlayer = players.find((p) => (p.slotNumber || 1) === s);
                  return (
                    <option key={s} value={String(s)} className="bg-[#0a1526] text-white">
                      {samplePlayer?.slotName ? `${s}. ${samplePlayer.slotName}` : `Slot ${s}`}
                    </option>
                  );
                })}
              </select>
            )}

            {/* ROLE FILTER */}
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="max-w-full px-3 sm:px-3.5 py-2.5 rounded-2xl bg-[#0a1526] border border-[#13243f] text-xs sm:text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-[#f5d77f] cursor-pointer"
            >
              <option value="all">All Roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r} className="bg-[#0a1526] text-white">
                  {r}
                </option>
              ))}
            </select>

            <button
              onClick={handleOpenAdd}
              className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] hover:from-[#fff0b8] hover:to-[#ebc860] text-[#060c16] font-black text-xs sm:text-sm transition-all shadow-lg shadow-amber-900/30 cursor-pointer active:scale-98 whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[3] shrink-0" />
              <span>Add Player</span>
            </button>
          </div>
        </div>

        {/* PLAYERS LIST */}
        {loading ? (
          <div className="py-20 text-center">
            <div className="w-10 h-10 border-4 border-[#f5d77f] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-[#a1b3cb] text-sm font-semibold">Loading players...</p>
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/25 p-12 text-center space-y-4">
            <Users className="w-16 h-16 text-[#60738e] mx-auto" />
            <h3 className="text-xl font-black text-white">No Players Found</h3>
            <p className="text-[#a1b3cb] text-sm max-w-md mx-auto">
              Add players to this auction. Remember that base points are decided explicitly by the admin!
            </p>
            <button
              onClick={handleOpenAdd}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] hover:from-[#fff0b8] hover:to-[#ebc860] text-[#060c16] font-black text-sm inline-flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Add First Player</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filteredPlayers.map((p) => (
              <div
                key={p.id}
                className="rounded-3xl bg-[#0a1526]/88 backdrop-blur-[2px] border border-[#f5d77f]/25 p-4 shadow-xl hover:border-[#f5d77f]/55 transition-all flex flex-col justify-between space-y-3 relative overflow-hidden"
              >
                <PlayerAuraBackdrop
                  variant={p.status === 'sold' ? 'sold' : p.status === 'unsold' ? 'unsold' : 'bidding'}
                  role={p.role}
                  compact
                  focalPosition="top"
                />
                {/* Photo & Role */}
                <div className="relative z-10 w-full aspect-square rounded-2xl overflow-hidden bg-[#060c16] border border-[#f5d77f]/30">
                  <div
                    aria-hidden="true"
                    className="animate-player-spotlight pointer-events-none absolute inset-0"
                    style={{
                      background:
                        p.status === 'sold'
                          ? 'radial-gradient(circle at 50% 42%, rgba(52,211,153,0.34) 0%, rgba(10,21,38,0.9) 75%)'
                          : p.status === 'unsold'
                          ? 'radial-gradient(circle at 50% 42%, rgba(244,63,94,0.30) 0%, rgba(10,21,38,0.9) 75%)'
                          : 'radial-gradient(circle at 50% 42%, rgba(245,215,127,0.30) 0%, rgba(18,38,68,0.9) 65%, #060c16 100%)'
                    }}
                  />
                  <img
                    src={p.photoUrl}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="relative z-10 w-full h-full object-cover object-top"
                  />
                  
                  {/* Slot Tag on top left */}
                  <div className="absolute z-20 top-2 left-2 max-w-[60%] truncate px-2.5 py-0.5 rounded-lg bg-[#f5d77f] text-[#060c16] text-[10px] font-black uppercase tracking-wider shadow-sm">
                    {p.slotName || `Slot ${p.slotNumber || 1}`}
                  </div>

                  <div className="absolute z-20 top-2 right-2 px-2.5 py-1 rounded-xl bg-black/90 backdrop-blur-md text-[11px] font-black tracking-wide text-amber-300 border border-zinc-700">
                    {p.role}
                  </div>

                  <div className="absolute z-20 bottom-2 left-2 px-2.5 py-1 rounded-xl bg-black/90 backdrop-blur-md text-[11px] font-black uppercase tracking-wider">
                    <span
                      className={
                        p.status === 'sold'
                          ? 'text-emerald-400 font-black'
                          : p.status === 'unsold'
                          ? 'text-rose-400 font-black'
                          : 'text-amber-400 font-black'
                      }
                    >
                      {p.status}
                    </span>
                  </div>
                </div>

                {/* Details */}
                <div className="relative z-10 space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-white text-base truncate">
                      {p.name}
                    </h3>
                  </div>
                  {p.slotName && (
                    <p className="text-[11px] font-semibold text-amber-400/80 truncate">
                      {p.slotName}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>
                      Base:{' '}
                      <strong className="text-amber-400 font-black">
                        {p.basePoints} PTS
                      </strong>
                    </span>
                    {p.status === 'sold' && (
                      <span className="text-emerald-400 font-black">
                        Sold: {p.soldPoints} PTS
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="relative z-10 pt-2 border-t border-zinc-800 flex items-center justify-end gap-2">
                  <button
                    onClick={() => handleOpenEdit(p)}
                    className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white transition-colors cursor-pointer"
                    title="Edit Player"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeletePlayer(p.id)}
                    className="p-2 rounded-xl bg-zinc-900 hover:bg-rose-950/60 border border-zinc-700 hover:border-rose-700 text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
                    title="Delete Player"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ADD / EDIT MODAL */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 bg-[#040811]/90 flex items-center justify-center p-4">
            <div className="w-full max-w-lg rounded-3xl bg-[#0a1526] border border-[#f5d77f]/35 p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-[#162b4a]">
                <h3 className="text-xl font-black text-white">
                  {editingPlayer ? 'Edit Player' : 'Add New Player'}
                </h3>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="p-2 rounded-xl bg-[#060c16] hover:bg-[#10223d] border border-[#162b4a] text-[#a1b3cb] hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {error && (
                <div className="p-3.5 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* 1. FIRST OPTION: AUCTION SLOT & ADMIN-DEFINED SLOT NAME */}
                <div className="p-4 rounded-2xl bg-[#060c16] border border-[#f5d77f]/35 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#f5d77f] text-[#060c16] font-black text-xs flex items-center justify-center">
                        1
                      </span>
                      <label className="text-xs font-black uppercase tracking-wider text-[#f5d77f]">
                        Auction Slot Allocation
                      </label>
                    </div>
                    <span className="text-[10px] font-bold text-[#f5d77f]/85 uppercase tracking-wider">
                      Auto-Jumbled In Slot
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#c5d3e8] mb-1">
                        Slot Order:
                      </label>
                      <input
                        type="number"
                        value={slotNumber}
                        onChange={(e) => setSlotNumber(e.target.value ? Number(e.target.value) : '')}
                        min={1}
                        placeholder="e.g. 1"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0a1526] border border-[#162b4a] text-white placeholder-[#60738e] focus:outline-none focus:border-[#f5d77f] focus:ring-1 focus:ring-[#f5d77f] text-sm font-black text-center"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#c5d3e8] mb-1">
                        Slot Name:
                      </label>
                      <input
                        type="text"
                        value={slotName}
                        onChange={(e) => setSlotName(e.target.value)}
                        placeholder="Enter slot name decided by admin"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0a1526] border border-[#162b4a] text-white placeholder-[#60738e] focus:outline-none focus:border-[#f5d77f] focus:ring-1 focus:ring-[#f5d77f] text-sm font-bold"
                      />
                    </div>
                  </div>

                  {/* Reuse slots already created by the admin in this auction */}
                  {adminCreatedSlots.length > 0 && (
                    <div>
                      <span className="text-[10px] font-bold text-[#a1b3cb] uppercase tracking-wider block mb-1.5">
                        Your Created Slots:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {adminCreatedSlots.map((item) => (
                          <button
                            type="button"
                            key={`${item.slot}_${item.name}`}
                            onClick={() => {
                              setSlotName(item.name);
                              setSlotNumber(item.slot);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border ${
                              slotName.trim().toLowerCase() === item.name.toLowerCase() &&
                              Number(slotNumber) === item.slot
                                ? 'bg-[#f5d77f] text-[#060c16] border-[#f5d77f]'
                                : 'bg-[#0a1526] text-[#c5d3e8] hover:text-white border-[#162b4a] hover:border-[#f5d77f]/50'
                            }`}
                          >
                            {item.slot}. {item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. PLAYER NAME */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Player Name:
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rohit Sharma"
                    required
                    className="w-full px-4 py-2.5 rounded-2xl bg-black border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-sm font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Player Role:
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as PlayerRole)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-black border border-zinc-800 text-white text-sm font-bold focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 cursor-pointer"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r} className="bg-zinc-900 text-white">
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Base Points:
                    </label>
                    <input
                      type="number"
                      value={basePoints}
                      onChange={(e) => setBasePoints(Number(e.target.value))}
                      min={10}
                      step={5}
                      required
                      className="w-full px-4 py-2.5 rounded-2xl bg-black border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-sm font-black"
                    />
                  </div>
                </div>

                {/* PHOTO SELECTION / UPLOAD */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Player Photo:
                  </label>

                  <div className="flex items-center gap-4">
                    <img
                      src={photoUrl}
                      alt="Player Preview"
                      className="w-20 h-20 rounded-2xl object-cover object-top border-2 border-amber-400 shadow-md bg-black shrink-0"
                    />

                    <div className="flex-1 space-y-2">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-white transition-colors border border-zinc-700">
                        <Upload className="w-3.5 h-3.5 text-amber-400" />
                        <span>Choose from Gallery (JPG / PNG)</span>
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/jpg, image/webp, image/*"
                          onChange={handleImageFile}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="url"
                        value={photoUrl}
                        onChange={(e) => setPhotoUrl(e.target.value)}
                        placeholder="Or paste image URL"
                        className="w-full px-3 py-1.5 rounded-xl bg-black border border-zinc-800 text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                      />
                    </div>
                  </div>

                  {/* PRESET PLAYERS */}
                  <div className="pt-2">
                    <span className="text-[10px] text-zinc-400 font-bold block mb-1.5">
                      Or select from presets:
                    </span>
                    <div className="flex items-center gap-2 overflow-x-auto py-1">
                      {PRESET_PLAYER_PHOTOS.map((pUrl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPhotoUrl(pUrl)}
                          className={`rounded-xl p-0.5 border-2 shrink-0 transition-transform cursor-pointer ${
                            photoUrl === pUrl
                              ? 'border-amber-400 scale-110'
                              : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={pUrl}
                            alt={`Preset ${idx}`}
                            className="w-9 h-9 rounded-lg object-cover object-top"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex items-center justify-end gap-3 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-black text-sm flex items-center gap-2 transition-all shadow-lg shadow-amber-500/20 cursor-pointer active:scale-98"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>
                      {editingPlayer ? 'Save Changes' : 'Register Player'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
