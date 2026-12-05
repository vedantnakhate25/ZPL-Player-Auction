import { useState, useEffect } from 'react';
import {
  db,
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  updateDoc,
  signOut,
  auth,
  getDocs,
  query,
  where,
  handleFirestoreError,
  OperationType
} from '../lib/firebase';
import type { Auction, Team, Player } from '../types/auction';
import { createSampleAuction } from '../lib/sampleData';
import { exportAuctionResultsToExcel } from '../lib/exportAuctionExcel';
import { AdminPreAuctionPhotoManager } from '../components/AdminPreAuctionPhotoManager';
import { AuctionLiveBackdrop } from '../components/AuctionLiveBackdrop';
import {
  Plus,
  Calendar,
  Clock,
  Users,
  Shield,
  Trash2,
  ExternalLink,
  Sparkles,
  LogOut,
  Radio,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  ShieldCheck
} from 'lucide-react';

interface AdminDashboardProps {
  adminEmail: string;
  adminUid: string;
  onCreateAuction: () => void;
  onOpenControl: (auctionId: string) => void;
  onManageTeams: (auctionId: string, name: string) => void;
  onManagePlayers: (auctionId: string, name: string) => void;
  onViewResults: (auctionId: string) => void;
  onNavigateHome: () => void;
  onLogout?: () => void;
}

