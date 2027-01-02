import React, { useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Film,
  Flame,
  Heart,
  Info,
  LogIn,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createGroupMatchSession,
  joinSessionByCode,
  passesSessionFilter,
  recordMatchSwipe,
  resetSessionFilters,
  setParticipantMatchList,
  syncSessionPool,
  updateSessionMatchStatus,
} from '../lib/matchActions';
import { formatDateBR, formatRuntime, getTmdbImageUrl, matchesClientFilters } from '../lib/tmdbClient';
import { DEFAULT_FILTERS, FilterBar } from './FilterBar';
import { WatchAndRaveSection } from './WatchAndRaveSection';
import type {
  GenreOption,
  MatchCandidate,
  MatchParticipant,
  MatchSession,
  MatchSwipe,
  MediaFilters,
  MediaItem,
  MediaTypeFilter,
  PublicProfile,
  UserMediaItem,
  UserList,
  UserProfile,
  WatchProvider,
} from '../types';

interface GroupMatchViewProps {
  profile: UserProfile;
  lists: UserList[];
  wantToWatchItems: UserMediaItem[];
  acceptedFriendProfiles: PublicProfile[];
  genres: GenreOption[];
  providers: WatchProvider[];
  initialJoinCode?: string | null;
  syncError?: string | null;
  onResyncSharedWatchlist?: () => Promise<void>;
  onOpenDetail: (item: MediaItem) => void;
  onGoToProfile: () => void;
}

interface SwipeCardProps {
  candidate: MatchCandidate;
  isTop: boolean;
  userStreamingIds: number[];
  allProviders: WatchProvider[];
  acceptCount: number;
  totalParticipants: number;
  onSwipe: (decision: 'accept' | 'reject') => void;
  onOpenDetail: (item: MediaItem) => void;
}

const SwipeCard: React.FC<SwipeCardProps> = ({
  candidate,
  isTop,
  userStreamingIds,
  allProviders,
  acceptCount,
  totalParticipants,
  onSwipe,
  onOpenDetail,
}) => {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-14, 0, 14]);
  const acceptOpacity = useTransform(x, [25, 110], [0, 1]);
  const rejectOpacity = useTransform(x, [-110, -25], [1, 0]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > 110 || info.velocity.x > 450) {
      onSwipe('accept');
    } else if (info.offset.x < -110 || info.velocity.x < -450) {
      onSwipe('reject');
    }
  };

  const posterUrl = getTmdbImageUrl(candidate.posterPath || candidate.backdropPath, 'w780');
  const resolvedProviders = (candidate.providerIds || [])
    .map((id) => allProviders.find((p) => p.id === id))
    .filter((p): p is WatchProvider => Boolean(p))
    .slice(0, 5);

  return (
    <motion.div
      style={isTop ? { x, rotate } : undefined}
      drag={isTop ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={isTop ? handleDragEnd : undefined}
      initial={{ scale: isTop ? 1 : 0.95, opacity: isTop ? 1 : 0.6 }}
      animate={{ scale: isTop ? 1 : 0.95, opacity: isTop ? 1 : 0.6 }}
      exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.18 } }}
      className={`absolute inset-0 rounded-3xl overflow-hidden bg-[#13151C] border border-zinc-700/80 shadow-2xl select-none ${
        isTop ? 'cursor-grab active:cursor-grabbing z-20' : 'z-10 pointer-events-none'
      }`}
    >
      {/* Poster Image */}
      {posterUrl ? (
        <img
          src={posterUrl}
          alt={candidate.title}
          draggable={false}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-zinc-800 flex items-center justify-center">
          <Film className="w-16 h-16 text-zinc-600" />
        </div>
      )}

      {/* Contrast Scrim */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/20 pointer-events-none" />

      {/* Swipe Decision Stamps */}
      {isTop && (
        <>
          <motion.div
            style={{ opacity: acceptOpacity }}
            className="absolute top-6 left-6 z-30 border-4 border-rose-500 rounded-xl px-4 py-1.5 -rotate-12 pointer-events-none bg-black/60"
          >
            <span className="text-xl font-bold tracking-wider text-rose-400">QUERO</span>
          </motion.div>
          <motion.div
            style={{ opacity: rejectOpacity }}
            className="absolute top-6 right-6 z-30 border-4 border-zinc-300 rounded-xl px-4 py-1.5 rotate-12 pointer-events-none bg-black/60"
          >
            <span className="text-xl font-bold tracking-wider text-zinc-200">PASSO</span>
          </motion.div>
        </>
      )}

      {/* Top Info Bar */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 z-20">
        <span className="px-3 py-1 rounded-lg bg-black/65 backdrop-blur-sm text-xs font-medium text-zinc-100">
          {candidate.mediaType === 'tv' ? 'Série' : 'Filme'}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(candidate);
          }}
          aria-label="Ver sinopse e detalhes"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-black/65 backdrop-blur-sm text-white hover:bg-black/85 transition-colors"
        >
          <Info className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Details Overlay */}
      <div className="absolute inset-x-0 bottom-0 p-5 space-y-2.5 z-20">
        <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums text-zinc-200">
          <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
            <Star className="w-4 h-4 fill-amber-400" />
            {candidate.voteAverage > 0 ? candidate.voteAverage.toFixed(1) : 'S/N'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatDateBR(candidate.releaseDate)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatRuntime(candidate.runtime, candidate.mediaType, candidate.numberOfSeasons)}</span>
        </div>

        <h2 className="text-2xl font-bold text-white leading-tight line-clamp-2">
          {candidate.title}
        </h2>

        {(candidate.genres || []).length > 0 && (
          <p className="text-xs text-zinc-300 line-clamp-1">
            {(candidate.genres || []).slice(0, 4).join(' · ')}
          </p>
        )}

        {/* Streamings */}
        <div className="flex items-center flex-wrap gap-2 pt-0.5">
          {resolvedProviders.length > 0 ? (
            resolvedProviders.map((prov) => {
              const owned = userStreamingIds.includes(prov.id);
              return (
                <div
                  key={prov.id}
                  className={`flex items-center gap-1.5 pr-2 pl-1 py-1 rounded-lg bg-black/60 text-[11px] ${
                    owned ? 'ring-1 ring-emerald-400 text-emerald-200' : 'text-zinc-200'
                  }`}
                >
                  {prov.logoPath && (
                    <img
                      src={getTmdbImageUrl(prov.logoPath, 'w185')}
                      alt={prov.name}
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded object-cover"
                    />
                  )}
                  <span>{prov.name}</span>
                </div>
              );
            })
          ) : (
            <span className="text-[11px] text-zinc-400">Sem streaming BR listado</span>
          )}
        </div>

        {/* Added by & Group Likes */}
        <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate">
            Lista de:{' '}
            <strong className="text-white">{(candidate.addedByNames || []).join(', ')}</strong>
          </span>
          <span className="font-mono tabular-nums text-rose-300 shrink-0">
            {acceptCount}/{totalParticipants} curtiram
          </span>
        </div>
      </div>
    </motion.div>
  );
};