export function AdminDashboard({
  adminEmail,
  adminUid,
  onCreateAuction,
  onOpenControl,
  onManageTeams,
  onManagePlayers,
  onViewResults,
  onNavigateHome,
  onLogout
}: AdminDashboardProps) {
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingSample, setCreatingSample] = useState(false);
  const [selectedAuctionForPhotos, setSelectedAuctionForPhotos] = useState<Auction | null>(null);
  const [teamsForPhotos, setTeamsForPhotos] = useState<Team[]>([]);
  const [auctionToDelete, setAuctionToDelete] = useState<Auction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [exportingAuctionId, setExportingAuctionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleDownloadAuctionExcel = async (auc: Auction) => {
    setExportingAuctionId(auc.id);
    setFeedback(null);
    try {
      const [teamsSnap, playersSnap] = await Promise.all([
        getDocs(query(collection(db, 'teams'), where('auctionId', '==', auc.id))),
        getDocs(query(collection(db, 'players'), where('auctionId', '==', auc.id)))
      ]);
      const teamList: Team[] = [];
      teamsSnap.forEach((d) => teamList.push({ id: d.id, ...d.data() } as Team));
      const playerList: Player[] = [];
      playersSnap.forEach((d) => playerList.push({ id: d.id, ...d.data() } as Player));
      exportAuctionResultsToExcel(auc, teamList, playerList);
      setFeedback({
        type: 'success',
        message: `Excel sheet downloaded for "${auc.name}" (all sold players, winning teams & points).`
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      console.error('Excel export failed:', err);
      setFeedback({
        type: 'error',
        message: `Failed to export Excel: ${err?.message || 'Check connection.'}`
      });
    } finally {
      setExportingAuctionId(null);
    }
  };

  const handleOpenPhotos = async (auc: Auction) => {
    setSelectedAuctionForPhotos(auc);
    try {
      const q = query(collection(db, 'teams'), where('auctionId', '==', auc.id));
      const snap = await getDocs(q);
      const teamList: Team[] = [];
      snap.forEach((d) => teamList.push({ id: d.id, ...d.data() } as Team));
      setTeamsForPhotos(teamList);
    } catch (err) {
      console.error('Fetch teams for photo manager failed:', err);
    }
  };

  // Subscribe to auctions
  useEffect(() => {
    // Fail-safe timer so dashboard never hangs on loading
    const timer = setTimeout(() => {
      setLoading(false);
    }, 1000);

    const unsub = onSnapshot(
      collection(db, 'auctions'),
      (snap) => {
        const list: Auction[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Auction));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setAuctions(list);
        setLoading(false);
      },
      (err) => {
        console.warn('Auctions live query notice:', err);
        setLoading(false);
      }
    );
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out error:', err);
    }
    if (onLogout) {
      onLogout();
    } else {
      onNavigateHome();
    }
  };

  // Trigger modal confirmation
  const promptDeleteAuction = (auc: Auction) => {
    setAuctionToDelete(auc);
  };

  // Execute deep deletion of auction and all associated documents
  const confirmDeleteAuction = async () => {
    if (!auctionToDelete) return;
    const auctionId = auctionToDelete.id;
    const auctionName = auctionToDelete.name;
    setIsDeleting(true);
    setFeedback(null);

    // Optimistic UI update: Remove auction immediately from local view
    setAuctions((prev) => prev.filter((a) => a.id !== auctionId));

    try {
      // 1. Delete main auction document
      await deleteDoc(doc(db, 'auctions', auctionId));

      // 2. Delete live auctionState document
      await deleteDoc(doc(db, 'auctionState', auctionId)).catch(() => {});

      // 3. Clean up associated teams
      try {
        const teamsSnap = await getDocs(
          query(collection(db, 'teams'), where('auctionId', '==', auctionId))
        );
        await Promise.allSettled(teamsSnap.docs.map((d) => deleteDoc(d.ref)));
      } catch (e) {
        console.warn('Teams cleanup notice:', e);
      }

      // 4. Clean up associated players
      try {
        const playersSnap = await getDocs(
          query(collection(db, 'players'), where('auctionId', '==', auctionId))
        );
        await Promise.allSettled(playersSnap.docs.map((d) => deleteDoc(d.ref)));
      } catch (e) {
        console.warn('Players cleanup notice:', e);
      }

      // 5. Clean up associated auctionPlayers mapping
      try {
        const apSnap = await getDocs(
          query(collection(db, 'auctionPlayers'), where('auctionId', '==', auctionId))
        );
        await Promise.allSettled(apSnap.docs.map((d) => deleteDoc(d.ref)));
      } catch (e) {
        console.warn('AuctionPlayers cleanup notice:', e);
      }

      setFeedback({
        type: 'success',
        message: `Auction "${auctionName}" was deleted successfully.`
      });
      setTimeout(() => setFeedback(null), 4000);
      setAuctionToDelete(null);
    } catch (err: any) {
      console.error('Delete auction error:', err);
      setFeedback({
        type: 'error',
        message: `Failed to delete auction: ${err?.message || 'Check connection.'}`
      });
      // Restore list if delete failed
      try {
        const snap = await getDocs(collection(db, 'auctions'));
        const list: Auction[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Auction));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setAuctions(list);
      } catch {}
    } finally {
      setIsDeleting(false);
    }
  };

  const handleLoadSample = async () => {
    setCreatingSample(true);
    try {
      const sampleId = await createSampleAuction(adminUid, adminEmail);
      onOpenControl(sampleId);
    } catch (err) {
      console.error('Sample generation failed:', err);
    } finally {
      setCreatingSample(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-[#060c16] text-white p-3 sm:p-5 lg:p-8 overflow-x-clip selection:bg-[#f5d77f] selection:text-[#060c16]">
      <AuctionLiveBackdrop intensity="ambient" />
      <div className="relative z-10 max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* FEEDBACK BANNER */}
        {feedback && (
          <div
            className={`p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm font-bold animate-in fade-in ${
              feedback.type === 'success'
                ? 'bg-emerald-950/80 border border-emerald-800 text-emerald-300'
                : 'bg-red-950/80 border border-red-800 text-red-300'
            }`}
          >
            <span className="min-w-0 break-words">{feedback.message}</span>
            <button
              onClick={() => setFeedback(null)}
              className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* TOP BAR */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-[#13243f]">
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#081220] border-2 border-[#f5d77f]/60 p-1 flex items-center justify-center shadow-xl shadow-[#040811]/90 ring-1 ring-[#f5d77f]/30 shrink-0 overflow-hidden">
              <img
                src="/assets/aistudio/file_00000000661882118ee895643705c2c1_2d4830dd.png"
                alt="ZPL Official Tournament Crest"
                className="w-full h-full object-contain filter contrast-105"
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] sm:text-xs uppercase font-black tracking-widest text-[#f5d77f] block">
                Administration Portal
              </span>
              <h1 className="text-lg sm:text-2xl lg:text-3xl font-black text-white tracking-tight truncate">
                ZPL &bull; Zep Premier League Control Desk
              </h1>
              <p className="text-[11px] sm:text-xs text-[#a1b3cb] mt-0.5 truncate">
                Session Active &bull; Authorized Official Desk
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2.5 sm:gap-3 shrink-0">
            <button
              onClick={onNavigateHome}
              className="px-4 py-2.5 rounded-xl bg-[#0a1526] hover:bg-[#0e1f38] border border-[#f5d77f]/30 text-xs sm:text-sm font-bold text-[#f5d77f] transition-colors shadow-xs cursor-pointer whitespace-nowrap"
            >
              Public Home
            </button>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a1526] hover:bg-rose-950/60 border border-[#13243f] hover:border-rose-800 text-xs sm:text-sm font-bold text-rose-400 transition-colors shadow-xs cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* QUICK ACTION BANNER */}
        <div className="rounded-3xl bg-[#0a1526] text-white p-6 sm:p-8 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-[#f5d77f]/30 relative overflow-hidden">
          <div className="absolute -right-16 -bottom-16 w-64 h-64 rounded-full bg-[#f5d77f]/10 blur-3xl pointer-events-none" />
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#f5d77f]/60 to-transparent" />

          <div className="space-y-2 max-w-2xl relative z-10">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#f5d77f]" />
              <span className="text-xs font-black uppercase tracking-wider text-[#f5d77f]">
                Fast Start & Testing Desk
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white">
              Create an Auction or Load Complete Demo Roster
            </h2>
            <p className="text-sm text-[#c5d3e8] font-medium">
              Create an empty auction to add custom teams & players, or instantly seed a complete Premier League with 4 teams and 8 players to test live bidding and projector mode immediately.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 relative z-10">
            <button
              onClick={handleLoadSample}
              disabled={creatingSample}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#081220] hover:bg-[#0e1f38] border border-[#f5d77f]/40 text-[#f5d77f] font-black text-sm transition-all shadow-md disabled:opacity-50 active:scale-98 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#f5d77f]" />
              <span>{creatingSample ? 'Loading Demo...' : 'Load Sample Auction'}</span>
            </button>

            <button
              onClick={onCreateAuction}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] hover:from-[#fff0b8] hover:to-[#ebc860] text-[#060c16] font-black text-sm transition-all shadow-lg shadow-amber-900/30 active:scale-98 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Create New Auction</span>
            </button>
          </div>
        </div>

        {/* EXISTING AUCTIONS LIST */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f5d77f]" />
              Existing Auctions ({auctions.length})
            </h2>
          </div>

          {loading ? (
            <div className="py-20 text-center">
              <div className="w-10 h-10 border-4 border-[#f5d77f] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-[#a1b3cb] text-sm">Loading auctions...</p>
            </div>
          ) : auctions.length === 0 ? (
            <div className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/25 p-12 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-full bg-[#060c16] border border-[#f5d77f]/30 flex items-center justify-center mx-auto text-[#f5d77f]">
                <ShieldCheck className="w-8 h-8 text-[#f5d77f]" />
              </div>
              <h3 className="text-xl font-black text-white">No Auctions Created Yet</h3>
              <p className="text-[#a1b3cb] text-sm max-w-md mx-auto">
                Get started by creating your first cricket player auction or load the ready-to-test sample auction.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={handleLoadSample}
                  className="px-5 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] text-[#f5d77f] border border-[#f5d77f]/30 font-bold text-sm cursor-pointer"
                >
                  Load Sample
                </button>
                <button
                  onClick={onCreateAuction}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] hover:from-[#fff0b8] hover:to-[#ebc860] text-[#060c16] font-black text-sm shadow-md cursor-pointer"
                >
                  Create New Auction
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {auctions.map((auc) => (
                <div
                  key={auc.id}
                  className="rounded-3xl bg-[#0a1526] border border-[#f5d77f]/20 hover:border-[#f5d77f]/50 p-5 sm:p-6 shadow-xl hover:shadow-2xl transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                >
                  {/* Auction Details */}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-xs ${
                          auc.status === 'live'
                            ? 'bg-red-600 text-white'
                            : auc.status === 'paused'
                            ? 'bg-[#f5d77f] text-[#060c16] font-black'
                            : auc.status === 'completed'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#0f1f35] text-[#c5d3e8] border border-[#1b3459]'
                        }`}
                      >
                        {auc.status}
                      </span>
                      {auc.round === 'unsold' && (
                        <span className="px-2.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 text-xs font-bold uppercase">
                          Unsold Round
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg sm:text-2xl font-black text-white break-words">
                      {auc.name}
                    </h3>

                    <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-xs sm:text-sm text-[#a1b3cb]">
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <Calendar className="w-4 h-4 text-[#f5d77f] shrink-0" />
                        {auc.date}
                      </span>
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <Clock className="w-4 h-4 text-[#f5d77f] shrink-0" />
                        {auc.time}
                      </span>
                    </div>
                  </div>

                  {/* Auction Action Buttons */}
                  <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-2 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#13243f] shrink-0">
                    <button
                      onClick={() => onOpenControl(auc.id)}
                      className="col-span-2 sm:col-auto min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#fae29c] via-[#f5d77f] to-[#e0bc50] hover:from-[#fff0b8] hover:to-[#ebc860] text-[#060c16] font-black text-xs sm:text-sm transition-all shadow-md shadow-amber-900/20 active:scale-98 cursor-pointer whitespace-nowrap"
                    >
                      <Radio className="w-4 h-4 shrink-0" />
                      <span>Live Control Desk</span>
                    </button>

                    <button
                      onClick={() => onManageTeams(auc.id, auc.name)}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] border border-[#1b3459] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      <Shield className="w-4 h-4 text-[#f5d77f]" />
                      <span>Teams</span>
                    </button>

                    <button
                      onClick={() => onManagePlayers(auc.id, auc.name)}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] border border-[#1b3459] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-[#f5d77f]" />
                      <span>Players</span>
                    </button>

                    <button
                      onClick={() => handleOpenPhotos(auc)}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] border border-[#1b3459] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                      title="Manage Pre-Auction Photos (Last Year Champions & Team Logos)"
                    >
                      <ImageIcon className="w-4 h-4 text-[#f5d77f]" />
                      <span>Photos ({auc.preAuctionPhotos?.length || 0})</span>
                    </button>

                    <button
                      onClick={() => onViewResults(auc.id)}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] border border-[#1b3459] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-[#a1b3cb]" />
                      <span>Results</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingAuctionId === auc.id}
                      onClick={() => handleDownloadAuctionExcel(auc)}
                      title="Download full auction results Excel (.xlsx) with players, teams, and points"
                      className={`min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        auc.status === 'completed'
                          ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/60 text-white font-black'
                          : 'bg-emerald-950/70 hover:bg-emerald-900/80 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      <FileSpreadsheet className="w-4 h-4 shrink-0" />
                      <span>{exportingAuctionId === auc.id ? 'Exporting...' : 'Excel (.xlsx)'}</span>
                    </button>

                    <a
                      href={`?auction=${auc.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-[#132948] border border-[#1b3459] text-[#f5d77f] transition-colors cursor-pointer"
                      title="Open Public Viewer"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span className="sm:hidden text-xs font-bold">Public View</span>
                    </a>

                    <button
                      onClick={() => promptDeleteAuction(auc)}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0e1f38] hover:bg-rose-950/60 border border-[#1b3459] hover:border-rose-700 text-rose-400 transition-colors cursor-pointer"
                      title="Delete Auction"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="sm:hidden text-xs font-bold text-rose-400">Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* IN-APP CONFIRMATION MODAL FOR DELETING AUCTION */}
      {auctionToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85">
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-500">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">Delete Auction?</h3>
                <p className="text-xs text-zinc-400">Permanently removes all auction records</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-black border border-zinc-800 text-sm text-zinc-300 leading-relaxed">
              Are you sure you want to delete <span className="font-bold text-white">"{auctionToDelete.name}"</span>? All associated teams, player rosters, and live bidding state will be deleted.
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAuctionToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteAuction}
                disabled={isDeleting}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-sm transition-all shadow-lg shadow-red-600/30 flex items-center gap-2 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRE-AUCTION SLIDESHOW PHOTOS MODAL */}
      {selectedAuctionForPhotos && (
        <AdminPreAuctionPhotoManager
          auction={selectedAuctionForPhotos}
          teams={teamsForPhotos}
          isOpen={Boolean(selectedAuctionForPhotos)}
          onClose={() => setSelectedAuctionForPhotos(null)}
        />
      )}
    </div>
  );
}