export const GroupMatchView: React.FC<GroupMatchViewProps> = ({
  profile,
  lists,
  wantToWatchItems,
  acceptedFriendProfiles,
  genres,
  providers,
  initialJoinCode,
  syncError,
  onResyncSharedWatchlist,
  onOpenDetail,
  onGoToProfile,
}) => {
  const [sessions, setSessions] = useState<MatchSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<MatchSession | null>(null);
  const [participants, setParticipants] = useState<MatchParticipant[]>([]);
  const [candidates, setCandidates] = useState<MatchCandidate[]>([]);
  const [swipes, setSwipes] = useState<MatchSwipe[]>([]);

  // Lobby creation state
  const [selectedFriendUids, setSelectedFriendUids] = useState<string[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>(
    lists.find((list) => list.isDefaultWantToWatch)?.id || lists[0]?.id || ''
  );
  const [joinListId, setJoinListId] = useState<string>(
    lists.find((list) => list.isDefaultWantToWatch)?.id || lists[0]?.id || ''
  );
  const [matchRule, setMatchRule] = useState<'all' | 'majority'>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<MediaTypeFilter>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [maxRuntime, setMaxRuntime] = useState<number>(0);
  const [showLobbyFilters, setShowLobbyFilters] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode || '');
  const [busy, setBusy] = useState(false);
  const [syncingPool, setSyncingPool] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Client-side deck filters inside active swipe session
  const [deckFilters, setDeckFilters] = useState<MediaFilters>(DEFAULT_FILTERS);
  const [showDeckFilters, setShowDeckFilters] = useState(false);

  useEffect(() => {
    if (lists.length === 0) return;
    const fallbackId =
      lists.find((list) => list.isDefaultWantToWatch)?.id || lists[0]?.id || '';
    setSelectedListId((current) =>
      lists.some((list) => list.id === current) ? current : fallbackId
    );
    setJoinListId((current) =>
      lists.some((list) => list.id === current) ? current : fallbackId
    );
  }, [lists]);

  const [sharedCountsByFriend, setSharedCountsByFriend] = useState<Record<string, number>>({});
  const totalFriendSharedCount = useMemo(
    () => Object.values(sharedCountsByFriend).reduce((acc, val) => acc + val, 0),
    [sharedCountsByFriend]
  );

  // Listen to sharedWantToWatch counts for friends
  useEffect(() => {
    const q = query(
      collection(db, 'sharedWantToWatch'),
      where('allowedViewerIds', 'array-contains', profile.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const counts: Record<string, number> = {};
        snap.forEach((d) => {
          const ownerId = d.data().ownerId as string;
          if (ownerId && ownerId !== profile.uid) {
            counts[ownerId] = (counts[ownerId] || 0) + 1;
          }
        });
        setSharedCountsByFriend(counts);
      },
      (err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao ler listas compartilhadas.');
        handleFirestoreError(err, OperationType.LIST, 'sharedWantToWatch');
      }
    );
    return () => unsub();
  }, [profile.uid]);

  // Listen to user's active/matched sessions
  useEffect(() => {
    const q = query(
      collection(db, 'matchSessions'),
      where('participantIds', 'array-contains', profile.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: MatchSession[] = [];
        snap.forEach((d) => list.push(d.data() as MatchSession));
        setSessions(list.filter((s) => s.status !== 'closed'));
      },
      (err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao listar sessões.');
        handleFirestoreError(err, OperationType.LIST, 'matchSessions');
      }
    );
    return () => unsub();
  }, [profile.uid]);

  // Auto-join if ?session=CODE present
  useEffect(() => {
    if (!initialJoinCode) return;
    setJoinCodeInput(initialJoinCode);
  }, [initialJoinCode]);

  // Listen to active session + participants + candidates + swipes
  useEffect(() => {
    if (!activeSessionId) {
      setActiveSession(null);
      setParticipants([]);
      setCandidates([]);
      setSwipes([]);
      return;
    }

    const unsubSess = onSnapshot(
      doc(db, 'matchSessions', activeSessionId),
      (snap) => {
        if (snap.exists()) {
          setActiveSession(snap.data() as MatchSession);
        } else {
          setActiveSessionId(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `matchSessions/${activeSessionId}`)
    );

    const unsubParts = onSnapshot(
      collection(db, 'matchSessions', activeSessionId, 'participants'),
      (snap) => {
        const rows: MatchParticipant[] = [];
        snap.forEach((d) => rows.push(d.data() as MatchParticipant));
        setParticipants(rows);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `matchSessions/${activeSessionId}/participants`
        )
    );

    const unsubCands = onSnapshot(
      collection(db, 'matchSessions', activeSessionId, 'candidates'),
      (snap) => {
        const rows: MatchCandidate[] = [];
        snap.forEach((d) => rows.push(d.data() as MatchCandidate));
        setCandidates(rows);
      },
      (err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar candidatos da sala.');
        handleFirestoreError(
          err,
          OperationType.LIST,
          `matchSessions/${activeSessionId}/candidates`
        );
      }
    );

    const unsubSwipes = onSnapshot(
      collection(db, 'matchSessions', activeSessionId, 'swipes'),
      (snap) => {
        const rows: MatchSwipe[] = [];
        snap.forEach((d) => rows.push(d.data() as MatchSwipe));
        setSwipes(rows);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `matchSessions/${activeSessionId}/swipes`
        )
    );

    return () => {
      unsubSess();
      unsubParts();
      unsubCands();
      unsubSwipes();
    };
  }, [activeSessionId]);

  const wantToWatchKeySig = useMemo(
    () => wantToWatchItems.map((i) => i.itemKey).sort().join(','),
    [wantToWatchItems]
  );
  const selectedList = useMemo(
    () => lists.find((list) => list.id === selectedListId) || lists[0] || null,
    [lists, selectedListId]
  );
  const selectedListItems = useMemo(
    () =>
      selectedList
        ? wantToWatchItems.filter((item) => item.listIds.includes(selectedList.id))
        : [],
    [wantToWatchItems, selectedList]
  );
  const joinList = useMemo(
    () => lists.find((list) => list.id === joinListId) || lists[0] || null,
    [lists, joinListId]
  );
  const joinListItems = useMemo(
    () =>
      joinList
        ? wantToWatchItems.filter((item) => item.listIds.includes(joinList.id))
        : [],
    [wantToWatchItems, joinList]
  );

  // Ensure current user's watchlisted titles AND friends' shared lists are merged into the opened session
  useEffect(() => {
    if (!activeSession || activeSession.status === 'closed') return;
    let cancelled = false;
    setSyncingPool(true);
    setSyncNotice(null);
    syncSessionPool(
      activeSession.id,
      activeSession,
      profile,
      joinListItems,
      joinList?.id,
      joinList?.name
    )
      .then(() => {
        if (!cancelled) setErrorMsg(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Erro ao carregar títulos das listas na sala.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSyncingPool(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeSession?.id,
    activeSession?.status,
    activeSession?.participantIds.join(','),
    activeSession?.mediaTypeFilter,
    activeSession?.minRating,
    activeSession?.maxRuntime,
    profile.uid,
    wantToWatchKeySig,
    joinListId,
    totalFriendSharedCount,
  ]);

  const handleRefreshSessionPool = async () => {
    if (!activeSession || syncingPool) return;
    setSyncingPool(true);
    setErrorMsg(null);
    setSyncNotice(null);
    try {
      if (onResyncSharedWatchlist) {
        await onResyncSharedWatchlist();
      }
      const res = await syncSessionPool(
        activeSession.id,
        activeSession,
        profile,
        joinListItems,
        joinList?.id,
        joinList?.name
      );
      if (res.totalCandidatesInRoom === 0) {
        setSyncNotice(
          `Sincronizado: sua lista tem ${res.myRawCount} títulos (${res.myEligibleCount} compatíveis com os filtros da sala); listas de amigos visíveis: ${res.friendSharedCount}.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar listas da sala.');
    } finally {
      setSyncingPool(false);
    }
  };

  const handleResetRoomFilters = async () => {
    if (!activeSession || syncingPool) return;
    setSyncingPool(true);
    setErrorMsg(null);
    setSyncNotice(null);
    try {
      await resetSessionFilters(activeSession.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao limpar filtros da sala.');
    } finally {
      setSyncingPool(false);
    }
  };

  // Fetch public profile names + handles for all session participants
  const [participantInfoMap, setParticipantInfoMap] = useState<
    Record<string, { displayName: string; handle?: string }>
  >({});
  useEffect(() => {
    if (!activeSession) return;
    const missing = activeSession.participantIds.filter(
      (uid) => uid !== profile.uid && !participantInfoMap[uid]
    );
    if (missing.length === 0) return;
    Promise.all(
      missing.map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'publicProfiles', uid));
          if (snap.exists()) {
            const prof = snap.data() as PublicProfile;
            return [uid, { displayName: prof.displayName, handle: prof.handle }] as const;
          }
        } catch {
          // ignore lookup failure
        }
        return [uid, { displayName: 'Convidado' }] as const;
      })
    ).then((pairs) => {
      setParticipantInfoMap((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
  }, [activeSession?.participantIds.join(','), profile.uid]);

  const totalParticipants = activeSession?.participantIds.length || 1;
  const requiredAccepts = useMemo(() => {
    if (!activeSession) return 1;
    if (totalParticipants <= 1) return 1;
    if (activeSession.matchRule === 'all') return totalParticipants;
    return Math.floor(totalParticipants / 2) + 1;
  }, [activeSession, totalParticipants]);

  // Compute likes per candidate
  const acceptCountByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of swipes) {
      if (s.decision === 'accept') {
        map.set(s.itemKey, (map.get(s.itemKey) || 0) + 1);
      }
    }
    return map;
  }, [swipes]);

  // Automatically trigger Match state when threshold is reached
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    for (const cand of candidates) {
      const count = acceptCountByItem.get(cand.itemKey) || 0;
      if (count >= requiredAccepts) {
        updateSessionMatchStatus(
          activeSession.id,
          'matched',
          cand.itemKey,
          cand.title,
          {
            actor: {
              uid: profile.uid,
              displayName: profile.displayName,
              handle: profile.handle,
            },
            participantIds: activeSession.participantIds,
            code: activeSession.code,
          }
        ).catch((err) =>
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao registrar match.')
        );
        break;
      }
    }
  }, [activeSession, candidates, acceptCountByItem, requiredAccepts]);

  // Remaining unswiped candidates for current user
  const mySwipedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of swipes) {
      if (s.uid === profile.uid) set.add(s.itemKey);
    }
    return set;
  }, [swipes, profile.uid]);

  const unswipedCandidates = useMemo(
    () => candidates.filter((c) => !mySwipedKeys.has(c.itemKey)),
    [candidates, mySwipedKeys]
  );

  const deck = useMemo(
    () =>
      unswipedCandidates.filter((c) =>
        matchesClientFilters(c, deckFilters, profile.streamingIds)
      ),
    [unswipedCandidates, deckFilters, profile.streamingIds]
  );

  const candidateCountByUid = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of candidates) {
      for (const uid of c.addedByUids || []) {
        counts[uid] = (counts[uid] || 0) + 1;
      }
    }
    return counts;
  }, [candidates]);

  const matchedCandidate = useMemo(() => {
    if (!activeSession?.matchedItemKey) return null;
    return candidates.find((c) => c.itemKey === activeSession.matchedItemKey) || null;
  }, [activeSession, candidates]);

  const handleToggleFriend = (uid: string) => {
    setSelectedFriendUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateSession = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const selected = acceptedFriendProfiles.filter((f) =>
        selectedFriendUids.includes(f.uid)
      );
      const sessId = await createGroupMatchSession({
        currentUser: profile,
        selectedFriends: selected,
        mySelectedList: selectedListItems,
        selectedListId: selectedList?.id || '',
        selectedListName: selectedList?.name || 'Lista',
        matchRule,
        mediaTypeFilter,
        minRating,
        maxRuntime,
      });
      setActiveSessionId(sessId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar sessão.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const sessId = await joinSessionByCode(
        joinCodeInput,
        profile,
        joinListItems,
        joinList?.id || '',
        joinList?.name || 'Lista'
      );
      setActiveSessionId(sessId);
      setJoinCodeInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao entrar na sessão.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwipe = async (decision: 'accept' | 'reject') => {
    if (!activeSession || deck.length === 0) return;
    const topCard = deck[0];
    setErrorMsg(null);
    try {
      await recordMatchSwipe(activeSession.id, profile.uid, topCard.itemKey, decision);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao registrar voto.');
    }
  };

  // Keyboard arrow support on desktop
  useEffect(() => {
    if (!activeSession || activeSession.status === 'matched' || deck.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') handleSwipe('reject');
      if (e.key === 'ArrowRight') handleSwipe('accept');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, deck]);

  const handleCopyCode = async (code: string) => {
    const shareUrl = `${window.location.origin}/?session=${code}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // --- VIEW A: MATCH CELEBRATION ---
  if (activeSession && activeSession.status === 'matched' && matchedCandidate) {
    const posterUrl = getTmdbImageUrl(matchedCandidate.posterPath, 'w500');
    const resolvedProviders = (matchedCandidate.providerIds || [])
      .map((id) => providers.find((p) => p.id === id))
      .filter((p): p is WatchProvider => Boolean(p));

    return (
      <section className="max-w-xl mx-auto py-4 space-y-6">
        <div className="rounded-3xl bg-[#13151C] p-6 md:p-8 text-center space-y-5 shadow-2xl">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-600/15 text-rose-400 mx-auto">
            <Heart className="w-7 h-7 fill-rose-400" />
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-bold text-white">
              Deu Match no Grupo!
            </h1>
            <p className="text-xs text-zinc-400">
              {activeSession.matchRule === 'all'
                ? 'Todos os participantes aceitaram este título.'
                : 'A maioria do grupo escolheu este título.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-5 items-center text-left rounded-2xl bg-[#1B1E28] border border-zinc-800 p-4">
            {posterUrl && (
              <img
                src={posterUrl}
                alt={matchedCandidate.title}
                referrerPolicy="no-referrer"
                className="w-32 aspect-[2/3] rounded-xl object-cover shrink-0"
              />
            )}
            <div className="space-y-2 min-w-0">
              <div className="text-xs font-mono tabular-nums text-amber-400 font-semibold flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                  {matchedCandidate.voteAverage.toFixed(1)}
                </span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-300">
                  {matchedCandidate.mediaType === 'tv' ? 'Série' : 'Filme'}
                </span>
              </div>
              <h2 className="text-xl font-bold text-white leading-snug">
                {matchedCandidate.title}
              </h2>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                {formatDateBR(matchedCandidate.releaseDate)} ·{' '}
                {formatRuntime(
                  matchedCandidate.runtime,
                  matchedCandidate.mediaType,
                  matchedCandidate.numberOfSeasons
                )}
              </p>
              {matchedCandidate.genres.length > 0 && (
                <p className="text-xs text-zinc-300">
                  {matchedCandidate.genres.slice(0, 3).join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#1A1D26] p-4">
            <WatchAndRaveSection
              title={matchedCandidate.title}
              mediaType={matchedCandidate.mediaType}
              tmdbId={matchedCandidate.tmdbId}
              providers={resolvedProviders}
              userStreamingIds={profile.streamingIds}
              compact
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                await updateSessionMatchStatus(activeSession.id, 'closed');
                setActiveSessionId(null);
              }}
              className="flex-1 min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition-colors"
            >
              Vamos assistir este!
            </button>
            <button
              type="button"
              onClick={() => updateSessionMatchStatus(activeSession.id, 'active')}
              className="flex-1 min-h-[46px] rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-sm font-medium text-zinc-200 transition-colors"
            >
              Continuar dando swipe
            </button>
          </div>
        </div>
      </section>
    );
  }

  // --- VIEW B: ACTIVE SWIPE DECK ---
  if (activeSession) {
    const topCard = deck[0];
    const nextCard = deck[1];
    const myEligibleCount = wantToWatchItems.filter((item) =>
      passesSessionFilter(item, activeSession)
    ).length;
    const myFilteredOutCount = wantToWatchItems.length - myEligibleCount;
    const sessionFilterLabels: string[] = [];
    if (activeSession.mediaTypeFilter === 'movie') sessionFilterLabels.push('Só Filmes');
    if (activeSession.mediaTypeFilter === 'tv') sessionFilterLabels.push('Só Séries');
    if (activeSession.minRating > 0) sessionFilterLabels.push(`Nota ${activeSession.minRating}+`);
    if (activeSession.maxRuntime > 0) sessionFilterLabels.push(`Até ${activeSession.maxRuntime}min`);

    return (
      <section className="space-y-5 max-w-4xl mx-auto">
        {/* Session Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#13151C] border border-zinc-800 p-4">
          <div className="space-y-0.5">
            <div className="flex items-center flex-wrap gap-2 text-xs text-zinc-400">
              <span>
                Regra: {activeSession.matchRule === 'all' ? 'Todos aceitarem' : 'Maioria aceitar'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-zinc-200">
                {totalParticipants} {totalParticipants === 1 ? 'pessoa' : 'pessoas'}
              </span>
              {sessionFilterLabels.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">{sessionFilterLabels.join(' · ')}</span>
                </>
              )}
            </div>
            <div className="text-sm font-semibold text-white flex items-center gap-2 flex-wrap">
              <span>Código:</span>
              <span className="font-mono text-rose-400 tracking-wider">{activeSession.code}</span>
              <button
                type="button"
                onClick={() => handleCopyCode(activeSession.code)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#1B1E28] hover:bg-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-1"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCode ? 'Link copiado' : 'Convidar'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshSessionPool}
              disabled={syncingPool}
              className="min-h-[40px] px-3 rounded-xl bg-[#1B1E28] hover:bg-zinc-800 disabled:opacity-50 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingPool ? 'animate-spin' : ''}`} />
              <span>{syncingPool ? 'Sincronizando...' : 'Atualizar listas'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDeckFilters((v) => !v)}
              className="min-h-[40px] px-3 rounded-xl bg-[#1B1E28] hover:bg-zinc-800 text-xs font-medium text-zinc-200"
            >
              Filtrar cartas
            </button>
            <button
              type="button"
              onClick={() => setActiveSessionId(null)}
              className="min-h-[40px] px-3 rounded-xl border border-zinc-800 hover:bg-zinc-900 text-xs font-medium text-zinc-300"
            >
              Voltar
            </button>
            {activeSession.creatorId === profile.uid && (
              <button
                type="button"
                onClick={async () => {
                  await updateSessionMatchStatus(activeSession.id, 'closed');
                  setActiveSessionId(null);
                }}
                className="min-h-[40px] px-3 rounded-xl border border-zinc-800 hover:border-rose-500/50 hover:text-rose-300 text-xs font-medium text-zinc-400"
              >
                Encerrar
              </button>
            )}
          </div>
        </div>

        {(errorMsg || syncError) && (
          <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 p-3.5 text-xs text-rose-200">
            {errorMsg || syncError}
          </div>
        )}

        {syncNotice && !errorMsg && (
          <div className="rounded-xl bg-amber-950/30 border border-amber-500/30 p-3 text-xs text-amber-200">
            {syncNotice}
          </div>
        )}

        {/* Participant Avatars / Names */}
        <div className="flex items-center gap-2 flex-wrap text-xs text-zinc-400">
          <span>Participantes:</span>
          {activeSession.participantIds.map((uid) => {
            const p = participants.find((item) => item.uid === uid);
            const info = participantInfoMap[uid];
            const name = uid === profile.uid ? 'Você' : p?.displayName || info?.displayName || 'Convidado';
            const handleSuffix = uid !== profile.uid && info?.handle ? ` @${info.handle}` : '';
            const count =
              uid === profile.uid
                ? wantToWatchItems.length
                : Math.max(sharedCountsByFriend[uid] ?? 0, candidateCountByUid[uid] ?? 0);
            return (
              <span
                key={uid}
                className="px-2.5 py-1 rounded-lg bg-[#13151C] border border-zinc-800 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <span>{name}</span>
                {handleSuffix && <span className="text-zinc-500 font-mono">{handleSuffix}</span>}
                <span className="text-zinc-500 font-mono">· {count}</span>
              </span>
            );
          })}
        </div>

        {showDeckFilters && (
          <FilterBar
            filters={deckFilters}
            onChange={setDeckFilters}
            genres={genres}
            providers={providers}
            userStreamingIds={profile.streamingIds}
            showSearch={false}
            showSort={false}
          />
        )}

        {/* Tinder Card Stack */}
        {deck.length === 0 ? (
          <div className="rounded-3xl bg-[#13151C] border border-zinc-800 p-8 sm:p-10 text-center space-y-4 max-w-md mx-auto">
            <Flame className="w-10 h-10 text-zinc-500 mx-auto" />
            {candidates.length === 0 ? (
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-white">
                  Nenhum título nas listas selecionadas
                </h3>
                {myFilteredOutCount > 0 && myEligibleCount === 0 ? (
                  <p className="text-xs text-amber-300/95 leading-relaxed">
                    Você tem <strong className="text-white">{wantToWatchItems.length}</strong>{' '}
                    {wantToWatchItems.length === 1 ? 'título' : 'títulos'} na lista, mas{' '}
                    {myFilteredOutCount === 1 ? 'ele foi filtrado' : 'todos foram filtrados'} pelas
                    regras desta sala ({sessionFilterLabels.join(', ')}).{' '}
                    {activeSession.creatorId === profile.uid
                      ? 'Clique em "Remover filtros da sala" abaixo para liberar os cards.'
                      : 'Peça ao criador da sala para remover os filtros.'}
                  </p>
                ) : (
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Suas listas para assistir têm{' '}
                    <strong className="text-zinc-200">{wantToWatchItems.length}</strong>{' '}
                    {wantToWatchItems.length === 1 ? 'título' : 'títulos'}. Amigos com{' '}
                    <strong className="text-zinc-200">· 0</strong> precisam abrir o CineMatch na
                    conta deles (recarregar a página se já estava aberta) e adicionar filmes/séries
                    em uma lista para o Match.
                  </p>
                )}
              </div>
            ) : unswipedCandidates.length > 0 ? (
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-white">
                  Nenhum título com esses filtros
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Há {unswipedCandidates.length} títulos na sala, mas os filtros de cartas estão
                  ocultando todos eles.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-white">
                  Você votou em todos os títulos!
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Aguardando os outros participantes terminarem os swipes para fechar o match.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {candidates.length === 0 &&
                myFilteredOutCount > 0 &&
                activeSession.creatorId === profile.uid && (
                  <button
                    type="button"
                    onClick={handleResetRoomFilters}
                    disabled={syncingPool}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-medium text-white"
                  >
                    Remover filtros da sala
                  </button>
                )}
              {candidates.length === 0 && (
                <button
                  type="button"
                  onClick={handleRefreshSessionPool}
                  disabled={syncingPool}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingPool ? 'animate-spin' : ''}`} />
                  <span>{syncingPool ? 'Sincronizando...' : 'Atualizar listas'}</span>
                </button>
              )}
              {candidates.length > 0 && unswipedCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeckFilters(DEFAULT_FILTERS)}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white"
                >
                  Limpar filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveSessionId(null)}
                className="min-h-[44px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white"
              >
                Voltar ao lobby
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5">
            <div className="relative w-full max-w-[380px] h-[520px] sm:h-[560px]">
              <AnimatePresence>
                {nextCard && (
                  <SwipeCard
                    key={nextCard.itemKey}
                    candidate={nextCard}
                    isTop={false}
                    userStreamingIds={profile.streamingIds}
                    allProviders={providers}
                    acceptCount={acceptCountByItem.get(nextCard.itemKey) || 0}
                    totalParticipants={totalParticipants}
                    onSwipe={handleSwipe}
                    onOpenDetail={onOpenDetail}
                  />
                )}
                {topCard && (
                  <SwipeCard
                    key={topCard.itemKey}
                    candidate={topCard}
                    isTop={true}
                    userStreamingIds={profile.streamingIds}
                    allProviders={providers}
                    acceptCount={acceptCountByItem.get(topCard.itemKey) || 0}
                    totalParticipants={totalParticipants}
                    onSwipe={handleSwipe}
                    onOpenDetail={onOpenDetail}
                  />
                )}
              </AnimatePresence>
            </div>

            {/* X and Heart Action Buttons (Thumb-Zone Accessible) */}
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={() => handleSwipe('reject')}
                aria-label="Negar filme ou série"
                className="w-16 h-16 rounded-full bg-[#151821] hover:bg-[#1E222E] text-zinc-300 hover:text-white flex items-center justify-center shadow-lg active:scale-95 transition-all"
              >
                <X className="w-7 h-7" />
              </button>

              <span className="text-xs text-zinc-400 tabular-nums">
                {deck.length} restantes
              </span>

              <button
                type="button"
                onClick={() => handleSwipe('accept')}
                aria-label="Aceitar filme ou série"
                className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition-all"
              >
                <Heart className="w-7 h-7 fill-white/20" />
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  // --- VIEW C: GROUP MATCH LOBBY ---
  const lobbyFilterSummary: string[] = [];
  lobbyFilterSummary.push(matchRule === 'all' ? 'Todos' : 'Maioria');
  if (mediaTypeFilter === 'movie') lobbyFilterSummary.push('Filmes');
  if (mediaTypeFilter === 'tv') lobbyFilterSummary.push('Séries');
  if (minRating > 0) lobbyFilterSummary.push(`${minRating}+`);
  if (maxRuntime > 0) lobbyFilterSummary.push(`≤${maxRuntime}min`);

  const customLobbyFilterCount =
    (matchRule !== 'all' ? 1 : 0) +
    (mediaTypeFilter !== 'all' ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (maxRuntime > 0 ? 1 : 0);

  return (
    <section className="space-y-6 max-w-5xl mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
          Match em Grupo
        </h1>
        <p className="text-sm text-zinc-400">
          Escolha uma lista de cada participante e deslize para decidir juntos.
        </p>
      </div>

      {(errorMsg || syncError) && (
        <div className="rounded-xl bg-[#13151C] p-3.5 text-xs text-rose-300">
          {errorMsg || syncError}
        </div>
      )}

      {/* Active Rooms Spotlight — prominently shows code + who is inside */}
      {sessions.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-medium text-zinc-400">
            {sessions.length === 1 ? 'Sala ativa' : `Salas ativas (${sessions.length})`}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sessions.map((s) => {
              const memberNames = s.participantIds.map((pid) => {
                if (pid === profile.uid) return { uid: pid, name: 'Você', photo: profile.photoURL };
                const fp = acceptedFriendProfiles.find((f) => f.uid === pid);
                return {
                  uid: pid,
                  name: fp?.displayName || 'Participante',
                  photo: fp?.photoURL || '',
                };
              });

              return (
                <div
                  key={s.id}
                  className="rounded-2xl bg-[#151821] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs text-zinc-400">
                        {s.status === 'matched' ? 'Match encontrado' : 'Votação em andamento'} ·{' '}
                        {s.participantIds.length}{' '}
                        {s.participantIds.length === 1 ? 'pessoa' : 'pessoas'}
                      </div>
                      <div className="font-mono text-2xl font-bold tracking-widest text-white">
                        {s.code}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCode(s.code)}
                      title="Copiar link de convite"
                      className="min-h-[38px] px-3 rounded-lg bg-[#1F2330] hover:bg-[#272C3A] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </button>
                  </div>

                  {s.participantIds.includes(profile.uid) && (
                    <label className="space-y-1.5">
                      <span className="text-xs text-zinc-400 block">Minha lista nesta sala</span>
                      <select
                        value={joinList?.id || ''}
                        onChange={async (event) => {
                          const listId = event.target.value;
                          const list = lists.find((item) => item.id === listId);
                          if (!list) return;
                          setJoinListId(listId);
                          try {
                            await setParticipantMatchList(s.id, profile.uid, listId, list.name);
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Erro ao alterar sua lista da sala.'
                            );
                          }
                        }}
                        className="w-full min-h-[40px] px-3 rounded-lg bg-[#1A1D26] text-xs text-white border border-transparent focus:outline-none focus:ring-1 focus:ring-rose-500"
                      >
                        {lists.map((list) => (
                          <option key={list.id} value={list.id}>
                            {list.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex -space-x-2 shrink-0">
                        {memberNames.slice(0, 4).map((m) =>
                          m.photo ? (
                            <img
                              key={m.uid}
                              src={m.photo}
                              alt={m.name}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-full object-cover ring-2 ring-[#151821]"
                            />
                          ) : (
                            <div
                              key={m.uid}
                              className="w-7 h-7 rounded-full bg-[#242836] ring-2 ring-[#151821] flex items-center justify-center text-[11px] font-semibold text-zinc-200"
                            >
                              {m.name.slice(0, 1).toUpperCase()}
                            </div>
                          )
                        )}
                      </div>
                      <span className="text-xs text-zinc-300 truncate">
                        {memberNames.map((m) => m.name).join(', ')}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveSessionId(s.id)}
                      className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      Entrar na sala
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Balanced 2-column Lobby Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Create New Match Session */}
        <div className="rounded-2xl bg-[#13151C] p-5 md:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-white">Criar nova sala</h2>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {selectedListItems.length} {selectedListItems.length === 1 ? 'título' : 'títulos'} na lista selecionada
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400 block">
                Lista usada no Match
              </label>
              <select
                value={selectedList?.id || ''}
                onChange={(event) => setSelectedListId(event.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#1A1D26] text-xs text-white border border-transparent focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </div>

            {acceptedFriendProfiles.length === 0 ? (
              <div className="py-3 flex items-center justify-between gap-3 border-y border-white/[0.06]">
                <p className="text-xs text-zinc-300">
                  Sem amigos conectados? Crie a sala e envie o código.
                </p>
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="min-h-[36px] px-3 rounded-lg bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
                >
                  Adicionar amigos
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {acceptedFriendProfiles.map((friend) => {
                  const selected = selectedFriendUids.includes(friend.uid);
                  return (
                    <button
                      key={friend.uid}
                      type="button"
                      onClick={() => handleToggleFriend(friend.uid)}
                      className={`min-h-[50px] p-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                        selected
                          ? 'bg-white/[0.1] text-white'
                          : 'bg-[#1A1D26] text-zinc-300 hover:bg-[#222633]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{friend.displayName}</div>
                        <div className="text-xs text-zinc-400 truncate tabular-nums">
                          @{friend.handle} · {sharedCountsByFriend[friend.uid] || 0} títulos
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#12141B] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Collapsible Match Filters */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowLobbyFilters((v) => !v)}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#1A1D26] hover:bg-[#222633] text-xs font-medium flex items-center justify-between gap-2 text-zinc-200 transition-colors"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-zinc-400 shrink-0" />
                  <span className="shrink-0">
                    Regras e filtros
                    {customLobbyFilterCount > 0 && (
                      <span className="ml-1 text-rose-400 tabular-nums">
                        ({customLobbyFilterCount})
                      </span>
                    )}
                  </span>
                  <span className="text-zinc-500 truncate font-normal">
                    · {lobbyFilterSummary.join(' · ')}
                  </span>
                </span>
                {showLobbyFilters ? (
                  <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                )}
              </button>

              {showLobbyFilters && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-xl bg-[#1A1D26]">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400 block">
                      Critério de Match
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMatchRule('all')}
                        className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                          matchRule === 'all'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#12141B] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Todos aceitarem
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchRule('majority')}
                        className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                          matchRule === 'majority'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#12141B] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Maioria aceitar
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400 block">
                      Tipo de conteúdo
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'Todos' },
                          { id: 'movie', label: 'Filmes' },
                          { id: 'tv', label: 'Séries' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMediaTypeFilter(opt.id)}
                          className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                            mediaTypeFilter === opt.id
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#12141B] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400 block">Nota mínima</label>
                    <select
                      value={minRating}
                      onChange={(e) => setMinRating(Number(e.target.value))}
                      className="w-full min-h-[38px] px-3 rounded-lg bg-[#12141B] text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                    >
                      <option value={0}>Qualquer nota</option>
                      <option value={6}>6.0+</option>
                      <option value={7}>7.0+</option>
                      <option value={8}>8.0+</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400 block">Duração máxima</label>
                    <select
                      value={maxRuntime}
                      onChange={(e) => setMaxRuntime(Number(e.target.value))}
                      className="w-full min-h-[38px] px-3 rounded-lg bg-[#12141B] text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                    >
                      <option value={0}>Sem limite</option>
                      <option value={90}>Até 1h 30min</option>
                      <option value={120}>Até 2h</option>
                      <option value={150}>Até 2h 30min</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {selectedFriendUids.length > 0 && (
              <p className="text-xs text-zinc-400 tabular-nums">
                {selectedFriendUids.reduce(
                  (acc, id) => acc + (sharedCountsByFriend[id] || 0),
                  0
                )}{' '}
                títulos compartilhados pelos amigos selecionados
              </p>
            )}

            <button
              type="button"
              onClick={handleCreateSession}
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>
                {busy
                  ? 'Criando sala...'
                  : `Iniciar Match (${1 + selectedFriendUids.length} ${
                      selectedFriendUids.length === 0 ? 'pessoa' : 'pessoas'
                    })`}
              </span>
            </button>
          </div>
        </div>

        {/* Join via Code — balanced equal height */}
        <div className="rounded-2xl bg-[#13151C] p-5 md:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">Entrar com código</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Recebeu um código de sala? Digite abaixo para entrar direto na votação com o grupo e
              escolha qual lista será usada.
            </p>
          </div>

          <form onSubmit={handleJoinSession} className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400 block">
                Minha lista para o Match
              </label>
              <select
                value={joinList?.id || ''}
                onChange={(event) => setJoinListId(event.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#1A1D26] text-xs text-white border border-transparent focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) =>
                setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              maxLength={10}
              placeholder="EX: 9MWJSV"
              className="w-full min-h-[52px] px-4 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-lg font-mono font-semibold tracking-[0.2em] text-center text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 transition-colors"
            />
            <button
              type="submit"
              disabled={joinCodeInput.length < 6 || busy}
              className="w-full min-h-[46px] rounded-xl bg-zinc-100 hover:bg-white disabled:opacity-40 text-sm font-semibold text-zinc-950 transition-colors inline-flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar na sala</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
